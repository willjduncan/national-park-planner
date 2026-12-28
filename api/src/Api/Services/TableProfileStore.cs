using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>Reads and changes Azure Table Storage. The tables are described in docs/PLAN.md.</summary>
public sealed class TableProfileStore : IProfileStore
{
    private readonly TableServiceClient? _tables;
    private readonly string? _problem;

    private TableProfileStore(TableServiceClient? tables, string? problem) => (_tables, _problem) = (tables, problem);

    /// <summary>
    /// A missing or malformed connection string is only reported when a profile is read,
    /// because the rest of the API doesn't need it. The value itself is never logged.
    /// </summary>
    public static TableProfileStore Connect(string? connection)
    {
        if (string.IsNullOrWhiteSpace(connection)) return new(null, "STORAGE_CONNECTION is not set.");
        var options = new TableClientOptions();
        options.Retry.MaxRetries = 2;
        options.Retry.NetworkTimeout = TimeSpan.FromSeconds(5);
        try
        {
            return new(new TableServiceClient(connection.Trim(), options), null);
        }
        catch (Exception ex) when (ex is FormatException or ArgumentException or InvalidOperationException)
        {
            return new(null, "STORAGE_CONNECTION is not a valid connection string. It should start with DefaultEndpointsProtocol= and have no quotes.");
        }
    }

    public Task<StoredUser?> FindUserAsync(string handle, CancellationToken ct) => Guard(async client =>
    {
        var owner = await Get(client, "Handles", handle, "handle", ct);
        return owner?.GetString("userId") is { } userId ? await GetUser(client, userId, ct) : null;
    }, ct);

    public Task<StoredUser?> FindUserAsync(SignIn signIn, CancellationToken ct) => Guard(async client =>
    {
        var identity = await Get(client, "Identities", signIn.Provider, signIn.Id, ct);
        return identity?.GetString("userId") is { } userId ? await GetUser(client, userId, ct) : null;
    }, ct);

    private static async Task<StoredUser?> GetUser(TableServiceClient client, string userId, CancellationToken ct)
    {
        var userTask = Get(client, "Users", userId, "profile", ct);
        var settingsTask = Get(client, "UserSettings", userId, "settings", ct);
        await Task.WhenAll(userTask, settingsTask);
        if (userTask.Result is not { } user) return null;

        return new StoredUser(
            userId,
            user.GetString("handle"),
            user.GetString("displayName"),
            // Without a clear answer, keep it private.
            settingsTask.Result?.GetBoolean("isPrivate") ?? true,
            $"https://{client.AccountName}.blob.core.windows.net/photos/{userId}/");
    }

    public Task<StoredHistory> GetHistoryAsync(string userId, CancellationToken ct) => Guard(async client =>
    {
        var visits = List(client, "Visits", userId, ToVisit, ct);
        var outings = List(client, "Outings", userId, ToOuting, ct);
        var photos = List(client, "Photos", userId, ToPhoto, ct);
        await Task.WhenAll(visits, outings, photos);
        return new StoredHistory(visits.Result, outings.Result, photos.Result);
    }, ct);

    public Task<EditResult> EditVisitAsync(string userId, string place, Editable before, Editable after, CancellationToken ct) =>
        Edit("Visits", userId, place, before, after, ct);

    public Task<EditResult> EditOutingAsync(string userId, string outingId, Editable before, Editable after, CancellationToken ct) =>
        Edit("Outings", userId, outingId, before, after, ct);

    private Task<EditResult> Edit(string table, string userId, string row, Editable before, Editable after, CancellationToken ct) => Guard(async client =>
    {
        // A second try covers a change that lands between the read and the write.
        for (var attempt = 1; ; attempt++)
        {
            if (await Get(client, table, userId, row, ct) is not { } e) return new EditResult(EditStatus.NotFound, null);
            var current = ToEditable(e);
            // Already saying it is also fine: the reply to an earlier try may have been lost.
            if (current == after) return new EditResult(EditStatus.Saved, after);
            if (current != before) return new EditResult(EditStatus.Conflict, current);

            Apply(e, after, DateTimeOffset.UtcNow);
            try
            {
                // Replace, because merging can't remove a column.
                await client.GetTableClient(table).UpdateEntityAsync(e, e.ETag, TableUpdateMode.Replace, ct);
                return new EditResult(EditStatus.Saved, after);
            }
            catch (RequestFailedException ex) when (ex.Status == 412 && attempt == 1)
            {
            }
        }
    }, ct);

    public static Editable ToEditable(TableEntity e) => new Editable(e.GetString("notes"), (int?)Number(e, "rating")).Tidy();

    /// <summary>Marks the row as edited in the app, so scripts/storage-import.ts won't write over it.</summary>
    public static void Apply(TableEntity e, Editable edit, DateTimeOffset now)
    {
        Set("notes", edit.Notes);
        Set("rating", edit.Rating);
        e["editedAt"] = now.ToString("O");

        void Set(string column, object? value)
        {
            if (value is null) e.Remove(column);
            else e[column] = value;
        }
    }

    public static StoredVisit ToVisit(TableEntity e) => new(
        e.RowKey,
        Number(e, "rankPosition") ?? double.MaxValue,
        JsonSerializer.Deserialize<int[]>(e.GetString("years") ?? "[]")!,
        e.GetString("notes"),
        e.GetString("coverPhotoId"));

    public static Outing ToOuting(TableEntity e) => new(
        e.RowKey,
        e.GetString("excursionId"),
        (int)Number(e, "year")!,
        e.GetString("date"),
        e.GetBoolean("isPartial") ?? false,
        Number(e, "miles"),
        Number(e, "gainFt"),
        (int?)Number(e, "rating"),
        e.GetString("notes"),
        e.GetString("coverPhotoId"),
        e.GetString("companyName") is { } company ? new Company(company, e.GetString("companyUrl")) : null);

    public static StoredPhoto ToPhoto(TableEntity e) => new(
        new Photo(
            e.RowKey,
            e.GetString("placeId"),
            e.GetString("outingId"),
            e.GetString("takenAt"),
            e.GetString("caption"),
            (int)Number(e, "width")!,
            (int)Number(e, "height")!),
        Number(e, "position") ?? double.MaxValue);

    /// <summary>A whole number and a decimal in the same column are stored as different types, so accept either.</summary>
    private static double? Number(TableEntity e, string column) =>
        e.TryGetValue(column, out var value) && value is not null ? Convert.ToDouble(value) : null;

    private static async Task<TableEntity?> Get(TableServiceClient client, string table, string partition, string row, CancellationToken ct)
    {
        var found = await client.GetTableClient(table).GetEntityIfExistsAsync<TableEntity>(partition, row, cancellationToken: ct);
        return found.HasValue ? found.Value : null;
    }

    private static async Task<List<T>> List<T>(
        TableServiceClient client, string table, string partition, Func<TableEntity, T> convert, CancellationToken ct)
    {
        var rows = new List<T>();
        var filter = TableClient.CreateQueryFilter($"PartitionKey eq {partition}");
        await foreach (var e in client.GetTableClient(table).QueryAsync<TableEntity>(filter, cancellationToken: ct)) rows.Add(convert(e));
        return rows;
    }

    private async Task<T> Guard<T>(Func<TableServiceClient, Task<T>> action, CancellationToken ct)
    {
        if (_tables is null) throw new StoreUnavailableException(_problem!);
        try
        {
            return await action(_tables);
        }
        // The client gives up with an AggregateException after its retries.
        catch (Exception ex) when (ex is RequestFailedException or AggregateException
                                   || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            throw new StoreUnavailableException("Could not reach Azure Table Storage.", ex);
        }
    }
}
