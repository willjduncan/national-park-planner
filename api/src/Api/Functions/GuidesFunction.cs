using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>Guides to parks and excursions. Everyone can read them. They're shared, so only the site's owner can change them.</summary>
public sealed class GuidesFunction(IGuideStore guides, PlaceDirectory places, IMemoryCache cache, SignedInRequests requests, ILogger<GuidesFunction> log)
{
    private const string CacheKey = "guides";

    [Function("Guides")]
    public async Task<IActionResult> Get(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "guides")] HttpRequest req, CancellationToken ct)
    {
        // Someone who can edit needs what is stored now, or their edits would look like conflicts.
        var fresh = SignIn.From(req) is not null;
        try
        {
            if (fresh || !cache.TryGetValue(CacheKey, out IReadOnlyDictionary<string, IReadOnlyList<GuideSection>>? all))
            {
                all = await guides.GetAllAsync(ct);
                cache.Set(CacheKey, all, ProfileService.Ttl);
            }
            req.HttpContext.Response.Headers.CacheControl = fresh ? "no-store" : $"public, max-age={(int)ProfileService.Ttl.TotalSeconds}";
            return new JsonResult(all, ApiJson.Options);
        }
        catch (StoreUnavailableException ex)
        {
            log.LogError(ex, "Could not load the guides");
            return SignedInRequests.Error(503, "Guides are temporarily unavailable.");
        }
    }

    [Function("EditGuide")]
    public Task<IActionResult> Edit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "guides/{slug}")] HttpRequest req, string slug, CancellationToken ct) =>
        requests.Handle(req, async user =>
        {
            if (!user.IsOwner) return SignedInRequests.Error(403, "Only the site's owner can change guides.");
            if (!IsKnown(slug)) return SignedInRequests.Error(404, "There's no such park or excursion.");
            if (await SignedInRequests.ReadAsync<GuideEdit>(req, ct) is not { } body || body is { Before: null, After: null })
                return SignedInRequests.Error(400, "The request isn't valid.");
            var edit = new GuideEdit(body.Before?.Tidy(), body.After?.Tidy());
            if (edit.Before is { Type: null }) return SignedInRequests.Error(400, "The request isn't valid.");
            if (edit.After?.Problem() is { } problem) return SignedInRequests.Error(400, problem);

            var result = await guides.EditAsync(slug, edit, user.Id, ct);
            if (result.Status == EditStatus.Saved) cache.Remove(CacheKey);
            return result.Status switch
            {
                EditStatus.Saved => new JsonResult(result.Sections, ApiJson.Options),
                EditStatus.TooLong => SignedInRequests.Error(400, "This guide is full. Shorten something first."),
                _ => new JsonResult(new { error = "This was changed somewhere else.", current = result.Current }, ApiJson.Options) { StatusCode = 409 },
            };
        }, ct);

    /// <summary>A park's slug, or an excursion's, which is its park's plus "--" and a name.</summary>
    private bool IsKnown(string slug) =>
        slug.Length <= 200 && slug.All(c => char.IsAsciiLetterLower(c) || char.IsAsciiDigit(c) || c == '-') && places.Find(slug.Split("--")[0]) is not null;
}
