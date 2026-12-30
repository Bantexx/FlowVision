using System.Text.Json;
using FlowVision.Domain;
using FlowVision.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace FlowVision.WebApi.Infrastructure;

internal enum Level { None, Read, Edit, Delete }
internal sealed record Grant(Guid ProjectId, Guid? DiagramId, Level Level);
internal sealed record Profile(Guid Id, string Login, string Name, bool Admin, bool Enabled, Grant[] Grants);
internal sealed record EditAccount(string Login, string Name, string? Password, bool Admin, bool Enabled, Grant[] Grants);
internal sealed record Credentials(string Login, string Password);
internal sealed record Account(Guid Id, string Login, string Name, string PasswordHash, bool Admin,
    bool Enabled, Guid Stamp, string Grants)
{
    internal Profile Public => new(Id, Login, Name, Admin, Enabled, JsonSerializer.Deserialize<Grant[]>(Grants)!);
}

/// <summary>Determines whether the installation has been initialized with local accounts.</summary>
public interface IAccessMode
{
    /// <summary>Returns whether all project requests require an authenticated session.</summary>
    Task<bool> RequiresSignIn(CancellationToken ct);
}

/// <summary>Loads current grants from PostgreSQL on every authenticated request.</summary>
internal sealed class Accounts(FlowDatabase db) : IAccessMode
{
    private readonly PasswordHasher<string> hasher = new();
    private IQueryable<Account> Rows => db.Database.SqlQuery<Account>($"""
        SELECT "Id", "Login", "Name", "PasswordHash", "Admin", "Enabled", "Stamp",
               COALESCE((SELECT json_agg(json_build_object('ProjectId', g."ProjectId",
                    'DiagramId', g."DiagramId", 'Level', g."Level"))::text
                    FROM "AccessGrants" g WHERE g."AccountId" = a."Id"), '[]') AS "Grants"
        FROM "Accounts" a
        """);

    public Task<bool> RequiresSignIn(CancellationToken ct) => Rows.AnyAsync(ct);

    internal async Task Seed(string password, CancellationToken ct)
    {
        if (await RequiresSignIn(ct)) return;
        ValidatePassword(password);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "Accounts" VALUES ({Guid.NewGuid()}, 'admin', 'Администратор',
                {hasher.HashPassword("admin", password)}, true, true, {Guid.NewGuid()})
            ON CONFLICT DO NOTHING
            """, ct);
    }

    internal async Task<Profile[]> List(CancellationToken ct) =>
        (await Rows.OrderBy(a => a.Login).ToListAsync(ct)).Select(a => a.Public).ToArray();

    internal async Task<Profile?> Resolve(Guid id, Guid stamp, CancellationToken ct) =>
        (await Rows.SingleOrDefaultAsync(a => a.Id == id && a.Stamp == stamp && a.Enabled, ct))?.Public;

    internal async Task<Account?> Authenticate(Credentials input, CancellationToken ct)
    {
        var login = input.Login?.Trim().ToLowerInvariant();
        if (input.Password is not { Length: > 0 and <= 256 }) return null;
        var account = await Rows.SingleOrDefaultAsync(a => a.Login == login && a.Enabled, ct);
        return account != null && hasher.VerifyHashedPassword(account.Login, account.PasswordHash, input.Password)
            != PasswordVerificationResult.Failed ? account : null;
    }

    private static void ValidatePassword(string? password)
    {
        if (string.IsNullOrWhiteSpace(password) || password.Length is < 12 or > 256)
            throw new ModelException("invalid", "Пароль должен содержать от 12 до 256 символов.");
    }

    internal async Task<Profile> Save(Guid? id, EditAccount input, Profile actor, CancellationToken ct)
    {
        var login = input.Login?.Trim().ToLowerInvariant();
        var name = input.Name?.Trim();
        if (string.IsNullOrEmpty(login) || login.Length > 80 || login.Any(char.IsWhiteSpace)
            || string.IsNullOrEmpty(name) || name.Length > 120)
            throw new ModelException("invalid", "Введите имя и логин без пробелов в логине.");
        if (actor.Id == id && (!input.Enabled || !input.Admin))
            throw new ModelException("invalid", "Нельзя отключить свою учётную запись или снять свою роль администратора.");
        if (input.Grants == null || input.Grants.Any(g => g == null || g.Level is < Level.Read or > Level.Delete)
            || input.Grants.DistinctBy(g => (g.ProjectId, g.DiagramId)).Count() != input.Grants.Length
            || input.Grants.GroupBy(g => g.ProjectId).Any(group => group.Count() > 1 && group.Any(g => g.DiagramId == null)))
            throw new ModelException("invalid", "Проверьте уровни доступа.");

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Serialize account edits so two administrators cannot disable each other concurrently.
        await db.Database.ExecuteSqlRawAsync("""LOCK TABLE "Accounts" IN SHARE ROW EXCLUSIVE MODE""", ct);
        if (!await Rows.AnyAsync(a => a.Id == actor.Id && a.Admin && a.Enabled, ct))
            throw new ModelException("conflict", "Права администратора изменились.");
        var current = id == null ? null : await Rows.SingleOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new ModelException("not_found", "Пользователь не найден.");
        var reset = current == null || !string.IsNullOrEmpty(input.Password);
        if (reset) ValidatePassword(input.Password);
        var hash = reset ? hasher.HashPassword(login, input.Password!) : current!.PasswordHash;
        var stamp = reset || !input.Enabled ? Guid.NewGuid() : current!.Stamp;
        var profile = new Profile(id ?? Guid.NewGuid(), login, name, input.Admin, input.Enabled, input.Admin ? [] : input.Grants);
        var grants = JsonSerializer.Serialize(profile.Grants);
        try
        {
            if (current == null)
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO "Accounts" VALUES ({profile.Id}, {login}, {name}, {hash}, {input.Admin},
                        {input.Enabled}, {stamp})
                    """, ct);
            else
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    UPDATE "Accounts" SET "Login"={login}, "Name"={name}, "PasswordHash"={hash},
                        "Admin"={input.Admin}, "Enabled"={input.Enabled}, "Stamp"={stamp}
                    WHERE "Id"={profile.Id}
                    """, ct);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                DELETE FROM "AccessGrants" WHERE "AccountId"={profile.Id};
                INSERT INTO "AccessGrants" ("AccountId", "ProjectId", "DiagramId", "Level")
                SELECT {profile.Id}, * FROM jsonb_to_recordset({grants}::jsonb)
                AS g("ProjectId" uuid, "DiagramId" uuid, "Level" integer)
                """, ct);
            await transaction.CommitAsync(ct);
        }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            throw new ModelException("conflict", "Проект или карта больше не существует. Обновите список.");
        }
        catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw new ModelException("conflict", "Такой логин уже занят.");
        }
        return profile;
    }
}
