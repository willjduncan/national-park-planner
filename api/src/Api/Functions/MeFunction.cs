using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>The signed-in person's own records.</summary>
public sealed class MeFunction(
    IProfileStore store, ProfileService profiles, PlaceDirectory places, ExcursionDirectory excursions, SignedInRequests requests)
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
                { After: null } => null,
                { Before: null } => excursions.Contains(edit.After.Excursion) ? null : SignedInRequests.Error(400, "Choose what you did."),
                _ => edit.Before.Excursion == edit.After.Excursion ? null : SignedInRequests.Error(400, "To change what you did, log it again and delete this one."),
            },
            (user, edit) => store.EditOutingAsync(user.Id, id, edit, ct),
            profiles.Forget,
            ct);
}
