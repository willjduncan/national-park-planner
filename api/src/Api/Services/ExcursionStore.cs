using System.Text.Json;
using Azure.Data.Tables;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public interface IExcursionStore
{
    /// <summary>Every excursion, by its slug.</summary>
    Task<IReadOnlyDictionary<string, ExcursionContent>> GetAllAsync(CancellationToken ct);

    Task<bool> ExistsAsync(string slug, CancellationToken ct);

    /// <param name="edit">Tidied and checked.</param>
    Task<EditResult<ExcursionContent>> EditAsync(string slug, Edit<ExcursionContent> edit, string userId, CancellationToken ct);
}

/// <summary>One row per excursion, in the partition of its park, or of its country outside the parks. The table is described in docs/PLAN.md.</summary>
public sealed class TableExcursionStore(TableStorage storage) : IExcursionStore
{
    private const string Table = "Excursions";

    /// <remarks>Reads the whole table: the site shows them all, and there are a few hundred.</remarks>
    public Task<IReadOnlyDictionary<string, ExcursionContent>> GetAllAsync(CancellationToken ct) => storage.Use(async client =>
    {
        var all = new SortedDictionary<string, ExcursionContent>(StringComparer.Ordinal);
        await foreach (var e in client.GetTableClient(Table).QueryAsync<TableEntity>(cancellationToken: ct)) all[e.RowKey] = ToContent(e);
        return (IReadOnlyDictionary<string, ExcursionContent>)all;
    }, ct);

    public Task<bool> ExistsAsync(string slug, CancellationToken ct) =>
        storage.Use(async client => await TableStorage.Get(client, Table, PlaceOf(slug), slug, ct) is not null, ct);

    public Task<EditResult<ExcursionContent>> EditAsync(string slug, Edit<ExcursionContent> edit, string userId, CancellationToken ct) =>
        storage.Edit(Table, PlaceOf(slug), slug, edit, ToContent,
            (_, old, after) => Task.FromResult(ToRow(slug, after, old, userId, DateTimeOffset.UtcNow)),
            async client =>
            {
                if (edit.After is not null) return null;
                // Anyone's: outings are kept by person, so this looks through all of them. Deleting is rare.
                var logged = client.GetTableClient("Outings").QueryAsync<TableEntity>(TableClient.CreateQueryFilter($"excursionId eq {slug}"), cancellationToken: ct);
                await foreach (var _ in logged) return "It has outings. Delete those first.";
                return (await TableStorage.List(client, "Tips", slug, e => e.RowKey, ct)).Count > 0 ? "It has links or tips. Delete those first." : null;
            }, ct);

    private static string PlaceOf(string slug) => slug.Split("--")[0];

    public static ExcursionContent ToContent(TableEntity e) => new ExcursionContent(
        e.GetString("name"),
        e.GetString("type"),
        e.GetString("style"),
        e.GetString("route"),
        TableStorage.Number(e, "miles"),
        TableStorage.Number(e, "gainFt"),
        TableStorage.Number(e, "estHours"),
        e.GetString("days"),
        e.GetString("permit"),
        e.GetString("bestMonths")?.Split(',').Select(int.Parse).ToArray(),
        e.GetString("alltrails"),
        e.GetString("guide"),
        e.GetString("area"),
        e.GetString("regions") is { } regions ? JsonSerializer.Deserialize<string[]>(regions) : null,
        TableStorage.Number(e, "lat") is { } lat && TableStorage.Number(e, "lng") is { } lng ? new MapPoint(lat, lng) : null).Tidy();

    /// <param name="old">The row being changed, whose author and creation time stay.</param>
    public static TableEntity ToRow(string slug, ExcursionContent excursion, TableEntity? old, string userId, DateTimeOffset now)
    {
        var e = old ?? new TableEntity(PlaceOf(slug), slug) { ["createdBy"] = userId, ["createdAt"] = now.ToString("O") };
        TableStorage.Set(e, "name", excursion.Name);
        TableStorage.Set(e, "type", excursion.Type);
        TableStorage.Set(e, "style", excursion.Style);
        TableStorage.Set(e, "route", excursion.Route);
        TableStorage.Set(e, "miles", excursion.Miles);
        TableStorage.Set(e, "gainFt", excursion.GainFt);
        TableStorage.Set(e, "estHours", excursion.EstHours);
        TableStorage.Set(e, "days", excursion.Days);
        TableStorage.Set(e, "permit", excursion.Permit);
        TableStorage.Set(e, "bestMonths", excursion.BestMonths is { } months ? string.Join(',', months) : null);
        TableStorage.Set(e, "alltrails", excursion.Alltrails);
        TableStorage.Set(e, "guide", excursion.Guide);
        TableStorage.Set(e, "area", excursion.Area);
        TableStorage.Set(e, "regions", excursion.Regions is { } regions ? JsonSerializer.Serialize(regions) : null);
        TableStorage.Set(e, "lat", excursion.Location?.Lat);
        TableStorage.Set(e, "lng", excursion.Location?.Lng);
        if (old is not null) e["editedAt"] = now.ToString("O");
        return e;
    }
}
