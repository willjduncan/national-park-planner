using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>Reads and changes people's records. Behind an interface so tests don't need Azure, and SQL could replace it.</summary>
public interface IProfileStore
{
    /// <returns>Null when no one has that handle.</returns>
    Task<StoredUser?> FindUserAsync(string handle, CancellationToken ct);

    /// <returns>Null when the sign-in isn't linked to anyone.</returns>
    Task<StoredUser?> FindUserAsync(SignIn signIn, CancellationToken ct);

    Task<StoredHistory> GetHistoryAsync(string userId, CancellationToken ct);

    /// <summary>Saves only if the record still says <paramref name="before"/>.</summary>
    Task<EditResult> EditVisitAsync(string userId, string place, Editable before, Editable after, CancellationToken ct);

    /// <inheritdoc cref="EditVisitAsync"/>
    Task<EditResult> EditOutingAsync(string userId, string outingId, Editable before, Editable after, CancellationToken ct);
}

public sealed record StoredUser(string Id, string Handle, string DisplayName, bool IsPrivate, string PhotoBaseUrl);

/// <summary>Visits and photos carry the position they are sorted by. Nothing is in a set order.</summary>
public sealed record StoredHistory(
    IReadOnlyList<StoredVisit> Visits,
    IReadOnlyList<Outing> Outings,
    IReadOnlyList<StoredPhoto> Photos);

public sealed record StoredVisit(string Place, double RankPosition, IReadOnlyList<int> Years, string? Notes, string? CoverPhotoId);

public sealed record StoredPhoto(Photo Photo, double Position);

/// <summary>The storage account can't be reached or isn't set up.</summary>
public sealed class StoreUnavailableException(string message, Exception? inner = null) : Exception(message, inner);
