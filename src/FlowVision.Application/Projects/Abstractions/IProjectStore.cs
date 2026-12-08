using FlowVision.Domain;

namespace FlowVision.Application;

/// <summary>Persistence port for atomic project editing and immutable snapshots.</summary>
public interface IProjectStore
{
    Task<ProjectSummary[]> List(CancellationToken ct);
    Task Add(Project project, CancellationToken ct);
    Task<Project?> Read(Guid id, Guid? version, CancellationToken ct);
    Task<bool> Save(Project project, int expectedRevision, CancellationToken ct);
    Task<VersionSummary[]> Versions(Guid id, CancellationToken ct);
    Task<bool> Publish(Project snapshot, VersionSummary version, CancellationToken ct);
}
