using System.Globalization;
using System.Text.RegularExpressions;

namespace ParkPlanner.Api.Models;

/// <summary>Something people can add, change and remove in the app.</summary>
public interface IContent<T> where T : class
{
    /// <summary>Trims everything, and leaves out what is empty, so the same content always compares as equal.</summary>
    T Tidy();

    /// <returns>What is wrong with tidied content, or null.</returns>
    string? Problem();
}

/// <summary>Adds (no before), changes, or removes (no after) one record.</summary>
/// <param name="Before">What the person saw when they started, so a save can't undo a change they never saw.</param>
public sealed record Edit<T>(T? Before, T? After) where T : class;

public enum EditStatus { Saved, Conflict, Refused }

/// <param name="Current">The record as it is now. Null when it's gone.</param>
/// <param name="Problem">Why it was refused.</param>
public sealed record EditResult<T>(EditStatus Status, T? Current, string? Problem = null) where T : class;

/// <summary>A park the person has been to. An outing there adds its year.</summary>
/// <param name="Years">May be empty, when they don't remember.</param>
public sealed record VisitContent(IReadOnlyList<int>? Years, string? Notes) : IContent<VisitContent>
{
    public VisitContent Tidy() => new([.. (Years ?? []).Distinct().Order()], Text.Clean(Notes));

    public string? Problem() => Years!.Any(y => !Text.IsPastYear(y)) ? "Check the years." : Text.NotesProblem(Notes);

    // Records compare lists by reference.
    public bool Equals(VisitContent? other) => other is not null && Notes == other.Notes && (Years ?? []).SequenceEqual(other.Years ?? []);
    public override int GetHashCode() => HashCode.Combine(Notes, Years?.Count);
}

/// <summary>One time the person did an excursion.</summary>
/// <param name="Date">Such as "2026-12-29", when they know it.</param>
/// <param name="Miles">Set, like GainFt, only when it differs from the listed route.</param>
public sealed record OutingContent(
    string? Excursion, int? Year, string? Date, bool Partial, double? Miles, double? GainFt, int? Rating, string? Notes, Company? Company)
    : IContent<OutingContent>
{
    /// <summary>The slug of the park it's in, or the country's code when it's outside the parks.</summary>
    public string Place => Excursion!.Split("--")[0];

    public OutingContent Tidy() => this with
    {
        Date = Text.Clean(Date),
        Notes = Text.Clean(Notes),
        Company = new Company(Text.Clean(Company?.Name)!, Text.Clean(Company?.Url)) is var company && company == new Company(null!, null) ? null : company,
    };

    public string? Problem()
    {
        if (Excursion is null) return "Choose what you did.";
        if (Year is not { } year || !Text.IsPastYear(year)) return "Check the year.";
        if (Date is not null)
        {
            if (!DateOnly.TryParseExact(Date, "yyyy-MM-dd", out var date) || date.Year != year) return "Check the date.";
            if (date > Text.Today) return "That date hasn't happened yet.";
        }
        if (!Text.IsDistance(Miles)) return "Check the distance.";
        if (!Text.IsClimb(GainFt)) return "Check the climb.";
        // The listed gain is for the whole route, so it means nothing without how far they went.
        if (GainFt is not null && Miles is null) return "Add the distance that goes with the climb.";
        if (Rating is < 1 or > 5) return "A rating is 1 to 5.";
        if (Company is { Name: null }) return "Add the company's name.";
        if (Company?.Name.Length > 120) return "A company's name can be up to 120 characters.";
        if (Company?.Url is { } url && !Text.IsWebAddress(url)) return "The company's link isn't a web address.";
        return Text.NotesProblem(Notes);
    }
}

/// <summary>Where a photo belongs.</summary>
/// <param name="Place">The slug of its park. It can differ from the outing's, because a hike can cross into another park.</param>
/// <param name="Outing">The outing's ID. Null when the photo is just of the park. Outside the parks, there always is one.</param>
public sealed record PhotoContent(string? Place, string? Outing) : IContent<PhotoContent>
{
    public PhotoContent Tidy() => new(Text.Clean(Place), Text.Clean(Outing));

    public string? Problem() =>
        Place is null || !Text.IsSlug(Place) ? "Choose a park."
        : Outing is not null && !Text.IsId(Outing) ? "Choose an outing."
        : null;
}

/// <summary>The photo that stands for a visit or an outing.</summary>
/// <param name="Photo">Its ID, or null for no choice, which shows the oldest.</param>
public sealed record CoverContent(string? Photo) : IContent<CoverContent>
{
    public CoverContent Tidy() => new(Text.Clean(Photo));

    public string? Problem() => Photo is not null && !Text.IsId(Photo) ? "Choose a photo." : null;
}

/// <summary>The parks someone has been to in one country, favorite first.</summary>
/// <param name="Places">Their slugs. Parks that are tied share a group.</param>
public sealed record RankingContent(IReadOnlyList<IReadOnlyList<string>>? Places) : IContent<RankingContent>
{
    public RankingContent Tidy() => new(
    [
        .. (Places ?? [])
            .Select(tie => (IReadOnlyList<string>)[.. (tie ?? []).Select(p => Text.Clean(p) ?? "").Order(StringComparer.Ordinal)])
            .Where(tie => tie.Count > 0),
    ]);

    public string? Problem()
    {
        var all = Places!.SelectMany(tie => tie).ToList();
        return all.Count == 0 || all.Contains("") || all.Distinct().Count() < all.Count ? "Each park needs one place in the ranking." : null;
    }

    public bool HasSameParksAs(RankingContent other) =>
        Places!.SelectMany(tie => tie).ToHashSet().SetEquals(other.Places!.SelectMany(tie => tie));

    // Records compare lists by reference.
    public bool Equals(RankingContent? other) =>
        other is not null && (Places ?? []).Select(tie => string.Join('|', tie)).SequenceEqual((other.Places ?? []).Select(tie => string.Join('|', tie)));
    public override int GetHashCode() => Places?.Count ?? 0;
}

/// <summary>Rules that several kinds of content share.</summary>
public static partial class Text
{
    public const int MaxNotesLength = 10_000;

    /// <summary>Today where it is latest, so no one is told that today hasn't happened yet.</summary>
    public static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(14));

    public static bool IsPastYear(int year) => year >= 1900 && year <= Today.Year;

    /// <summary>Whether it's an ID as this app writes them: lowercase, with dashes.</summary>
    public static bool IsId(string s) => Guid.TryParseExact(s, "D", out var id) && id.ToString() == s;

    /// <summary>A date, with a time if it's known, such as "2021-06-15T11:53".</summary>
    public static bool IsLocalTime(string s) =>
        DateTime.TryParseExact(s, ["yyyy-MM-ddTHH:mm", "yyyy-MM-dd"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var time) && IsPastYear(time.Year);

    /// <summary>In miles, when there is one.</summary>
    public static bool IsDistance(double? miles) => miles is null or (> 0 and <= 10_000);

    /// <summary>In feet, when there is one.</summary>
    public static bool IsClimb(double? feet) => feet is null or (>= 0 and <= 1_000_000);

    /// <summary>No outer spaces, one kind of line break, and never empty.</summary>
    public static string? Clean(string? s) => s?.ReplaceLineEndings("\n").Trim() is { Length: > 0 } clean ? clean : null;

    public static string? NotesProblem(string? notes) =>
        notes?.Length > MaxNotesLength ? $"Notes can be up to {MaxNotesLength:N0} characters." : null;

    /// <summary>Only web addresses: others, such as javascript:, could run code on the page.</summary>
    public static bool IsWebAddress(string? url) =>
        url is { Length: <= 2_000 } && Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http";

    /// <summary>Whether it can be part of a page's address, such as "zion--angels-landing".</summary>
    public static bool IsSlug(string s) => s.Length <= 200 && SlugPattern().IsMatch(s);

    [GeneratedRegex("^[a-z0-9-]+\\z")]
    private static partial Regex SlugPattern();
}
