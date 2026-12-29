using System.Text.Json;
using System.Text.RegularExpressions;

namespace ParkPlanner.Api.Models;

/// <summary>Practical advice on one part of a trip, the same for everyone.</summary>
/// <param name="Type">An id from content/guide-types.json. "other" has its own title.</param>
public sealed partial record GuideSection(string? Type, string? Title, string? Text, IReadOnlyList<GuideLink>? Links)
{
    public const string Other = "other";
    public const int MaxTextLength = 5_000;
    public const int MaxLinks = 30;

    /// <summary>A guide has one section of each type, and one with each title of its own.</summary>
    public string Key() => Type == Other ? $"{Other}:{Title?.ToLowerInvariant()}" : Type!;

    /// <summary>Trims everything, and leaves out what is empty.</summary>
    public GuideSection Tidy() => new(
        Type,
        Clean(Title),
        Clean(Text),
        Links is { Count: > 0 } ? [.. Links.Where(l => l is not null).Select(l => new GuideLink(Clean(l.Name), Clean(l.Url), Clean(l.Note)))] : null);

    /// <returns>What is wrong with a tidied section, or null.</returns>
    public string? Problem()
    {
        if (Type is null || !TypePattern().IsMatch(Type)) return "Choose what the section is about.";
        if (Type == Other && Title is null) return "Give the section a title.";
        if (Type != Other && Title is not null) return "Only a section of your own has a title.";
        if (Title?.Length > 60) return "A title can be up to 60 characters.";
        if (Text is null && Links is null) return "Add some text or a link.";
        if (Text?.Length > MaxTextLength) return $"A section can be up to {MaxTextLength:N0} characters.";
        if (Links?.Count > MaxLinks) return $"A section can have up to {MaxLinks} links.";
        return Links?.Select(l => l.Problem()).FirstOrDefault(p => p is not null);
    }

    /// <summary>Records compare lists by reference, so compare what they would be saved as.</summary>
    public static bool Same(GuideSection? a, GuideSection? b) =>
        JsonSerializer.Serialize(a, ApiJson.Options) == JsonSerializer.Serialize(b, ApiJson.Options);

    private static string? Clean(string? s) => s?.ReplaceLineEndings("\n").Trim() is { Length: > 0 } clean ? clean : null;

    [GeneratedRegex("^[a-z][a-z-]{0,39}\\z")]
    private static partial Regex TypePattern();
}

/// <summary>Such as a hut's booking page, or a shuttle company.</summary>
public sealed record GuideLink(string? Name, string? Url, string? Note)
{
    public string? Problem()
    {
        if (Name is null) return "Give each link a name.";
        if (Name.Length > 120 || Note?.Length > 500) return "A link's name can be up to 120 characters, and its note up to 500.";
        // Only web addresses: others, such as javascript:, could run code on the page.
        if (Url is not null && !(Url.Length <= 2_000 && Uri.TryCreate(Url, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http"))
            return $"The link for {Name} isn't a web address.";
        return null;
    }
}

/// <summary>Adds (no before), changes, or removes (no after) one section.</summary>
/// <param name="Before">What the person saw when they started, so a save can't undo a change they never saw.</param>
public sealed record GuideEdit(GuideSection? Before, GuideSection? After);

/// <param name="Sections">The whole guide as it is now.</param>
/// <param name="Current">After a conflict, the section as it is now. Null when it's gone.</param>
public sealed record GuideResult(EditStatus Status, IReadOnlyList<GuideSection> Sections, GuideSection? Current)
{
    /// <summary>Works out one tidied edit. The other sections can have changed meanwhile without a conflict.</summary>
    public static GuideResult Apply(IReadOnlyList<GuideSection> sections, GuideEdit edit)
    {
        var (before, after) = edit;
        var key = (before ?? after)!.Key();
        var current = Find(key);
        // Already done is also fine: the reply to an earlier try may have been lost.
        if (GuideSection.Same(after is null ? current : Find(after.Key()), after) && (after is null || after.Key() == key || current is null))
            return new(EditStatus.Saved, sections, null);
        if (!GuideSection.Same(current, before)) return new(EditStatus.Conflict, sections, current);
        // A new title that another section already has.
        if (after is not null && after.Key() != key && Find(after.Key()) is { } taken) return new(EditStatus.Conflict, sections, taken);

        GuideSection[] added = after is null ? [] : [after];
        return new(
            EditStatus.Saved,
            before is null ? [.. sections, .. added] : [.. sections.SelectMany(s => s.Key() == key ? added : [s])],
            null);

        GuideSection? Find(string k) => sections.FirstOrDefault(s => s.Key() == k);
    }
}
