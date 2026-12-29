using Azure;
using Azure.Data.Tables;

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
}

/// <summary>The storage account can't be reached or isn't set up.</summary>
public sealed class StoreUnavailableException(string message, Exception? inner = null) : Exception(message, inner);
