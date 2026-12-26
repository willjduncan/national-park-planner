using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Logging;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

public sealed class UserFunction(ProfileService profiles, ILogger<UserFunction> log)
{
    /// <summary>Leaves out empty fields, which the site reads as "not set".</summary>
    private static readonly JsonSerializerOptions Json =
        new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    [Function("User")]
    public async Task<IActionResult> Run(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "users/{handle}")] HttpRequest req,
        string handle,
        CancellationToken ct)
    {
        try
        {
            var profile = await profiles.GetPublicAsync(handle, ct);
            if (profile is null) return new NotFoundObjectResult(new { error = "Unknown user." });

            req.HttpContext.Response.Headers.CacheControl = $"public, max-age={(int)ProfileService.Ttl.TotalSeconds}";
            return new JsonResult(profile, Json);
        }
        catch (StoreUnavailableException ex)
        {
            log.LogError(ex, "Could not load the profile {Handle}", handle);
            return new ObjectResult(new { error = "Profiles are temporarily unavailable." }) { StatusCode = 503 };
        }
    }
}
