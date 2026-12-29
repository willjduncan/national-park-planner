using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

/// <summary>One person, "will", who signs in as github/123.</summary>
internal sealed class FakeStore : IProfileStore
{
    public bool IsPrivate { get; set; }
    public bool IsOwner { get; set; } = true;
    public bool IsDown { get; set; }
    public StoredHistory History { get; set; } = new([], [], []);
    public int HistoryReads { get; private set; }
    public EditResult NextEdit { get; set; } = new(EditStatus.Saved, null);
    public List<(string User, string Record, Editable Before, Editable After)> Edits { get; } = [];

    private StoredUser Will => new("u1", "will", "Will", IsPrivate, "https://photos/u1/", IsOwner);

    public Task<StoredUser?> FindUserAsync(string handle, CancellationToken ct) =>
        Task.FromResult(handle == "will" ? Will : null);

    public Task<StoredUser?> FindUserAsync(SignIn signIn, CancellationToken ct) =>
        IsDown ? throw new StoreUnavailableException("down") : Task.FromResult(signIn == new SignIn("github", "123") ? Will : null);

    public Task<StoredHistory> GetHistoryAsync(string userId, CancellationToken ct)
    {
        HistoryReads++;
        return Task.FromResult(History);
    }

    public Task<EditResult> EditVisitAsync(string userId, string place, Editable before, Editable after, CancellationToken ct) =>
        Edit(userId, $"visit {place}", before, after);

    public Task<EditResult> EditOutingAsync(string userId, string outingId, Editable before, Editable after, CancellationToken ct) =>
        Edit(userId, $"outing {outingId}", before, after);

    private Task<EditResult> Edit(string userId, string record, Editable before, Editable after)
    {
        Edits.Add((userId, record, before, after));
        return Task.FromResult(NextEdit with { Current = NextEdit.Current ?? after });
    }
}
