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
    public List<StoredPhoto> Photos { get; } = [];
    public string? PhotoProblem { get; set; }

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

    public Task<EditResult<CoverContent>> EditVisitCoverAsync(string userId, string place, Edit<CoverContent> edit, CancellationToken ct) =>
        Save(userId, $"cover of {place}", edit);

    public Task<EditResult<CoverContent>> EditOutingCoverAsync(string userId, Guid id, Edit<CoverContent> edit, CancellationToken ct) =>
        Save(userId, $"cover of {id}", edit);

    public Task<EditResult<RankingContent>> EditRankingAsync(string userId, string country, Edit<RankingContent> edit, CancellationToken ct) =>
        Save(userId, $"ranking {country}", edit);

    public Task<Photo?> FindPhotoAsync(string userId, Guid id, CancellationToken ct) =>
        Task.FromResult(Photos.Select(p => p.Photo).FirstOrDefault(p => p.Id == id.ToString()));

    public Task<string?> PhotoProblemAsync(string userId, PhotoContent content, CancellationToken ct) => Task.FromResult(PhotoProblem);

    public Task<Photo> AddPhotoAsync(string userId, StoredPhoto photo, CancellationToken ct)
    {
        Photos.Add(photo);
        return Task.FromResult(photo.Photo);
    }

    public Task<EditResult<PhotoContent>> EditPhotoAsync(string userId, Guid id, Edit<PhotoContent> edit, CancellationToken ct) =>
        Save(userId, $"photo {id}", edit);

    private Task<EditResult<T>> Save<T>(string userId, string record, Edit<T> edit) where T : class
    {
        Edits.Add((userId, record, edit));
        return Task.FromResult(new EditResult<T>(NextStatus, edit.After, NextStatus == EditStatus.Refused ? "No." : null));
    }
}
