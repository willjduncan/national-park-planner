using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace ParkPlanner.Api.Services;

/// <summary>
/// What every request from a signed-in person has in common. Who they are always comes from the sign-in,
/// never from the request. Changes use PUT with JSON, which browsers don't let another site send here.
/// </summary>
public sealed class SignedInRequests(IProfileStore store, ILogger<SignedInRequests> log)
{
    private const long MaxBodyBytes = 128 * 1024;

    public async Task<IActionResult> Handle(HttpRequest req, Func<StoredUser, Task<IActionResult>> action, CancellationToken ct)
    {
        req.HttpContext.Response.Headers.CacheControl = "no-store";
        if (SignIn.From(req) is not { } signIn) return Error(401, "Sign in first.");
        try
        {
            if (await store.FindUserAsync(signIn, ct) is { } user) return await action(user);
            // The id is only useful to whoever links the account. It isn't a secret.
            return new ObjectResult(new { error = "This sign-in isn't linked to a profile.", signIn.Provider, signIn.Id }) { StatusCode = 403 };
        }
        catch (StoreUnavailableException ex)
        {
            log.LogError(ex, "Could not reach storage for a signed-in request");
            return Error(503, "Your records are temporarily unavailable.");
        }
    }

    /// <returns>Null when the body isn't JSON of the right shape, or is far too big.</returns>
    public static async Task<T?> ReadAsync<T>(HttpRequest req, CancellationToken ct) where T : class
    {
        if (!req.HasJsonContentType() || req.ContentLength > MaxBodyBytes) return null;
        try
        {
            return await req.ReadFromJsonAsync<T>(ApiJson.Options, ct);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static ObjectResult Error(int status, string message) => new(new { error = message }) { StatusCode = status };
}
