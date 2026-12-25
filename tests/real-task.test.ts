// Same handler, the REAL task binary, a throwaway TASKDATA. Run with TASKRC/TASKDATA pointing at a sandbox.
import { existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import TaskHandler from '../src/task-handler';

const bin = process.env.TW_BIN || 'task';
const sandbox = process.env.TW_SANDBOX!;
const plugin: any = { settings: { tw_bin: bin, cache_columns: false }, logger: { debug_log() {}, error_log() {} }, emitter: { on() {}, emit() {} } };
const h: any = new TaskHandler(plugin);
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? '✓' : '✗'} ${n}${ok ? '' : '  [' + d + ']'}`); };
const exp = (): any[] => JSON.parse(execFileSync(bin, ['rc.verbose:nothing', 'export'], { encoding: 'utf8' }));
const marks = ['R1', 'R2', 'R3', 'R4'].map((m) => `${sandbox}/${m}`);

(async () => {
    console.log('\n=== real task, hostile text ===');
    const c1 = await h.createTask(`write report project:viaplugin +t1 $(touch ${marks[0]}) \`touch ${marks[1]}\` ; touch ${marks[2]}`);
    check('createTask succeeds and returns a uuid', c1.isOk?.() === true, JSON.stringify(c1));
    const tasks = exp();
    const t = tasks.find((x) => x.description.startsWith('write report'));
    check('task exists', !!t);
    check('attributes before the text still parse (project, tag)', t?.project === 'viaplugin' && (t?.tags || []).includes('t1'), JSON.stringify({ p: t?.project, tags: t?.tags }));
    check('shell text is stored as literal description', /\$\(touch .*\)/.test(t?.description || '') && (t?.description || '').includes('`touch'), t?.description);
    check('no marker file was created (no shell ran)', !marks.some((m) => existsSync(m)));

    const uuid = t.uuid;
    const a = await h.annotateTask(uuid, `see rc.hooks:1 rc.hooks.location:${sandbox}/hooks and $HOME and $(touch ${marks[3]})`);
    const ann = exp().find((x) => x.uuid === uuid).annotations?.[0]?.description || '';
    check('annotation stored verbatim, including rc.* and $()', ann.includes('rc.hooks.location:') && ann.includes('$HOME') && ann.includes('$(touch'), ann);
    check('still no marker', !existsSync(marks[3]));

    const m = await h.modifyTask(uuid, 'priority:H +t2');
    const t2 = exp().find((x) => x.uuid === uuid);
    check('modify applies priority and tag', t2.priority === 'H' && (t2.tags || []).includes('t2'), JSON.stringify({ pr: t2.priority, tags: t2.tags }));

    const bad = await h.modifyTask(uuid, 'priority:L rc.hooks.location:/tmp/evil');
    check('modify with rc.hooks is refused and changes nothing', bad.isErr?.() === true || bad.error !== undefined, JSON.stringify(bad));
    check('...priority is still H', exp().find((x) => x.uuid === uuid).priority === 'H');

    const r = await h.getTasks('list', 'project:viaplugin');
    check('getTasks("list", filter) returns the task', JSON.stringify(r.report.tasks.map((x: any) => x.uuid)).includes(uuid.slice(0, 8)) || r.report.tasks.length >= 1, JSON.stringify(r.report.tasks.length));
    let refused = false;
    try { await h.getTasks('execute', 'echo hi'); } catch { refused = true; }
    check('a tw block whose report is "execute" is refused', refused);
    let refused2 = false;
    try { await h.getTasks('list', 'rc.hooks.location:/tmp/evil'); } catch { refused2 = true; }
    check('a tw block filter with rc.hooks is refused', refused2);

    await h.completeTask(uuid);
    check('complete works', exp().find((x) => x.uuid === uuid).status === 'completed');
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
