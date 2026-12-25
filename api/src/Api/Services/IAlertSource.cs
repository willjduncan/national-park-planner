using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>One provider of park alerts. A new country adds one of these.</summary>
public interface IAlertSource
{
    /// <summary>Matches <see cref="Place.Source"/>.</summary>
    string Name { get; }

    Task<IReadOnlyList<ParkAlert>> GetAlertsAsync(Place place, CancellationToken ct);
}
