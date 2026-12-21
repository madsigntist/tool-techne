# {{MODULE_TITLE}}

{{MODULE_PURPOSE}}

A module of {{TITLE}}: one of its tools, in its own folder. Any AI
assistant follows this file for the module's jobs.

| Part | What |
| --- | --- |
| `scripts/` | The module's scripts. Shared code the tool's other parts use stays in the tool's `scripts/lib/` |
| `actions.mjs` | Its panel buttons (panel tools only): each builds an argument list from checked input |
| `view.html` | Its view in the panel (panel tools only), chosen from the view menu |

**A module never imports another module.** Anything two modules need goes
in the tool's shared `scripts/lib/`, so either can be removed without
breaking the other. The standard check fails a module that reaches into
another's folder.

## Steps

[The module's jobs, step by step, in order. Mark each step Script (runs
with no AI) or Judgment (needs the AI), and name the script or button.]
