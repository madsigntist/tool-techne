# {{TITLE}}

{{PURPOSE}}

Instructions for any AI assistant working on this tool. `CLAUDE.md`,
`GEMINI.md` and `.github/copilot-instructions.md` all point here, so this is
the one file to change.

It is {{PROFILE_LABEL}}, written in {{STACK_LABEL}}. It was started from
tool-techne, and meets its tool standard (`tool.json` says which version).

## Who you are working with

The person may be new to code. Unless they ask for more detail:

- Use plain words. The first time you use a technical term, say what it
  means in one line.
- Before you run a command, say what it does and why.
- Do one thing at a time, and show them the result before moving on.
- When something fails, say what went wrong in one sentence, then what you
  will do about it.
- Ask before installing anything or changing anything outside this folder.

## Read first

**Start every session with `node scripts/brief.mjs`.** It prints where the
work stands, how many decisions are settled, and which defects can still
come back, in a page. Read the files below only when the table says to,
and only the part you need.

| File | When |
| --- | --- |
| [RUNBOOK.md](RUNBOOK.md) | Doing any task that repeats |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Changing how the parts fit together |
| [ROADMAP.md](ROADMAP.md) | Before suggesting a change of direction: search its Decisions. Settled decisions are not argued again, unless their "Switch if" has come true |
| [guides/build-a-feature.md](guides/build-a-feature.md) | Adding anything to the tool: follow it step by step |
| [guides/design-choices.md](guides/design-choices.md) | Anything new about storage, where it runs, who can get in, outside services, schedules, packages or modules |
| [guides/plan-a-long-feature.md](guides/plan-a-long-feature.md) | A feature that will take more than one session |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md) | The section for the area you are changing, and after fixing anything that broke |

## Rules

<!-- Only rules an AI would get wrong without being told. Each one short,
     with the reason. Detail goes in ARCHITECTURE.md. This file is read at
     the start of every session, so keep it under 250 lines. -->

- **The tool exists to be correct, cheaper (tokens and time) and safe.**
  Anything else is a feature, and a feature has to justify itself. Say
  which of the three it serves before building it.
- **A restriction has to justify itself too.** Allow anything, default
  everything, and ask only what has no safe default. Every limit names the
  failure it prevents, or it goes.
- **Write only inside this folder.** Read outside it only through the paths
  in `tool.json` `reads`. One exception: a feature's plan file, kept where
  the person says (guides/plan-a-long-feature.md).
- **Nothing goes to an outside platform until its destination is
  decided.** A media library, CMS, shared drive, or any service reached
  through an MCP server or API: where each output goes (folders, naming)
  and who approved writing there are in ROADMAP Decisions first. Until
  then the tool stops at local output (TOOL-STANDARD 4a).
- **No passwords or keys in files git keeps.** They go in `.env`, which is
  never committed. `scripts/check-secrets.mjs` fails the check if one gets
  through.
- **Scripts do the repeatable work.** If a step needs no judgment, write it
  as a script the person can run, instead of doing it by hand each time.
- **Commit after each change that works**, with a one-line message saying
  what changed. Explain to the person that a commit is a saved point they
  can go back to.
- **A pre-commit hook checks every commit** for secrets and a stale defect
  register. If it stops a commit, fix what it reports. Never use
  `--no-verify` to get past it unless the person decides to, knowing why.
- **ROADMAP holds what is next, not what is done.** When something is
  finished, delete it from ROADMAP: git keeps the history, and a released
  tool lists it in CHANGELOG.md. A decision made along the way moves to
  Decisions first. `scripts/brief.mjs` says when ROADMAP grows past its
  budget.
- **Workflows live in `guides/`**, as plain Markdown any AI can follow. A
  slash command in `commands/` is a short file that says which guide to
  follow. Its name starts with `{{PREFIX}}-`.

## Before you say it is done

- `node scripts/check.mjs` passes. Show the person the summary at the end.
- If you fixed something that broke, add a row to DEFECT-REGISTER.md saying
  why it broke.
- If you added a check, prove it works: put the problem back, watch the
  check fail, then fix it again.
