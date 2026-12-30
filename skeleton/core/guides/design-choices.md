# Make a design choice

How any AI assistant helps the person choose how this tool is built: what
it is written in, where it keeps things, where it runs, who can get in, and
how the parts fit together. Used twice:

- **When the tool starts**: the whole guide.
- **Every time a feature needs a new choice**, for as long as the tool
  lives: "When the tool grows" below.

The person decides. The AI recommends one option and says why. It does not
hand over a list and ask them to pick.

## When the tool starts

### 1. Ask about the job, not the technology

Skip what they already answered. Ask the rest together, in plain words.

**Every tool**, two questions:

1. What must it remember after you close it, and roughly how much?
2. What would go wrong if it stopped working, or lost what it saved? Would
   losing the last day be all right?

**Also ask these** if it runs all the time, someone else will use it, it is
reached over a network, or it holds anything private:

3. Who uses it, and can they all see and change everything?
4. Which devices do you use it on, and where? Is any of them not yours, like
   a work computer? (Private data on it may need the owner's permission.)
5. What is private in it: customers, money, health, passwords?
6. What does it connect to: email, payments, a calendar, another tool?
7. What can it cost each month, and who looks after it when it breaks?

"I don't know" is an answer. Take the cheapest choice that is easy to undo,
and say so.

### 2. Recommend

**Choices that are hard to undo get a full row.** Usually storage, backup,
where it runs, and who can get in. Leave out any this tool does not have: a
page with nothing to save has no storage row.

| Choice | Recommendation | Concept | Why it fits | Instead of | Switch if |
| --- | --- | --- | --- | --- | --- |
| Storage | One JSON file per plant | Flat-file storage: plain files, no database | 40 plants, one person, easy to open and back up | SQLite, a database in one file | Two things write at once, or you need to search thousands |

**Everything else gets one line under the table**: the choice, its concept
and the reason. Consider the kind of tool, language, how the parts talk to
each other, work on a schedule, outside services, getting records in and
out, and moving to a new version.

- **Concept** is the name an engineer would use, with a few plain words
  saying what it means, so the person can look it up.
- **Why it fits** uses their answers, not what is popular.
- **Instead of** is the best alternative, not a weak one.
- **Switch if** is something they could notice happening: a number, or an
  event. Not "if needs change". If the number is a guess, say so.
- **Start with what they have.** Ask to look at a tool of theirs that
  already solved this. Each new kind of technology is one more to look
  after.
- **Backup**: say how much could be lost, and test a restore before real
  records go in. A database is copied with its own backup command: a copy
  of the file while it is in use can be broken.
- **Check what may have changed**: prices, limits, versions and whether a
  project is still maintained. List what you did not check.
- **An answer that raises a new question**: say what you assume, and ask it
  along with the yes.

### 3. Draw it

Show the parts and how the data moves, small enough to read at a glance:

```
phone  ->  web page  ->  server  ->  database  ->  nightly backup
                            |
                            +->  email service
```

Then say in a sentence or two what the person sees when a part fails, and
ask for their yes.

### 4. Get a yes, then write it down

Wait for the person's yes. One yes covers everything shown. Then:

- **ARCHITECTURE.md, "Design"**: what is true now. The choices table, down
  to choice, what was chosen and its concept, with the drawing.
- **ROADMAP.md, Decisions**: why. One line for each choice:

  ```
  - <date>: **Storage: one JSON file per plant** (flat-file storage). 40
    plants, one person. Instead of SQLite. Switch if two things write at
    once. Chosen by the person.
  ```

- **ROADMAP.md, Known gaps**: anything assumed or not checked.
- **SECURITY.md**, if it has one: any new outside service or private data.

If the AI chose because the person asked it to, end the line with "Chosen
by the AI".

## When the tool grows

Step 1 of [build-a-feature.md](build-a-feature.md) holds the list of what
counts as a design choice, and sends you here when a feature matches it.
For only what this feature touches:

1. **Find what is already decided.** Search ROADMAP Decisions and
   ARCHITECTURE "Design". If a past decision covers it, follow it and say
   which one. Do not ask again.
2. **Ask only what is missing** from the questions above.
3. **Recommend**, as in step 2 above but short: usually one or two rows, the
   concept named and explained. Weigh "keep what we have" every time. It
   wins when it is close: changing storage or hosting later means moving real
   data. Say what a change would mean for what is already saved.
4. **Get a yes, then write it down** (step 4 above). Draw only the
   part that changes. If ARCHITECTURE has no "Design" section yet, start one
   with just these rows. A yes to an outside service also settles where its
   output goes, so write that down too.

**When a "Switch if" has come true**, the old decision is open again. It is
the one way a settled decision is reopened without the person asking. Say
which condition, and what shows it. If they switch, replace the old line
with the new one and say in it what it replaces.

**An older decision with no "Switch if"** stays settled. Add one when you
next touch it. Do not go back through the others.
