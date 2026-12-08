using FlowVision.Domain;
using FlowVision.Infrastructure;

namespace FlowVision.WebApi.Infrastructure;

/// <summary>Maps domain failures to RFC 7807 responses and exposes the readiness probe.</summary>
public static class ApiInfrastructure
{
    public static IApplicationBuilder UseModelExceptions(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        try
        {
            await next();
        }
        catch (ModelException error)
        {
            var status = error.Code switch { "not_found" => 404, "conflict" or "dependencies" => 409, _ => 400 };
            await Results.Problem(statusCode: status, detail: error.Message,
                extensions: new Dictionary<string, object?>
                {
                    ["code"] = error.Code,
                    ["dependencies"] = error.Dependencies,
                    ["traceId"] = context.TraceIdentifier,
                }).ExecuteAsync(context);
        }
    });

    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/health/ready", async (FlowDatabase db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct) ? Results.Ok() : Results.StatusCode(503));
        return app;
    }
}
