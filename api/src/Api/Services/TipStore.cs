using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public interface ITipStore
{
    /// <summary>Every tip in order, by the slug of the park or excursion it's about.</summary>
    Task<IReadOnlyDictionary<string, IReadOnlyList<Tip>>> GetAllAsync(CancellationToken ct);

    /// <param name="edit">Tidied and checked.</param>
    Task<EditResult<TipContent>> EditAsync(string slug, Guid id, Edit<TipContent> edit, string userId, CancellationToken ct);
}

/// <summary>One row per tip, so each can have its own author. The table is described in docs/PLAN.md.</summary>
public sealed class TableTipStore(TableStorage storage) : ITipStore
{
    private const string Table = "Tips";
    /// <summary>A gap between positions, so a tip can move between two others by changing one row.</summary>
    private const double Step = 1000;

    /// <remarks>Reads the whole table: the site shows them all, and there are a few hundred at most.</remarks>
    public Task<IReadOnlyDictionary<string, IReadOnlyList<Tip>>> GetAllAsync(CancellationToken ct) => storage.Use(async client =>
    {
        var rows = new List<TableEntity>();
        await foreach (var e in client.GetTableClient(Table).QueryAsync<TableEntity>(cancellationToken: ct)) rows.Add(e);
        return InOrder(rows);
    }, ct);

    public Task<EditResult<TipContent>> EditAsync(string slug, Guid id, Edit<TipContent> edit, string userId, CancellationToken ct) =>
        storage.Edit(Table, slug, id.ToString(), edit, e => ToTip(e).Content, async (client, old, after) =>
        {
            var last = after.Category == edit.Before?.Category
                ? (double?)null
                : (await TableStorage.List(client, Table, slug, e => e, ct))
                    .Where(e => e.GetString("category") == after.Category).Select(Position).DefaultIfEmpty(0).Max();
            return ToRow(slug, id, after, old, last + Step, userId, DateTimeOffset.UtcNow);
        }, null, ct);

    /// <summary>Sorted all the way, so the site can tell whether anything changed.</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<Tip>> InOrder(IEnumerable<TableEntity> rows) =>
        new SortedDictionary<string, IReadOnlyList<Tip>>(
            rows.GroupBy(e => e.PartitionKey).ToDictionary(
                g => g.Key,
                g => (IReadOnlyList<Tip>)[.. g.OrderBy(Position).ThenBy(e => e.RowKey, StringComparer.Ordinal).Select(ToTip)]),
            StringComparer.Ordinal);

    public static Tip ToTip(TableEntity e) => new(
        e.RowKey,
        e.GetString("kind"),
        e.GetString("category"),
        e.GetString("heading"),
        e.GetString("text"),
        e.GetString("linkUrl") is { } url ? new TipLink(e.GetString("linkName"), url) : null,
        // Empty is not the same as missing: it shows on no other pages.
        e.GetString("showOn") is { } showOn ? TipContent.InOrder(showOn.Split(',', StringSplitOptions.RemoveEmptyEntries)) : null);

    /// <param name="old">The row being changed, whose author and creation time stay.</param>
    /// <param name="position">Null to keep the old one.</param>
    public static TableEntity ToRow(string slug, Guid id, TipContent tip, TableEntity? old, double? position, string userId, DateTimeOffset now)
    {
        var e = new TableEntity(slug, id.ToString())
        {
            ["kind"] = tip.Kind,
            ["category"] = tip.Category,
            ["position"] = position ?? (old is null ? Step : Position(old)),
            ["createdBy"] = old?.GetString("createdBy") ?? userId,
            ["createdAt"] = old?.GetString("createdAt") ?? now.ToString("O"),
        };
        if (tip.Heading is not null) e["heading"] = tip.Heading;
        if (tip.Text is not null) e["text"] = tip.Text;
        if (tip.Link is not null) (e["linkName"], e["linkUrl"]) = (tip.Link.Name, tip.Link.Url);
        if (tip.ShowOn is not null) e["showOn"] = string.Join(',', tip.ShowOn);
        if (old is not null) e["editedAt"] = now.ToString("O");
        return e;
    }

    /// <summary>The import script writes whole numbers, which are stored as another type.</summary>
    private static double Position(TableEntity e) => e.TryGetValue("position", out var p) && p is not null ? Convert.ToDouble(p) : 0;
}
