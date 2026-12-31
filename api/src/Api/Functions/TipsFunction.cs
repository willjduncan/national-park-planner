using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>Tips and useful links on countries, parks and excursions. Everyone can read them. For now, only the site's owner can change them.</summary>
public sealed class TipsFunction(ITipStore tips, PlaceDirectory places, SharedReads reads, SignedInRequests requests)
{
    private const string Name = "Tips";

    [Function("Tips")]
    public Task<IActionResult> Get(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "tips")] HttpRequest req, CancellationToken ct) =>
        reads.Get(
            req,
            Name,
            // Without Content, which repeats the rest.
            async token => (await tips.GetAllAsync(token)).ToDictionary(t => t.Key, t => t.Value.Select(x => new { x.Id, x.Kind, x.Category, x.Heading, x.Text, x.Link, x.ShowOn })),
            ct);

    /// <param name="id">For a new tip, one the page makes up, so that sending it twice adds it once.</param>
    [Function("EditTip")]
    public Task<IActionResult> Edit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "tips/{slug}/{id:guid}")] HttpRequest req, string slug, Guid id, CancellationToken ct) =>
        requests.HandleEdit<TipContent>(
            req,
            (user, _) =>
                !user.IsOwner ? SignedInRequests.Error(403, "Only the site's owner can change tips.")
                : !IsKnown(slug) ? SignedInRequests.Error(404, "There's no such country, park or excursion.")
                : null,
            (user, edit) => tips.EditAsync(slug, id, edit, user.Id, ct),
            _ => reads.Forget(Name),
            ct);

    /// <summary>A country's code, a park's slug, or an excursion's, which is its park's plus "--" and a name.</summary>
    private bool IsKnown(string slug) =>
        Text.IsSlug(slug) && (places.IsCountry(slug) || places.Find(slug.Split("--")[0]) is not null);
}
