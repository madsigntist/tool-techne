# Tool standard

What every tool started from tool-techne is built to, and why. A tool is
anything that runs again: a page, a dashboard that drives scripts, a
long-running service, a set of commands. A one-off piece of work is not a
tool.

`scripts/check-standard.mjs` checks the parts of this that can be checked.
The rest is judgment, and this file says which is which.

Standard version: **4**. A tool's `tool.json` records the version it meets,
and `node tool-techne/scripts/upgrade.mjs <tool>` brings it up to date.

## Principles

Everything below follows from these. They are judgment, not checked, so
the skeleton's AGENTS.md and `guides/build-a-feature.md` (in every tool; the
source is `skeleton/core/guides/`) put them where the
decision is made.

- **A tool exists to be correct, cheaper (tokens and time) and safe.**
  Anything else is a feature, and a feature has to justify itself.
- **A restriction has to justify itself too.** Allow anything, default
  everything, and ask only what has no safe default. A restriction names the
  failure it prevents, or it goes.
- **Scripts do the mechanical work, the AI does judgment** (§13).
- **Prefer a gate to a rule** (§8).

## Core: every tool

### 1. Its own repo, from the first commit

- `git init` and a first commit before any feature work. `new-tool.mjs`
  does it. **Checked.**
- If the folder that holds the tools is itself a git repo, its
  `.gitignore` lists the tool, so that repo never tracks it. **Checked.**
- Push to a remote when there is one. The standard does not require it.

### 2. `tool.json` at the root

The manifest every script and check reads. It costs less to read than any
document, and it is the one place a port, a command prefix or a document
path is written down.

```json
{
  "standard": 4,
  "name": "folder-name",
  "title": "Human name",
  "purpose": "One sentence: what it does and for whom.",
  "profile": "page | panel | cli | app",
  "stack": "static | node | python",
  "shared": false,
  "port": 4900,
  "portEnv": "XX_PORT",
  "commands": { "prefix": "xx", "install": "tool" },
  "docs": {
    "readme": "README.md",
    "runbook": "RUNBOOK.md",
    "architecture": "ARCHITECTURE.md",
    "roadmap": "ROADMAP.md",
    "agents": "AGENTS.md",
    "register": "DEFECT-REGISTER.md"
  },
  "check": "node scripts/check.mjs",
  "test": "node --test",
  "reads": [],
  "vendored": [],
  "kit": ["check", "check-secrets", "install", "lint-register-table", "setup-check", "release", "brief", "lint-portability"],
  "guard": null
}
```

| Field | Meaning |
| --- | --- |
| `profile`, `stack` | How it is used and what it is written in. The stack must support the profile. **Checked** |
| `shared` | Used by anyone other than its author. Requires `SECURITY.md`, recommends the guard. **Checked** |
| `port` | `null` for a tool with no server. Unique among the tools in the same folder, and alone in its hundred. **Checked** |
| `commands.install` | Where `scripts/install.mjs` copies the slash commands: `tool`, `parent`, `user` or `none`. Installed copies must match the source. **Checked** |
| `reportTo` | Optional. Who a problem report is sent to, shown in Report a problem |
| `docs` | Where each document lives. Every path must exist. **Checked** |
| `check` | The one command that runs every gate. Must exist. **Checked** |
| `test` | The tool's own test command, in its stack's language. `check` runs it |
| `reads` | Paths outside the folder the tool reads. Read-only, always. A plain path records it; `{ "path", "by": [files], "why" }` also declares the code that reads it and why the tool still works without it (an override flag and a clear message, or a clean skip), which the portability lint accepts. **Checked** |
| `portabilitySkip` | Optional. Folders the portability lint leaves out because they are templates, not running code (their files land at another depth). **Checked** |
| `vendored` | Files copied in from elsewhere: `{ "path", "from", "forked" }`. A copy that differs from its source is reported unless `forked: true` |
| `kit` | The kit modules the tool uses (section 3). Each copy must match the kit. **Checked** |
| `guard` | `{ "open": ["data"] }` for the edit guard; `false` when the person has decided against it; `null` while undecided, which a shared tool is warned about. **Checked** |
| `status` | Optional. `active` (the default), `frozen` (kept as it is, no upkeep, may come back) or `archived` (done with). `--all` syncs, upgrades, checks and hooks skip frozen and archived tools so nothing writes into them; they keep their port and prefix. `--list` shows every tool. **Checked** |
| `modules` | Optional. A toolkit's modules, `{ "<name>": { "title", "purpose" } }`, each in `modules/<name>/` (see Options, modules). **Checked** |
| `agentsMaxLines` | Optional. A higher AGENTS.md limit than 250, with the reason in ROADMAP decisions (section 5). **Checked** |
| `docMaxKB` | Optional. `{ "roadmap": n, "register": n }`: higher size budgets than 40 and 150 KB, with the reason in ROADMAP decisions (section 5). **Checked** |

### 3. Shared code comes from the kit

Code every tool needs in exactly the same form lives once, in
`tool-techne/kit/`, and is copied into each tool by
`node tool-techne/scripts/kit.mjs sync`. Each copy must match the kit.
**Checked.** A fix is made in the kit and synced to every tool, never made
in one tool's copy. Sync replaces a copy only when it matches a version the
kit has had; one that matches none is kept and named, and `--force`
replaces it.

| Module | Lands at | For | Required |
| --- | --- | --- | --- |
| `check` | `scripts/check.mjs` | the one check command | yes |
| `check-secrets` | `scripts/check-secrets.mjs` | no secrets in what git keeps | yes |
| `install` | `scripts/install.mjs` | setup: Node.js, git, dependencies, commands | yes |
| `lint-register-table` | `scripts/lint-register.mjs` | a register with one table row per defect (the starter's shape) | one of these, or the tool's own |
| `lint-register-fields` | `scripts/lint-register.mjs` | a register with one two-column table per defect | one of these, or the tool's own |
| `setup-check` | `scripts/hooks/setup-check.mjs` | Claude Code: says on opening what is not set up | |
| `tool-guard` | `scripts/hooks/tool-guard.mjs` | the edit guard | |
| `panel-core` | `gui/panel-core.mjs` | the panel's localhost check, job runner, detach, and the old-code check with Restart panel | |
| `panel-feedback` | `gui/feedback.js` | the page's toasts, inline notifications and old-code banner, from the panel's own tokens | in new panels |
| `panel-ui` | `gui/panel-ui.js` | the theme switch (`data-theme-switch`), tooltips (`data-tooltip`) that cannot widen the page, the view menu (`data-pu-view-menu`, `data-pu-view`), the panel menu (`data-pu-panel-menu`: theme, Restart panel, Shut down), `PanelUI.menu()` for a row's actions, and `PanelUI.latest()`, which drops an answer to a question since replaced | in new panels |
| `panel-tokens` | `gui/tokens.css` | every color, spacing, size and type token a panel and the kit's page files use, light and dark from one value each | in new panels |
| `check-panel` | `scripts/check-panel.mjs` | the UI standard's checklist in a browser: sideways scroll at 9 widths in light and dark, script errors, one primary, groups over three, text cut short, no panel menu; `scripts/check.mjs` runs it. Pages to load go in `tool.json` `panelCheck` | in new panels |
| `release` | `scripts/release.mjs` | a ZIP of the tool, verified to work on its own, and publishing it | in new tools |
| `brief` | `scripts/brief.mjs` | the start of a session in one page: ROADMAP's first section, the decision count, the register's index and the rows that can recur, sizes against budget | in new tools |
| `lint-portability` | `scripts/lint-portability.mjs` | no code depends on a file outside the folder: a climb above the root, a `../` path, a hardcoded home folder. Nor takes more power than it needs (9c). Declared `reads` pass; `scripts/check.mjs` runs it, `--quick` too | from standard 3 |
| `public-address` | `lib/public-address.mjs` | reading other people's websites: refuses an address, a name or a redirect that leads to this computer or its network, with a size and time limit, and a proxy that holds a browser to the same (9c) | |
| `check-colors` | `scripts/check-colors.mjs` | a panel's color values stay in its token block, and no token is used that nothing defines; the tools check runs it too | in new panels |
| `problem-log` | `gui/problem-log.mjs` | what went wrong in a panel, kept 30 days in `data/logs/` with private things taken out first: runs and their output, refused requests, errors in the server and on the page. It sends nothing | in new panels |
| `problem-report` | `gui/problem-report.js` | **Report a problem** in the panel menu: shows the report, takes a sentence, saves it as a file the person sends. Needs `problem-log` and `panel-ui` | in new panels |
| `problem-list` | `scripts/problems.mjs` | for whoever fixes the tool: the reports in a folder, the same problem counted together | in new panels |

The kit is written in Node.js whatever the tool's stack, so tool-techne
keeps one copy of each check instead of one per language. Copies, not a
package, so every tool works on its own after a ZIP download.

### 4. Write scope is the folder

A tool writes only inside its own folder. It reads outside it only through
`reads`. Code from elsewhere is copied in and listed in `vendored`, never
imported across folders.

`scripts/lint-portability.mjs` (kit) measures it, because reasoning does
not work: the missing file is there while you look. One tool broke this
way three times, never once locally, before it was a gate. A read a script
needs on purpose is declared in `reads` with `by` and `why`; a single line
the rule should not apply to carries a `portability-ok: <why>` comment.
**Checked** from standard 3.

### 4a. Writing to an outside platform waits on a decided destination

A tool that writes to a platform outside its folder (a media library, a
CMS, a shared drive, any service reached through an MCP server or an API)
does not build that write until two things are in ROADMAP Decisions:

- **Where each output goes** on that platform: the folder structure, the
  naming, and who owns those folders.
- **Who approved** the tool writing there.

Until then the destination is an open question and the tool stops at
local output. A guessed destination puts files in the wrong place in a
library other people use, where moving them back is by hand and sometimes
not allowed. Reading from a platform needs no such decision. Not checked:
a check cannot see what a tool sends to an outside service. It is
judgment, and the starter rules in AGENTS.md say it.

### 5. Documents: one job per file

| File | Reader | Holds | Never holds |
| --- | --- | --- | --- |
| `README.md` | someone meeting the tool | what it is, setup, how to start it | the step-by-step |
| `RUNBOOK.md` | the person running it | each task start to finish, and what to do when something goes wrong | reasons |
| `ARCHITECTURE.md` | the AI, when it needs it | the parts, the data, who writes what | rules |
| `ROADMAP.md` | the next session | where to start, then **Decisions**, next steps, known gaps | finished work as history |
| `AGENTS.md` | every AI assistant, every session | how to work with the person, the rules that are not obvious, a read-first table | explanation that belongs in ARCHITECTURE |
| `DEFECT-REGISTER.md` | everyone | what broke, why, and whether it can again | dates as sections |
| `SECURITY.md` | whoever checks a shared tool | passwords and keys, network, what it runs and changes | |

Every document in `docs` must exist. **Checked.** Whether each holds only
its own job is judgment.

**AGENTS.md stays focused.** It is read every session, so it holds the
rules most sessions need, and detail goes in ARCHITECTURE. Over 250 lines
is reported. A tool whose rules are genuinely needed most sessions sets
its own limit with `tool.json` `agentsMaxLines`, and says why in its
ROADMAP decisions. **Checked (warning).**

**A feature longer than one session gets a plan file**, outside the
tool's repo and backed up (`guides/plan-a-long-feature.md`, from
`skeleton/core/guides/`). A release ships the repo, and a plan names real
records, so it is never committed in the tool. Settled things move from it
into the documents above.

**ROADMAP opens with where to start, then settled decisions.** A decision
not written down gets argued again. A missing Decisions heading, or one
past the third section, is reported. **Checked (warning).**

**Finished work leaves ROADMAP.** It is deleted: git keeps the history,
and a released tool lists it in `CHANGELOG.md`. More than 10 ticked boxes
is reported. **Checked (warning).**

**Session documents have a size budget.** ROADMAP 40 KB, the register
150 KB, set from six real tools whose ROADMAPs ran 4 to 133 KB and
registers 11 to 290 KB. A session that reads them whole pays for every
line, every time. ROADMAP's budget leaves out its Decisions section:
decisions grow for as long as a tool lives and are searched, not read
whole (the brief prints only their count), so they have no budget. Over
budget is reported; a tool raises its own with `tool.json` `docMaxKB` and
says why in its decisions.
`check-standard.mjs --list` shows each tool's sizes. **Checked (warning).**

**A register over budget moves its closed rows, it does not trim them.**
In a fields register, a GATE or GEN row that answers "Again?" with no moves
in full to `defects/<section>.md`, and its section keeps one index line
(number, title, tag). Rows that can recur stay in full. The
`lint-register-fields` module counts both places and fails when they
disagree. **Checked.**

**A session starts from `scripts/brief.mjs`, not from the whole files.**
It prints ROADMAP's first section, the decision count, the register's
index and every row that can recur (RULE, POINT, OPEN), in about a page.
The skeleton's Claude Code SessionStart hook runs it; other assistants
are told to in AGENTS.md. The register is still read, one section at a
time, for the area being changed. Not checked: whether a session reads
more than it needs is judgment.

### 6. Every AI assistant finds the instructions

`AGENTS.md` is the one instruction file. Others point to it:

| File | Read by |
| --- | --- |
| `CLAUDE.md`, containing `@AGENTS.md` | Claude Code, which imports the file |
| `GEMINI.md` | Gemini CLI |
| `.github/copilot-instructions.md` | GitHub Copilot |

Codex, Cursor and others read `AGENTS.md` directly. A missing pointer, or
one that does not name AGENTS.md, is reported. **Checked (warning).**

Workflows a tool repeats are written as plain Markdown in `guides/`, which
any assistant can follow. A slash command in `commands/` is a short file
that points at its guide.

### 7. Defect register from day one

Every tool runs again, so every tool keeps one. `scripts/lint-register.mjs`
fails when its counts are wrong, and a Claude Code Stop hook runs it.
**Checked.** The lint is one of the two kit modules, or the tool's own when
it also counts the tool's own numbers (built pages, gate scripts). A tool's
own lint is left out of `kit`, so no sync replaces it.

### 8. One check command

`node scripts/check.mjs` runs every gate: the register lint, the secrets
scan, the portability lint (from standard 3), and the tool's `test`
command. `--quick` leaves out the tests and the panel gate.

**A pre-commit hook runs the quick check before every commit**:
`.githooks/pre-commit`, turned on by `scripts/install.mjs` (git does not
carry that setting with a folder, so setup sets it). It works with every AI
assistant and with none, which Claude Code hooks do not. A missing hook, or
one not turned on, is reported. **Checked (warning).**

- **Prefer a gate to a rule.** A rule needs someone to remember it. A gate
  does not.
- **Positive-control a new gate.** Put the defect back and watch it fail.
  A gate that has only ever passed has not been tested.

### 9. No secrets in what git keeps

Passwords and keys go in `.env` or `secrets/`, both ignored by git, with a
committed `.env.example` showing what is needed. `check-secrets` fails on a
committed `.env`, anything in `secrets/`, key files, and text shaped like a
real key. **Checked**, by the tool's own check.

A tool that collects third-party data (pages harvested from a live site,
which carry that site's own public browser keys) lists those folders in
`tool.json` `secretsIgnore`, as patterns like `sites/*/_source/**`. Each run
says how many files it skipped. Never list a folder where the tool's own
settings or credentials could land.

A tool pushed to GitHub also turns on GitHub's secret scanning and push
protection (free for public repos). The tool's own scan runs first, before
anything leaves the computer; GitHub's catches more kinds of key. Not
checked: it is a repository setting.

### 9a. Packages are checked before and after they are added

Before a package is added, the AI checks it is maintained: a release in
the last year, and no security issue left open without an answer. An
abandoned package is the one that gets dropped later, because nobody
publishes the fix. Not checked: it is judgment.

After it is added, `.github/workflows/security.yml` runs `npm audit` on
every push and fails on a high or critical advisory, alongside Semgrep.

### 9b. Packages stay current, and every update is tested

Pinned versions are right for a tool: the same install every time. But a
pin never moves by itself, so a package with a security problem found
after it was added stays in the tool until someone notices.

- `.github/dependabot.yml` asks GitHub for a pull request each week for
  the tool's packages (npm or pip, by stack) and for the GitHub Actions
  its workflows use. Small updates come grouped in one pull request.
  **Checked, warning**, including that a tool with packages lists their
  ecosystem.
- `.github/workflows/check.yml` runs `node scripts/check.mjs` on GitHub
  for every push and pull request, so a Dependabot update that breaks a
  test is red before it is merged. A test that needs something only the
  person's computer has (a local database, `.env`) is left out of that
  file's last step, with the reason beside it, and still runs locally.
  **Checked, warning** that the file exists.
- `release.mjs --publish` turns on Dependabot alerts and security
  updates, which open a fix the day an advisory is published. Not
  checked: they are repository settings. A tool not published through it
  turns them on in the repo's Settings > Code security.

### 9c. Safe by design

Ask of every feature: if this goes wrong, or someone misuses it, how much
can it damage? The language matters little: Node, Bash, Python and
PowerShell all run with the person's full permissions.

- **Least power.** Use the plainest way that does the job. A folder is
  chosen from a list the page draws, not by a script that compiles code
  and presses keys. No hidden or encoded PowerShell, no key presses, no
  taking over windows. **Checked** (`lint-portability`).
- **Input is not trusted.** Check every path, address and file before it is
  used, on the server and not only in the page. A value is passed as its
  own argument, never put into a command's text. A path that must stay in
  a folder is resolved, then checked against that folder. A web address the
  tool opens is checked at every redirect, and where its name leads (kit
  `public-address`).
- **A page from someone else is opened in a sandboxed browser.** Playwright
  starts Chromium with its sandbox off: pass `chromiumSandbox: true`.
- **Only the person can drive it.** A panel uses the kit's `localOnly()`
  on every request: it refuses other computers, and a change from any page
  but the panel's own. An app on a network needs a sign-in.
- **Secrets stay in `.env`**: never in git, a log, an address or a backup.
  **Checked** for git (section 9).
- **Mistakes can be undone.** Preview first. Ask before deleting or
  publishing. Write a new file, then swap it in. Data git does not keep
  has a backup, and a restore from it has been tried.
- **Few packages, kept current.** Each one runs with the same permissions
  (sections 9a and 9b).

A tool that security software stops is not fixed by disguising it. Remove
the behavior, or have whoever manages the computer allow it.

### 10. Runtime pinned

A `node` tool sets `engines.node` in `package.json` (**checked**) and has a
matching `.nvmrc` (**checked, warning**). New tools start at Node.js 26.15.1,
the oldest version tool-techne is tested on.

A `python` tool sets `requires-python` in `pyproject.toml` (**checked**)
and has a `.python-version` (**checked, warning**). New tools start at
Python 3.10.

A `static` tool runs in any browser and pins nothing.

### 11. Setup that explains itself

`scripts/install.mjs` installs everything and is safe to run again.
`--check` reports and changes nothing. In Claude Code a SessionStart hook
runs it, and says nothing unless something is missing.

A step only one tool needs (a browser download, a file that must exist)
goes in the tool's own script, listed in `tool.json` `setupExtra`. The
standard installer runs each one after its own steps, passing `--check`
through. Each listed script must exist. **Checked.**

### 12. Data has a place

`data/` holds what the tool saves while it runs, one folder per record. It
is ignored by git. Files only a script may write are named in
ARCHITECTURE.md. An AI reads them and never edits them by hand.

### 13. Scripts do the mechanical work, the AI does judgment

Anything that can run without judgment is a script, and costs no AI tokens.
The AI is for reading, deciding and writing. RUNBOOK labels each step with
which one it is.

**Before a new tool or feature, check what already does it**:
`node tool-techne/scripts/overlap.mjs "<words>"` searches every active
tool's purpose, script headers, commands, guides and RUNBOOK headings.
Memory of what each tool does goes stale as tools grow. The guided start
and `guides/build-a-feature.md` step 1 run it. Not checked: whether
someone ran it is not something a file can show.

### 14. Design choices are made on purpose, and again as the tool grows

`guides/design-choices.md` (in every tool; the source is
`skeleton/core/guides/`) is how a choice about storage, hosting, sign-in,
outside services or structure gets made: questions about the job, one
recommendation with its concept named, the best alternative, and what would
make the person switch.

- **At the start**, the guided start and `/new-tool` run it before the
  folder is made. Two questions for a small tool, more for one that runs
  all the time, is shared, is on a network or holds private data.
- **When the tool grows**, `guides/build-a-feature.md` step 1 checks each
  feature against its list. Most features need no choice, and say so in a
  line.
- What was chosen is in ARCHITECTURE "Design". Why, over what, and "Switch
  if" are in ROADMAP Decisions. **A "Switch if" that comes true reopens a
  settled decision.**

The guide is there, and an `app` has a design written down. **Checked
(warning).** Whether a feature was held against the list is judgment: a
file cannot show it.

## Profiles

A tool picks one. The core above still applies.

### page: a page you open in your browser

Stack `static`. One `index.html` with its style and script inside it, until
it is big enough to split. No server, no port, nothing to install. Its
tests check what every page needs: a language, a title, a viewport, alt
text on images, one `h1`.

### panel: a local dashboard that runs the tool's scripts

Stack `node`.

- `gui/server.mjs` on `node:http`, no framework. `gui/index.html`, one
  file.
- Listens on `127.0.0.1` only, refuses any Host that is not localhost, and
  refuses cross-origin POSTs. A page elsewhere cannot drive it.
- Buttons map to a fixed `ACTIONS` table. Each entry checks its input and
  builds an argument list. Scripts run without a shell.
- One job at a time. Stop ends the whole process tree.
- Actions that touch something outside the computer go in a `LIVE` set and
  need the record's name typed to confirm.
- Port: a hundred of its own, like an app (see app below).
- The page is built on IBM Carbon's tokens and usage rules, written by
  hand: no Carbon package or CDN. The template's token block is the
  starting palette (light and dark), and color values live only there.
  One primary button per screen; live actions are danger buttons with a
  typed confirmation. A workspace that keeps a fuller UI standard lists it
  in the tool's `vendored`.
- **A panel that grows into a toolkit switches tools from one view menu**
  at the left of its header, never a row of header tabs: tabs run out of
  width as tools are added, and read as one form's sections. Each view's
  root carries `data-pu-view` and `data-pu-view-title`; the `panel-ui` kit
  module builds the menu, gives each view its own address (`#name`), and
  hides the button while there is one view. The template starts with one.
- **Every panel has a `<prefix>-panel` command, and it opens the panel in
  the default browser**, whether the panel was already up or just started.
  The scaffold writes it. The check looks for the file and its
  `Start-Process http://localhost:<port>` line; it cannot see a browser
  open. **Checked.**

### cli: commands you type

Stack `node` or `python`. No port.

### app: a service that runs all the time

Stack `node` or `python`. Starts with `core/`, `modules/` and `deploy/`. Modules never
import each other. Port: each app owns a hundred of its own (4900 to 4999,
then 5100 to 5199, and so on), so it can add services beside its main port.

**Every tool with a port, panel or app, owns its hundred.** Its port is
the first of the next hundred no tool uses; round thousands (5000, 6000,
8000...) are skipped because other software claims them by default. No
other tool's port may sit in its hundred, so no two tools are a digit
apart. A tool already alone in a lower hundred (a shipped panel on 4870)
keeps its port. **Checked.**

## Stacks

| Stack | Profiles | `test` |
| --- | --- | --- |
| `static` | page | `node --test` |
| `node` | cli, panel, app | `node --test` |
| `python` | cli, app | `{python} -m unittest discover -s tests -t .` |

In a `test` command, `{python}` becomes this computer's Python 3: the one in
the tool's `.venv/` if it has one, otherwise `python`, `python3` or
`py -3`, whichever runs and reports Python 3. On Windows `python3` is often
a Microsoft Store placeholder, so a name alone is not trusted. Python tests
use the standard library's `unittest`, so a new tool installs nothing.
Packages go in `requirements.txt`, and `install.mjs` puts them in `.venv/`.

A stack is a folder in `stacks/` plus an entry in `STACKS` in
`scripts/lib/standard.mjs`. A file in a stack ending `.append` is added to
the end of the matching skeleton file instead of replacing it.

## Options

### guard: lock the tool against one-off fixes

For a `shared` tool. When someone reports a problem in one record, the fix
belongs in that record, not in the tool. Without a lock an AI may change
both, and every copy of the tool drifts.

- Tool files are read-only to Claude until the person types
  `/<prefix>-tool`, which unlocks them for four hours. Claude cannot unlock
  itself.
- `guard.open` lists the folders that are always editable.
- Claude Code only: it is built on hooks.

Recommended for a `shared` tool. **Checked (warning).**

### modules: a toolkit's tools

A tool that grows into a toolkit (one panel, several jobs) keeps each job
as a module, so one can be added, read or removed by its folder:

```
modules/<name>/
  README.md     the module's guide: what it does, its steps for any AI
  scripts/      its scripts
  actions.mjs   its panel buttons: ACTIONS and LIVE, loaded as "<name>.<action>"
  view.html     its view, one data-pu-view section, listed in the view menu
  view.js       optional: the view's script, loaded after the page's own
  routes.mjs    optional: handle(req, res, u) for the module's own requests
```

`node tool-techne/scripts/new-tool.mjs --module <name> --tool <tool>`
writes it from `skeleton/module/` (and `skeleton/module-panel/` in a panel)
and lists it in `tool.json` `modules` as `{"title", "purpose"}`. The
panel's `loadModules()` (kit `panel-core`) adds its actions and puts its
view where `gui/index.html` says `<!-- MODULE VIEWS -->`, so neither the
server nor the page is edited for it. The brief lists the modules, one
line each, and `overlap.mjs` searches them.

- Each listed module has its folder and `README.md`. **Checked.**
- A module with a view needs the page's `<!-- MODULE VIEWS -->`. **Checked.**
- **A module never reaches into another module's folder.** What two need
  goes in the tool's `scripts/lib/`, so either can be removed. **Checked.**
- A `modules/` folder with a `README.md` that `tool.json` does not list.
  **Checked (warning).**

### commands: slash commands

- Source is `commands/` in the tool. Every file starts with the tool's
  prefix. **Checked.**
- `scripts/install.mjs` copies them where `commands.install` says. Never
  edit an installed copy. **Checked.**

## The tools check

```
node tool-techne/scripts/check-standard.mjs              this folder
node tool-techne/scripts/check-standard.mjs <tool>       one tool
node tool-techne/scripts/check-standard.mjs --all        every tool beside tool-techne
node tool-techne/scripts/check-standard.mjs --list       names, kinds, stacks, ports
node tool-techne/scripts/check-standard.mjs --registers  every tool's register lint
node tool-techne/scripts/kit.mjs status                  which kit copies differ
node tool-techne/scripts/kit.mjs sync --all              copy the kit into every tool, keeping copies ahead of it
```

## Bringing an existing tool over

A tool built to an older standard (it has a `tool.json`) moves over with:

```
node tool-techne/scripts/migrate.mjs <tool folder>
```

It runs the tool's own check first and stops if that fails. Then it moves
CLAUDE.md to AGENTS.md word for word (or keeps both, when CLAUDE.md already
imports AGENTS.md), updates `tool.json`, keeps the tool's
own gates in `test` and its own installer in `setupExtra`, copies the kit,
adds the hooks, and runs the check again. It does not commit: it lists the
files it changed, and every other file that mentions CLAUDE.md, for a
person to review. `--dry-run` says what it would do.

## Sharing a tool

`node scripts/release.mjs <version>` builds `dist/<name>.zip` from the last
commit, unzips it somewhere empty, installs its dependencies there, and
runs the full check in that copy. If the tool quietly depends on anything
outside itself, that is where it shows. `tool.json` `releaseExclude` lists
folders that hold the person's own records or client work, left out of the
ZIP. `--publish` tags, pushes and creates the GitHub release.

For people who only use the tool, `releaseFolder` (`"Tool files"`) puts all
of it in one folder inside the ZIP, and `releaseTop` lists the files that go
beside that folder, such as the one to double-click.

Files a tool copies from elsewhere, like a standards document kept once
beside the tools, are listed in `vendored`. The check reports a copy whose
source changed, and `node tool-techne/scripts/vendor.mjs sync <tool>`
updates it (`--commit` also commits the updated copies, only those files;
`--hook` runs it quietly from a Claude Code hook, so no one has to remember).
A copy with uncommitted edits of its own is held and reported, never
overwritten. A source that is not on the computer at all, as in a
handed-over copy, is not reported. **Checked (warning).**

## Upgrading a tool

`node tool-techne/scripts/upgrade.mjs <tool>` (or `--all`) runs every
upgrade step since the standard the tool's `tool.json` records, with the
tool's check before and after. Each step is idempotent. It never commits.

| Standard | What the upgrade adds |
| --- | --- |
| 2 | the pre-commit hook, the AI pointer files, the release script and `dist/` in .gitignore, `guides/build-a-feature.md`, fresh kit copies, the Claude Code register and setup hooks |
| 3 | the `lint-portability` kit module. Run it after the upgrade: each read outside the folder is either copied in (`vendored`) or made soft and declared in `reads` with `by` and `why` |
| 4 | `guides/design-choices.md`, and the lines in `guides/build-a-feature.md` and `AGENTS.md` that lead to it. An `app` then writes its "Design" in ARCHITECTURE.md; past decisions are not redone |

## Changing the standard

Raise `standard` here and in `scripts/lib/standard.mjs`, add the upgrade
step in `scripts/lib/upgrades.mjs`, add the check with a positive-control
test, and add a row to the upgrade table above.
