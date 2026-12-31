using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

/// <summary>One person, "owner", who signs in as github/123.</summary>
internal sealed class FakeStore : IProfileStore
{
    public bool IsPrivate { get; set; }
    public bool IsOwner { get; set; } = true;
    public bool IsDown { get; set; }
    public StoredHistory History { get; set; } = new([], [], []);
    public int HistoryReads { get; private set; }
    public EditStatus NextStatus { get; set; } = EditStatus.Saved;
    public List<(string User, string Record, object Edit)> Edits { get; } = [];

    private StoredUser Owner => new("u1", "owner", "Owner", IsPrivate, "https://photos/u1/", IsOwner);

    public Task<StoredUser?> FindUserAsync(string handle, CancellationToken ct) =>
        Task.FromResult(handle == "owner" ? Owner : null);

    public Task<StoredUser?> FindUserAsync(SignIn signIn, CancellationToken ct) =>
        IsDown ? throw new StoreUnavailableException("down") : Task.FromResult(signIn == new SignIn("github", "123") ? Owner : null);

    public Task<StoredHistory> GetHistoryAsync(string userId, CancellationToken ct)
    {
        HistoryReads++;
        return Task.FromResult(History);
    }

    public Task<EditResult<VisitContent>> EditVisitAsync(string userId, string place, Edit<VisitContent> edit, CancellationToken ct) =>
        Save(userId, $"visit {place}", edit);

    public Task<EditResult<OutingContent>> EditOutingAsync(string userId, Guid id, Edit<OutingContent> edit, CancellationToken ct) =>
        Save(userId, $"outing {id}", edit);

    private Task<EditResult<T>> Save<T>(string userId, string record, Edit<T> edit) where T : class
    {
        Edits.Add((userId, record, edit));
        return Task.FromResult(new EditResult<T>(NextStatus, edit.After, NextStatus == EditStatus.Refused ? "No." : null));
    }
}
