using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace ParkPlanner.Api.Services;

/// <summary>Answers with something that is the same for everyone, such as the tips, from a short cache.</summary>
public sealed class SharedReads(IMemoryCache cache, ILogger<SharedReads> log)
{
    /// <param name="name">What it is, such as "Tips". Also its key in the cache.</param>
    public async Task<IActionResult> Get<T>(HttpRequest req, string name, Func<CancellationToken, Task<T>> load, CancellationToken ct) where T : class
    {
        // Someone who can edit needs what is stored now, or their edits would look like conflicts.
        var fresh = SignIn.From(req) is not null;
        try
        {
            if (fresh || !cache.TryGetValue(name, out T? value))
            {
                value = await load(ct);
                cache.Set(name, value, ProfileService.Ttl);
            }
            req.HttpContext.Response.Headers.CacheControl = fresh ? "no-store" : $"public, max-age={(int)ProfileService.Ttl.TotalSeconds}";
            return new JsonResult(value, ApiJson.Options);
        }
        catch (StoreUnavailableException ex)
        {
            log.LogError(ex, "Could not load {Name}", name);
            return SignedInRequests.Error(503, $"{name} are temporarily unavailable.");
        }
    }

    /// <summary>After an edit, so the next reader sees it.</summary>
    public void Forget(string name) => cache.Remove(name);
}
