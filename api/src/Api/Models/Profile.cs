namespace ParkPlanner.Api.Models;

/// <summary>What anyone can see of one person's history. Private profiles are never returned.</summary>
/// <param name="PhotoBaseUrl">Photos are at this address plus "{id}-{480, 1024 or 1600}.webp".</param>
public sealed record Profile(
    string Handle,
    string DisplayName,
    string PhotoBaseUrl,
    IReadOnlyList<Visit> Visits,
    IReadOnlyList<Outing> Outings,
    IReadOnlyList<Photo> Photos);

/// <param name="Rank">Place in line within its country. Parks at the same position are tied.</param>
public sealed record Visit(string Place, int Rank, IReadOnlyList<int> Years, string? Notes, string? CoverPhotoId);

/// <summary>One time the person did an excursion.</summary>
/// <param name="Miles">Set, like GainFt, only when it differs from the listed route.</param>
public sealed record Outing(
    string Id,
    string Excursion,
    int Year,
    string? Date,
    bool Partial,
    double? Miles,
    double? GainFt,
    int? Rating,
    string? Notes,
    string? CoverPhotoId,
    Company? Company);

/// <summary>The tour company used on an outing.</summary>
public sealed record Company(string Name, string? Url);

/// <param name="Outing">Null when the photo is just of the park.</param>
/// <param name="TakenAt">Local time where it was taken, such as "2021-06-15T11:53", or just the date.</param>
public sealed record Photo(string Id, string? Place, string? Outing, string? TakenAt, string? Caption, int Width, int Height);
