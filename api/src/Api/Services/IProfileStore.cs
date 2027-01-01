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

    /// <summary>
    /// Also adds the year to the visit to its park, or the visit if it's the first. Removing an outing leaves both.
    /// Outside the parks there are no visits, so one can't be removed while it has photos: they'd belong nowhere.
    /// </summary>
    /// <param name="edit">Tidied and checked.</param>
    Task<EditResult<OutingContent>> EditOutingAsync(string userId, Guid id, Edit<OutingContent> edit, CancellationToken ct);

    /// <param name="edit">Tidied and checked, with both a before and an after.</param>
    Task<EditResult<CoverContent>> EditVisitCoverAsync(string userId, string place, Edit<CoverContent> edit, CancellationToken ct);

    /// <param name="edit">Tidied and checked, with both a before and an after.</param>
    Task<EditResult<CoverContent>> EditOutingCoverAsync(string userId, Guid id, Edit<CoverContent> edit, CancellationToken ct);

    /// <summary>Changes the order of every park they've been to in one country, all at once.</summary>
    /// <param name="country">Its code in lower case, such as "nz".</param>
    /// <param name="edit">Tidied and checked, with both a before and an after.</param>
    Task<EditResult<RankingContent>> EditRankingAsync(string userId, string country, Edit<RankingContent> edit, CancellationToken ct);

    /// <returns>Null when they have no such photo.</returns>
    Task<Photo?> FindPhotoAsync(string userId, Guid id, CancellationToken ct);

    /// <returns>Why a photo can't go there, or null.</returns>
    /// <param name="content">Tidied and checked.</param>
    Task<string?> PhotoProblemAsync(string userId, PhotoContent content, CancellationToken ct);

    /// <summary>Call once its files are saved, so no photo is ever missing its files.</summary>
    /// <returns>The photo as stored, which is the first one when it's added twice.</returns>
    Task<Photo> AddPhotoAsync(string userId, StoredPhoto photo, CancellationToken ct);

    /// <summary>Moves or removes a photo. It stops being the cover of anything it no longer belongs to.</summary>
    /// <param name="edit">Tidied and checked, with a before.</param>
    Task<EditResult<PhotoContent>> EditPhotoAsync(string userId, Guid id, Edit<PhotoContent> edit, CancellationToken ct);
}

/// <param name="IsOwner">Runs the site, so can change what everyone shares.</param>
public sealed record StoredUser(string Id, string Handle, string DisplayName, bool IsPrivate, string PhotoBaseUrl, bool IsOwner);

/// <summary>Nothing is in a set order.</summary>
public sealed record StoredHistory(
    IReadOnlyList<StoredVisit> Visits,
    IReadOnlyList<Outing> Outings,
    IReadOnlyList<StoredPhoto> Photos);

public sealed record StoredVisit(string Place, double RankPosition, IReadOnlyList<int> Years, string? Notes, string? CoverPhotoId);

/// <param name="OriginalName">What the file was called on the phone or computer it came from, such as "IMG_2222.jpeg".</param>
public sealed record StoredPhoto(Photo Photo, string? OriginalName);
