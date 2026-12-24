using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Logging;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Functions;

public sealed class ConditionsFunction(ConditionsService conditions, ILogger<ConditionsFunction> log)
{
    [Function("Conditions")]
    public async Task<IActionResult> Run(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "conditions/{place}")] HttpRequest req,
        string place,
        CancellationToken ct)
    {
        try
        {
            var result = await conditions.GetAsync(place, ct);
            if (result is null) return new NotFoundObjectResult(new { error = "Unknown park." });

            req.HttpContext.Response.Headers.CacheControl =
                $"public, max-age={(int)ConditionsService.TtlFor(result).TotalSeconds}";
            return new OkObjectResult(result);
        }
        catch (HttpRequestException ex)
        {
            log.LogWarning(ex, "Upstream failure fetching conditions for {Place}", place);
            return new ObjectResult(new { error = "Conditions are temporarily unavailable." }) { StatusCode = 502 };
        }
    }
}
