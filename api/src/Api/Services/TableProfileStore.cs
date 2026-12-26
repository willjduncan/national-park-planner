using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>Reads Azure Table Storage. The tables are described in docs/PLAN.md.</summary>
/// <param name="tables">Null when STORAGE_CONNECTION isn't set. Only profiles need it, so the rest of the API still runs.</param>
public sealed class TableProfileStore(TableServiceClient? tables) : IProfileStore
{
    public Task<StoredUser?> FindUserAsync(string handle, CancellationToken ct) => Guard(async client =>
    {
        var owner = await Get(client, "Handles", handle, "handle", ct);
        if (owner?.GetString("userId") is not { } userId) return null;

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
    }, ct);

    public Task<StoredHistory> GetHistoryAsync(string userId, CancellationToken ct) => Guard(async client =>
    {
        var visits = List(client, "Visits", userId, ToVisit, ct);
        var outings = List(client, "Outings", userId, ToOuting, ct);
        var photos = List(client, "Photos", userId, ToPhoto, ct);
        await Task.WhenAll(visits, outings, photos);
        return new StoredHistory(visits.Result, outings.Result, photos.Result);
    }, ct);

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
        e.GetString("coverPhotoId"));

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

    private async Task<T> Guard<T>(Func<TableServiceClient, Task<T>> read, CancellationToken ct)
    {
        if (tables is null) throw new StoreUnavailableException("STORAGE_CONNECTION is not set.");
        try
        {
            return await read(tables);
        }
        // The client gives up with an AggregateException after its retries.
        catch (Exception ex) when (ex is RequestFailedException or AggregateException
                                   || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            throw new StoreUnavailableException("Could not read Azure Table Storage.", ex);
        }
    }
}
