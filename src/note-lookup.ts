// Pure helpers for finding the note that belongs to a task. No Obsidian imports, so they can be tested.

export interface NoteCandidate {
	path: string;
	mtime: number;
	/** frontmatter task_uuid as parsed by the host (may be missing or not a string) */
	taskUuid: unknown;
}

const norm = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null);

/**
 * Pick the note for `uuid` among candidates. A note belongs to a task only if its frontmatter
 * task_uuid equals the uuid, wherever the file lives and whatever it is called.
 * Several matches: newest first. `others` lists the remaining matching paths.
 */
export function findTaskNote(uuid: string, candidates: NoteCandidate[]): { path: string; others: string[] } | null {
	const wanted = norm(uuid);
	if (!wanted) return null;
	const hits = candidates
		.filter((c) => norm(c.taskUuid) === wanted)
		.sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path));
	if (hits.length === 0) return null;
	return { path: hits[0].path, others: hits.slice(1).map((h) => h.path) };
}

/** Content of a new note. task_uuid is the first frontmatter key. */
export function newNoteContent(uuid: string): string {
	return `---\ntask_uuid: ${uuid}\n---\n`;
}
