using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>The signed-in person's own records.</summary>
public sealed class MeFunction(
    IProfileStore store, ProfileService profiles, PlaceDirectory places, IExcursionStore excursions, SignedInRequests requests)
{
    [Function("Me")]
    public Task<IActionResult> Get(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "me")] HttpRequest req, CancellationToken ct) =>
        requests.Handle(req, async user => new JsonResult(await profiles.GetOwnAsync(user, ct), ApiJson.Options), ct);

    [Function("EditVisit")]
    public Task<IActionResult> EditVisit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/visits/{place}")] HttpRequest req, string place, CancellationToken ct) =>
        requests.HandleEdit<VisitContent>(
            req,
            (_, _) => places.Find(place) is null ? SignedInRequests.Error(404, "There's no such park.") : null,
            (user, edit) => store.EditVisitAsync(user.Id, place, edit, ct),
            profiles.Forget,
            ct);

    /// <param name="id">For a new outing, one the page makes up, so that sending it twice logs it once.</param>
    [Function("EditOuting")]
    public Task<IActionResult> EditOuting(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "me/outings/{id:guid}")] HttpRequest req, Guid id, CancellationToken ct) =>
        requests.HandleEdit<OutingContent>(
            req,
            (_, edit) => edit switch
            {
                { After: null } or { Before: null } => null,
                _ => edit.Before.Excursion == edit.After.Excursion ? null : SignedInRequests.Error(400, "To change what you did, log it again and delete this one."),
            },
            async (user, edit) => edit is { Before: null, After.Excursion: var slug } && !(ExcursionContent.IsSlug(slug) && await excursions.ExistsAsync(slug!, ct))
                ? new EditResult<OutingContent>(EditStatus.Refused, null, "Choose what you did.")
                : await store.EditOutingAsync(user.Id, id, edit, ct),
            profiles.Forget,
            ct);
}
