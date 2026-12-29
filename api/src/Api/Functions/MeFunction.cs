using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>The signed-in person's own records.</summary>
public sealed class MeFunction(IProfileStore store, ProfileService profiles, SignedInRequests requests)
{
    public const int MaxNotesLength = 10_000;

    [Function("Me")]
    public Task<IActionResult> Get(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "me")] HttpRequest req, CancellationToken ct) =>
        requests.Handle(req, async user => new JsonResult(await profiles.GetOwnAsync(user, ct), ApiJson.Options), ct);

    [Function("EditVisit")]
    public Task<IActionResult> EditVisit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/visits/{place}")] HttpRequest req, string place, CancellationToken ct) =>
        Edit(req, hasRating: false, (user, before, after) => store.EditVisitAsync(user.Id, place, before, after, ct), ct);

    [Function("EditOuting")]
    public Task<IActionResult> EditOuting(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/outings/{id}")] HttpRequest req, string id, CancellationToken ct) =>
        Edit(req, hasRating: true, (user, before, after) => store.EditOutingAsync(user.Id, id, before, after, ct), ct);

    private Task<IActionResult> Edit(
        HttpRequest req, bool hasRating, Func<StoredUser, Editable, Editable, Task<EditResult>> save, CancellationToken ct) =>
        requests.Handle(req, async user =>
        {
            if (await SignedInRequests.ReadAsync<EditRequest>(req, ct) is not { Before: { } before } edit) return SignedInRequests.Error(400, "The request isn't valid.");
            var after = new Editable(edit.Notes, edit.Rating).Tidy();
            if (after.Notes?.Length > MaxNotesLength) return SignedInRequests.Error(400, $"Notes can be up to {MaxNotesLength:N0} characters.");
            if (after.Rating is < 1 or > 5) return SignedInRequests.Error(400, "A rating is 1 to 5.");
            if (!hasRating && after.Rating is not null) return SignedInRequests.Error(400, "Parks are ranked, not rated.");

            var result = await save(user, before.Tidy(), after);
            if (result.Status == EditStatus.Saved) profiles.Forget(user);
            return result.Status switch
            {
                EditStatus.Saved => new JsonResult(result.Current, ApiJson.Options),
                EditStatus.Conflict => new JsonResult(new { error = "This was changed somewhere else.", current = result.Current }, ApiJson.Options) { StatusCode = 409 },
                _ => SignedInRequests.Error(404, "That isn't in your history."),
            };
        }, ct);
}
