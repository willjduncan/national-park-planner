using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace ParkPlanner.Api.Tests;

/// <summary>Builds requests as Static Web Apps sends them, and reads the answers.</summary>
internal static class Requests
{
    public static string Encode(string json) => Convert.ToBase64String(Encoding.UTF8.GetBytes(json));

    public static HttpRequest Request(string? principal, string? body = null, string type = "application/json")
    {
        var req = new DefaultHttpContext().Request;
        if (principal is not null) req.Headers["x-ms-client-principal"] = principal;
        if (body is null) return req;
        var bytes = Encoding.UTF8.GetBytes(body);
        (req.Method, req.ContentType, req.ContentLength, req.Body) = ("PUT", type, bytes.Length, new MemoryStream(bytes));
        return req;
    }

    public static int Status(IActionResult result) => result switch
    {
        ObjectResult o => o.StatusCode ?? 200,
        JsonResult j => j.StatusCode ?? 200,
        _ => throw new ArgumentException($"Unexpected {result.GetType().Name}"),
    };
}
