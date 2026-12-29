using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public interface IGuideStore
{
    /// <summary>Every guide, by the slug of the park or excursion it's about.</summary>
    Task<IReadOnlyDictionary<string, IReadOnlyList<GuideSection>>> GetAllAsync(CancellationToken ct);

    /// <param name="edit">Tidied and checked.</param>
    Task<GuideResult> EditAsync(string slug, GuideEdit edit, string userId, CancellationToken ct);
}

/// <summary>
/// One row per guide, with its sections as JSON. They're all in one partition, because the site shows
/// them all and there are a few hundred at most.
/// </summary>
public sealed class TableGuideStore(TableStorage storage) : IGuideStore
{
    private const string Table = "Guides";
    private const string Partition = "guide";
    /// <summary>A text column holds 32K characters.</summary>
    private const int MaxColumnLength = 32_000;

    public Task<IReadOnlyDictionary<string, IReadOnlyList<GuideSection>>> GetAllAsync(CancellationToken ct) => storage.Use(async client =>
    {
        var rows = await TableStorage.List(client, Table, Partition, e => (e.RowKey, Sections: Sections(e)), ct);
        // Sorted, so the site can tell whether anything changed.
        return (IReadOnlyDictionary<string, IReadOnlyList<GuideSection>>)new SortedDictionary<string, IReadOnlyList<GuideSection>>(
            rows.Where(r => r.Sections.Count > 0).ToDictionary(r => r.RowKey, r => r.Sections), StringComparer.Ordinal);
    }, ct);

    public Task<GuideResult> EditAsync(string slug, GuideEdit edit, string userId, CancellationToken ct) => storage.Use(async client =>
    {
        var table = client.GetTableClient(Table);
        // A second try covers a change that lands between the read and the write.
        for (var attempt = 1; ; attempt++)
        {
            var row = await TableStorage.Get(client, Table, Partition, slug, ct);
            var before = row is null ? [] : Sections(row);
            var result = GuideResult.Apply(before, edit);
            if (result.Status != EditStatus.Saved || ReferenceEquals(result.Sections, before)) return result;

            var json = JsonSerializer.Serialize(result.Sections, ApiJson.Options);
            if (json.Length > MaxColumnLength) return new GuideResult(EditStatus.TooLong, before, null);
            // An emptied guide keeps its row, so `npm run storage:import` doesn't bring an old one back.
            var next = new TableEntity(Partition, slug) { ["sections"] = json, ["editedAt"] = DateTimeOffset.UtcNow.ToString("O"), ["editedBy"] = userId };
            try
            {
                if (row is null) await table.AddEntityAsync(next, ct);
                else await table.UpdateEntityAsync(next, row.ETag, TableUpdateMode.Replace, ct);
                return result;
            }
            catch (RequestFailedException ex) when (ex.Status is 409 or 412 && attempt == 1)
            {
            }
        }
    }, ct);

    private static IReadOnlyList<GuideSection> Sections(TableEntity e) =>
        JsonSerializer.Deserialize<GuideSection[]>(e.GetString("sections") ?? "[]", ApiJson.Options)!;
}
