# Silent Review Wall

A quiet first round for group feedback. A host opens a review space and shares a
join code. Everyone answers one question on their own, without seeing anyone
else's answer. At the deadline the wall reveals every response at once, and the
group decides together what is worth talking about.

![A revealed wall: six anonymous answers to "Which part of the prototype confused you, and why?", sorted by discussion picks](docs/design/revealed-wall-example.jpg)

*After the reveal, with example content: answers appear without names, and
each person picks up to three worth discussing.*

## Who it is for

A tutorial, a studio crit or a team retro: ten to twenty people, one
afternoon.

## What good means here

In an open discussion the first confident voice often sets the direction, and
quieter people adjust to match it. Silent Review Wall is good if everyone forms
their own view before they can see anyone else's. That means:

1. **Nobody sees another answer before the reveal**, the host included, and not
   in the data sent to the browser either.
2. **The deadline is the same for everyone.** The server's clock decides, and
   the reveal happens even when the host has left. An untimed question ends
   only when the host reveals it.
3. **"Saved" means saved.** Unsaved text is never passed off as submitted. A
   draft survives a reload in the same tab, marked as not submitted.
4. **Everyone knows which phase they are in** and what they can do now.
5. **The results can be checked.** Percentages show their counts. A discussion
   pick says "talk about this", not "I agree".
6. **It survives real conditions:** late joiners, dropped connections and
   server restarts.

## What is enforced and what is judged

Points 1, 2, 3 and 5 are enforced by tests in `spec/`: privacy before the
reveal, the deadline boundary, one response per person, conflicting edits,
counts and picks. A test also keeps answers and nicknames out of the logs. Point 6 was measured on Fly
([multi-user test report](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/blob/main/docs/testing/multi-user-test-report.md)):
a restart and a redeploy mid-question kept every answer, and the reveal came on
time with nobody connected. With twenty scripted identities answering within
three seconds, each update notification reached the other nineteen in under
40 ms. The app must run on **one machine**: a second gets its own empty
database.

Point 4, and whether the wall actually improves discussion, can only be judged.
I checked them at 1920×1080 and 390×844 with two identities, which is a
developer check, not independent user testing.

## What I chose not to build

- **Accounts.** A browser cookie is the identity, so joining takes one code.
- **Several live questions at once**, which would blur the phase.
- **Early reveal of a timed question**, which would break the deadline.
- **Author names on results.**
- **Chat.** The discussion happens out loud.

## What I read and looked at

- Clay Shirky, [*Situated Software*](https://www.gwern.net/docs/technology/2004-03-30-shirky-situatedsoftware.html)
  (2004): software for one group can lean on that group's context.
- Robin Sloan, [*An app can be a home-cooked meal*](https://www.robinsloan.com/notes/home-cooked-app/)
  (2020): a tool can be worth making for a handful of people.
- Solomon E. Asch, [*Studies of independence and conformity*](https://doi.org/10.1037/h0093718)
  (1956): people go along with a group answer even when it is visibly wrong.
  Silent answering targets that pressure.
- André L. Delbecq and Andrew H. Van de Ven, [*A group process model for problem
  identification and program planning*](https://doi.org/10.1177/002188637100700404)
  (1971): the nominal group technique, write alone, then share. This app
  automates that step.

Decisions are in [`doc/adr/`](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/blob/main/doc/adr/)
and the rules the code follows in [`CLAUDE.md`](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/blob/main/CLAUDE.md).

## Running it

```sh
pnpm install
pnpm dev            # development server on :8080
pnpm build && pnpm preview   # production build over local HTTP
pnpm check          # typecheck, then the spec against a running app
pnpm check:evidence # process evidence
```
