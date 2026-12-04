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
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "conditions/{parkCode}")] HttpRequest req,
        string parkCode,
        CancellationToken ct)
    {
        if (!ConditionsService.IsValidParkCode(parkCode))
            return new BadRequestObjectResult(new { error = "Park code must be four lowercase letters." });

        try
        {
            var result = await conditions.GetAsync(parkCode, ct);
            if (result is null) return new NotFoundObjectResult(new { error = $"Unknown park '{parkCode}'." });

            req.HttpContext.Response.Headers.CacheControl =
                $"public, max-age={(int)ConditionsService.ConditionsTtl.TotalSeconds}";
            return new OkObjectResult(result);
        }
        catch (HttpRequestException ex)
        {
            log.LogWarning(ex, "Upstream failure fetching conditions for {ParkCode}", parkCode);
            return new ObjectResult(new { error = "Conditions are temporarily unavailable." }) { StatusCode = 502 };
        }
    }
}
