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
    /// <summary>The slug of the park it's in.</summary>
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

/// <summary>Rules that several kinds of content share.</summary>
public static partial class Text
{
    public const int MaxNotesLength = 10_000;

    /// <summary>Today where it is latest, so no one is told that today hasn't happened yet.</summary>
    public static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(14));

    public static bool IsPastYear(int year) => year >= 1900 && year <= Today.Year;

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
