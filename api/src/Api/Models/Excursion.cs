using System.Text.RegularExpressions;

namespace ParkPlanner.Api.Models;

/// <summary>Something anyone could do, such as a hike or a tour. Distance and climb are the listed route.</summary>
/// <param name="Type">An id from content/excursion-types.json.</param>
/// <param name="Style">For hikes, and only those.</param>
/// <param name="Route">The shape of the route. For point-to-point, the distance is one way.</param>
/// <param name="Miles">Hikes always have it.</param>
/// <param name="Days">How long it usually takes, such as "4" or "3-4". For longer trips, instead of hours.</param>
/// <param name="BestMonths">From 1 to 12. None means any time of year.</param>
/// <param name="Guide">A write-up elsewhere, for routes AllTrails doesn't list.</param>
/// <param name="Area">Outside a park: where it is, such as "Marlborough Sounds".</param>
/// <param name="Regions">Outside a park: the states or regions it's in, from content/countries.json. It can cross into another.</param>
/// <param name="Location">Where it starts, for the map.</param>
public sealed partial record ExcursionContent(
    string? Name, string? Type, string? Style, string? Route, double? Miles, double? GainFt, double? EstHours, string? Days, string? Permit,
    IReadOnlyList<int>? BestMonths, string? Alltrails, string? Guide,
    string? Area = null, IReadOnlyList<string>? Regions = null, MapPoint? Location = null) : IContent<ExcursionContent>
{
    public const string Hike = "hike";
    private static readonly string[] Styles = ["day-hike", "overnight", "multi-day", "scramble", "summit"];
    private static readonly string[] Routes = ["out-and-back", "loop", "lollipop", "point-to-point"];

    public ExcursionContent Tidy() => this with
    {
        Name = Text.Clean(Name),
        Permit = Text.Clean(Permit),
        Days = Text.Clean(Days),
        BestMonths = BestMonths is { Count: > 0 } ? SortMonths(BestMonths) : null,
        Alltrails = Text.Clean(Alltrails),
        Guide = Text.Clean(Guide),
        Area = Text.Clean(Area),
        Regions = (Regions ?? []).Select(Text.Clean).OfType<string>().Distinct().ToList() is { Count: > 0 } regions ? regions : null,
        // To about a meter.
        Location = Location is { } at ? new(Math.Round(at.Lat, 5), Math.Round(at.Lng, 5)) : null,
    };

    public string? Problem()
    {
        if (Name is null) return "Give it a name.";
        if (Name.Length > 120) return "A name can be up to 120 characters.";
        if (Type is null || !TypePattern().IsMatch(Type)) return "Choose what kind of activity it is.";
        if (Type == Hike ? !Styles.Contains(Style) : Style is not null) return "Choose what kind of hike it is.";
        if (Route is not null && !Routes.Contains(Route)) return "Check the route.";
        if (Type == Hike && Miles is null) return "Add the distance.";
        if (!Text.IsDistance(Miles)) return "Check the distance.";
        if (!Text.IsClimb(GainFt)) return "Check the climb.";
        if (EstHours is not (null or (> 0 and <= 1_000))) return "Check the hours.";
        if (Days is not null && !IsDays(Days)) return "Write the days as a number or a range, such as 4 or 3-4.";
        if (Permit?.Length > 300) return "The permit note can be up to 300 characters.";
        if (BestMonths?.All(m => m is >= 1 and <= 12) == false) return "Check the months.";
        if (Alltrails is not null && !(Text.IsWebAddress(Alltrails) && AllTrailsHost().IsMatch(new Uri(Alltrails).Host))) return "That isn't an AllTrails link.";
        if (Guide is not null && !Text.IsWebAddress(Guide)) return "The guide's link isn't a web address.";
        if (Area?.Length > 120) return "An area's name can be up to 120 characters.";
        if (Regions?.Count > 20 || Regions?.Any(r => r.Length > 60) == true) return "Check the states or regions.";
        if (Location is not (null or { Lat: >= -90 and <= 90, Lng: >= -180 and <= 180 })) return "Check the coordinates.";
        return null;
    }

    private static bool IsDays(string days) =>
        DaysPattern().IsMatch(days) && days.Split('-') is var range && (range.Length == 1 || int.Parse(range[0]) < int.Parse(range[1]));

    /// <summary>Without repeats, and with a stretch over New Year kept together: 10, 11, 12, 1, 2. The site does the same (web/src/lib/months.ts).</summary>
    private static int[] SortMonths(IReadOnlyList<int> months)
    {
        var all = months.ToHashSet();
        var first = 1;
        if (all.Contains(1) && all.Contains(12)) for (first = 12; first > 1 && all.Contains(first - 1);) first--;
        return [.. all.OrderBy(m => (m - first + 12) % 12)];
    }

    /// <summary>
    /// A park's slug, "--" and a name, such as "zion--angels-landing". Outside the parks, it starts with the country's code
    /// instead, such as "us--monument-valley", and not a state: some trips are in two, and a slug can't be corrected.
    /// </summary>
    public static bool IsSlug(string? slug) => slug is { Length: <= 200 } && SlugPattern().IsMatch(slug);

    // Records compare lists by reference.
    public bool Equals(ExcursionContent? other) =>
        other is not null
        && (Name, Type, Style, Route, Miles, GainFt, EstHours) == (other.Name, other.Type, other.Style, other.Route, other.Miles, other.GainFt, other.EstHours)
        && (Days, Permit, Alltrails, Guide) == (other.Days, other.Permit, other.Alltrails, other.Guide)
        && (Area, Location) == (other.Area, other.Location)
        && (Regions ?? []).SequenceEqual(other.Regions ?? [])
        && (BestMonths ?? []).SequenceEqual(other.BestMonths ?? []);
    public override int GetHashCode() => HashCode.Combine(Name, Type, Style, Route, Miles, GainFt, Alltrails);

    [GeneratedRegex("^[a-z][a-z-]{0,39}\\z")]
    private static partial Regex TypePattern();

    [GeneratedRegex("^[1-9][0-9]?(-[1-9][0-9]?)?\\z")]
    private static partial Regex DaysPattern();

    [GeneratedRegex("^(www\\.)?alltrails\\.com\\z")]
    private static partial Regex AllTrailsHost();

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*--[a-z0-9]+(-[a-z0-9]+)*\\z")]
    private static partial Regex SlugPattern();
}

public sealed record MapPoint(double Lat, double Lng);
