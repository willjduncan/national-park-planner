using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

internal sealed class FakeExcursions(params string[] slugs) : IExcursionStore
{
    public int Reads { get; private set; }
    public List<(string Slug, Edit<ExcursionContent> Edit)> Edits { get; } = [];

    public Task<IReadOnlyDictionary<string, ExcursionContent>> GetAllAsync(CancellationToken ct)
    {
        Reads++;
        return Task.FromResult<IReadOnlyDictionary<string, ExcursionContent>>(new Dictionary<string, ExcursionContent>());
    }

    public Task<bool> ExistsAsync(string slug, CancellationToken ct) => Task.FromResult(slugs.Contains(slug));

    public Task<EditResult<ExcursionContent>> EditAsync(string slug, Edit<ExcursionContent> edit, string userId, CancellationToken ct)
    {
        Edits.Add((slug, edit));
        return Task.FromResult(new EditResult<ExcursionContent>(EditStatus.Saved, edit.After));
    }
}
