using Azure;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public interface ITipStore
{
    /// <summary>Every tip in order, by the slug of the park or excursion it's about.</summary>
    Task<IReadOnlyDictionary<string, IReadOnlyList<Tip>>> GetAllAsync(CancellationToken ct);

    /// <param name="edit">Tidied and checked.</param>
    Task<TipResult> EditAsync(string slug, Guid id, TipEdit edit, string userId, CancellationToken ct);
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

    public Task<TipResult> EditAsync(string slug, Guid id, TipEdit edit, string userId, CancellationToken ct) => storage.Use(async client =>
    {
        var table = client.GetTableClient(Table);
        // A second try covers a change that lands between the read and the write.
        for (var attempt = 1; ; attempt++)
        {
            var row = await TableStorage.Get(client, Table, slug, id.ToString(), ct);
            var current = row is null ? null : ToTip(row).Content;
            // Already done is also fine: the reply to an earlier try may have been lost.
            if (current == edit.After) return new TipResult(EditStatus.Saved, current);
            if (current != edit.Before) return new TipResult(EditStatus.Conflict, current);
            try
            {
                if (edit.After is not { } after)
                {
                    await table.DeleteEntityAsync(row!, row!.ETag, ct);
                }
                else
                {
                    var last = after.Category == current?.Category
                        ? (double?)null
                        : (await TableStorage.List(client, Table, slug, e => e, ct))
                            .Where(e => e.GetString("category") == after.Category).Select(Position).DefaultIfEmpty(0).Max();
                    var next = ToRow(slug, id, after, row, last + Step, userId, DateTimeOffset.UtcNow);
                    if (row is null) await table.AddEntityAsync(next, ct);
                    else await table.UpdateEntityAsync(next, row.ETag, TableUpdateMode.Replace, ct);
                }
                return new TipResult(EditStatus.Saved, edit.After);
            }
            catch (RequestFailedException ex) when (ex.Status is 404 or 409 or 412 && attempt == 1)
            {
            }
        }
    }, ct);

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
        e.GetString("linkUrl") is { } url ? new TipLink(e.GetString("linkName"), url) : null);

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
        if (old is not null) e["editedAt"] = now.ToString("O");
        return e;
    }

    /// <summary>The import script writes whole numbers, which are stored as another type.</summary>
    private static double Position(TableEntity e) => e.TryGetValue("position", out var p) && p is not null ? Convert.ToDouble(p) : 0;
}
