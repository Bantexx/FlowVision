using System.Security.Claims;
using System.Threading.RateLimiting;
using FlowVision.Application;
using FlowVision.Actuality;
using FlowVision.Infrastructure;
using FlowVision.WebApi.Modules.Projects;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace FlowVision.WebApi.Infrastructure;

/// <summary>Cookie sessions and application-wide authorization for project and review endpoints.</summary>
internal static class Access
{
    private const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;

    internal static void AddAccess(this IServiceCollection services)
    {
        services.AddScoped<Accounts>();
        services.AddScoped<IAccessMode>(provider => provider.GetRequiredService<Accounts>());
        services.AddAuthentication(Scheme).AddCookie(options =>
        {
            options.Cookie.Name = "FlowVision.Session";
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.ExpireTimeSpan = TimeSpan.FromHours(12);
            options.SlidingExpiration = false;
        });
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy("login", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "local",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 15, Window = TimeSpan.FromMinutes(1) }));
        });
    }

    internal static async Task UseAccess(this WebApplication app)
    {
        if (app.Configuration["Access:AdminPassword"] is { Length: > 0 } password)
        {
            await using var scope = app.Services.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<Accounts>().Seed(password, CancellationToken.None);
        }
        app.UseAuthentication();
        app.UseRateLimiter();
        app.MapPost("/api/login", async (Credentials input, Accounts accounts, HttpContext context, CancellationToken ct) =>
        {
            var account = await accounts.Authenticate(input, ct);
            if (account == null) return Results.Problem(statusCode: 401, detail: "Неверный логин или пароль.");
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, account.Id.ToString()),
                new Claim("stamp", account.Stamp.ToString())], Scheme);
            await context.SignInAsync(Scheme, new ClaimsPrincipal(identity));
            return Results.Ok(account.Public);
        }).RequireRateLimiting("login");

        app.MapPost("/api/logout", async (HttpContext context) =>
        {
            await context.SignOutAsync(Scheme);
            return Results.Ok(new { });
        });

        var api = app.MapGroup("").AddEndpointFilter(Authorize);
        api.MapProjectEndpoints();
        api.MapActualityModule();
        api.MapGet("/api/session", (HttpContext ctx) => new { user = Current(ctx), open = Current(ctx) == null });
        var users = api.MapGroup("/api/admin/users");
        users.MapGet("", (Accounts accounts, CancellationToken ct) => accounts.List(ct));
        users.MapPost("", (EditAccount input, Accounts accounts, HttpContext ctx, CancellationToken ct) =>
            accounts.Save(null, input, Current(ctx)!, ct));
        users.MapPut("/{userId:guid}", (Guid userId, EditAccount input, Accounts accounts, HttpContext ctx, CancellationToken ct) =>
            accounts.Save(userId, input, Current(ctx)!, ct));
    }

    private static Profile? Current(HttpContext context) => context.Items[typeof(Profile)] as Profile;
    private static IResult Denied() => Results.Problem(statusCode: 403, detail: "Недостаточно прав для этого действия.");

    private static async ValueTask<object?> Authorize(EndpointFilterInvocationContext invocation, EndpointFilterDelegate next)
    {
        var ctx = invocation.HttpContext;
        ctx.Response.Headers.CacheControl = "no-store";
        var ct = ctx.RequestAborted;
        Profile? user = null;
        if (Guid.TryParse(ctx.User.FindFirstValue(ClaimTypes.NameIdentifier), out var uid)
            && Guid.TryParse(ctx.User.FindFirstValue("stamp"), out var stamp))
            user = await ctx.RequestServices.GetRequiredService<Accounts>().Resolve(uid, stamp, ct);
        if (user == null && await ctx.RequestServices.GetRequiredService<IAccessMode>().RequiresSignIn(ct))
            return Results.Problem(statusCode: 401, detail: "Войдите в систему.");
        ctx.Items[typeof(Profile)] = user;
        var request = ctx.Request;
        if (request.Path.StartsWithSegments("/api/admin") && user?.Admin != true) return Denied();
        if (user == null || user.Admin || !request.Path.StartsWithSegments("/api/projects")) return await next(invocation);

        var read = HttpMethods.IsGet(request.Method);
        if (!Guid.TryParse(request.RouteValues["id"]?.ToString(), out var project))
        {
            if (!read) return Denied();
            var list = (ProjectSummary[])(await next(invocation))!;
            return list.Where(p => user.Grants.Any(g => g.ProjectId == p.Id)).ToArray();
        }

        var grants = user.Grants.Where(g => g.ProjectId == project).ToArray();
        if (grants.Length == 0) return Denied();
        var shared = grants.FirstOrDefault(g => g.DiagramId == null)?.Level ?? Level.None;
        Level For(Guid diagram) => grants.FirstOrDefault(g => g.DiagramId == diagram)?.Level ?? shared;
        DiagramSummary[] Visible(DiagramSummary[] maps) => maps.Where(m => For(m.Id) >= Level.Read).ToArray();
        Dependency[] Filter(Dependency[] items) => items.Select(d => d with { Diagrams = Visible(d.Diagrams) }).ToArray();

        var route = ((RouteEndpoint)ctx.GetEndpoint()!).RoutePattern.RawText!;
        var required = read ? Level.Read : HttpMethods.IsDelete(request.Method) ? Level.Delete : Level.Edit;
        // A proposal or migration can replace a complete draft, including deletions.
        if (route.Contains("/proposals") || route.Contains("/c4-migration") || request.Query.ContainsKey("proposal"))
        {
            if (shared < Level.Delete) return Denied();
        }
        else if (Guid.TryParse(request.RouteValues["diagramId"]?.ToString(), out var diagram))
        {
            if (For(diagram) < required || route.EndsWith("/components/{componentId:guid}") && shared < Level.Edit)
                return Denied();
        }
        else if (route.Contains("/flows"))
        {
            if (invocation.Arguments.OfType<SaveFlow>().FirstOrDefault() is { } flow && For(flow.DiagramId) < required)
                return Denied();
            if (Guid.TryParse(request.RouteValues["flowId"]?.ToString(), out var flowId))
            {
                var db = ctx.RequestServices.GetRequiredService<FlowDatabase>();
                var source = await db.Database.SqlQuery<Guid>($"""
                    SELECT "DiagramId" AS "Value" FROM "Flows" WHERE "ProjectId"={project} AND "Id"={flowId}
                    """).SingleOrDefaultAsync(ct);
                if (source == Guid.Empty || For(source) < required) return Denied();
            }
        }
        else if (!read && shared < required) return Denied();
        else if (shared == Level.None && (route.EndsWith("/export") || route.EndsWith("/model-context")
            || route.EndsWith("/usage") || route.EndsWith("/deletion-impact"))) return Denied();

        var result = await next(invocation);
        return result switch
        {
            ProjectTree tree => tree with { Diagrams = Visible(tree.Diagrams) },
            DiagramSummary[] maps => Visible(maps),
            DiagramView view when view.RootDiagramId is Guid root && For(root) == Level.None => view with { RootDiagramId = null },
            DependencyView deps => deps with { Incoming = Filter(deps.Incoming), Outgoing = Filter(deps.Outgoing),
                Undirected = deps.Undirected == null ? null : Filter(deps.Undirected) },
            _ => result
        };
    }
}
