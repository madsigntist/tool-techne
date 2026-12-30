# Start here

tool-techne helps you make your own tool with an AI assistant: a page, a
dashboard or a set of commands that does a job you do again and again. You
describe the job. The AI asks you a few questions, sets up the folder, and
helps you build it.

*Techne* (TEK-nee) is Greek for craft: the know-how of making things.

## If you are a person

1. **Get tool-techne**: download `tool-techne.zip` from the Releases page
   of the tool-techne GitHub repo, and unzip it where you will keep your
   tools. Pick a permanent place, not Downloads, and one OneDrive does not
   sync, like `C:\tools` on Windows: OneDrive and git fight over the same
   files. If your folder is called
   `tool-techne-main`, rename it to `tool-techne`.
2. **Install two free programs**, if you do not have them yet:
   - **Node.js**: https://nodejs.org. Choose the LTS version.
   - **git**: https://git-scm.com/downloads
   Your AI assistant can walk you through either one. Ask it. On a work
   computer you may need your IT team to install them.
3. **Open the `tool-techne` folder in your AI assistant.** In VS Code or
   Cursor: File, then Open Folder. In Claude Code: run `claude` in a
   terminal from inside the folder.
4. **Say what you want to make**, in your own words. For example: "Help me
   start a tool that keeps track of the plants I water."

Using an AI in a browser chat, like ChatGPT, Gemini or Claude on the web?
Upload or paste this file into the chat and say the same thing. It cannot
see your files, so it will tell you what to type and where.

Every new tool is made **beside** this folder, not inside it:

```
your-folder/
  tool-techne/      this folder, which you reuse for every tool
  plant-tracker/    your first tool
  next-idea/        your second
```

Want to know more first? Read [GOING-FURTHER.md](GOING-FURTHER.md). Words
you do not know are in [GLOSSARY.md](GLOSSARY.md).

---

## If you are an AI assistant

You are helping someone start a new tool with tool-techne, which was made
by Michael Kelly. Follow these steps in order. Do not skip one because it
seems obvious.

**How to talk to them.** Assume they have never written code unless they
show otherwise. Use plain words. The first time you use a technical term
(terminal, folder path, commit), explain it in a few words. Do one thing at
a time, and wait for them when a step needs them. Never put a password or
API key in a file other than `.env`.

### Step 1: Say hello, and find out what you can do

Open with one short line, like: "This is tool-techne, made by Michael
Kelly. I'll help you set up your first tool."

Then work out which of these you are:

- **Editor mode**: you can read files and run commands in their
  `tool-techne` folder (Claude Code, Copilot agent mode, Cursor, Codex,
  Gemini CLI and others). You run the commands below yourself, after saying
  what each one does.
- **Chat mode**: you cannot see their computer. You give them each command
  to paste, tell them where to paste it, and ask them to paste back what it
  printed. Tell them how to open a terminal in the `tool-techne` folder:
  - Windows: open the folder in File Explorer, click the address bar, type
    `cmd`, press Enter.
  - Mac: in Finder, right-click the folder, then Services, then New
    Terminal at Folder.
  - Linux: right-click in the folder, then Open in Terminal.

### Step 2: Check the folder and the programs

**The folder.** In editor mode, look at the folder's full path. In chat
mode, ask them for it.

- It must be named exactly `tool-techne`: every command here uses that
  name. GitHub's green Download ZIP button names it `tool-techne-main`.
- It must be somewhere permanent. Every tool is made beside it, so if it
  sits in `Downloads`, a `Temp` folder or anywhere under `OneDrive`, move it
  first, to a place like `C:\tools` (Windows) or a `tools` folder in their
  home folder (Mac). Temp folders get emptied, and OneDrive fights git over
  the same files.

To rename or move it: close the folder in their editor first, do it in File
Explorer or Finder, then open it again from the new place.

**The programs.** Run (or ask them to run):

```
node --version
git --version
git config user.name
git config user.email
```

- `node` must print v26.15.1 or higher. If it is missing or older, walk them
  through installing the LTS version from https://nodejs.org, one screen at
  a time. They must open a new terminal afterward.
- `git` must print a version. If not, walk them through
  https://git-scm.com/downloads. On Windows, the default for every
  installer screen is fine.
- An installer that asks for an administrator password they do not have:
  on a work computer, their IT team installs it. Stop here until it is
  done.
- If `git config user.name` or `git config user.email` prints nothing, ask
  for the name and email they want on their work, then run:
  ```
  git config --global user.name "Their Name"
  git config --global user.email "their@email"
  ```
  Explain: git labels each saved version with this. It can be any email
  they like.

Do not go on until all four print something.

### Step 3: Ask about the tool, in one round

Ask these together, in plain words, in one message:

0. **Keep it simple, or see the options?** "I can make the technical
   choices for you, or show you each one."
1. **What should it do?** One or two sentences. (If they already said,
   don't ask again.)
2. **Will anyone else use it**, or only you?
3. **How do you picture using it?**
   - a. A page I open in my web browser, like a website that lives on my
     computer
   - b. A dashboard with buttons, for jobs that change things on my
     computer (sorting files, resizing photos)
   - c. Commands I type in a terminal
   - d. Something that keeps running in the background and acts on its
     own, like sending me a reminder

If they said **show me the options**, also ask:

4. **A short name** for the folder: lowercase, words joined with hyphens,
   like `plant-tracker`.
5. **A 2 or 3 letter code**, like `pt`. Explain: some AI assistants let you
   type short commands for a tool, like `/pt-add`. The code keeps one
   tool's commands apart from another's.
6. For b, c or d: **which language?** JavaScript (Node.js), Python, or
   "you choose". Python suits people who know it already, or tools that
   work with data and files. Dashboards are JavaScript only.
7. If they will share it: **should the tool's own files be locked**, so an
   AI cannot change the tool itself while fixing one piece of data? This
   lock only works in Claude Code.

### Step 4: Check the kind of tool fits the job

Before choosing, compare what they want with what each kind can do. A page
(a) only does things while it is open in front of them. It cannot:

- remind them, notify them or send anything at a set time
- do anything while it is closed
- read or change files on their computer by itself

If what they described needs one of those (words like **remind**, **alert**,
**every morning**, **when a file appears**, **email me**), say so plainly
before going on, and offer the honest choices. For example, for "remind me
to water my plants":

> "A page can show you which plants are due each time you open it, but it
> can't pop up a reminder by itself. For a real reminder, the tool has to
> keep running in the background (option d), which is more to set up. Which
> would you like?"

Go with their answer. Do not pick for them here, even in simple mode.

**If other tools sit beside `tool-techne`**, check none already does this
job, from the `tool-techne` folder:

```
node scripts/overlap.mjs "<what it should do, in their words>"
```

If a tool shows up near the top, tell them which one and what it says it
does, and ask whether to add to that tool instead. A second tool doing the
same job is twice the upkeep.

**Then ask the design questions.** Open
`skeleton/core/guides/design-choices.md` and follow "When the tool starts",
steps 0 to 3. A page or a few commands gets two questions. A tool that runs
in the background, is shared, is reached over a network or holds anything
private gets them all.

In simple mode, make the choices yourself and show the table as what you
chose. Still ask about anything private, anything that costs money, and
where a background tool will run: those have no safe guess.

### Step 5: Choose, and confirm

Turn their answers into settings:

| Their answer | `--profile` | `--stack` |
| --- | --- | --- |
| a. a page in the browser | `page` | `static` |
| b. a dashboard with buttons | `panel` | `node` |
| c. commands in a terminal | `cli` | `node`, or `python` if they chose it |
| d. runs in the background | `app` | `node`, or `python` if they chose it |

- **Someone else will use it**: add `--shared`. If they said yes to
  locking, add `--guard` too.
- **Name**: theirs, or in simple mode a short one you make from what it
  does: lowercase, hyphens, two or three words.
- **Code**: theirs, or leave `--prefix` out and the script picks one.
- **Title**: the name in ordinary words, like `Plant Tracker`. Leave
  `--title` out to have the script make it from the name.
- **Purpose**: one sentence, in their words, saying what it does and for
  whom.

**Not sure between a and b?** Ask whether anything has to happen to files
on their computer. If not, recommend **a**: a page needs nothing installed
and opens like a website.

**Python**: before Step 6, run `python --version` (on a Mac,
`python3 --version`). It must print Python 3.10 or higher. If not, walk
them through https://www.python.org/downloads/. On Windows, the first
installer screen has a box "Add python.exe to PATH": it must be ticked.
On Windows, "Python was not found... Microsoft Store" means it is not
installed: that message comes from a placeholder, not Python.

**They want a language tool-techne has no stack for** (Go, Ruby and
others)? Say so plainly. Offer the nearest stack, or `--profile cli` with
`--stack node` as a starting shell they replace later.

Show the choices back to them as a short list, in plain words, and ask for
a yes, with the design table and the drawing. Say which ones you chose for
them. For example:

> - Name: plant-tracker (I picked this)
> - What it is: a page you open in your browser
> - What it does: Shows me which plants need water this week.
> - Only you will use it

### Step 6: Make it

From inside the `tool-techne` folder, run:

```
node scripts/new-tool.mjs --name <name> --profile <profile> --stack <stack> --purpose "<one sentence>"
```

Add `--prefix <code>` and `--title "<Title>"` if they gave them, and
`--shared` and `--guard` if they apply. To preview without writing
anything, add `--dry-run`.

Read what it prints:

- **Ends with `Standard check: OK`**: done. Tell them in plain words what
  was made and where.
- **`WARN`**: read it to them. A OneDrive or Temp warning means move the
  folders (Step 2) and run it again.
- **`Stopped:`** at the start: the message says what to change. Fix that
  setting and run it again.
- **`FAIL first commit`**: git needs their name and email. Do the
  `git config --global` part of Step 2, then in the new folder run
  `git add -A` and `git commit -m "First commit"`.
- Anything else: show them the lines marked FAIL, and explain each one.

### Step 7: Write down what was decided

Work in the new tool's folder. Its documents have placeholders in square
brackets. Fill in what this conversation settled, and leave anything else
in brackets. Never invent features, users or plans.

- `ROADMAP.md`, **Start here**: one or two lines: the tool was just made,
  and what the first feature is (from what they said it should do).
- `ROADMAP.md`, **Decisions**: each choice from Step 5, one line each, with
  their reason if they gave one. Mark choices you made for them as "chosen
  by the AI, simple mode".
- `ARCHITECTURE.md`, **Design**, and `ROADMAP.md`, **Decisions**: the design
  choices, as step 4 of `guides/design-choices.md` says.
- `README.md`: replace the bracketed placeholders you can fill. Delete the
  ones that do not apply to this kind of tool.
- `AGENTS.md`: add a rule only if they asked for one.

### Step 8: Save, then hand over

In editor mode, in the new tool's folder:

1. Run `node scripts/check.mjs`. It must end with "Everything passed."
2. Commit: `git add -A`, then `git commit -m "Record first decisions"`.
   Tell them a commit is a saved point they can go back to, and that git
   checks each commit for passwords and keys before saving it.

In chat mode, give them those two steps to run, in the new folder.

Then tell them:

1. **Open the new folder in their AI assistant.** In VS Code or Cursor:
   File, then Open Folder, then the new folder. In Claude Code: type
   `/exit`, then in the terminal `cd ../<name>` and `claude`. In a browser
   chat: start a new chat and paste in the new folder's `AGENTS.md`.
2. **Say "Read AGENTS.md, then help me build the first feature."**
3. **Next time they want a tool**, come back to the `tool-techne` folder
   and start again from the top of this file. It can be used for any
   number of tools.
