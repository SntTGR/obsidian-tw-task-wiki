# Taskwarrior obsidian task wiki

Small and simple markdown syntax for querying taskwarrior reports

![2024-05-07_12-01-03](https://github.com/SntTGR/obsidian-taskwarrior/assets/30510907/2c436c80-c39b-4546-acd1-ceb96ddc4d51)

Inspired by [taskwiki](https://github.com/tools-life/taskwiki) and [tq-obsidian](https://github.com/tgrosinger/tq-obsidian)

> [!Caution]
> This pluging runs the configured taskwarrior binary with arbitrary arguments. Make sure you trust your vault notes.

## Usage

Use the `tw` codeblock language

````markdown
```tw
<report>
[<filters>]
[<template>]
```
````

`template` and `filters` parameters are optional

The `template` parameter gives new tasks created with this report specified default values

Hold `Alt` to delete tasks

Click on a task row to modify it

### Example

```tw
list
project:taskwarrior +work scheduled.after:socw-1hour
```
equivalent to `task list project:taskwarrior +work scheduled.after:socw-1hour`

![2024-05-07_12-11-51](https://github.com/SntTGR/obsidian-taskwarrior/assets/30510907/a4786407-ed92-4acd-9847-8af00c97bca1)

## Task notes

Right-click a task and choose **Open task note**. The plugin opens the note that belongs to the task, or creates one
and annotates the task with `[tasknote]`.

A note belongs to a task through its frontmatter, not through its path:

```markdown
---
task_uuid: 7c1f2a40-aaaa-bbbb-cccc-000000000001
---
```

- The plugin first tries `<tasknote_folder>/<uuid>.md`, then any markdown file in the vault whose `task_uuid` matches
  (case and surrounding spaces are ignored; it uses Obsidian's metadata cache, so Obsidian must be running).
- **You can move or rename the note** (into a project folder, say) and it is still found.
- If several notes carry the same `task_uuid` (a copied note), the newest by modification time is opened and a notice lists the others.
- The `[tasknote]` annotation holds only that text, never a path, so nothing goes stale when a note moves.
- Only when no note matches does the plugin create `<tasknote_folder>/<uuid>.md` and add the annotation.

### Using the same notes from the terminal with taskopen

[taskopen](https://github.com/jschlatow/taskopen) normally derives a note's path from the task uuid, so a moved note is
lost. The fork [monkeyxite/taskopen](https://github.com/monkeyxite/taskopen) ships `scripts/uuidnote`, which finds the
note by the same `task_uuid` frontmatter, so both tools open the same file:

```sh
# ~/.config/taskopen/taskopenrc (see examples/uuidnote/taskopenrc in the fork)
notes.regex   = "^(Notes|\\[tasknote\\])(\\..*)?"
notes.command = "uuidnote"

# environment: where your notes live
export TASKNOTE_ROOT=~/vault            # searched recursively
export TASKNOTE_DIR=~/vault/tasknotes   # where a new note is created
```

```sh
task add "Review the filter design"      # -> task 12
task 12 annotate '[tasknote]'            # or use "Open task note" in Obsidian
taskopen 12                              # opens the note, wherever it lives
mv ~/vault/tasknotes/<uuid>.md ~/vault/Projects/filters/review.md
taskopen 12                              # still opens it
```

Why: a path built from the uuid is easy to compute but breaks the moment you organise your notes. A key inside the file
is stable under moves and renames, and it works the same from Obsidian and from the shell.

## Security

Earlier versions built a shell command from the text of a `tw` block and from the add/modify boxes, wrapped the text in
double quotes, and ran it with `child_process.exec`. Quoting only escaped `"`, so `$(...)`, backticks and `$VAR` in a note
ran with your rights when the note was rendered, which matters if you clip web pages into your vault. This fork:

- runs `task` with `execFile` and an argument list. No shell is involved, so no character is special.
- refuses words that make Taskwarrior itself act on note text: `rc:<file>`, and `rc.*` overrides of hooks, data location,
  editor, pager, aliases, sync and default command, and report names that are commands (`execute`, `edit`, `delete`, ...).
- puts annotation text after `--`, so it can never be read as an option.
- checks a `tw` block's filter before it runs anything.

Tests (`tests/`) cover hostile text against a fake `task` that records its arguments and against the real `task` with a
throwaway database. Run them with `npm test` (needs `task` on your PATH).

> [!note]
> If your own filters legitimately use `rc.<key>:` overrides, a refused word is reported in the block instead of run.
