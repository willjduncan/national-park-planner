using System.Text.Json;
using System.Text.Json.Serialization;

namespace ParkPlanner.Api;

public static class ApiJson
{
    /// <summary>Leaves out empty fields, which the site reads as "not set".</summary>
    public static readonly JsonSerializerOptions Options =
        new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
}
