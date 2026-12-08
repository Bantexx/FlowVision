using System.Text.Json.Serialization;
using FlowVision.Actuality;
using FlowVision.Infrastructure;
using FlowVision.WebApi.Infrastructure;
using FlowVision.WebApi.Modules.Projects;
using Microsoft.EntityFrameworkCore;

var migrateOnly = args.Contains("--migrate", StringComparer.Ordinal);
var builder = WebApplication.CreateBuilder(args.Where(arg => arg != "--migrate").ToArray());
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();
builder.Services.AddProjectsModule();
builder.Services.AddActualityModule<ProjectComponentReader>();

var app = builder.Build();
if (migrateOnly || app.Configuration.GetValue<bool>("MigrateOnStart"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<FlowDatabase>().Database.MigrateAsync();
    if (migrateOnly) return;
}

app.Logger.LogInformation("FlowVision {Version} started", typeof(Program).Assembly.GetName().Version);
app.UseExceptionHandler();
app.UseModelExceptions();
app.UseStatusCodePages();
app.MapOpenApi();
app.MapHealthEndpoints();
app.MapProjectEndpoints();
app.MapActualityModule();
app.Map("/api/{**path}", () => Results.Problem(statusCode: 404));

if (Directory.Exists(app.Environment.WebRootPath))
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
    app.MapFallbackToFile("index.html");
}
await app.RunAsync();

public partial class Program;
