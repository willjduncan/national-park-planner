using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Logging;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

/// <summary>
/// The signed-in person's own records. Whose records they are always comes from the sign-in, never from the request.
/// Changes use PUT with JSON, which browsers don't let another site send here.
/// </summary>
public sealed class MeFunction(IProfileStore store, ProfileService profiles, ILogger<MeFunction> log)
{
    public const int MaxNotesLength = 10_000;
    private const long MaxBodyBytes = 128 * 1024;

    [Function("Me")]
    public Task<IActionResult> Get(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "me")] HttpRequest req, CancellationToken ct) =>
        SignedIn(req, async user => new JsonResult(await profiles.GetOwnAsync(user, ct), ApiJson.Options), ct);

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
        SignedIn(req, async user =>
        {
            if (await ReadAsync(req, ct) is not { Before: { } before } edit) return Error(400, "The request isn't valid.");
            var after = new Editable(edit.Notes, edit.Rating).Tidy();
            if (after.Notes?.Length > MaxNotesLength) return Error(400, $"Notes can be up to {MaxNotesLength:N0} characters.");
            if (after.Rating is < 1 or > 5) return Error(400, "A rating is 1 to 5.");
            if (!hasRating && after.Rating is not null) return Error(400, "Parks are ranked, not rated.");

            var result = await save(user, before.Tidy(), after);
            if (result.Status == EditStatus.Saved) profiles.Forget(user);
            return result.Status switch
            {
                EditStatus.Saved => new JsonResult(result.Current, ApiJson.Options),
                EditStatus.Conflict => new JsonResult(new { error = "This was changed somewhere else.", current = result.Current }, ApiJson.Options) { StatusCode = 409 },
                _ => Error(404, "That isn't in your history."),
            };
        }, ct);

    private async Task<IActionResult> SignedIn(HttpRequest req, Func<StoredUser, Task<IActionResult>> action, CancellationToken ct)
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
    private static async Task<EditRequest?> ReadAsync(HttpRequest req, CancellationToken ct)
    {
        if (!req.HasJsonContentType() || req.ContentLength > MaxBodyBytes) return null;
        try
        {
            return await req.ReadFromJsonAsync<EditRequest>(ApiJson.Options, ct);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static ObjectResult Error(int status, string message) => new(new { error = message }) { StatusCode = status };
}
