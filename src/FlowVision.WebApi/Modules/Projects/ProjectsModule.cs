using FlowVision.Application;
using FlowVision.Domain;
using FlowVision.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace FlowVision.WebApi.Modules.Projects;

internal static class ProjectsModule
{
    public static IServiceCollection AddProjectsModule(this IServiceCollection services)
    {
        services.AddDbContext<FlowDatabase>((provider, options) => options.UseNpgsql(
            provider.GetRequiredService<IConfiguration>().GetConnectionString("FlowVision")
            ?? throw new InvalidOperationException("Configure ConnectionStrings:FlowVision.")));
        services.AddHttpContextAccessor();
        services.AddScoped<PostgresProjects>();
        services.AddScoped<IProposalStore, PostgresProposals>();
        services.AddScoped<IProjectStore>(services =>
        {
            var main = services.GetRequiredService<PostgresProjects>();
            var request = services.GetRequiredService<IHttpContextAccessor>().HttpContext?.Request;
            if (request is null || !request.Query.TryGetValue("proposal", out var value)) return main;
            if (value.Count != 1 || !Guid.TryParse(value[0], out var proposalId))
                throw new ModelException("invalid", "Укажите идентификатор предложения изменений.");
            return new ProposalProjectStore(services.GetRequiredService<IProposalStore>(), main, proposalId);
        });
        services.AddScoped<FlowVision.Application.Projects>();
        services.AddScoped<C4Migration>();
        services.AddScoped<IC4MigrationStore, PostgresC4Migration>();
        services.AddScoped<ModelBatches>();
        services.AddScoped<IModelBatchStore, PostgresModelBatches>();
        services.AddScoped<Proposals>();
        return services;
    }
}
