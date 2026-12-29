using System.Text.RegularExpressions;

namespace ParkPlanner.Api.Models;

/// <summary>One piece of advice about a park or an excursion, the same for everyone.</summary>
/// <param name="Category">An id from content/tip-categories.json. "other" has its own heading.</param>
public sealed partial record TipContent(string? Category, string? Heading, string? Text, TipLink? Link)
{
    public const string Other = "other";
    public const int MaxTextLength = 2_000;

    /// <summary>Trims everything, and leaves out what is empty, so the same tip always compares as equal.</summary>
    public TipContent Tidy() => new(
        Category,
        Clean(Heading),
        Clean(Text),
        new TipLink(Clean(Link?.Name), Clean(Link?.Url)) is var link && link == new TipLink(null, null) ? null : link);

    /// <returns>What is wrong with a tidied tip, or null.</returns>
    public string? Problem()
    {
        if (Category is null || !CategoryPattern().IsMatch(Category)) return "Choose a category.";
        if (Category == Other && Heading is null) return "Give the tip a heading.";
        if (Category != Other && Heading is not null) return "Only a tip in \"other\" has a heading.";
        if (Heading?.Length > 60) return "A heading can be up to 60 characters.";
        if (Text is null && Link is null) return "Write a tip or add a link.";
        if (Text?.Length > MaxTextLength) return $"A tip can be up to {MaxTextLength:N0} characters.";
        return Link?.Problem();
    }

    private static string? Clean(string? s) => s?.ReplaceLineEndings("\n").Trim() is { Length: > 0 } clean ? clean : null;

    [GeneratedRegex("^[a-z][a-z-]{0,39}\\z")]
    private static partial Regex CategoryPattern();
}

/// <summary>Such as a hut's booking page, or a shuttle company.</summary>
public sealed record TipLink(string? Name, string? Url)
{
    public string? Problem()
    {
        if (Name is null) return "Give the link a name.";
        if (Name.Length > 120) return "A link's name can be up to 120 characters.";
        // Only web addresses: others, such as javascript:, could run code on the page.
        return Url is { Length: <= 2_000 } && Uri.TryCreate(Url, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http"
            ? null
            : "The link isn't a web address.";
    }
}

/// <summary>A tip as the site shows it.</summary>
public sealed record Tip(string Id, string? Category, string? Heading, string? Text, TipLink? Link)
{
    public TipContent Content => new(Category, Heading, Text, Link);
}

/// <summary>Adds (no before), changes, or removes (no after) one tip.</summary>
/// <param name="Before">What the person saw when they started, so a save can't undo a change they never saw.</param>
public sealed record TipEdit(TipContent? Before, TipContent? After);

/// <param name="Current">The tip as it is now. Null when it's gone.</param>
public sealed record TipResult(EditStatus Status, TipContent? Current);
