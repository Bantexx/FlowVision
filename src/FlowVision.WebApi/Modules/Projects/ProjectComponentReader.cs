using FlowVision.Actuality;
using FlowVision.Application;
using FlowVision.Domain;

namespace FlowVision.WebApi.Modules.Projects;

internal sealed class ProjectComponentReader(IProjectStore projects) : IProjectComponentReader
{
    public async Task<ComponentRevision> Read(Guid projectId, Guid componentId, Guid? versionId, CancellationToken ct)
    {
        var project = await projects.Read(projectId, versionId, ct)
            ?? throw ModelException.Missing(versionId.HasValue ? "Версия" : "Проект");
        project.Component(componentId);
        var binding = project.CodeBindings.Find(item => item.ComponentId == componentId);
        var publishedAt = versionId is Guid version
            ? (await projects.Versions(projectId, ct)).Single(item => item.Id == version).PublishedAt
            : (DateTimeOffset?)null;
        return new ComponentRevision(project.Revision, binding, publishedAt);
    }
}
