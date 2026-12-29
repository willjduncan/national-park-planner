using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using ParkPlanner.Api.Functions;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;
using static ParkPlanner.Api.Tests.Requests;

namespace ParkPlanner.Api.Tests;

public class GuideTests
{
    private const string OwnerSignIn = """{"identityProvider":"github","userId":"123","userRoles":["authenticated"]}""";
    private const string Add = """{"after":{"type":"camping","text":"Huts","links":[{"name":"Book","url":"https://example.com"}]}}""";

    private static readonly GuideSection Camping = new("camping", null, "Huts", null);
    private static readonly GuideSection Booking = new("booking", null, null, [new GuideLink("DOC", "https://example.com", null)]);
    private static readonly GuideSection Tides = new("other", "Tides", "Low tide only", null);

    private readonly FakeStore _users = new();
    private readonly FakeGuides _guides = new();
    private readonly GuidesFunction _sut;

    public GuideTests() => _sut = new GuidesFunction(
        _guides,
        new PlaceDirectory([new Place("zion", "US", 0, 0, "NPS", [])]),
        new MemoryCache(new MemoryCacheOptions()),
        new SignedInRequests(_users, NullLogger<SignedInRequests>.Instance),
        NullLogger<GuidesFunction>.Instance);

    [Fact]
    public void Adds_changes_and_removes_one_section()
    {
        Assert.Equal(["camping", "booking"], Keys(Apply([Camping], null, Booking)));
        Assert.Equal("New", Apply([Camping, Booking], Camping, Camping with { Text = "New" }).Sections[0].Text);
        Assert.Equal(["booking"], Keys(Apply([Camping, Booking], Camping, null)));
        Assert.Equal(["camping", "other:tide times"], Keys(Apply([Camping, Tides], Tides, Tides with { Title = "Tide times" })));
    }

    [Fact]
    public void Does_not_undo_a_change_the_person_never_saw()
    {
        var theirs = Camping with { Text = "Theirs" };
        Assert.Equal((EditStatus.Conflict, theirs), Outcome(Apply([theirs], Camping, Camping with { Text = "Mine" })));
        Assert.Equal((EditStatus.Conflict, theirs), Outcome(Apply([theirs], null, Camping)));
        Assert.Equal((EditStatus.Conflict, theirs), Outcome(Apply([theirs], Camping, null)));
        Assert.Equal((EditStatus.Conflict, null), Outcome(Apply([], Camping, Camping with { Text = "Mine" })));
        // A change to another section is not a conflict.
        Assert.Equal(EditStatus.Saved, Apply([theirs, Booking], Booking, null).Status);
    }

    [Fact]
    public void Does_not_let_a_new_title_replace_another_section()
    {
        var food = Tides with { Title = "Food" };
        Assert.Equal((EditStatus.Conflict, food), Outcome(Apply([Tides, food], Tides, Tides with { Title = "FOOD" })));
    }

    [Fact]
    public void Accepts_the_same_edit_twice()
    {
        var renamed = Tides with { Title = "Tide times" };
        foreach (var (before, after) in new (GuideSection?, GuideSection?)[] { (null, Booking), (Camping, null), (Tides, renamed), (Camping, Camping with { Text = "New" }) })
        {
            var once = Apply(before is null ? [] : [before], before, after);
            var twice = Apply(once.Sections, before, after);
            Assert.Equal(EditStatus.Saved, twice.Status);
            Assert.Same(once.Sections, twice.Sections);
        }
    }

    [Theory]
    [InlineData("""{"text":"x"}""")]
    [InlineData("""{"type":"Not An Id","text":"x"}""")]
    [InlineData("""{"type":"camping"}""")]
    [InlineData("""{"type":"camping","text":"  ","links":[]}""")]
    [InlineData("""{"type":"other","text":"x"}""")]
    [InlineData("""{"type":"camping","title":"Mine","text":"x"}""")]
    [InlineData("""{"type":"camping","links":[{"url":"https://example.com"}]}""")]
    [InlineData("""{"type":"camping","links":[{"name":"x","url":"javascript:alert(1)"}]}""")]
    [InlineData("""{"type":"camping","links":[{"name":"x","url":"data:text/html,x"}]}""")]
    [InlineData("""{"type":"camping","links":[{"name":"x","url":"example.com"}]}""")]
    [InlineData("""{"type":"camping","links":"x"}""")]
    public async Task Rejects_a_bad_section(string section)
    {
        Assert.Equal(400, Status(await Edit("zion", $$"""{"after":{{section}}}""")));
        Assert.Empty(_guides.Edits);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("null")]
    [InlineData("""{"before":{"text":"x"}}""")]
    public async Task Rejects_an_edit_of_nothing(string body)
    {
        Assert.Equal(400, Status(await Edit("zion", body)));
        Assert.Empty(_guides.Edits);
    }

    [Theory]
    [InlineData("zion", 200)]
    [InlineData("zion--angels-landing", 200)]
    [InlineData("nowhere", 404)]
    [InlineData("nowhere--hike", 404)]
    [InlineData("zion--a/b", 404)]
    [InlineData("Zion", 404)]
    public async Task Only_has_guides_to_known_parks_and_their_excursions(string slug, int expected) =>
        Assert.Equal(expected, Status(await Edit(slug, Add)));

    [Fact]
    public async Task Only_lets_the_owner_edit()
    {
        Assert.Equal(401, Status(await _sut.Edit(Request(null, Add), "zion", default)));
        _users.IsOwner = false;
        Assert.Equal(403, Status(await Edit("zion", Add)));
        Assert.Empty(_guides.Edits);
    }

    [Fact]
    public async Task Tidies_what_it_saves()
    {
        await Edit("zion", """{"before":{"type":"camping","text":"Old\r\n"},"after":{"type":"camping","text":" New ","links":[{"name":" Book ","url":" https://example.com ","note":" "}]}}""");
        var edit = _guides.Edits.Single();
        Assert.Equal("Old", edit.Before!.Text);
        Assert.Equal("New", edit.After!.Text);
        Assert.Equal(new GuideLink("Book", "https://example.com", null), edit.After.Links!.Single());
    }

    [Theory]
    [InlineData(EditStatus.Conflict, 409)]
    [InlineData(EditStatus.TooLong, 400)]
    public async Task Says_when_an_edit_was_not_saved(EditStatus status, int expected)
    {
        _guides.Next = status;
        Assert.Equal(expected, Status(await Edit("zion", Add)));
    }

    [Fact]
    public async Task Caches_for_readers_but_not_after_an_edit_or_for_someone_signed_in()
    {
        await _sut.Get(Request(null), default);
        await _sut.Get(Request(null), default);
        Assert.Equal(1, _guides.Reads);
        await Edit("zion", Add);
        await _sut.Get(Request(null), default);
        Assert.Equal(2, _guides.Reads);
        var req = Request(Encode(OwnerSignIn));
        await _sut.Get(req, default);
        Assert.Equal(3, _guides.Reads);
        Assert.Equal("no-store", req.HttpContext.Response.Headers.CacheControl);
    }

    private Task<IActionResult> Edit(string slug, string body) => _sut.Edit(Request(Encode(OwnerSignIn), body), slug, default);

    private static GuideResult Apply(IReadOnlyList<GuideSection> sections, GuideSection? before, GuideSection? after) =>
        GuideResult.Apply(sections, new GuideEdit(before, after));

    private static IEnumerable<string> Keys(GuideResult result) => result.Sections.Select(s => s.Key());

    private static (EditStatus, GuideSection?) Outcome(GuideResult result) => (result.Status, result.Current);

    private sealed class FakeGuides : IGuideStore
    {
        public int Reads { get; private set; }
        public EditStatus Next { get; set; } = EditStatus.Saved;
        public List<GuideEdit> Edits { get; } = [];

        public Task<IReadOnlyDictionary<string, IReadOnlyList<GuideSection>>> GetAllAsync(CancellationToken ct)
        {
            Reads++;
            return Task.FromResult<IReadOnlyDictionary<string, IReadOnlyList<GuideSection>>>(new Dictionary<string, IReadOnlyList<GuideSection>>());
        }

        public Task<GuideResult> EditAsync(string slug, GuideEdit edit, string userId, CancellationToken ct)
        {
            Edits.Add(edit);
            return Task.FromResult(new GuideResult(Next, [], null));
        }
    }
}
