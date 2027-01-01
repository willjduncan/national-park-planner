using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>The hikes, tours and other things there are to do. Everyone can read them. For now, only the site's owner can change them.</summary>
public sealed class ExcursionsFunction(IExcursionStore excursions, PlaceDirectory places, SharedReads reads, SignedInRequests requests)
{
    private const string Name = "Excursions";

    [Function("Excursions")]
    public Task<IActionResult> Get(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "excursions")] HttpRequest req, CancellationToken ct) =>
        reads.Get(req, Name, excursions.GetAllAsync, ct);

    /// <param name="slug">The slug of its park, or the code of its country, then "--" and a name. It never changes, because outings, tips and links point to it.</param>
    [Function("EditExcursion")]
    public Task<IActionResult> Edit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "excursions/{slug}")] HttpRequest req, string slug, CancellationToken ct) =>
        requests.HandleEdit<ExcursionContent>(
            req,
            (user, _) =>
                !user.IsOwner ? SignedInRequests.Error(403, "Only the site's owner can change what's listed.")
                : !(ExcursionContent.IsSlug(slug) && places.Covers(slug)) ? SignedInRequests.Error(404, "There's no such park.")
                : null,
            async (user, edit) => edit.After is { Regions: null } && places.IsCountry(slug.Split("--")[0])
                ? new EditResult<ExcursionContent>(EditStatus.Refused, null, "Choose the state or region it's in.")
                : await excursions.EditAsync(slug, edit, user.Id, ct),
            _ => reads.Forget(Name),
            ct);
}
