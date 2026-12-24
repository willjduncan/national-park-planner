using System.Text.Json;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>The places we have pages for. Anything else is unknown, so requests can't reach arbitrary upstream URLs.</summary>
public sealed class PlaceDirectory(IEnumerable<Place> places)
{
    private readonly Dictionary<string, Place> _bySlug = places.ToDictionary(p => p.Slug);

    public Place? Find(string slug) => _bySlug.GetValueOrDefault(slug);

    public int Count => _bySlug.Count;

    public static PlaceDirectory Load()
    {
        using var stream = typeof(PlaceDirectory).Assembly.GetManifestResourceStream("places.json")
            ?? throw new InvalidOperationException("places.json is not embedded.");
        return new PlaceDirectory(JsonSerializer.Deserialize<List<Place>>(stream, JsonSerializerOptions.Web)!);
    }
}
