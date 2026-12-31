using System.Text.RegularExpressions;

namespace ParkPlanner.Api.Models;

/// <summary>Something anyone could do in a park, such as a hike or a tour. Distance and climb are the listed route.</summary>
/// <param name="Type">An id from content/excursion-types.json.</param>
/// <param name="Style">For hikes, and only those.</param>
/// <param name="Route">The shape of the route. For point-to-point, the distance is one way.</param>
/// <param name="Miles">Hikes always have it.</param>
/// <param name="Guide">A write-up elsewhere, for routes AllTrails doesn't list.</param>
public sealed partial record ExcursionContent(
    string? Name, string? Type, string? Style, string? Route, double? Miles, double? GainFt, double? EstHours, string? Permit,
    IReadOnlyList<string>? BestSeason, string? Alltrails, string? Guide) : IContent<ExcursionContent>
{
    public const string Hike = "hike";
    private static readonly string[] Styles = ["day-hike", "overnight", "multi-day", "scramble", "summit"];
    private static readonly string[] Routes = ["out-and-back", "loop", "lollipop", "point-to-point"];
    private static readonly string[] Seasons = ["winter", "spring", "summer", "fall"];

    public ExcursionContent Tidy() => this with
    {
        Name = Text.Clean(Name),
        Permit = Text.Clean(Permit),
        BestSeason = BestSeason is { Count: > 0 } ? [.. BestSeason.Distinct().OrderBy(s => Array.IndexOf(Seasons, s))] : null,
        Alltrails = Text.Clean(Alltrails),
        Guide = Text.Clean(Guide),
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
        if (Permit?.Length > 300) return "The permit note can be up to 300 characters.";
        if (BestSeason?.All(Seasons.Contains) == false) return "Check the seasons.";
        if (Alltrails is not null && !(Text.IsWebAddress(Alltrails) && AllTrailsHost().IsMatch(new Uri(Alltrails).Host))) return "That isn't an AllTrails link.";
        if (Guide is not null && !Text.IsWebAddress(Guide)) return "The guide's link isn't a web address.";
        return null;
    }

    /// <summary>A park's slug, "--" and a name, such as "zion--angels-landing".</summary>
    public static bool IsSlug(string? slug) => slug is { Length: <= 200 } && SlugPattern().IsMatch(slug);

    // Records compare lists by reference.
    public bool Equals(ExcursionContent? other) =>
        other is not null
        && (Name, Type, Style, Route, Miles, GainFt, EstHours) == (other.Name, other.Type, other.Style, other.Route, other.Miles, other.GainFt, other.EstHours)
        && (Permit, Alltrails, Guide) == (other.Permit, other.Alltrails, other.Guide)
        && (BestSeason ?? []).SequenceEqual(other.BestSeason ?? []);
    public override int GetHashCode() => HashCode.Combine(Name, Type, Style, Route, Miles, GainFt, Alltrails);

    [GeneratedRegex("^[a-z][a-z-]{0,39}\\z")]
    private static partial Regex TypePattern();

    [GeneratedRegex("^(www\\.)?alltrails\\.com\\z")]
    private static partial Regex AllTrailsHost();

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*--[a-z0-9]+(-[a-z0-9]+)*\\z")]
    private static partial Regex SlugPattern();
}
