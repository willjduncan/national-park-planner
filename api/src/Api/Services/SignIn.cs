using System.Text.Json;
using Microsoft.AspNetCore.Http;

namespace ParkPlanner.Api.Services;

/// <summary>Who the person is to their sign-in provider. Who they are here is in the Identities table.</summary>
public sealed record SignIn(string Provider, string Id)
{
    private const string Header = "x-ms-client-principal";

    private sealed record Principal(string? IdentityProvider, string? UserId, string[]? UserRoles);

    /// <summary>
    /// Reads the header that Static Web Apps sets after checking the session cookie. It replaces any
    /// copy sent by the browser, and the API can only be reached through it.
    /// </summary>
    /// <returns>Null when no one is signed in.</returns>
    public static SignIn? From(HttpRequest req)
    {
        try
        {
            if (req.Headers[Header].ToString() is not { Length: > 0 } header) return null;
            var principal = JsonSerializer.Deserialize<Principal>(Convert.FromBase64String(header), ApiJson.Options);
            return principal is { IdentityProvider: { } provider, UserId: { } id, UserRoles: { } roles }
                   && roles.Contains("authenticated")
                   && IsKey(provider) && IsKey(id)
                ? new SignIn(provider, id)
                : null;
        }
        catch (Exception ex) when (ex is FormatException or JsonException)
        {
            return null;
        }
    }

    /// <summary>Both are used as table keys, which can't hold every character.</summary>
    private static bool IsKey(string value) =>
        value.Length is > 0 and <= 128 && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.' or '|');
}
