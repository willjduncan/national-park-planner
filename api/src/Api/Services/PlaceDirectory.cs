using System.Text.Json;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>The places we have pages for. Anything else is unknown, so requests can't reach arbitrary upstream URLs.</summary>
public sealed class PlaceDirectory(IEnumerable<Place> places)
{
    private readonly Dictionary<string, Place> _bySlug = places.ToDictionary(p => p.Slug);

    public Place? Find(string slug) => _bySlug.GetValueOrDefault(slug);

    /// <summary>Whether it's a country's code in lower case, such as "nz", which is what its tips are stored under.</summary>
    public bool IsCountry(string slug) => _bySlug.Values.Any(p => IsIn(p, slug));

    /// <param name="country">A country's code in lower case.</param>
    public bool IsIn(string place, string country) => Find(place) is { } found && IsIn(found, country);

    private static bool IsIn(Place place, string country) => place.Country.ToLowerInvariant() == country;

    public int Count => _bySlug.Count;

    public static PlaceDirectory Load() => new(Generated.Read<List<Place>>("places.json"));
}

/// <summary>Files that `npm run content` writes from the same content as the site.</summary>
internal static class Generated
{
    public static T Read<T>(string file)
    {
        using var stream = typeof(Generated).Assembly.GetManifestResourceStream(file) ?? throw new InvalidOperationException($"{file} is not embedded.");
        return JsonSerializer.Deserialize<T>(stream, JsonSerializerOptions.Web)!;
    }
}
