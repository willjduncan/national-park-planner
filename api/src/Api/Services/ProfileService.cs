using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public sealed partial class ProfileService(IProfileStore store, PlaceDirectory places, IMemoryCache cache)
{
    /// <summary>Short, so an edit shows up soon.</summary>
    public static readonly TimeSpan Ttl = TimeSpan.FromMinutes(1);

    /// <returns>Null when there is no such person, or their profile is private. Callers can't tell which.</returns>
    public async Task<Profile?> GetPublicAsync(string handle, CancellationToken ct)
    {
        if (!HandlePattern().IsMatch(handle)) return null;
        if (cache.TryGetValue($"profile:{handle}", out Profile? cached)) return cached;

        if (await store.FindUserAsync(handle, ct) is not { IsPrivate: false } user) return null;
        var profile = await BuildAsync(user, ct);
        cache.Set($"profile:{handle}", profile, Ttl);
        return profile;
    }

    /// <summary>The person's own profile, even if private, and never from the cache.</summary>
    public Task<Profile> GetOwnAsync(StoredUser user, CancellationToken ct) => BuildAsync(user, ct);

    /// <summary>Call after a change. Other running copies of the API catch up when their cache runs out.</summary>
    public void Forget(StoredUser user) => cache.Remove($"profile:{user.Handle}");

    private async Task<Profile> BuildAsync(StoredUser user, CancellationToken ct)
    {
        var history = await store.GetHistoryAsync(user.Id, ct);
        var outings = history.Outings.Select(o => o.Id).ToHashSet();
        return new Profile(
            user.Handle,
            user.DisplayName,
            user.PhotoBaseUrl,
            Rank(history.Visits),
            [.. history.Outings.OrderBy(o => o.Excursion, StringComparer.Ordinal).ThenBy(o => o.Year).ThenBy(o => o.Date, StringComparer.Ordinal)],
            // Oldest first, then by name, because phones number the photos they take. Ones with no time go last.
            [.. history.Photos.OrderBy(p => p.Photo.Place, StringComparer.Ordinal)
                .ThenBy(p => p.Photo.TakenAt is null).ThenBy(p => p.Photo.TakenAt, StringComparer.Ordinal)
                .ThenBy(p => p.OriginalName, StringComparer.Ordinal).ThenBy(p => p.Photo.Id, StringComparer.Ordinal)
                .Select(p => p.Photo)
                // When an outing is deleted, its photos stay with the park.
                .Select(p => p.Outing is not null && !outings.Contains(p.Outing) ? p with { Outing = null } : p)]);
    }

    /// <summary>Numbers the parks in each country by position. Parks at the same position share a number.</summary>
    private List<Visit> Rank(IEnumerable<StoredVisit> visits) =>
    [
        .. from country in visits.GroupBy(v => places.Find(v.Place)?.Country)
           from tie in country.GroupBy(v => v.RankPosition).OrderBy(t => t.Key).Index()
           from v in tie.Item.OrderBy(v => v.Place, StringComparer.Ordinal)
           select new Visit(v.Place, tie.Index + 1, v.Years, v.Notes, v.CoverPhotoId),
    ];

    [GeneratedRegex("^[a-z0-9-]{1,40}\\z")]
    private static partial Regex HandlePattern();
}
