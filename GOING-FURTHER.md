# Going further

[START-HERE.md](START-HERE.md) makes the choices for you. This page explains
them, for when you want to choose yourself. The full rules are in
[TOOL-STANDARD.md](TOOL-STANDARD.md).

## Kinds of tool (profiles)

| Profile | Pick it when | Example |
| --- | --- | --- |
| `page` | You want to open it and use it, nothing to install or start | A packing list, a budget page, a recipe scaler |
| `panel` | The tool runs jobs on your computer, and you want buttons for them | Resize every photo in a folder, then rename them |
| `cli` | You are happy typing commands, or it will run on a schedule | A script that backs up a folder every night |
| `app` | It has to run all the time | A bot that answers messages |

Not sure? Start with `page`. You can make a second tool later.

## Languages (stacks)

| Stack | Profiles | Needs |
| --- | --- | --- |
| `static` | page | A browser. Node.js only for the checks |
| `node` | panel, cli, app | Node.js 26.15.1 or newer |
| `python` | cli, app | Python 3.10 or newer, and Node.js for the checks |

A Python tool starts with `main.py` and tests written with Python's own
`unittest`, so nothing extra is installed. Packages it needs go in
`requirements.txt`, and `node scripts/install.mjs` installs them into a
`.venv` folder that belongs to that tool alone.

A tool in another language is possible today: start a `cli` tool and
replace the code, keeping the documents and checks. Its `tool.json` `test`
field then holds that language's test command.

## Sharing a tool

Add `--shared` when anyone other than you will use the tool. It adds a
`SECURITY.md` for whoever checks the tool before using it.

Add `--guard` as well to lock the tool's own files. When someone asks an AI
to fix one record ("this entry has the wrong date"), the AI fixes that
record's files and cannot change the tool itself. Typing `/<prefix>-tool`
unlocks the tool for four hours. The lock is a Claude Code hook, so it only
works in Claude Code.

## What every tool gets

- **Its own history** (a git repository) from the first minute.
- **AGENTS.md**, read by every AI assistant, plus pointer files for those
  that look elsewhere (`CLAUDE.md`, `GEMINI.md`,
  `.github/copilot-instructions.md`).
- **Documents with one job each**: README (what it is), RUNBOOK (doing each
  task), ARCHITECTURE (how it fits together), ROADMAP (decisions and what is
  next).
- **A defect register**, for what broke and why.
- **One check command**, `node scripts/check.mjs`: the register is
  current, no secrets are about to be committed, and the tests pass.
- **A pre-commit hook**: before every commit, git runs the quick half of
  the check (register and secrets, a second or two). It works with every
  AI assistant and with none. To skip it once, when you are sure:
  `git commit --no-verify`.

## Claude Code extras

Claude Code runs hooks, and tool-techne adds a few:

- When you open a tool, it checks the tool is set up and says what is
  missing.
- When Claude finishes a reply, it checks the defect register is current.
- When you open tool-techne, it checks every tool beside it against the
  standard, and says nothing unless one fails.

Other assistants skip these. The pre-commit hook still checks every
commit for secrets. Run the full `node scripts/check.mjs` yourself before
you share a change, or ask your assistant to.

## Sharing a tool with someone

In the tool's folder:

```
node scripts/release.mjs 1.0.0
```

It builds `dist/<name>.zip` and proves it works on its own by running the
tool's check in an unzipped copy. Folders of your own records or client
work go in `tool.json` `releaseExclude`, so they stay out of the ZIP.

Putting a tool on GitHub? Turn on **secret scanning** and **push
protection** in the repo's Settings, under Security. They are free for
public repos, and they stop a push that contains a known kind of key. The
tool's own check stays the first line, because it runs before anything
leaves your computer.

On GitHub, a tool also gets pull requests from Dependabot each week that
update its packages. GitHub runs the tool's check on each one (the
"check" run on the pull request); merge the ones that pass. Publishing
with `node scripts/release.mjs <version> --publish` also turns on
Dependabot security updates, which open a fix the same day a security
problem is found in a package the tool uses. Not publishing that way?
Turn them on in the repo's Settings, under Code security.

## Keeping tools up to date

After updating tool-techne, bring each tool up to its standard:

```
node tool-techne/scripts/upgrade.mjs --all
```

Shared scripts (the kit) are copied into each tool. After updating
tool-techne, run this from the folder that holds your tools:

```
node tool-techne/scripts/kit.mjs status       which tools have old copies
node tool-techne/scripts/kit.mjs sync --all   update them
node tool-techne/scripts/check-standard.mjs --all
```

Sync replaces only copies it knows are old. If someone changed a tool's
copy instead of the kit, sync keeps that copy and tells you, so the change
is not lost. Move the change into `tool-techne/kit/`, then sync again.
`--force` replaces it anyway.

Documents are never updated this way. They are each tool's own.

## Bringing an older tool over

A tool made with an earlier tool standard (it has a `tool.json`) can move
onto this one. Commit your work in it first, then from the folder that
holds your tools:

```
node tool-techne/scripts/migrate.mjs my-old-tool --dry-run
node tool-techne/scripts/migrate.mjs my-old-tool
```

It checks the tool before and after, keeps the tool's own checks and setup
steps, and never commits for you. It ends with a list of what changed.

## Checking every tool

```
node tool-techne/scripts/check-standard.mjs --list    every tool, its kind and port
node tool-techne/scripts/check-standard.mjs --all     every tool against the standard
```
