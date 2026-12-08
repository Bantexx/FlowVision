using System.Text.Json.Serialization;

namespace FlowVision.Domain;

/// <summary>The architectural role of a component.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ComponentKind
{
    Service,
    Storage,
    Queue,
    Gateway,
    Interface,
    External,
    Module,
}

/// <summary>The lifecycle state of a component.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum ComponentStatus
{
    Active,
    Deprecated,
    Planned,
    Removed,
}

/// <summary>A named element of the shared project model.</summary>
public sealed record Component(
    Guid Id,
    string Name,
    string Description,
    Guid? ParentId,
    ComponentKind Kind = ComponentKind.Service,
    ComponentStatus Status = ComponentStatus.Active,
    Guid? BlockId = null,
    C4Type? C4Type = null);
