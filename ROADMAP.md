# Roadmap

## Start here (next session)

v1.5.0 released: standard 3 (the `lint-portability` kit module, `reads`
with `by` and `why`), `scripts/overlap.mjs`, the view menu in `panel-ui`,
and toolkit modules (`new-tool.mjs --module`, `loadModules`). Still open:
copy `dependabot.yml` and `check.yml` into the existing tools (a tool whose
tests need a local database or `.env` trims `check.yml`'s last step), and
testing the walkthrough on assistants other than Claude, which needs a
person with those accounts.

## Decisions (settled, do not reopen)

- 2026-11-11: **Session documents have a size budget, and sessions start
  from `brief.mjs`.** ROADMAP 40 KB, register 150 KB, 10 ticked boxes,
  warnings only, raised per tool with `docMaxKB` and a reason. Evidence:
  in six tools, ROADMAP ran 4 to 133 KB and the register 11 to 290 KB, and
  the two largest started each session on about 75k and 99k tokens. This
  adds to the 2026-10-09 AGENTS.md decision, which measured only AGENTS.md;
  it does not reopen it. Warnings, not a `STANDARD` raise, so no tool fails.
- 2026-11-11: **ROADMAP order is where to start, then Decisions.** The
  skeleton and every tool already did this; the standard said the reverse.

- 2026-11-03: **Every release gets a security review.** The changes since
  the last release are reviewed (in Claude Code, `/security-review`) and
  SECURITY.md updated before it ships. The skeleton's ROADMAP carries it as
  a starting decision, so every new tool has it from day one.

- 2026-10-09: **A template plus a scaffold script, not a written plan.** A
  plan in prose drifts. A skeleton that runs, and a check, do not.
- 2026-10-09: **AGENTS.md is the one instruction file.** CLAUDE.md,
  GEMINI.md and Copilot's file point to it. Most assistants now read
  AGENTS.md, and one file cannot disagree with itself.
- 2026-10-09: **Workflows are Markdown any AI can follow.** Slash commands
  and hooks are Claude Code extras on top, never the only path.
- 2026-10-09: **START-HERE.md stands alone.** A person using a browser chat
  pastes that one file. It cannot rely on the AI reading any other.
- 2026-10-09: **The kit stays in Node.js for every stack.** One copy of each
  check, not one per language. Node.js is the one thing everyone installs.
- 2026-10-09: **Stacks are added when someone asks.** `static` and `node`
  first, Python next. Each stack is upkeep.
- 2026-10-09: **`page` with `static` is the default for beginners.** Nothing
  to install, and anyone can open it.
- 2026-10-09: **Tools sit beside tool-techne, not inside it.** Updating means
  replacing one folder, and no tool is touched.
- 2026-10-09: **Kit copies, not a package.** A tool downloaded as a ZIP
  still works on its own.
- 2026-10-09: **The secrets scan is required in every tool.** People new to
  code paste keys into files, and a key pushed to a public repo is found by
  bots within minutes.
- 2026-10-09: **No plugin packaging.** Plugin commands are namespaced and
  cached, and a plugin does not load its instruction file. Revisit if
  tool-techne gets users who never edit it.
- 2026-10-09: **MIT license, author Michael Kelly.**
- 2026-10-09: **Releases ship a built `tool-techne.zip`.** GitHub's own
  Download ZIP names the folder `tool-techne-main`, and nothing in a repo
  can change that. The built ZIP's top folder is `tool-techne`. The README
  links to it with a relative link, so a fork links to its own releases.
- 2026-10-09: **Repo structure stays flat.** Nesting everything in a
  `tool-techne/` subfolder would fix the green button's ZIP but break
  clones and hide the README.
- 2026-10-09: **Python tests use `unittest`, not pytest.** It ships with
  Python, so a new Python tool installs nothing. A tool that wants pytest
  adds it to `requirements.txt` and changes its `test`.
- 2026-10-09: **Python is found by running it**, through `{python}` in the
  test command. On Windows `python3` is often a Store placeholder.
- 2026-10-09: **The pre-commit hook runs the quick check only** (register
  and secrets). The full check runs tests, which would make every commit
  slow enough that people skip the hook.
- 2026-12-24: **Node.js 26.15.1 is the floor** (was 22, 2026-10-09). Node 26
  before that release has a critical flaw, CVE-2026-143945. CI runs the floor
  on every change, so the stated floor is the tested one.
- 2026-10-09: **A tool's own installer is kept, not replaced.** Migration
  moves it to `scripts/setup-tool.mjs` and lists it in `setupExtra`, so
  `node scripts/install.mjs` still does everything it did, and every doc
  and button that names that path keeps working.
- 2026-10-09: **A tool's own register lint is allowed.** Some count the
  tool's own numbers (built pages, gates). The rule is that a lint exists,
  not that it is a kit copy.
- 2026-10-09: **Migration never commits.** It refuses a tool with
  uncommitted tracked changes, leaves new files alone, and lists exactly
  what it changed, so the commit is the person's.
- 2026-10-09: **Every standard version has an upgrade step.** Without one,
  an improvement only reaches new tools. Steps are idempotent and never
  commit; `migrate.mjs` runs them all, so a moved tool lands current.
- 2026-10-09: **A tool proves it can be handed over by running its check in
  an unzipped copy**, with its dependencies installed there. Anything it
  quietly needs from around it fails there first.
- 2026-10-09: **Shared documents are copied into tools, not referenced.** A
  handed-over tool has no folder around it. One source, `vendored` copies,
  and `vendor.mjs sync` keep one edit reaching every tool.
- 2026-10-09: **AGENTS.md length is a warning a tool can raise with a
  reason.** Measured on one complex tool, the movable part was about 2% of
  each turn's context: the limit exists for focus, not tokens.
- 2026-10-09: **No panel in Python.** `panel-core` is the security-critical
  half of a panel, and one copy is easier to keep right than two.
- 2026-10-16: **Principles head the standard: correct, cheaper, safe; a
  feature and a restriction each justify themselves.** Judgment, so no
  check and no `STANDARD` raise. They live where the decision is made
  (skeleton AGENTS.md, build-a-feature step 1), and existing tools got the
  two AGENTS lines by hand. "Ask only what has no safe default", not "ask
  nothing": a guess that ships a wrong page is not a safe default.

## Next

- **Walkthrough tested on other assistants**: GitHub Copilot, Gemini CLI,
  and a browser chat (ChatGPT or Claude on the web). Record what each got
  wrong in the register.
- **A panel shell in the dashboard stack.** A tool started from the
  scaffold gets no header or progress indicator, so each panel invents its
  own, and one shipped without the progress indicator ui-standards requires
  for a multi-step job. Carry one shell (sticky top bar: title, views, the
  main picker, job status, Stop, the panel menu; then a progress
  section with "Step N of M" and step markers) in the stack's `gui/`, and
  have the check look for the progress markup in a stepped panel.

## Known gaps

- **On Windows a job the person stops reads as an error, not as stopped**
  (`panel-core` `createJobs`): `taskkill` ends it with exit 1, and only a
  null exit code is reported as `stopped`. Every panel is affected. Found
  2026-12-23. [Remember that `stop()` was called, and report that.]
- The `app` profile has no scaffold beyond empty `core/`, `modules/` and
  `deploy/`.
- The guard and the setup hook are Claude Code only. The pre-commit hook
  covers secrets for every assistant.
- The pointer files' effect in Gemini CLI and Copilot is not yet verified.
- `panel-feedback`: `notify(where)` returns quietly when nothing at or
  around `where` has `data-notice-host`, so a panel that marks an element
  inside its form shows no result at all. Found 2026-12-23 in a panel with
  six such dialogs. Log an error instead, or have `check-panel` fail a
  form without the mark.
- `check-panel --changed` looks at `gui/` and `panelCheck.watch` only, so a
  change to a module's `view.html` or `view.js` is reported as "unchanged,
  not re-run" and passes unchecked. Found 2026-12-24. [Watch every
  `modules/*/view.*` by default.]
- `kit/install.mjs` copies every command over the installed one without
  looking at it first, so an installed copy that is newer than the source
  (edited in place, or mirrored from another device) is lost without a word.
  Found 2026-12-24. [When the two differ and the installed copy's own edit is
  not in the source's git history, name the file and stop, with `--force`
  to go ahead.]
