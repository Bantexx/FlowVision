using System.Text.Json.Serialization;

namespace FlowVision.Domain;

/// <summary>The transport of a directed relationship. Other covers data and messaging links.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum RelationshipProtocol
{
    Other,
    Http,
    Grpc,
}
