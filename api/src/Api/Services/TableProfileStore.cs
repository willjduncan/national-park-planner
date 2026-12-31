using System.Text.Json;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>Reads and changes Azure Table Storage. The tables are described in docs/PLAN.md.</summary>
public sealed class TableProfileStore(TableStorage storage, PlaceDirectory places) : IProfileStore
{
    /// <summary>A gap between positions, so a park can move between two others by changing one row.</summary>
    private const double RankStep = 1000;

    public Task<StoredUser?> FindUserAsync(string handle, CancellationToken ct) => storage.Use(async client =>
    {
        var owner = await TableStorage.Get(client, "Handles", handle, "handle", ct);
        return owner?.GetString("userId") is { } userId ? await GetUser(client, userId, ct) : null;
    }, ct);

    public Task<StoredUser?> FindUserAsync(SignIn signIn, CancellationToken ct) => storage.Use(async client =>
    {
        var identity = await TableStorage.Get(client, "Identities", signIn.Provider, signIn.Id, ct);
        return identity?.GetString("userId") is { } userId ? await GetUser(client, userId, ct) : null;
    }, ct);

    private static async Task<StoredUser?> GetUser(TableServiceClient client, string userId, CancellationToken ct)
    {
        var userTask = TableStorage.Get(client, "Users", userId, "profile", ct);
        var settingsTask = TableStorage.Get(client, "UserSettings", userId, "settings", ct);
        await Task.WhenAll(userTask, settingsTask);
        if (userTask.Result is not { } user) return null;

        return new StoredUser(
            userId,
            user.GetString("handle"),
            user.GetString("displayName"),
            // Without a clear answer, keep it private.
            settingsTask.Result?.GetBoolean("isPrivate") ?? true,
            $"https://{client.AccountName}.blob.core.windows.net/photos/{userId}/",
            user.GetString("role") == "owner");
    }

    public Task<StoredHistory> GetHistoryAsync(string userId, CancellationToken ct) => storage.Use(async client =>
    {
        var visits = TableStorage.List(client, "Visits", userId, ToVisit, ct);
        var outings = TableStorage.List(client, "Outings", userId, ToOuting, ct);
        var photos = TableStorage.List(client, "Photos", userId, ToPhoto, ct);
        await Task.WhenAll(visits, outings, photos);
        return new StoredHistory(visits.Result, outings.Result, photos.Result);
    }, ct);

    public Task<EditResult<VisitContent>> EditVisitAsync(string userId, string place, Edit<VisitContent> edit, CancellationToken ct) =>
        storage.Edit("Visits", userId, place, edit, ToVisitContent,
            async (client, old, after) => ApplyTo(old ?? await NewVisit(client, userId, place, ct), after, DateTimeOffset.UtcNow),
            async client =>
            {
                var outings = (await TableStorage.List(client, "Outings", userId, ToOutingContent, ct)).Where(o => o.Place == place).ToList();
                if (edit.After is { } after)
                {
                    // Only years being removed: an old gap shouldn't get in the way of editing notes.
                    var removed = (edit.Before?.Years ?? []).Except(after.Years!).Intersect(outings.Select(o => o.Year!.Value)).ToList();
                    return removed.Count > 0 ? $"You've logged outings there in {string.Join(", ", removed)}. Delete those first." : null;
                }
                if (outings.Count > 0) return "You've logged outings there. Delete those first.";
                var photos = await TableStorage.List(client, "Photos", userId, e => e.GetString("placeId"), ct);
                return photos.Contains(place) ? "You have photos from there, so the visit has to stay." : null;
            }, ct);

    public Task<EditResult<OutingContent>> EditOutingAsync(string userId, Guid id, Edit<OutingContent> edit, CancellationToken ct) =>
        storage.Edit("Outings", userId, id.ToString(), edit, ToOutingContent,
            async (client, old, after) =>
            {
                // First, so there is never an outing in a park they haven't been to.
                if (after.Year != edit.Before?.Year) await AddVisitYear(client, userId, after.Place, after.Year!.Value, ct);
                return ApplyTo(old ?? new TableEntity(userId, id.ToString()), after, DateTimeOffset.UtcNow);
            },
            async client =>
            {
                if (edit.After is not { } after) return null;
                var same = await TableStorage.List(client, "Outings", userId, e => e, ct);
                return same.Any(e => e.RowKey != id.ToString() && When(ToOutingContent(e)) == When(after))
                    ? $"That's already logged for {after.Date ?? after.Year.ToString()}."
                    : null;
            }, ct);

    /// <summary>What tells two outings on the same excursion apart.</summary>
    private static (string?, string?) When(OutingContent o) => (o.Excursion, o.Date ?? o.Year.ToString());

    private async Task AddVisitYear(TableServiceClient client, string userId, string place, int year, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            var old = await TableStorage.Get(client, "Visits", userId, place, ct);
            var visit = old is null ? new VisitContent([], null) : ToVisitContent(old);
            if (visit.Years!.Contains(year)) return;
            var next = ApplyTo(old ?? await NewVisit(client, userId, place, ct), (visit with { Years = [.. visit.Years!, year] }).Tidy(), DateTimeOffset.UtcNow);
            if (await TableStorage.TryReplace(client.GetTableClient("Visits"), old, next, ct)) return;
        }
        throw new StoreUnavailableException("The visit keeps changing.");
    }

    /// <summary>Ranked last in its country.</summary>
    private async Task<TableEntity> NewVisit(TableServiceClient client, string userId, string place, CancellationToken ct)
    {
        var visits = await TableStorage.List(client, "Visits", userId, ToVisit, ct);
        return new TableEntity(userId, place) { ["rankPosition"] = LastPosition(visits, place) };
    }

    public double LastPosition(IEnumerable<StoredVisit> visits, string place) =>
        visits.Where(v => places.Find(v.Place)?.Country == places.Find(place)?.Country && v.RankPosition < double.MaxValue)
            .Select(v => v.RankPosition).DefaultIfEmpty(0).Max() + RankStep;

    public static VisitContent ToVisitContent(TableEntity e) => new VisitContent(ToVisit(e).Years, e.GetString("notes")).Tidy();

    public static OutingContent ToOutingContent(TableEntity e) => Content(ToOuting(e)).Tidy();

    private static OutingContent Content(Outing o) => new(o.Excursion, o.Year, o.Date, o.Partial, o.Miles, o.GainFt, o.Rating, o.Notes, o.Company);

    public static TableEntity ApplyTo(TableEntity e, VisitContent visit, DateTimeOffset now)
    {
        Set(e, "years", JsonSerializer.Serialize(visit.Years));
        Set(e, "notes", visit.Notes);
        return MarkEdited(e, now);
    }

    /// <summary>Leaves what the app doesn't edit, such as the cover photo.</summary>
    public static TableEntity ApplyTo(TableEntity e, OutingContent outing, DateTimeOffset now)
    {
        Set(e, "excursionId", outing.Excursion);
        Set(e, "year", outing.Year);
        Set(e, "date", outing.Date);
        Set(e, "isPartial", outing.Partial);
        Set(e, "miles", outing.Miles);
        Set(e, "gainFt", outing.GainFt);
        Set(e, "rating", outing.Rating);
        Set(e, "notes", outing.Notes);
        Set(e, "companyName", outing.Company?.Name);
        Set(e, "companyUrl", outing.Company?.Url);
        return MarkEdited(e, now);
    }

    /// <summary>So scripts/storage-import.ts won't write over it.</summary>
    private static TableEntity MarkEdited(TableEntity e, DateTimeOffset now)
    {
        e["editedAt"] = now.ToString("O");
        return e;
    }

    private static void Set(TableEntity e, string column, object? value)
    {
        if (value is null) e.Remove(column);
        else e[column] = value;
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
}
