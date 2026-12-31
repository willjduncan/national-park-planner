using static ParkPlanner.Api.Tests.Requests;
using Azure.Data.Tables;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using ParkPlanner.Api.Functions;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

public class PhotosFunctionTests
{
    private const string OwnerSignIn = """{"identityProvider":"github","userId":"123","userRoles":["anonymous","authenticated"]}""";
    private const string StrangerSignIn = """{"identityProvider":"github","userId":"999","userRoles":["anonymous","authenticated"]}""";
    private const string OutingId = "7f3c0000-0000-4000-8000-000000000002";
    private const string Move = $$"""{"before":{"place":"zion","outing":"{{OutingId}}"},"after":{"place":"zion"} }""";
    private const string Delete = """{"before":{"place":"zion"}}""";
    private const string Cover = $$"""{"before":{},"after":{"photo":"{{OutingId}}"} }""";
    private static readonly Guid Id = Guid.Parse("7f3c0000-0000-4000-8000-000000000001");
    private static readonly byte[] Picture = PhotoResizerTests.Picture(1600, 1200);

    private sealed class FakeFiles : IPhotoFiles
    {
        public List<string> Log { get; } = [];
        public bool IsDown { get; set; }

        public Task SaveAsync(string userId, Guid photo, IReadOnlyDictionary<int, byte[]> files, CancellationToken ct) =>
            Add($"save {userId}/{photo}: {string.Join(",", files.Keys.Order())}");

        public Task DeleteAsync(string userId, Guid photo, CancellationToken ct) => Add($"delete {userId}/{photo}");

        private Task Add(string line)
        {
            if (IsDown) throw new StoreUnavailableException("down");
            Log.Add(line);
            return Task.CompletedTask;
        }
    }

    private readonly FakeStore _store = new();
    private readonly FakeFiles _files = new();
    private readonly PhotosFunction _sut;

    public PhotosFunctionTests() => _sut = new PhotosFunction(
        _store, _files,
        new ProfileService(_store, new PlaceDirectory([]), new MemoryCache(new MemoryCacheOptions())),
        new SignedInRequests(_store, NullLogger<SignedInRequests>.Instance));

    [Theory]
    [InlineData(null, 401)]
    [InlineData(StrangerSignIn, 403)]
    public async Task Only_changes_the_signed_in_persons_photos(string? signIn, int expected)
    {
        var header = signIn is null ? null : Encode(signIn);
        Assert.Equal(expected, Status(await _sut.Upload(Image(header, Picture, "?place=zion"), Id, default)));
        Assert.Equal(expected, Status(await _sut.Edit(Request(header, Move), Id, default)));
        Assert.Equal(expected, Status(await _sut.EditVisitCover(Request(header, Cover), "zion", default)));
        Assert.Equal(expected, Status(await _sut.EditOutingCover(Request(header, Cover), Id, default)));
        Assert.Empty(_files.Log);
        Assert.Empty(_store.Photos);
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public async Task Saves_the_files_and_the_photo()
    {
        Assert.Equal(200, Status(await Upload(Picture, $"?place=zion&outing={OutingId}&takenAt=2021-06-15T11:53&name=IMG_1.jpeg")));
        Assert.Equal([$"save u1/{Id}: 480,1024,1600"], _files.Log);
        Assert.Equal([new StoredPhoto(new Photo(Id.ToString(), "zion", OutingId, "2021-06-15T11:53", null, 1600, 1200), "IMG_1.jpeg")], _store.Photos);
    }

    [Fact]
    public async Task Adds_a_photo_once_when_it_is_sent_twice()
    {
        await Upload(Picture, "?place=zion");
        Assert.Equal(200, Status(await Upload(Picture, "?place=zion")));
        Assert.Single(_files.Log);
        Assert.Single(_store.Photos);
    }

    [Fact]
    public async Task Never_adds_a_photo_without_its_files()
    {
        _files.IsDown = true;
        Assert.Equal(503, Status(await Upload(Picture, "?place=zion")));
        Assert.Empty(_store.Photos);
    }

    [Theory]
    [InlineData("")]
    [InlineData("?place=../zion")]
    [InlineData("?place=zion&outing=mine")]
    [InlineData("?place=zion&outing=7F3C0000-0000-4000-8000-000000000002")] // Not how it's stored.
    [InlineData("?place=zion&takenAt=yesterday")]
    [InlineData("?place=zion&takenAt=2021-02-30")]
    [InlineData("?place=zion&takenAt=0001-01-01T00:00")]
    public async Task Rejects_bad_details(string query)
    {
        Assert.Equal(400, Status(await Upload(Picture, query)));
        Assert.Empty(_files.Log);
    }

    [Fact]
    public async Task Rejects_a_park_or_outing_the_person_does_not_have()
    {
        _store.PhotoProblem = "That outing is gone.";
        Assert.Equal(400, Status(await Upload(Picture, "?place=zion")));
        Assert.Empty(_files.Log);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)] // A proxy may leave the length out.
    public async Task Rejects_a_file_that_is_too_big(bool saysLength)
    {
        var req = Image(Encode(OwnerSignIn), new byte[PhotosFunction.MaxFileBytes + 1], "?place=zion");
        if (!saysLength) req.ContentLength = null;
        Assert.Equal(413, Status(await _sut.Upload(req, Id, default)));
    }

    [Fact]
    public async Task Rejects_a_file_that_is_not_a_photo()
    {
        Assert.Equal(400, Status(await Upload("hello"u8.ToArray(), "?place=zion")));
        Assert.Empty(_files.Log);
        Assert.Empty(_store.Photos);
    }

    [Fact]
    public async Task Moves_a_photo_and_keeps_its_files()
    {
        Assert.Equal(200, Status(await _sut.Edit(Request(Encode(OwnerSignIn), Move), Id, default)));
        Assert.Equal([("u1", $"photo {Id}", new Edit<PhotoContent>(new("zion", OutingId), new("zion", null)))], _store.Edits);
        Assert.Empty(_files.Log);
    }

    [Theory]
    [InlineData(EditStatus.Saved, 1)]
    [InlineData(EditStatus.Conflict, 0)]
    public async Task Deletes_the_files_only_once_the_photo_is_gone(EditStatus status, int deleted)
    {
        _store.NextStatus = status;
        await _sut.Edit(Request(Encode(OwnerSignIn), Delete), Id, default);
        Assert.Equal(deleted, _files.Log.Count);
    }

    [Fact]
    public async Task Never_adds_a_photo_by_editing_it() =>
        Assert.Equal(400, Status(await _sut.Edit(Request(Encode(OwnerSignIn), """{"after":{"place":"zion"}}"""), Id, default)));

    [Fact]
    public async Task Chooses_covers()
    {
        await _sut.EditVisitCover(Request(Encode(OwnerSignIn), Cover), "zion", default);
        await _sut.EditOutingCover(Request(Encode(OwnerSignIn), $$"""{"before":{"photo":"{{OutingId}}"},"after":{} }"""), Id, default);
        Assert.Equal(
            [
                ("u1", "cover of zion", new Edit<CoverContent>(new(null), new(OutingId))),
                ("u1", $"cover of {Id}", new Edit<CoverContent>(new(OutingId), new(null))),
            ],
            _store.Edits);
    }

    [Theory]
    [InlineData("""{"before":{}}""")] // Anywhere else, this deletes. Here that would be the whole visit or outing.
    [InlineData("""{"after":{}}""")]
    [InlineData("""{"before":{},"after":{"photo":"mine"}}""")]
    public async Task Rejects_a_bad_cover(string body)
    {
        Assert.Equal(400, Status(await _sut.EditVisitCover(Request(Encode(OwnerSignIn), body), "zion", default)));
        Assert.Equal(400, Status(await _sut.EditOutingCover(Request(Encode(OwnerSignIn), body), Id, default)));
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public void Loses_nothing_in_storage()
    {
        var now = new DateTimeOffset(2026, 12, 31, 9, 0, 0, TimeSpan.Zero);
        var photo = new StoredPhoto(new Photo(Id.ToString(), "zion", OutingId, "2021-06-15T11:53", null, 1600, 1200), "IMG_1.jpeg");
        var row = TableProfileStore.ToRow("u1", photo, now);
        Assert.Equal(photo, TableProfileStore.ToPhoto(row));
        Assert.StartsWith("2026-12-31T09:00", row.GetString("createdAt"));
        Assert.Equal(new PhotoContent("zion", OutingId), TableProfileStore.ToPhotoContent(row, new HashSet<string> { OutingId }));
        // Its outing was deleted, so it's just of the park, which is also what the page shows.
        Assert.Equal(new PhotoContent("zion", null), TableProfileStore.ToPhotoContent(row, new HashSet<string>()));

        TableProfileStore.ApplyTo(row, new PhotoContent("arches", null));
        Assert.Equal(photo with { Photo = photo.Photo with { Place = "arches", Outing = null } }, TableProfileStore.ToPhoto(row));

        var visit = TableProfileStore.ApplyTo(new TableEntity("u1", "zion") { ["notes"] = "Go", ["coverPhotoId"] = "p" }, new CoverContent(null), now);
        Assert.Equal(["editedAt", "notes"], visit.Keys.Except(["PartitionKey", "RowKey"]).Order());
    }

    private Task<IActionResult> Upload(byte[] file, string query) => _sut.Upload(Image(Encode(OwnerSignIn), file, query), Id, default);

    private static HttpRequest Image(string? principal, byte[] file, string query)
    {
        var req = Request(principal);
        (req.Method, req.ContentType, req.ContentLength, req.Body, req.QueryString) = ("PUT", "image/jpeg", file.Length, new MemoryStream(file), new QueryString(query));
        return req;
    }
}
