using FlowVision.Domain;

namespace FlowVision.Actuality;

/// <summary>Reads a component from the active project context, including a published version or proposal.</summary>
public interface IProjectComponentReader
{
    /// <summary>Returns the component's revision and binding, or reports a missing project, version, or component.</summary>
    Task<ComponentRevision> Read(Guid projectId, Guid componentId, Guid? versionId, CancellationToken ct);
}

/// <summary>Project state needed by the review journal. A publication has a cutoff for visible notes.</summary>
public sealed record ComponentRevision(int Revision, CodeBinding? Binding, DateTimeOffset? PublishedAt);
