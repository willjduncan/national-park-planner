using System.Text.Json;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>The places we have pages for. Anything else is unknown, so requests can't reach arbitrary upstream URLs.</summary>
public sealed class PlaceDirectory(IEnumerable<Place> places)
{
    private readonly Dictionary<string, Place> _bySlug = places.ToDictionary(p => p.Slug);

    public Place? Find(string slug) => _bySlug.GetValueOrDefault(slug);

    public int Count => _bySlug.Count;

    public static PlaceDirectory Load() => new(Generated.Read<List<Place>>("places.json"));
}

/// <summary>The slugs of the hikes and other excursions we have pages for, such as "zion--angels-landing".</summary>
public sealed class ExcursionDirectory(IEnumerable<string> slugs)
{
    private readonly HashSet<string> _slugs = [.. slugs];

    public bool Contains(string? slug) => slug is not null && _slugs.Contains(slug);

    public static ExcursionDirectory Load() => new(Generated.Read<List<string>>("excursions.json"));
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
