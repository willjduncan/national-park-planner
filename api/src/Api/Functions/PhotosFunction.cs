using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>Adds, moves and removes the signed-in person's photos, and chooses covers.</summary>
public sealed class PhotosFunction(IProfileStore store, IPhotoFiles files, ProfileService profiles, SignedInRequests requests)
{
    /// <summary>The browser shrinks photos first (web/src/lib/photos.ts), to well under 2 MB.</summary>
    public const int MaxFileBytes = 10 * 1024 * 1024;

    private const int MaxNameLength = 200;

    /// <summary>The body is the image. The query says where it belongs: place, outing, takenAt and name.</summary>
    /// <param name="id">One the page makes up, so that sending it twice adds it once.</param>
    [Function("UploadPhoto")]
    public Task<IActionResult> Upload(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/photos/{id:guid}/file")] HttpRequest req, Guid id, CancellationToken ct) =>
        requests.Handle(req, async user =>
        {
            // The reply to an earlier try may have been lost.
            if (await store.FindPhotoAsync(user.Id, id, ct) is { } existing) return Saved(existing);

            var content = new PhotoContent(req.Query["place"], req.Query["outing"]).Tidy();
            var takenAt = Text.Clean(req.Query["takenAt"]);
            var name = Text.Clean(req.Query["name"]);
            var problem = content.Problem()
                ?? (takenAt is null || Text.IsLocalTime(takenAt) ? null : "Check when it was taken.")
                ?? await store.PhotoProblemAsync(user.Id, content, ct);
            if (problem is not null) return SignedInRequests.Error(400, problem);

            if (await ReadFileAsync(req, ct) is not { } file) return SignedInRequests.Error(413, "That photo is too big.");
            if (PhotoResizer.Resize(file) is not { } resized) return SignedInRequests.Error(400, "That isn't a photo this site can read.");

            await files.SaveAsync(user.Id, id, resized.Files, ct);
            var photo = new Photo(id.ToString(), content.Place, content.Outing, takenAt, null, resized.Width, resized.Height);
            var added = await store.AddPhotoAsync(user.Id, new StoredPhoto(photo, name?[..Math.Min(name.Length, MaxNameLength)]), ct);
            profiles.Forget(user);
            return Saved(added);
        }, ct);

    [Function("EditPhoto")]
    public Task<IActionResult> Edit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/photos/{id:guid}")] HttpRequest req, Guid id, CancellationToken ct) =>
        requests.HandleEdit<PhotoContent>(
            req,
            (_, edit) => edit.Before is null ? SignedInRequests.Error(400, "Upload the photo first.") : null,
            async (user, edit) =>
            {
                var result = await store.EditPhotoAsync(user.Id, id, edit, ct);
                // Last, so no photo is ever missing its files. Trying again deletes any that are left.
                if (result.Status == EditStatus.Saved && edit.After is null) await files.DeleteAsync(user.Id, id, ct);
                return result;
            },
            profiles.Forget,
            ct);

    [Function("EditVisitCover")]
    public Task<IActionResult> EditVisitCover(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/visits/{place}/cover")] HttpRequest req, string place, CancellationToken ct) =>
        EditCover(req, (user, edit) => Text.IsSlug(place)
            ? store.EditVisitCoverAsync(user.Id, place, edit, ct)
            : Task.FromResult(new EditResult<CoverContent>(EditStatus.Refused, null, "There's no such park.")), ct);

    [Function("EditOutingCover")]
    public Task<IActionResult> EditOutingCover(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/outings/{id:guid}/cover")] HttpRequest req, Guid id, CancellationToken ct) =>
        EditCover(req, (user, edit) => store.EditOutingCoverAsync(user.Id, id, edit, ct), ct);

    private Task<IActionResult> EditCover(
        HttpRequest req, Func<StoredUser, Edit<CoverContent>, Task<EditResult<CoverContent>>> save, CancellationToken ct) =>
        requests.HandleEdit(
            req,
            // To a store, no after means deleting the whole row.
            (_, edit) => edit is { Before: not null, After: not null } ? null : SignedInRequests.Error(400, "The request isn't valid."),
            save,
            profiles.Forget,
            ct);

    private static JsonResult Saved(Photo photo) => new(new { current = photo }, ApiJson.Options);

    /// <returns>Null when it's too big. The length isn't always known beforehand.</returns>
    private static async Task<byte[]?> ReadFileAsync(HttpRequest req, CancellationToken ct)
    {
        if (req.ContentLength > MaxFileBytes) return null;
        using var file = new MemoryStream();
        var buffer = new byte[81920];
        while (await req.Body.ReadAsync(buffer, ct) is > 0 and var read)
        {
            if (file.Length + read > MaxFileBytes) return null;
            file.Write(buffer, 0, read);
        }
        return file.ToArray();
    }
}
