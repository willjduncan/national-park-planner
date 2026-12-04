using Microsoft.Azure.Functions.Worker.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ParkPlanner.Api.Services;

var builder = FunctionsApplication.CreateBuilder(args);
builder.ConfigureFunctionsWebApplication();

builder.Services.AddMemoryCache();
builder.Services.AddSingleton(TimeProvider.System);

builder.Services.AddHttpClient<INpsClient, NpsClient>(http =>
{
    http.BaseAddress = new Uri("https://developer.nps.gov/api/v1/");
    http.DefaultRequestHeaders.Add("X-Api-Key", builder.Configuration["NPS_API_KEY"]
        ?? throw new InvalidOperationException("NPS_API_KEY is not configured."));
    http.DefaultRequestHeaders.UserAgent.ParseAdd("national-park-planner");
    http.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddHttpClient<IWeatherClient, OpenMeteoClient>(http =>
{
    http.BaseAddress = new Uri("https://api.open-meteo.com/v1/");
    http.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddTransient<ConditionsService>();

builder.Build().Run();
