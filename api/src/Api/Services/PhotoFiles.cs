using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;

namespace ParkPlanner.Api.Services;

/// <summary>Keeps the image files. Behind an interface so tests don't need Azure.</summary>
public interface IPhotoFiles
{
    /// <param name="files">By width.</param>
    Task SaveAsync(string userId, Guid photo, IReadOnlyDictionary<int, byte[]> files, CancellationToken ct);

    /// <summary>Fine to call again if some are already gone.</summary>
    Task DeleteAsync(string userId, Guid photo, CancellationToken ct);
}

/// <summary>Azure Blob Storage, in the same account as the tables.</summary>
public sealed class BlobPhotoFiles : IPhotoFiles
{
    private readonly BlobContainerClient? _container;

    private BlobPhotoFiles(BlobContainerClient? container) => _container = container;

    /// <summary><see cref="TableStorage"/> explains a bad connection string, and is always used first.</summary>
    public static BlobPhotoFiles Connect(string? connection)
    {
        if (string.IsNullOrWhiteSpace(connection)) return new(null);
        var options = new BlobClientOptions();
        options.Retry.MaxRetries = 2;
        options.Retry.NetworkTimeout = TimeSpan.FromSeconds(10);
        try
        {
            return new(new BlobContainerClient(connection.Trim(), "photos", options));
        }
        catch (Exception ex) when (ex is FormatException or ArgumentException or InvalidOperationException)
        {
            return new(null);
        }
    }

    public Task SaveAsync(string userId, Guid photo, IReadOnlyDictionary<int, byte[]> files, CancellationToken ct)
    {
        // A photo never changes, so browsers can keep it.
        var headers = new BlobHttpHeaders { ContentType = "image/webp", CacheControl = "public, max-age=31536000, immutable" };
        return Use(container => Task.WhenAll(files.Select(f =>
            container.GetBlobClient(Name(userId, photo, f.Key)).UploadAsync(new BinaryData(f.Value), new BlobUploadOptions { HttpHeaders = headers }, ct))), ct);
    }

    public Task DeleteAsync(string userId, Guid photo, CancellationToken ct) =>
        Use(container => Task.WhenAll(PhotoResizer.Widths.Select(w => container.GetBlobClient(Name(userId, photo, w)).DeleteIfExistsAsync(cancellationToken: ct))), ct);

    private static string Name(string userId, Guid photo, int width) => $"{userId}/{photo}-{width}.webp";

    private async Task Use(Func<BlobContainerClient, Task> action, CancellationToken ct)
    {
        if (_container is null) throw new StoreUnavailableException("STORAGE_CONNECTION is not set or not valid.");
        try
        {
            await action(_container);
        }
        catch (Exception ex) when (ex is RequestFailedException or AggregateException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            throw new StoreUnavailableException("Could not reach Azure Blob Storage.", ex);
        }
    }
}
