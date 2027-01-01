using Microsoft.Azure.Functions.Worker.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ParkPlanner.Api.Services;

var builder = FunctionsApplication.CreateBuilder(args);
builder.ConfigureFunctionsWebApplication();

builder.Services.AddMemoryCache();
builder.Services.AddSingleton(TimeProvider.System);

builder.Services.AddSingleton(PlaceDirectory.Load());

// Each source needs its own name: they share an interface, and the default name comes from it.
// A missing key only costs that source's alerts (see ConditionsService), so it isn't fatal here.
builder.Services.AddHttpClient<IAlertSource, NpsAlertSource>("nps", http =>
    Configure(http, "https://developer.nps.gov/api/v1/", builder.Configuration["NPS_API_KEY"]));
builder.Services.AddHttpClient<IAlertSource, DocAlertSource>("doc", http =>
    Configure(http, "https://api.doc.govt.nz/", builder.Configuration["DOC_API_KEY"]));

builder.Services.AddHttpClient<IWeatherClient, OpenMeteoClient>(http =>
{
    http.BaseAddress = new Uri("https://api.open-meteo.com/v1/");
    http.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddTransient<ConditionsService>();

builder.Services.AddSingleton(TableStorage.Connect(builder.Configuration["STORAGE_CONNECTION"]));
builder.Services.AddSingleton<IProfileStore, TableProfileStore>();
builder.Services.AddSingleton<IPhotoFiles>(BlobPhotoFiles.Connect(builder.Configuration["STORAGE_CONNECTION"]));
builder.Services.AddSingleton<ITipStore, TableTipStore>();
builder.Services.AddSingleton<IExcursionStore, TableExcursionStore>();
builder.Services.AddSingleton<SharedReads>();
builder.Services.AddSingleton<SignedInRequests>();
builder.Services.AddSingleton<ProfileService>();

builder.Build().Run();

static void Configure(HttpClient http, string baseUrl, string? key)
{
    http.BaseAddress = new Uri(baseUrl);
    http.DefaultRequestHeaders.UserAgent.ParseAdd("national-park-planner");
    if (!string.IsNullOrWhiteSpace(key)) http.DefaultRequestHeaders.Add("X-Api-Key", key.Trim());
    http.Timeout = TimeSpan.FromSeconds(10);
}
