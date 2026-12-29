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

    /// <summary>A new visit is ranked last in its country. One with outings or photos can't be removed, nor can a year with outings.</summary>
    /// <param name="edit">Tidied and checked.</param>
    Task<EditResult<VisitContent>> EditVisitAsync(string userId, string place, Edit<VisitContent> edit, CancellationToken ct);

    /// <summary>Also adds the year to the visit to its park, or the visit if it's the first. Removing an outing leaves both.</summary>
    /// <param name="edit">Tidied and checked.</param>
    Task<EditResult<OutingContent>> EditOutingAsync(string userId, Guid id, Edit<OutingContent> edit, CancellationToken ct);
}

/// <param name="IsOwner">Runs the site, so can change what everyone shares.</param>
public sealed record StoredUser(string Id, string Handle, string DisplayName, bool IsPrivate, string PhotoBaseUrl, bool IsOwner);

/// <summary>Visits and photos carry the position they are sorted by. Nothing is in a set order.</summary>
public sealed record StoredHistory(
    IReadOnlyList<StoredVisit> Visits,
    IReadOnlyList<Outing> Outings,
    IReadOnlyList<StoredPhoto> Photos);

public sealed record StoredVisit(string Place, double RankPosition, IReadOnlyList<int> Years, string? Notes, string? CoverPhotoId);

public sealed record StoredPhoto(Photo Photo, double Position);
