using FlowVision.Domain;

namespace FlowVision.Actuality;

internal sealed class Actuality(IProjectComponentReader components, IActualityStore journal, TimeProvider clock)
{
    public async Task<ActualityView> Read(Guid id, Guid componentId, Guid? version, bool inProposal, CancellationToken ct)
    {
        var state = await components.Read(id, componentId, version, ct);
        var binding = state.Binding;
        var latest = binding is not null ? await journal.Latest(id, componentId, binding.Id, ct) : null;
        if (inProposal) return new ActualityView(binding, latest, []);
        var notes = await journal.Notes(id, componentId, ct);
        if (state.PublishedAt is DateTimeOffset published)
        {
            notes = notes.Where(note => note.CreatedAt <= published && note.ProjectRevision <= state.Revision && note.BindingId == binding?.Id)
                .Select(note => note.ResolvedAt > published ? note with { Resolution = null, ResolvedAt = null } : note)
                .ToArray();
        }
        return new ActualityView(binding, latest, notes);
    }

    public async Task<ReviewNote> AddNote(Guid id, Guid componentId, int revision, string? text, CancellationToken ct)
    {
        var state = await components.Read(id, componentId, null, ct);
        if (state.Revision != revision) throw ModelException.Conflict();
        var note = new ReviewNote(Guid.NewGuid(), id, componentId, state.Binding?.Id, revision,
            RequiredText(text, "замечание"), clock.GetUtcNow(), null, null);
        await journal.Add(note, ct);
        return note;
    }

    public async Task<ReviewNote> Resolve(Guid id, Guid componentId, Guid noteId, string? resolution, CancellationToken ct)
    {
        await components.Read(id, componentId, null, ct);
        return await journal.Resolve(id, componentId, noteId, RequiredText(resolution, "решение"), clock.GetUtcNow(), ct)
            ?? throw ModelException.Missing("Замечание");
    }

    private static string RequiredText(string? text, string field) =>
        text?.Trim() is { Length: > 0 and <= 2000 } value
            ? value : throw new ModelException("invalid", $"Укажите {field} длиной от 1 до 2000 символов.");
}
