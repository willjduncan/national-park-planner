using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using ParkPlanner.Api.Models;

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

    /// <summary>Adds, changes or removes one record. Answers with the record as it is now.</summary>
    /// <param name="refuse">Why this person can't make this edit, or null.</param>
    public Task<IActionResult> HandleEdit<T>(
        HttpRequest req, Func<StoredUser, Edit<T>, IActionResult?> refuse, Func<StoredUser, Edit<T>, Task<EditResult<T>>> save, Action<StoredUser> saved,
        CancellationToken ct) where T : class, IContent<T> =>
        Handle(req, async user =>
        {
            if (await ReadAsync<Edit<T>>(req, ct) is not { } body || body is { Before: null, After: null }) return Error(400, "The request isn't valid.");
            var edit = new Edit<T>(body.Before?.Tidy(), body.After?.Tidy());
            if (refuse(user, edit) is { } refusal) return refusal;
            if (edit.After?.Problem() is { } problem) return Error(400, problem);

            var result = await save(user, edit);
            if (result.Status == EditStatus.Saved) saved(user);
            return result.Status switch
            {
                EditStatus.Saved => new JsonResult(new { current = result.Current }, ApiJson.Options),
                EditStatus.Conflict => new JsonResult(new { error = "This was changed somewhere else.", current = result.Current }, ApiJson.Options) { StatusCode = 409 },
                _ => Error(400, result.Problem!),
            };
        }, ct);

    /// <summary>A `refuse` for what can only be changed, such as a cover. To a store, no after means deleting the whole row.</summary>
    public static IActionResult? ChangesOnly<T>(StoredUser user, Edit<T> edit) where T : class =>
        edit is { Before: not null, After: not null } ? null : Error(400, "The request isn't valid.");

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
