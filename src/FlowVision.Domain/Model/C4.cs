using System.Text.Json.Serialization;

namespace FlowVision.Domain;

/// <summary>Architectural classification independent of the element's role.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<C4Type>))]
public enum C4Type { Person, System, Application, DataStore, Component }

/// <summary>The architectural level and purpose of a view.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<C4ViewKind>))]
public enum C4ViewKind { Landscape, SystemContext, Containers, Components, ComponentDetail }

/// <summary>The edited element and affected references after a change of owner.</summary>
public sealed record ComponentMove(Component Component, Diagram[] Diagrams, Flow[] Flows);
