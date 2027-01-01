using Azure;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>The connection to Azure Table Storage, shared by everything that reads or changes records.</summary>
public sealed class TableStorage
{
    private readonly TableServiceClient? _tables;
    private readonly string? _problem;

    private TableStorage(TableServiceClient? tables, string? problem) => (_tables, _problem) = (tables, problem);

    /// <summary>
    /// A missing or malformed connection string is only reported when storage is used,
    /// because the rest of the API doesn't need it. The value itself is never logged.
    /// </summary>
    public static TableStorage Connect(string? connection)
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

    /// <summary>Runs <paramref name="action"/>, reporting any storage problem as <see cref="StoreUnavailableException"/>.</summary>
    public async Task<T> Use<T>(Func<TableServiceClient, Task<T>> action, CancellationToken ct)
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

    /// <summary>Makes an edit, only if the row still says what the person saw.</summary>
    /// <param name="edit">Tidied and checked.</param>
    /// <param name="read">What a row says now.</param>
    /// <param name="write">The row to store, given the old one if there is any.</param>
    /// <param name="refuse">Why the edit can't be made, or null.</param>
    public Task<EditResult<T>> Edit<T>(
        string table, string partition, string row, Edit<T> edit,
        Func<TableEntity, T> read,
        Func<TableServiceClient, TableEntity?, T, Task<TableEntity>> write,
        Func<TableServiceClient, Task<string?>>? refuse,
        CancellationToken ct) where T : class => Use(async client =>
    {
        // A second try covers a change that lands between the read and the write.
        for (var attempt = 1; ; attempt++)
        {
            var old = await Get(client, table, partition, row, ct);
            var current = old is null ? null : read(old);
            // Already done is also fine: the reply to an earlier try may have been lost.
            if (Equals(current, edit.After)) return new EditResult<T>(EditStatus.Saved, current);
            if (!Equals(current, edit.Before)) return new EditResult<T>(EditStatus.Conflict, current);
            if (refuse is not null && await refuse(client) is { } problem) return new EditResult<T>(EditStatus.Refused, current, problem);

            var next = edit.After is { } after ? await write(client, old, after) : null;
            if (await TryReplace(client.GetTableClient(table), old, next, ct)) return new EditResult<T>(EditStatus.Saved, edit.After);
            if (attempt == 2) throw new StoreUnavailableException("The row keeps changing.");
        }
    }, ct);

    /// <summary>Adds, replaces or removes a row.</summary>
    /// <returns>False when someone else changed it since <paramref name="old"/> was read.</returns>
    public static async Task<bool> TryReplace(TableClient table, TableEntity? old, TableEntity? next, CancellationToken ct)
    {
        try
        {
            if (next is null) await table.DeleteEntityAsync(old!, old!.ETag, ct);
            else if (old is null) await table.AddEntityAsync(next, ct);
            // Replace, because merging can't remove a column.
            else await table.UpdateEntityAsync(next, old.ETag, TableUpdateMode.Replace, ct);
            return true;
        }
        catch (RequestFailedException ex) when (ex.Status is 404 or 409 or 412)
        {
            return false;
        }
    }

    /// <summary>Changes the given columns of several rows with the same partition key: all of them, or none.</summary>
    /// <param name="rows">Up to 100, which is as many as Azure changes at once. Each has the ETag it was read with.</param>
    /// <returns>False when someone else changed one meanwhile.</returns>
    public static async Task<bool> TryMergeAll(TableClient table, IReadOnlyCollection<TableEntity> rows, CancellationToken ct)
    {
        if (rows.Count == 0) return true;
        try
        {
            await table.SubmitTransactionAsync(rows.Select(r => new TableTransactionAction(TableTransactionActionType.UpdateMerge, r, r.ETag)), ct);
            return true;
        }
        catch (RequestFailedException ex) when (ex.Status is 404 or 412)
        {
            return false;
        }
    }

    public static async Task<TableEntity?> Get(TableServiceClient client, string table, string partition, string row, CancellationToken ct)
    {
        var found = await client.GetTableClient(table).GetEntityIfExistsAsync<TableEntity>(partition, row, cancellationToken: ct);
        return found.HasValue ? found.Value : null;
    }

    public static async Task<List<T>> List<T>(
        TableServiceClient client, string table, string partition, Func<TableEntity, T> convert, CancellationToken ct)
    {
        var rows = new List<T>();
        var filter = TableClient.CreateQueryFilter($"PartitionKey eq {partition}");
        await foreach (var e in client.GetTableClient(table).QueryAsync<TableEntity>(filter, cancellationToken: ct)) rows.Add(convert(e));
        return rows;
    }

    /// <summary>Null removes the column.</summary>
    public static void Set(TableEntity e, string column, object? value)
    {
        if (value is null) e.Remove(column);
        else e[column] = value;
    }

    /// <summary>A whole number and a decimal in the same column are stored as different types, so accept either.</summary>
    public static double? Number(TableEntity e, string column) =>
        e.TryGetValue(column, out var value) && value is not null ? Convert.ToDouble(value) : null;
}

/// <summary>The storage account can't be reached or isn't set up.</summary>
public sealed class StoreUnavailableException(string message, Exception? inner = null) : Exception(message, inner);
