using System.Net;
using System.Text;
using Microsoft.Extensions.Caching.Memory;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

public class DocAlertSourceTests
{
    private const string Json = """
        [
          {"assetId":"a-1","name":"Hut Track","alerts":[
            {"displayDate":"1 June 2026","heading":"Pest control","detail":"<p>Keep dogs&nbsp;away.</p> <a href='x'>More</a>"},
            {"displayDate":"1 June 2026","heading":"Bridge &amp; track closed","detail":"<p>Slip.</p>"}]},
          {"assetId":"b-2","name":"Falls Walk","alerts":[
            {"displayDate":"1 June 2026","heading":"Pest control","detail":"<p>Keep dogs&nbsp;away.</p> <a href='x'>More</a>"}]},
          {"assetId":"c-3","name":"Elsewhere","alerts":[{"displayDate":"","heading":"Other park","detail":""}]},
          {"assetId":"d-4","name":"Arthur’s Walk ","alerts":[{"displayDate":"","heading":"Arthur's Walk bridge damage","detail":""}]}
        ]
        """;

    private readonly FakeHandler _http = new();
    private readonly DocAlertSource _sut;

    public DocAlertSourceTests() => _sut = new DocAlertSource(
        new HttpClient(_http) { BaseAddress = new Uri("https://api.doc.govt.nz/") }, new MemoryCache(new MemoryCacheOptions()));

    [Fact]
    public async Task Shows_a_repeated_notice_once_as_plain_text()
    {
        var alerts = await _sut.GetAlertsAsync(new Place("nz-x", "NZ", 0, 0, "DOC", ["a-1", "b-2"]), default);

        Assert.Equal(
        [
            new ParkAlert("Hut Track: Bridge & track closed", "Slip.", "Track alert", "https://www.doc.govt.nz/link/a1.aspx"),
            new ParkAlert("Pest control", "Keep dogs away. More Affects: Falls Walk, Hut Track.", "Track alert", "https://www.doc.govt.nz/link/a1.aspx"),
        ], alerts);
    }

    [Fact]
    public async Task Does_not_repeat_the_track_name_in_the_title()
    {
        var alerts = await _sut.GetAlertsAsync(new Place("nz-x", "NZ", 0, 0, "DOC", ["d-4"]), default);
        Assert.Equal("Arthur's Walk bridge damage", Assert.Single(alerts).Title);
    }

    [Fact]
    public async Task Parks_share_one_request()
    {
        await _sut.GetAlertsAsync(new Place("nz-x", "NZ", 0, 0, "DOC", ["a-1"]), default);
        Assert.Empty(await _sut.GetAlertsAsync(new Place("nz-y", "NZ", 0, 0, "DOC", ["z-9"]), default));
        Assert.Equal(["/v1/tracks/alerts"], _http.Paths);
    }

    private sealed class FakeHandler : HttpMessageHandler
    {
        public List<string> Paths { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Paths.Add(request.RequestUri!.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Json, Encoding.UTF8, "application/json"),
            });
        }
    }
}
