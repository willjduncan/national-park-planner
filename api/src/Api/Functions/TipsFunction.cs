using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>Tips and useful links on parks and excursions. Everyone can read them. For now, only the site's owner can change them.</summary>
public sealed class TipsFunction(ITipStore tips, PlaceDirectory places, IMemoryCache cache, SignedInRequests requests, ILogger<TipsFunction> log)
{
    private const string CacheKey = "tips";

    [Function("Tips")]
    public async Task<IActionResult> Get(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "tips")] HttpRequest req, CancellationToken ct)
    {
        // Someone who can edit needs what is stored now, or their edits would look like conflicts.
        var fresh = SignIn.From(req) is not null;
        try
        {
            if (fresh || !cache.TryGetValue(CacheKey, out IReadOnlyDictionary<string, IReadOnlyList<Tip>>? all))
            {
                all = await tips.GetAllAsync(ct);
                cache.Set(CacheKey, all, ProfileService.Ttl);
            }
            req.HttpContext.Response.Headers.CacheControl = fresh ? "no-store" : $"public, max-age={(int)ProfileService.Ttl.TotalSeconds}";
            // Without Content, which repeats the rest.
            return new JsonResult(
                all!.ToDictionary(t => t.Key, t => t.Value.Select(x => new { x.Id, x.Kind, x.Category, x.Heading, x.Text, x.Link })), ApiJson.Options);
        }
        catch (StoreUnavailableException ex)
        {
            log.LogError(ex, "Could not load the tips");
            return SignedInRequests.Error(503, "Tips are temporarily unavailable.");
        }
    }

    /// <param name="id">For a new tip, one the page makes up, so that sending it twice adds it once.</param>
    [Function("EditTip")]
    public Task<IActionResult> Edit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "put", Route = "tips/{slug}/{id:guid}")] HttpRequest req, string slug, Guid id, CancellationToken ct) =>
        requests.Handle(req, async user =>
        {
            if (!user.IsOwner) return SignedInRequests.Error(403, "Only the site's owner can change tips.");
            if (!IsKnown(slug)) return SignedInRequests.Error(404, "There's no such park or excursion.");
            if (await SignedInRequests.ReadAsync<TipEdit>(req, ct) is not { } body || body is { Before: null, After: null })
                return SignedInRequests.Error(400, "The request isn't valid.");
            var edit = new TipEdit(body.Before?.Tidy(), body.After?.Tidy());
            if (edit.After?.Problem() is { } problem) return SignedInRequests.Error(400, problem);

            var result = await tips.EditAsync(slug, id, edit, user.Id, ct);
            if (result.Status == EditStatus.Saved) cache.Remove(CacheKey);
            return result.Status == EditStatus.Saved
                ? new JsonResult(new { tip = result.Current }, ApiJson.Options)
                : new JsonResult(new { error = "This was changed somewhere else.", current = result.Current }, ApiJson.Options) { StatusCode = 409 };
        }, ct);

    /// <summary>A park's slug, or an excursion's, which is its park's plus "--" and a name.</summary>
    private bool IsKnown(string slug) =>
        slug.Length <= 200 && slug.All(c => char.IsAsciiLetterLower(c) || char.IsAsciiDigit(c) || c == '-') && places.Find(slug.Split("--")[0]) is not null;
}
