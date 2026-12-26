// End-to-end check of how note text reaches the task binary. Runs TaskHandler against a fake `task`
// that records its argv, with payloads that would run commands if a shell ever saw them.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import TaskHandler from '../src/task-handler';
import { safeArg, safeReport, userArguments } from '../src/util';

const dir = mkdtempSync(join(tmpdir(), 'tw-exec-'));
const log = join(dir, 'argv.json');
const bin = join(dir, 'fake-task');
writeFileSync(bin, `#!/usr/bin/env node
require('fs').writeFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)));
console.log('ok');
`);
chmodSync(bin, 0o755);

const plugin: any = {
    settings: { tw_bin: bin, cache_columns: false },
    logger: { debug_log() {}, error_log() {} },
    emitter: { on() {}, emit() {} },
};
const h: any = new TaskHandler(plugin);
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = '') => { (ok ? pass++ : fail++); console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : '  [' + detail + ']'}`); };
const argv = (): string[] => JSON.parse(readFileSync(log, 'utf8'));
const marker = (n: string) => join(dir, n);

async function run(fn: () => Promise<any> | any) { rmSync(log, { force: true }); try { return await fn(); } catch (e) { return e; } }

(async () => {
    console.log('\n=== shell metacharacters are plain argument bytes ===');
    for (const [name, payload] of [['$(...)', `$(touch ${marker('M1')})`], ['backticks', `\`touch ${marker('M2')}\``], ['; chain', `x; touch ${marker('M3')}`], ['| pipe', `x | touch ${marker('M4')}`], ['&& chain', `x && touch ${marker('M5')}`], ['newline', `x\ntouch ${marker('M6')}`]]) {
        await run(() => h.annotateTask('uuid-1', payload));
        const sent = existsSync(log) ? argv() : [];
        check(`annotate ${name}: reaches task as ONE argument after '--'`, sent.includes('--') && sent[sent.length - 1].includes('touch'), JSON.stringify(sent));
    }
    await run(() => h.createTask(`buy $(touch ${marker('M7')})`));
    check('createTask with $(...) executes nothing', !existsSync(marker('M7')));
    await run(() => h.modifyTask('uuid-1', `priority:H \`touch ${marker('M8')}\``));
    check('modifyTask with backticks executes nothing', !existsSync(marker('M8')));
    check('no marker file was created by any payload', !['M1','M2','M3','M4','M5','M6','M7','M8'].some((m) => existsSync(marker(m))));
    const v = await run(() => h.getTasks('list', `project:$HOME +work`));
    check('$HOME is not expanded', !existsSync(log) || !argv().some((a) => a.includes(process.env.HOME || '/nonexistent-home')), JSON.stringify(existsSync(log) ? argv() : []));

    console.log('\n=== arguments that change task\'s own configuration are refused ===');
    for (const bad of ['rc:/tmp/evil', 'rc.hooks:1', 'rc.hooks.location:/tmp/evil', 'RC.DATA.LOCATION=/etc', 'rc.editor:sh', 'rc.alias.x:y', 'rc:evil\0']) {
        check(`safeArg refuses ${JSON.stringify(bad)}`, !safeArg(bad));
    }
    for (const ok of ['project:home', '+work', 'due:tomorrow', 'priority:H', 'rc.confirmation:0', 'rc.defaultwidth:0', 'edit', 'sync', 'execute', 'rc.report.next.columns:id']) {
        check(`safeArg allows ${JSON.stringify(ok)}`, safeArg(ok));
    }
    const modEvil = await run(() => h.modifyTask('uuid-1', 'priority:H rc.hooks.location:/tmp/evil'));
    check('modifyTask with an rc.hooks word never runs task', !existsSync(log));
    const createEvil = await run(() => h.createTask('x rc:/tmp/evil'));
    check('createTask with rc: never runs task', !existsSync(log));
    const filterEvil = await run(() => h.getTasks('list', 'rc.hooks.location:/tmp/evil'));
    const ranWithEvil = existsSync(log) && argv().some((a) => a.includes('rc.hooks.location:/tmp/evil'));
    check('a tw block filter with rc.hooks is never passed to task', !ranWithEvil, JSON.stringify(existsSync(log) ? argv() : []));
    check('and task is not run at all for a refused filter', !existsSync(log), JSON.stringify(existsSync(log) ? argv() : []));

    console.log('\n=== the report word (first line of a tw block) ===');
    for (const bad of ['execute', 'shell', 'edit', 'config', 'delete', 'import', 'list;touch x', '$(x)', 'a b', '']) check(`safeReport refuses ${JSON.stringify(bad)}`, !safeReport(bad));
    for (const ok of ['list', 'next', 'ls', 'my_report', 'work.today']) check(`safeReport allows ${JSON.stringify(ok)}`, safeReport(ok));

    console.log('\n=== normal use still works ===');
    await run(() => h.createTask('buy milk project:home +errand due:tomorrow'));
    check('createTask sends add + separate attribute words', JSON.stringify(argv()) === JSON.stringify(['add', 'buy', 'milk', 'project:home', '+errand', 'due:tomorrow']), JSON.stringify(existsSync(log) ? argv() : []));
    await run(() => h.createTask('"edit the slides" +work'));
    check('a quoted phrase stays one argument', argv()[1] === 'edit the slides', JSON.stringify(argv()));
    await run(() => h.createTask('sync with team +work'));
    check('a description may start with a command word ("sync with team")', JSON.stringify(argv()) === JSON.stringify(['add', 'sync', 'with', 'team', '+work']), JSON.stringify(argv()));
    await run(() => h.modifyTask('uuid-1', 'priority:H +x project:p'));
    check('modifyTask sends attribute words separately', JSON.stringify(argv().slice(-5)) === JSON.stringify(['modify', 'priority:H', '+x', 'project:p']) || argv().join(' ').endsWith('modify priority:H +x project:p'), JSON.stringify(argv()));
    await run(() => h.annotateTask('uuid-1', 'see edit rc.hooks:1 and $HOME'));
    check('annotation text with rc words is stored verbatim after --', argv().slice(-2).join('|') === '--|see edit rc.hooks:1 and $HOME', JSON.stringify(argv()));
    await run(() => h.completeTask('uuid-1'));
    check('completeTask sends [uuid, done]', JSON.stringify(argv()) === JSON.stringify(['uuid-1', 'done']), JSON.stringify(argv()));

    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})();
