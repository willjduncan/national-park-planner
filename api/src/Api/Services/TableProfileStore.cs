using System.Text.Json;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>Reads and changes Azure Table Storage. The tables are described in docs/PLAN.md.</summary>
public sealed class TableProfileStore(TableStorage storage, PlaceDirectory places) : IProfileStore
{
    /// <summary>The gap between positions. The same as in scripts/lib/storage.ts.</summary>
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
                if (after.Year != edit.Before?.Year && !places.IsCountry(after.Place)) await AddVisitYear(client, userId, after.Place, after.Year!.Value, ct);
                return ApplyTo(old ?? new TableEntity(userId, id.ToString()), after, DateTimeOffset.UtcNow);
            },
            async client =>
            {
                if (edit.After is not { } after)
                {
                    if (!places.IsCountry(edit.Before!.Place)) return null;
                    var photos = await TableStorage.List(client, "Photos", userId, e => e.GetString("outingId"), ct);
                    return photos.Contains(id.ToString()) ? "It has photos. Move or delete those first." : null;
                }
                var same = await TableStorage.List(client, "Outings", userId, e => e, ct);
                return same.Any(e => e.RowKey != id.ToString() && When(ToOutingContent(e)) == When(after))
                    ? $"That's already logged for {after.Date ?? after.Year.ToString()}."
                    : null;
            }, ct);

    public Task<EditResult<CoverContent>> EditVisitCoverAsync(string userId, string place, Edit<CoverContent> edit, CancellationToken ct) =>
        EditCover("Visits", userId, place, edit, photo => photo.Place == place, ct);

    public Task<EditResult<CoverContent>> EditOutingCoverAsync(string userId, Guid id, Edit<CoverContent> edit, CancellationToken ct) =>
        EditCover("Outings", userId, id.ToString(), edit, photo => photo.Outing == id.ToString(), ct);

    public Task<EditResult<RankingContent>> EditRankingAsync(string userId, string country, Edit<RankingContent> edit, CancellationToken ct) => storage.Use(async client =>
    {
        // As in TableStorage.Edit, but for many rows.
        for (var attempt = 1; ; attempt++)
        {
            var rows = (await TableStorage.List(client, "Visits", userId, e => e, ct)).Where(e => places.IsIn(e.RowKey, country)).ToList();
            var current = ToRankingContent(rows);
            if (current == edit.After) return new EditResult<RankingContent>(EditStatus.Saved, current);
            if (current != edit.Before) return new EditResult<RankingContent>(EditStatus.Conflict, current);
            if (!edit.After!.HasSameParksAs(current)) return new EditResult<RankingContent>(EditStatus.Refused, current, "Rank every park you've been to, and no others.");

            if (await TableStorage.TryMergeAll(client.GetTableClient("Visits"), Moves(rows, edit.After), ct)) return new EditResult<RankingContent>(EditStatus.Saved, edit.After);
            if (attempt == 2) throw new StoreUnavailableException("The ranking keeps changing.");
        }
    }, ct);

    public static RankingContent ToRankingContent(IEnumerable<TableEntity> visits) =>
        new RankingContent([.. visits.Select(ToVisit).GroupBy(v => v.RankPosition).OrderBy(tie => tie.Key).Select(tie => tie.Select(v => v.Place).ToList())]).Tidy();

    /// <summary>
    /// Only the parks whose position changes, and only that column. They aren't marked as edited, which is about a visit's
    /// years and notes: scripts/storage-import.ts always takes the ranking from here.
    /// </summary>
    public static List<TableEntity> Moves(IEnumerable<TableEntity> visits, RankingContent ranking)
    {
        var positions = ranking.Places!.SelectMany((tie, i) => tie.Select(place => (place, position: (i + 1) * RankStep))).ToDictionary(x => x.place, x => x.position);
        return
        [
            .. visits.Where(e => ToVisit(e).RankPosition != positions[e.RowKey])
                .Select(e => new TableEntity(e.PartitionKey, e.RowKey) { ETag = e.ETag, ["rankPosition"] = positions[e.RowKey] }),
        ];
    }

    private Task<EditResult<CoverContent>> EditCover(
        string table, string userId, string row, Edit<CoverContent> edit, Func<Photo, bool> belongs, CancellationToken ct) =>
        storage.Edit(table, userId, row, edit, ToCoverContent,
            // There is always a row: without one, what they saw wouldn't match.
            (_, old, after) => Task.FromResult(ApplyTo(old!, after, DateTimeOffset.UtcNow)),
            async client =>
            {
                if (edit.After?.Photo is not { } id) return null;
                var photo = await TableStorage.Get(client, "Photos", userId, id, ct);
                return photo is not null && belongs(ToPhoto(photo).Photo) ? null : "That photo isn't from there.";
            }, ct);

    public Task<Photo?> FindPhotoAsync(string userId, Guid id, CancellationToken ct) => storage.Use(async client =>
        await TableStorage.Get(client, "Photos", userId, id.ToString(), ct) is { } row ? ToPhoto(row).Photo : null, ct);

    public Task<string?> PhotoProblemAsync(string userId, PhotoContent content, CancellationToken ct) =>
        storage.Use(client => PhotoProblem(client, userId, content, ct), ct);

    private async Task<string?> PhotoProblem(TableServiceClient client, string userId, PhotoContent content, CancellationToken ct)
    {
        if (places.IsCountry(content.Place!))
        {
            if (content.Outing is null) return "Choose an outing.";
        }
        else if (await TableStorage.Get(client, "Visits", userId, content.Place!, ct) is null) return "Add a visit to that park first.";
        if (content.Outing is not null && await TableStorage.Get(client, "Outings", userId, content.Outing, ct) is null) return "That outing is gone.";
        return null;
    }

    public Task<Photo> AddPhotoAsync(string userId, StoredPhoto photo, CancellationToken ct) => storage.Use(async client =>
    {
        if (await TableStorage.TryReplace(client.GetTableClient("Photos"), null, ToRow(userId, photo, DateTimeOffset.UtcNow), ct)) return photo.Photo;
        return await TableStorage.Get(client, "Photos", userId, photo.Photo.Id, ct) is { } first
            ? ToPhoto(first).Photo
            : throw new StoreUnavailableException("The photo keeps changing.");
    }, ct);

    public Task<EditResult<PhotoContent>> EditPhotoAsync(string userId, Guid id, Edit<PhotoContent> edit, CancellationToken ct) => storage.Use(async client =>
    {
        var outings = (await TableStorage.List(client, "Outings", userId, e => e.RowKey, ct)).ToHashSet();
        var result = await storage.Edit("Photos", userId, id.ToString(), edit, e => ToPhotoContent(e, outings),
            (_, old, after) => Task.FromResult(ApplyTo(old!, after)),
            async client => edit.After is { } after ? await PhotoProblem(client, userId, after, ct) : null, ct);
        // Afterwards, and even if the photo was already there, so that trying again finishes a job that stopped halfway.
        if (result.Status == EditStatus.Saved)
        {
            await Task.WhenAll(
                ClearCovers(client, "Visits", userId, id, keep: edit.After?.Place, ct),
                ClearCovers(client, "Outings", userId, id, keep: edit.After?.Outing, ct));
        }
        return result;
    }, ct);

    /// <param name="keep">The row the photo still belongs to, if any.</param>
    private static async Task ClearCovers(TableServiceClient client, string table, string userId, Guid photo, string? keep, CancellationToken ct)
    {
        foreach (var row in await TableStorage.List(client, table, userId, e => e, ct))
        {
            if (row.RowKey == keep || row.GetString("coverPhotoId") != photo.ToString()) continue;
            if (!await TableStorage.TryReplace(client.GetTableClient(table), row, ApplyTo(row, new CoverContent(null), DateTimeOffset.UtcNow), ct))
                throw new StoreUnavailableException("The cover keeps changing.");
        }
    }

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
        TableStorage.Set(e, "years", JsonSerializer.Serialize(visit.Years));
        TableStorage.Set(e, "notes", visit.Notes);
        return MarkEdited(e, now);
    }

    /// <summary>Leaves what the app doesn't edit, such as the cover photo.</summary>
    public static TableEntity ApplyTo(TableEntity e, OutingContent outing, DateTimeOffset now)
    {
        TableStorage.Set(e, "excursionId", outing.Excursion);
        TableStorage.Set(e, "year", outing.Year);
        TableStorage.Set(e, "date", outing.Date);
        TableStorage.Set(e, "isPartial", outing.Partial);
        TableStorage.Set(e, "miles", outing.Miles);
        TableStorage.Set(e, "gainFt", outing.GainFt);
        TableStorage.Set(e, "rating", outing.Rating);
        TableStorage.Set(e, "notes", outing.Notes);
        TableStorage.Set(e, "companyName", outing.Company?.Name);
        TableStorage.Set(e, "companyUrl", outing.Company?.Url);
        return MarkEdited(e, now);
    }

    public static CoverContent ToCoverContent(TableEntity e) => new CoverContent(e.GetString("coverPhotoId")).Tidy();

    /// <summary>For a visit or an outing.</summary>
    public static TableEntity ApplyTo(TableEntity e, CoverContent cover, DateTimeOffset now)
    {
        TableStorage.Set(e, "coverPhotoId", cover.Photo);
        return MarkEdited(e, now);
    }

    /// <param name="outings">The ones that exist. When an outing is deleted, its photos stay with the park, as in <see cref="ProfileService"/>.</param>
    public static PhotoContent ToPhotoContent(TableEntity e, IReadOnlySet<string> outings) =>
        new PhotoContent(e.GetString("placeId"), e.GetString("outingId") is { } outing && outings.Contains(outing) ? outing : null).Tidy();

    public static TableEntity ApplyTo(TableEntity e, PhotoContent photo)
    {
        TableStorage.Set(e, "placeId", photo.Place);
        TableStorage.Set(e, "outingId", photo.Outing);
        return e;
    }

    public static TableEntity ToRow(string userId, StoredPhoto photo, DateTimeOffset now)
    {
        var p = photo.Photo;
        var row = ApplyTo(new TableEntity(userId, p.Id), new PhotoContent(p.Place, p.Outing));
        TableStorage.Set(row, "takenAt", p.TakenAt);
        TableStorage.Set(row, "caption", p.Caption);
        TableStorage.Set(row, "width", p.Width);
        TableStorage.Set(row, "height", p.Height);
        TableStorage.Set(row, "originalName", photo.OriginalName);
        TableStorage.Set(row, "createdAt", now.ToString("O"));
        return row;
    }

    /// <summary>So scripts/storage-import.ts won't write over it.</summary>
    private static TableEntity MarkEdited(TableEntity e, DateTimeOffset now)
    {
        e["editedAt"] = now.ToString("O");
        return e;
    }

    public static StoredVisit ToVisit(TableEntity e) => new(
        e.RowKey,
        TableStorage.Number(e, "rankPosition") ?? double.MaxValue,
        JsonSerializer.Deserialize<int[]>(e.GetString("years") ?? "[]")!,
        e.GetString("notes"),
        e.GetString("coverPhotoId"));

    public static Outing ToOuting(TableEntity e) => new(
        e.RowKey,
        e.GetString("excursionId"),
        (int)TableStorage.Number(e, "year")!,
        e.GetString("date"),
        e.GetBoolean("isPartial") ?? false,
        TableStorage.Number(e, "miles"),
        TableStorage.Number(e, "gainFt"),
        (int?)TableStorage.Number(e, "rating"),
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
            (int)TableStorage.Number(e, "width")!,
            (int)TableStorage.Number(e, "height")!),
        e.GetString("originalName"));
}
