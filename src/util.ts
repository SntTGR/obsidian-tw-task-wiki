import { type App, FileSystemAdapter, TFile } from "obsidian";
import type TWPlugin from "./main";
import { homedir } from 'os';
import { normalize, sep } from 'path';

export class TWPluginLogger {
    
    constructor(debugMode = false) {
        this.setDebugMode(debugMode);
    }

    setDebugMode(debugMode: boolean) {
        if (debugMode) { 
            this.debug_log = this._internalLog;
        } else {
            this.debug_log = () => {};
        }
    }

    private _internalLog(msg: unknown, ...optionalParams: unknown[]) {
        console.log(msg, ...optionalParams);
    }

    debug_log(msg: unknown, ...optionalParams: unknown[]) {}
    error_log(msg: unknown, ...optionalParams: unknown[]) {
        console.error(msg, ...optionalParams);
    }
    
}

// The plugin used to wrap every word in double quotes and hand the string to a shell. Words are now passed
// to the task binary as an argument vector (see TaskHandler.execTW), so no quoting is needed. These helpers
// keep their names for the callers; they return the words, joined with single spaces when a string is needed.
export function sanitizeSingleArgument(input: string): string {
    return input.trim();
}

export function sanitize(input: string): string {
    return sanitizeArguments(userArguments(input));
}

export function sanitizeArguments(userArguments: string[]): string {
    return userArguments.map((arg) => /[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg).join(' ');
}

export type ColorHSL = [number, number, number];

export function limitString(string: string): string {
    return string.length! > 30 ? string!.substring(0, 30) + '...' : string;
}

export function hexToHSL(Hex: string): ColorHSL {
        
    let r, g, b;

    if (Hex.length == 4) {
        r = "0x" + Hex[1] + Hex[1];
        g = "0x" + Hex[2] + Hex[2];
        b = "0x" + Hex[3] + Hex[3];
    } else if (Hex.length == 7) {
        r = "0x" + Hex[1] + Hex[2];
        g = "0x" + Hex[3] + Hex[4];
        b = "0x" + Hex[5] + Hex[6];
    }
    
    r = r as any / 255;
    g = g as any / 255;
    b = b as any / 255;

    const cmin = Math.min(r,g,b),
        cmax = Math.max(r,g,b),
        delta = cmax - cmin;

    let h = 0,
        s = 0,
        l = 0;

    if (delta == 0)
        h = 0;
    else if (cmax == r)
        h = ((g - b) / delta) % 6;
    else if (cmax == g)
        h = (b - r) / delta + 2;
    else
        h = (r - g) / delta + 4;

    h = Math.round(h * 60);

    if (h < 0)
        h += 360;

    l = (cmax + cmin) / 2;
    s = delta == 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
    s = +(s * 100).toFixed(1);
    l = +(l * 100).toFixed(1);

    return [h, s, l];
}

const hexToHSLCache = new Map<string, ColorHSL>();
export function memoizedHexToHSL(hex: string): ColorHSL {
    const cachedResult = hexToHSLCache.get(hex);
    if (cachedResult !== undefined) return cachedResult;
    const hsl = hexToHSL(hex);
    hexToHSLCache.set(hex, hsl);
    return hsl;
}

export function hslLerp(a: ColorHSL, b: ColorHSL, t: number): ColorHSL {
    const h = a[0] + (b[0] - a[0]) * t;
    const s = a[1] + (b[1] - a[1]) * t;
    const l = a[2] + (b[2] - a[2]) * t;
    return [h, s, l];
}

export function threeColorHslLerp(a: ColorHSL, b: ColorHSL, c: ColorHSL, t: number): ColorHSL {
    const clampedT = Math.min(1, Math.max(0, t));
    
    if (clampedT < 0.5) {
        return hslLerp(a, b, clampedT * 2);
    } else {
        return hslLerp(b, c, (clampedT - 0.5) * 2);
    }
}

export function shortUuid(uuid: string): string {
    return uuid!.split('-', 1)[0];
}

export type SuggestionPatterns = Array<{ pattern: string, getList: (word: string) => Promise<Array<string>> }>

/**
 * Note text reaches the task binary as separate arguments (no shell), but Taskwarrior still reads two kinds of
 * argument as instructions to itself, wherever they appear on the line:
 *   rc:<file>             load another taskrc (which can set hooks.location and run a program)
 *   rc.<key>[:=]<value>   override a setting; some keys change where data, hooks or an editor come from
 * Both are refused for any word that came from a note. The plugin's own rc.* overrides are added by the plugin
 * after this check and never come from note text.
 */
const FORBIDDEN_RC_KEYS = [
    'hooks', 'hooks.location', 'data.location', 'editor', 'pager', 'default.command',
    'taskd.', 'sync.', 'verbose.', 'xterm.title', 'alias.', 'search.case.sensitive',
];

export function safeArg(arg: string): boolean {
    if (arg.includes('\0')) return false;
    const a = arg.trim().toLowerCase();
    if (a.startsWith('rc:') || a.startsWith('rc=')) return false;
    const m = /^rc\.([^:=\s]+)/.exec(a);
    if (m) {
        const key = m[1];
        return !FORBIDDEN_RC_KEYS.some((bad) => key === bad || (bad.endsWith('.') && key.startsWith(bad)));
    }
    return true;
}

/**
 * The first word of a tw block is a report name. Only the first word of a task command line is read as the
 * command, so later words (filters) cannot become commands, but the report word itself can: refuse the
 * commands that run programs, edit files or change configuration.
 */
const FORBIDDEN_VERBS = ['execute', 'shell', 'edit', 'config', 'import', 'sync', 'diagnostics', 'undo', 'delete', 'modify', 'add', 'done', 'start', 'stop', 'annotate', 'denotate', 'purge', 'log'];

export function safeReport(name: string): boolean {
    const n = name.trim().toLowerCase();
    return n !== '' && /^[a-z0-9_.-]+$/.test(n) && !FORBIDDEN_VERBS.includes(n) && safeArg(n);
}

export function userArguments(input: string): string[] {
    // Split the input by spaces
    // respect quoted strings
    // respect escaped quotes

    const args: string[] = [];
    let current = '';
    let quoted = false;
    let escaped = false;

    for (let i = 0; i < input.length; i++) {
        const char = input[i];
        if ((char === ' ' || char === '\n') && !quoted && !escaped) {
            args.push(current);
            current = '';
        } else if (char === '"' && !escaped) {
            quoted = !quoted;
        } else if (char === '\\' && !escaped) {
            escaped = true;
        } else if (char !== '"' && escaped) {
            current += '\\' + char;
            escaped = false;
        } else {
            current += char;
            escaped = false;
        }
    }

    if (current !== '') {
        args.push(current);
    }

    return args;
}


export function clearUriCache() { uriCache.clear(); }
const uriCache = new Map<string, string>();
export function matchProjectRegex(project: string): string | undefined {
    if (uriCache.has(project)) return uriCache.get(project);
    const plugin = getGlobalContext();
    if (!plugin.settings.project_urls_enabled) return undefined;
    // TODO: figure out why this function is skipping cache on first runs.
    const result = plugin.settings.project_regex_url_entries.find((entry) => new RegExp(entry.regexString).exec(project) !== null )?.uri;
    if (result !== undefined) uriCache.set(project, result);
    return result;
}

let context: {
    plugin: TWPlugin
    app: App
} | undefined = undefined

export function setGlobalContext(plugin: TWPlugin) {
    context = {
        plugin: plugin,
        app: plugin.app
    }
}

export function getGlobalContext(): TWPlugin {
    return context!.plugin;
}

export function resolvePathToVaultFile(filePath: string): string | null {
    const trimmed = filePath.trim();
    let expanded: string;
    if (trimmed.startsWith('~/')) {
        expanded = homedir() + trimmed.slice(1);
    } else if (trimmed.startsWith('/')) {
        expanded = trimmed;
    } else if (/\.[^./\s]+$/.test(trimmed)) {
        const file = getGlobalContext().app.vault.getAbstractFileByPath(trimmed);
        return file instanceof TFile ? trimmed : null;
    } else {
        return null;
    }

    const normalizedExpanded = normalize(expanded);
    const vaultBase = normalize((getGlobalContext().app.vault.adapter as FileSystemAdapter).getBasePath());

    if (!normalizedExpanded.startsWith(vaultBase + sep)) return null;

    const vaultRelative = normalizedExpanded.slice(vaultBase.length + 1).split(sep).join('/');
    const file = getGlobalContext().app.vault.getAbstractFileByPath(vaultRelative);
    if (file instanceof TFile) return vaultRelative;
    return null;
}

export function openVaultFile(vaultRelativePath: string): void {
    getGlobalContext().app.workspace.openLinkText(vaultRelativePath, '');
}