import { findTaskNote, newNoteContent } from '../src/note-lookup';

let pass = 0, fail = 0;
const check = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? '✓' : '✗'} ${n}${ok ? '' : '  [' + d + ']'}`); };
const U = '7c1f2a40-aaaa-bbbb-cccc-000000000001';
const V = '7c1f2a40-aaaa-bbbb-cccc-000000000002';

console.log('\n=== note lookup by task_uuid ===');
let r = findTaskNote(U, [{ path: 'tasknotes/x.md', mtime: 1, taskUuid: V }, { path: 'Projects/a/review.md', mtime: 5, taskUuid: U }]);
check('a moved and renamed note is found', r?.path === 'Projects/a/review.md', JSON.stringify(r));
check('a note with another uuid is not matched', r?.others.length === 0);

r = findTaskNote(U, [{ path: 'old.md', mtime: 1, taskUuid: U }, { path: 'new.md', mtime: 9, taskUuid: U }, { path: 'mid.md', mtime: 5, taskUuid: U }]);
check('duplicates: newest wins', r?.path === 'new.md', JSON.stringify(r));
check('duplicates: the others are reported', JSON.stringify(r?.others) === JSON.stringify(['mid.md', 'old.md']), JSON.stringify(r));

r = findTaskNote(U, [{ path: 'a.md', mtime: 1, taskUuid: V }, { path: 'b.md', mtime: 2, taskUuid: undefined }]);
check('no match returns null', r === null);
check('empty vault returns null', findTaskNote(U, []) === null);

r = findTaskNote(U.toUpperCase(), [{ path: 'a.md', mtime: 1, taskUuid: `  ${U}  ` }]);
check('case and surrounding spaces are ignored', r?.path === 'a.md', JSON.stringify(r));

check('a non-string task_uuid (list, number, null) never matches', findTaskNote(U, [
	{ path: 'l.md', mtime: 1, taskUuid: [U] }, { path: 'n.md', mtime: 1, taskUuid: 42 }, { path: 'z.md', mtime: 1, taskUuid: null },
]) === null);
check('an empty wanted uuid matches nothing', findTaskNote('  ', [{ path: 'a.md', mtime: 1, taskUuid: '' }]) === null);
check('a uuid that is only a prefix does not match', findTaskNote(U.slice(0, 8), [{ path: 'a.md', mtime: 1, taskUuid: U }]) === null);

r = findTaskNote(U, [{ path: 'b.md', mtime: 3, taskUuid: U }, { path: 'a.md', mtime: 3, taskUuid: U }]);
check('equal mtimes give a stable order (by path)', r?.path === 'a.md', JSON.stringify(r));

const c = newNoteContent(U);
check('new note has task_uuid as the first frontmatter key', c.startsWith(`---\ntask_uuid: ${U}\n---`), c);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
