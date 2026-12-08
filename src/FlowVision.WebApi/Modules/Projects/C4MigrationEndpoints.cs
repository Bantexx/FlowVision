using FlowVision.Application;

namespace FlowVision.WebApi.Modules.Projects;

internal static class C4MigrationEndpoints
{
    public static void MapC4MigrationEndpoints(this RouteGroupBuilder project)
    {
        var migration = project.MapGroup("/c4-migration");
        migration.MapGet("", (Guid id, C4Migration service, CancellationToken ct) => service.Report(id, ct));
        migration.MapPost("/preview", (Guid id, C4MigrationPlan plan, C4Migration service, CancellationToken ct) =>
            service.Preview(id, plan, ct));
        migration.MapPost("/apply", (Guid id, C4MigrationPlan plan, C4Migration service, CancellationToken ct) =>
            service.Apply(id, plan, ct));
        migration.MapPost("/{operationId:guid}/restore", (Guid id, Guid operationId, ChangeRevision input,
            C4Migration service, CancellationToken ct) => service.Restore(id, operationId, input.Revision, ct));
    }
}
