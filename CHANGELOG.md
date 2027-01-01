# Changelog

What changed in each release, for people using tool-techne. Defects and
their causes are in [DEFECT-REGISTER.md](DEFECT-REGISTER.md).

## Unreleased

- **Report a problem** in the panel menu of new tools. The panel keeps what
  went wrong for 30 days, on the user's computer, with passwords, emails,
  user names and signed links taken out before it is written. The user reads
  the report, saves it as a file and sends it: the tool sends nothing. The
  same fault has the same code on every computer, and
  `node scripts/problems.mjs <folder>` counts them. For a tool you have, add
  `problem-log`, `problem-report` and `problem-list` to `tool.json` `kit`,
  sync, and add the lines at the top of `gui/problem-log.mjs` to its server
  and page. A tool can take out more with `hide`, and save reports to a
  folder the team shares with `saveTo`.
- **A web page can no longer stop a panel** by asking it for an address it
  cannot read. New tools have this. In a tool you have, in
  `gui/server.mjs`, replace `const u = new URL(req.url, 'http://localhost');`
  with `const u = URL.parse(req.url, 'http://localhost');` and, on the next
  line, `if (!u) return send(res, 400, {error: 'not a valid address'});`.
- **`fetchPublic` can read just the start of a long page** (`cut: true`),
  for a tool that only needs its top.
- **A ZIP that shows its user only what to double-click.** Set
  `releaseFolder` and `releaseTop` in `tool.json`: the tool goes in one
  folder, and the files you list go beside it.
- **A panel can add its own item to the panel menu**
  (`PanelUI.panelItem`), such as its version.
- **Standard 4: a design step, at the start and every time a tool grows.**
  `guides/design-choices.md` asks about the job, recommends one option for
  each choice (storage, where it runs, who can get in, outside services),
  names the concept, gives the best alternative and says what would make
  you switch. The guided start runs it before the folder is made, and
  `guides/build-a-feature.md` checks every feature against its list. The
  guide also covers new tool or part of an old one, and what modules may do
  and share. The check warns about an `app` with no design written down.
  For a tool you already have, run `node scripts/upgrade.mjs <tool>`.
- **A panel takes changes only from its own page** (kit `panel-core`). A
  page on another port of the same computer could run its actions. Run
  `node scripts/kit.mjs sync <tool>` for each tool with a panel, then
  restart the panel. A server whose pages are framed by a page on another
  port passes `localOnly(req, res, {framed: true})`.
- **New kit module `public-address`**, for a tool that reads websites. A
  site can no longer send the tool to this computer or its network by an
  address, a name or a redirect. Add it to `tool.json` `kit`, then run
  `node scripts/kit.mjs sync <tool>`.
- **A panel cannot be shown inside another site**, and a request for an
  action that does not exist can no longer end it (kit `panel-core`).
- **The standard has a "Safe by design" section** (9c): what a tool may do
  to the computer it runs on, and which parts are checked.
- **The portability lint stops code that takes more power than it needs**
  (kit `lint-portability`): PowerShell that skips its script policy, hides
  its window or runs an encoded command, and code that presses keys or
  takes over windows. Security software can take it for malware and delete
  a tool's files. Find a plainer way, or mark the line `portability-ok`
  and say who allowed it.
- **A Dependabot pull request runs each check once, not twice**, in new
  tools: private repositories have limited free minutes on GitHub. For a
  tool you already have, copy the `on:` block from
  `skeleton/core/.github/workflows/` into its two workflows.
- **New tools start on the current GitHub Actions**: `checkout`,
  `setup-node` and `setup-python` 7. A tool you already have gets the same
  updates as Dependabot pull requests: merge each when its checks pass.
- **Node.js 26.15.1 is the minimum**, for tool-techne and for new tools.
  Node 26 before that release has a critical flaw (CVE-2026-143945). A tool
  you already have keeps its own minimum: to raise it, change `.nvmrc` and
  `engines.node` in `package.json`.
- **A large defect register can keep its closed rows in their own files**
  (kit `lint-register-fields`). GATE and GEN rows that have not recurred
  move in full to `defects/<section>.md`, one index line each stays behind,
  and the lint holds the two together. A tool with no `defects/` folder is
  checked as before.
- **The brief lists up to 60 rows that can recur** (kit `brief`), not 30: a
  tool with 38 had 8 it never named.
- **Tooltips show inside dialogs** (kit `panel-ui`). They were drawn behind
  an open dialog, so an "i" beside a field there did nothing. The panel
  check (kit `check-panel`) now fails a dialog tooltip that cannot be seen.
- **The tooltip on an "i" closes when the pointer leaves it** (kit
  `panel-ui`). It stayed open until a click. `check-panel` tests it.
  Run `node scripts/kit.mjs sync --all`.
- **The panel menu's button is a gear** (kit `panel-ui`). Leave the
  `data-pu-panel-menu` button empty and the kit draws the icon, its name
  and its tooltip. A button that still says "Panel" keeps its text until
  you empty it.
- **A panel started right after a shut down waits for its port** (kit
  `panel-core`), up to 10 seconds, and says in one sentence when another
  program holds it. Run `node scripts/kit.mjs sync --all`.
- **A panel's command opens it in the browser.** `/<prefix>-panel` opens
  the default browser whether the panel was already up or just started.
  The check fails an active panel tool whose command is missing or does
  not open it. An existing panel copies step 4 from
  `profiles/panel/commands/`.
- **`vendor.mjs sync --commit` waits for `main`.** A tool on a feature
  branch is not synced or committed to until the branch is merged, so a
  hook never adds a commit to work in progress.
- **Writing to an outside platform waits on a decided destination**
  (TOOL-STANDARD 4a). A media library, CMS, shared drive or any service
  reached through an MCP server or API: the folder structure, naming and
  the approval go in ROADMAP Decisions before the write is built. New
  tools get the rule in their starter AGENTS.md. A written rule, not a
  check: nothing can see what a tool sends to a service.

## 1.5.0

- **A tool can be frozen or archived.** `tool.json` `status`: `active`
  (the default), `frozen` or `archived`. Syncs, upgrades, checks and
  hooks run with `--all` skip frozen and archived tools; `--list` shows
  every tool with its status. A tool coming back is set to `active`.
- **Tool standard 3: no code depends on a file outside the folder.** A
  new kit module, `lint-portability` (`scripts/lint-portability.mjs`),
  fails on a climb above the tool's root, a `../` path handed to a file
  call, an import from outside, or a hardcoded home folder. A read a
  script needs on purpose is declared in `tool.json` `reads` as
  `{"path", "by", "why"}`; one line can carry `portability-ok: <why>`;
  `portabilitySkip` leaves template folders out. `scripts/check.mjs`
  runs it, `--quick` included. `upgrade.mjs` adds it to existing tools.
- **Check what already does it, before building.** `scripts/overlap.mjs
  "<words>"` searches every active tool's purpose, script headers,
  commands, guides and RUNBOOK headings, and ranks the matches. The
  guided start and `guides/build-a-feature.md` step 1 run it.
- **A toolkit panel switches tools from one view menu.** The `panel-ui`
  kit module builds it from `data-pu-view` sections and a `data-pu-view-menu`
  button: each view has its own address, the button shows the current
  one, and it stays hidden with a single view. `PanelUI.menu()` opens the
  same menu for a row's actions. The panel template starts with one view.
- **Toolkit modules.** `new-tool.mjs --module <name> --tool <tool>` adds
  `modules/<name>/` (a guide, a first script, and in a panel its actions
  and view) and lists it in `tool.json` `modules`. The panel loads each
  module's actions and view with `loadModules()` (kit `panel-core`); the
  brief lists the modules; the check holds each to its own folder.
- **The standard's version and kit table are checked against the code**
  (register 7.2, now a gate).

## 1.4.0

- **Packages stay current, and every update is tested (standard 9b).**
  New tools carry `.github/dependabot.yml` (npm or pip by stack, plus
  GitHub Actions; minor and patch grouped; major `@types/node` left to
  the person) and `.github/workflows/check.yml`, which runs
  `node scripts/check.mjs` on GitHub for every push and pull request.
  `check-standard.mjs` warns when either is missing, or when a tool with
  packages has no entry for them. `release.mjs --publish` turns on
  Dependabot alerts and security updates for a GitHub origin. Existing
  tools copy both files in and run `kit.mjs sync`; a tool whose tests
  need a local database or `.env` trims `check.yml`'s last step.
- **Fix: the release script now does what the standard said it did.**
  TOOL-STANDARD.md said `release` turns on Dependabot alerts; only one
  AI's slash command did (register 8.1).
- **Sessions start from a one-page brief, and session documents have a
  size budget.** A new kit module, `brief` (`scripts/brief.mjs`), prints
  ROADMAP's first section, the decision count, the register's index and
  every row that can recur; new tools carry it and run it from the
  SessionStart hook. `check-standard.mjs` warns on a ROADMAP over 40 KB or
  with more than 10 ticked boxes, a register over 150 KB, and a Decisions
  heading past the third section; `tool.json` `docMaxKB` raises a budget.
  `--list` shows each tool's sizes. The ROADMAP budget leaves out the
  Decisions section, which grows for good and is searched, not read
  whole; `--list` and the brief show its size apart. ROADMAP's order is now where to start,
  then Decisions, as the skeleton already had it. Existing tools add
  `"brief"` to `kit` and run `kit.mjs sync`.
- **The feature plan template is leaner.** The check runs once at the
  start and after each change, not before and after; the next-session
  prompt starts from the brief instead of re-reading AGENTS.md; a "Waiting
  on the person" table blocks the next session when something has waited
  longer than one; finished session blocks shrink to one line; token counts
  are asked for, not written as "not shown".
- **Fix: the standard lists `check-colors`, and the example manifest says
  standard 2.**
- **`"guard": false` is a decided no.** A shared tool whose person has
  chosen no edit guard sets it, and the standing warning stops. `null`
  still means undecided and still warns.

- **Every tool with a port owns a hundred, panels included.** A new
  panel takes the first port of the next unused hundred, as an app does,
  instead of the next free port from 4870. `check-standard --all` fails
  two tools in one hundred (two panels on 4870 and 4871 sat a digit
  apart). A tool alone in a lower hundred keeps its port. `nextAppPort`
  and `PANEL_PORT_START` are gone: `nextPort(used)` serves both.

- **Each app owns a hundred of ports.** A new `app` takes the first port
  of the next unused hundred (4900, then 5100: round thousands are
  skipped), and panels skip app hundreds. `check-standard --all` fails a
  tool whose port sits in another app's hundred. Before, a second app took
  4901, beside the first.

- **Fix: the parent repo's ignore entry for a new tool is anchored**
  (`/<name>/`). Unanchored, it also hid `feature-work/<name>/` plans from
  the parent repo. A workspace with older entries can add the leading
  slash by hand.

- **Principles** at the top of TOOL-STANDARD.md. New tools' AGENTS.md and
  `guides/build-a-feature.md` ask which of correct, cheaper or safe a
  feature serves, and give every new choice a default. Existing tools can
  copy the two rules from `skeleton/core/AGENTS.md`.

- **A plan for long features**, `guides/plan-a-long-feature.md` in new
  tools: one file outside the tool's repo carries a feature across
  sessions, assistants and model switches, with a usage row per session.
  Existing tools can copy the guide from `skeleton/core/guides/`.

- On Windows, a panel's jobs no longer open a console window over the
  browser. `panel-core` and `setup-check` start every child process with
  `windowsHide: true`; a detached panel has no console, so without it
  Windows gave each job a new one.

## 1.3.1

- `vendor.mjs sync --commit` commits the updated copies in each tool, and
  only those files. `--hook` makes it quiet for a Claude Code hook, so a
  change to a shared document can reach every tool without anyone
  remembering to sync.
- A copy edited in place in a tool is held and reported, never overwritten.

## 1.3.0

- **Tool standard 2.** `node tool-techne/scripts/upgrade.mjs <tool>` (or
  `--all`) brings a tool made with an earlier tool-techne up to date, with
  its check run before and after. It never commits.
- **Share a tool.** Every tool now has `scripts/release.mjs`: it builds a
  ZIP someone else can use with nothing around it, and proves that by
  running the tool's check in an unzipped copy. `releaseExclude` in
  tool.json leaves out folders of your own records or client work.
  `--publish` puts the release on GitHub.
- **A feature guide** in every tool, `guides/build-a-feature.md`: the steps
  any AI follows to add something, test first.
- **Shared documents.** `vendor.mjs` keeps files a tool copies from
  elsewhere (like a standards document) in step with their source. A
  source that is not on the computer, as in a handed-over copy, is no
  longer reported.
- `agentsMaxLines` in tool.json sets a tool's own limit for AGENTS.md.

## 1.2.2

- `migrate.mjs` accepts a tool that already keeps its rules in AGENTS.md.
- Fixed: the list of changed files cut the first letter off one path.

## 1.2.1

- `secretsIgnore` in tool.json: folders of harvested third-party data the
  secrets scan skips, with every run saying how many files it skipped.

## 1.2.0

- `migrate.mjs` moves a tool from an older tool standard onto this one.
- `setupExtra`: a tool's own setup steps, run by the standard installer.
- A second register format, and a tool may keep its own register lint.

## 1.1.0

- **Python** tools (command line and background service).
- A **pre-commit hook** in every tool, so every commit is checked for
  passwords and keys with any AI assistant or none.
- CI on Windows, macOS and Linux. Node.js 22 is the minimum.
- START-HERE checks the kind of tool fits the job before choosing (a page
  cannot remind anyone), and warns about OneDrive and Downloads folders.
- Fixed: the edit guard let edits through on macOS.

## 1.0.0

- First release: the guided start for any AI, page and Node.js tools, the
  tool standard, and the checks that keep each tool to it.
