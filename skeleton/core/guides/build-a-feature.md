# Build a feature

The steps any AI assistant follows to add something to this tool. Follow
them in order, one at a time, and show the person each result.

## 1. Say what it does, in plain words

Write two or three sentences with the person: what they will be able to do
afterward, and how they will know it works. For example: "I can add a
plant with how often it needs water. The page lists the plants due today
at the top."

Then say which it makes the tool: more correct, cheaper to run (fewer AI
tokens, less time) or safer. If it is none of them, say so plainly and let
the person decide whether it is still worth the upkeep. If it adds a choice,
give the choice a default, so nobody has to answer it to get going.

Ask about anything you would otherwise guess. If the feature needs
something this kind of tool cannot do (a page cannot act while it is
closed), say so now, before any code.

Check nothing else already does it. If `tool-techne` sits beside this
tool, run this from the folder that holds them both:

```
node tool-techne/scripts/overlap.mjs "<what it does, in a few words>"
```

It lists the tools, scripts and commands that say they do something
similar. If one is close, say which and ask whether to reuse or extend it
instead. A second copy of a job is twice the upkeep.

If it will take more than one session, start a plan first:
[plan-a-long-feature.md](plan-a-long-feature.md).

**Check this tool does not already do it.** Open the screen or script it
would change. If it is already there, say so, show where, and ask what was
missing.

**Check whether it needs a design choice.** Does it do any of these for the
first time?

- saves a new kind of thing, or far more of it than before
- is used by someone new, or needs different people to see different things
- runs somewhere new, or must be reached from another device
- talks to an outside service, or to another tool
- does something on a schedule, or while nobody is watching
- holds something private, or handles money
- adds a language, a framework, or a package the tool would depend on
- becomes a new module, or changes how existing parts talk to each other
- makes a "Switch if" in ROADMAP Decisions come true

If so, follow "When the tool grows" in
[design-choices.md](design-choices.md) before any code, and ask its
questions together with yours. Most features need none: a second button
beside the first is not a design choice. Then say "No new design choice"
and continue.

## 2. Write down how you will check it

Before writing the feature, add a test that fails because the feature is
not there yet. Run the tests and show the person it fails. A test that
passes before the work is done is not testing the work.

If this kind of check cannot be automated (it is about how something
looks), write the exact steps the person will follow to check it by eye,
and add them to RUNBOOK.md.

## 3. Build the smallest version that passes

Change as little as you can. Follow AGENTS.md and the documents it points
to. Explain each change in a sentence as you make it.

Before adding a package, check it is maintained: a release in the last
year, and no security issue left open without an answer. Say what you
found. An abandoned package is the one you end up dropping, because nobody
publishes the fix.

## 4. Run the check

```
node scripts/check.mjs
```

It must end with "Everything passed." If it does not, fix the cause and run
it again. Never weaken a test or a check to get it to pass.

## 5. Show it working

Show the person the feature itself, not only the passing check: open the
page, run the command, or press the button, and show what it does.

## 6. Write down anything decided

If you and the person chose between options, add one line to ROADMAP.md
under Decisions, with the reason, what it was chosen over, and what would
make you switch. If something broke on the way and you
fixed its cause, add a row to DEFECT-REGISTER.md.

## 7. Commit

```
git add -A
git commit -m "<what the person can now do>"
```

The pre-commit hook checks the commit for passwords and keys before saving
it. Tell the person the commit is a saved point they can go back to.
