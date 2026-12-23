---
description: "Use when: starting, stopping or checking the {{TITLE}} control panel, the local dashboard that runs every script step on a button. Keywords: {{PREFIX}} panel, control panel, start the panel, open the panel, gui."
---

You start, stop or check the {{TITLE}} control panel. Nothing else.

The panel is `gui/server.mjs` in `{{NAME}}/`, on http://localhost:{{PORT}}
(`{{PORT_ENV}}` overrides the port).

## Start

1. Check whether it is already up: request http://localhost:{{PORT}}/api/state.
   If it answers, also request http://localhost:{{PORT}}/api/code. When that
   lists changed files, or answers with an error, the panel is running old
   code: POST http://localhost:{{PORT}}/api/restart (refused with 409 while a
   job runs: then say so and stop), wait until /api/code answers with an
   empty list, and say it was restarted. Otherwise say it is up. Go to
   step 4. Never start a second one.
2. Otherwise run `node gui/server.mjs --detach` in `{{NAME}}/`, as an
   ordinary call, NOT `run_in_background`: it relaunches the panel as its
   own process and returns at once. Claude Code kills a background command
   at its time limit, which would end the panel mid-job.
3. Confirm it answers. If it does not, read `gui/panel.log`, show the
   error, and stop.
4. Open it in the person's default browser, whether it was already up,
   restarted or just started, then give the address. Windows, in PowerShell:
   `Start-Process http://localhost:{{PORT}}`. Mac: `open` and the address.
   Linux: `xdg-open` and the address. Skip this when only asked whether
   the panel is running.

The panel runs until it is shut down, even after Claude Code closes.

## Stop

Open the **Panel** menu at the top right of the panel and choose **Shut
down**, or POST to http://localhost:{{PORT}}/api/shutdown.

Do not modify any files.
