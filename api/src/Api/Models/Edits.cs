namespace ParkPlanner.Api.Models;

/// <summary>What the app can change on a visit or an outing. Visits have no rating.</summary>
public sealed record Editable(string? Notes, int? Rating)
{
    /// <summary>The same text always compares as equal: no outer spaces, one kind of line break, and never empty.</summary>
    public Editable Tidy() => this with
    {
        Notes = Notes?.ReplaceLineEndings("\n").Trim() is { Length: > 0 } notes ? notes : null,
    };
}

/// <param name="Before">What the person saw when they started, so a save can't undo a change they never saw.</param>
public sealed record EditRequest(string? Notes, int? Rating, Editable? Before);

public enum EditStatus { Saved, NotFound, Conflict, TooLong }

/// <param name="Current">What is stored now. Null when the record doesn't exist.</param>
public sealed record EditResult(EditStatus Status, Editable? Current);
