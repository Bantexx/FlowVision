using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FlowVision.Domain;

namespace FlowVision.Application;

/// <summary>Runs versioned architecture commands against an isolated proposal working copy.</summary>
public sealed class ModelBatches(IProposalStore proposals, IModelBatchStore store)
{
    public async Task<ModelBatchResult> Run(Guid projectId, Guid proposalId, ModelBatch batch, bool commit, CancellationToken ct)
    {
        if (batch.SchemaVersion != 1 || batch.OperationId == Guid.Empty || batch.Commands is not { Length: <= 250 }
            || batch.Layouts is { Length: > 32 } || (batch.Commands.Length == 0 && batch.Layouts is not { Length: > 0 }))
            throw new ModelException("invalid", "Укажите версию 1, ключ пакета, до 250 команд и до 32 раскладок.");
        if (await store.ReadBatch(projectId, proposalId, batch.OperationId, ct) is { } stored)
            return Retry(stored, batch);
        var proposal = await proposals.Read(projectId, proposalId, ct) ?? throw Project.Missing("Предложение");
        if (proposal.Summary.MergedRevision is not null)
            throw new ModelException("conflict", "Предложение уже завершено.");
        if (proposal.Summary.Revision != batch.Revision) throw Project.Conflict();
        var work = proposal.Work;
        if (!work.IsC4) throw new ModelException("invalid", "Команды модели доступны в проекте C4.");
        var previous = work.Placements.Select(card => (card.DiagramId, card.ComponentId)).ToHashSet();
        var objects = new Dictionary<string, Guid>(StringComparer.Ordinal);
        var affected = new HashSet<Guid>();

        for (var index = 0; index < batch.Commands.Length; index++)
        {
            var command = batch.Commands[index];
            try { Execute(command); }
            catch (ModelException error)
            {
                var allowed = command.Kind == ModelCommandKind.CreateElement && TryResolve(command.View) is Guid map
                    ? Project.CreationTypes(work.Diagrams.Find(item => item.Id == map)?.ViewKind).Select(type => type.ToString()).ToArray() : null;
                return Failed($"commands[{index}]", error, allowed);
            }
        }
        var layouts = batch.Layouts ?? [];
        for (var index = 0; index < layouts.Length; index++)
        {
            var layout = layouts[index];
            try
            {
                var view = Resolve(layout.View);
                var pinned = (layout.Pinned ?? []).Select(Resolve).ToHashSet();
                if (layout.KeepExisting)
                    pinned.UnionWith(previous.Where(item => item.DiagramId == view).Select(item => item.ComponentId));
                ModelLayout.Apply(work, view, layout.Direction, (layout.ReadingOrder ?? []).Select(Resolve).ToArray(), pinned);
                affected.Add(view);
            }
            catch (ModelException error) { return Failed($"layouts[{index}]", error); }
        }
        try { work.ValidateAfterMerge(); }
        catch (ModelException error) { return Failed("model", error); }
        work.Revision++;
        var result = new ModelBatchResult(work.Revision, objects, [],
            affected.Order().Select(id => ModelLayout.Diagnose(work, id)).ToArray(), work);
        if (!commit) return result;
        if (await store.SaveBatch(proposalId, work, batch, result, ct)) return result;
        if (await store.ReadBatch(projectId, proposalId, batch.OperationId, ct) is { } concurrent)
            return Retry(concurrent, batch);
        throw Project.Conflict();

        void Execute(ModelCommand command)
        {
            var map = ResolveOptional(command.View);
            if (map is Guid view) work.Diagram(view);
            var creates = command.Kind is ModelCommandKind.CreateElement or ModelCommandKind.CreateView or ModelCommandKind.Connect;
            var identity = creates ? Identity(command.Key) : (Guid?)null;
            switch (command.Kind)
            {
                case ModelCommandKind.CreateElement:
                    work.AddComponent(command.Name, command.Description, ResolveOptional(command.Parent), map,
                        createDetail: false, c4Type: command.Type, identity: identity);
                    break;
                case ModelCommandKind.CreateView:
                    var created = work.AddDiagram(command.Name, ResolveOptional(command.Focus), command.ViewKind,
                        command.Primary, identity);
                    affected.Add(created.Id);
                    break;
                case ModelCommandKind.PlaceElement:
                    var targetView = map ?? Resolve(command.View);
                    var id = Resolve(command.Element);
                    if (command is { X: double x, Y: double y }) work.Place(targetView, id, x, y);
                    else if (command.X is null && command.Y is null) work.PlaceInGrid(targetView, id);
                    else throw new ModelException("invalid", "Укажите обе координаты.");
                    break;
                case ModelCommandKind.Connect:
                    work.AddRelationship(map, Resolve(command.Source), Resolve(command.Target), command.Name, command.Protocol, identity: identity);
                    break;
                case ModelCommandKind.ShowRelationship:
                    work.ShowRelationship(map ?? Resolve(command.View), Resolve(command.Relationship));
                    break;
                default: throw new ModelException("invalid", "Неизвестная команда модели.");
            }
            if (map is Guid idOnMap) affected.Add(idOnMap);
            if (identity is Guid value) objects.Add(command.Key!, value);
        }

        Guid? TryResolve(string? key) => Guid.TryParse(key, out var id) ? id
            : key is not null && objects.TryGetValue(key, out id) ? id : null;
        Guid Resolve(string? key) => TryResolve(key) ?? throw new ModelException("invalid", $"Неизвестная ссылка «{key}».");
        Guid? ResolveOptional(string? key) => key is null ? null : Resolve(key);
        Guid Identity(string? key)
        {
            if (key is not { Length: > 0 and <= 64 } || string.IsNullOrWhiteSpace(key) || Guid.TryParse(key, out _) || objects.ContainsKey(key))
                throw new ModelException("invalid", "Ключ нового объекта должен быть уникальным в пакете и содержать от 1 до 64 символов.");
            var bytes = SHA256.HashData(Encoding.UTF8.GetBytes($"{projectId:N}/{proposalId:N}/{batch.OperationId:N}/{key}"));
            return new Guid(bytes.AsSpan(0, 16));
        }
        ModelBatchResult Failed(string path, ModelException error, string[]? allowed = null) =>
            new(batch.Revision, new Dictionary<string, Guid>(), [new BatchIssue(path, error.Code, error.Message, allowed)], [], null);
    }

    private static ModelBatchResult Retry(StoredModelBatch stored, ModelBatch batch) =>
        JsonSerializer.Serialize(stored.Batch) == JsonSerializer.Serialize(batch) ? stored.Result
            : throw new ModelException("conflict", "Ключ пакета уже использован с другими командами.");
}
