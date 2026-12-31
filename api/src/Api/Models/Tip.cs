using System.Text.RegularExpressions;

namespace ParkPlanner.Api.Models;

/// <summary>A useful link or a piece of advice about a park or an excursion, the same for everyone.</summary>
/// <param name="Kind">"link" for something to open, where the text is a short note. "tip" for something to read, which can have a link too.</param>
/// <param name="Category">An id from content/tip-categories.json. "other" has its own heading.</param>
public sealed partial record TipContent(string? Kind, string? Category, string? Heading, string? Text, TipLink? Link) : IContent<TipContent>
{
    public const string LinkKind = "link";
    public const string TipKind = "tip";
    public const string Other = "other";
    public const int MaxNoteLength = 300;
    public const int MaxTextLength = 2_000;

    public TipContent Tidy() => new(
        Kind,
        Category,
        Models.Text.Clean(Heading),
        Models.Text.Clean(Text),
        new TipLink(Models.Text.Clean(Link?.Name), Models.Text.Clean(Link?.Url)) is var link && link == new TipLink(null, null) ? null : link);

    public string? Problem()
    {
        if (Kind is not (LinkKind or TipKind)) return "The request isn't valid.";
        if (Category is null || !CategoryPattern().IsMatch(Category)) return "Choose a category.";
        if (Category == Other && Heading is null) return "Add a heading.";
        if (Category != Other && Heading is not null) return "Only \"other\" has a heading.";
        if (Heading?.Length > 60) return "A heading can be up to 60 characters.";
        if (Kind == LinkKind && Link is null) return "Add the web address.";
        if (Kind == TipKind && Text is null) return "Write the tip.";
        if (Kind == LinkKind && Text?.Length > MaxNoteLength) return $"A link's note can be up to {MaxNoteLength} characters.";
        if (Text?.Length > MaxTextLength) return $"A tip can be up to {MaxTextLength:N0} characters.";
        return Link?.Problem();
    }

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
        return Text.IsWebAddress(Url) ? null : "The link isn't a web address.";
    }
}

/// <summary>A tip as the site shows it.</summary>
public sealed record Tip(string Id, string? Kind, string? Category, string? Heading, string? Text, TipLink? Link)
{
    public TipContent Content => new(Kind, Category, Heading, Text, Link);
}
