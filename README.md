# Silent Review Wall

A quiet first round for group feedback. A host opens a review space and shares a
join code. Everyone answers one question on their own, without seeing anyone
else's answer. At the deadline the wall reveals every response at once, and the
group decides together what is worth talking about.

![A revealed wall: six anonymous answers to "Which part of the prototype confused you, and why?", sorted by discussion picks](docs/design/revealed-wall-example.jpg)

*After the reveal, with example content: answers appear without names, and
each person picks up to three worth discussing.*

## Who it is for

A small group in one room or one call: a tutorial, a studio crit, a team
retro. Ten to twenty people, one afternoon, not an audience of hundreds.

## What good means here

In an open discussion the first confident voice often sets the direction, and
quieter people adjust to match it. Silent Review Wall is good if everyone forms
their own view before they can see anyone else's. That means:

1. **Nobody sees another answer before the reveal**, the host included, and not
   in the data sent to the browser either.
2. **The deadline is the same for everyone and cannot be stretched.** The
   server's clock decides, and the reveal happens even when the host has left.
   A host may instead run a question with no time limit and reveal it by hand;
   then the host's reveal is the one moment that ends answering for everyone.
3. **"Saved" means saved.** Unsaved text is never passed off as submitted.
   It comes back after a reload or returning to the page in the same browser
   tab, marked as not submitted, but not after closing the tab or switching
   browsers. A restored draft still has to be submitted before the deadline.
4. **Everyone knows which phase they are in** and what they can do now.
5. **The results can be checked.** Percentages and keyword frequencies show
   the counts behind them. Each person picks up to three answers worth discussing; a
   pick says "talk about this", not "I agree" or "this is good".
6. **It survives real conditions:** late joiners, dropped connections and
   server restarts.

## What is enforced and what is judged

Points 1, 2, 3 and 5 are enforced by tests in `spec/`: privacy before the
reveal, the deadline boundary, one response per person, conflicting edits, vote
and keyword counts, and discussion picks. A test also checks that the server's logs never
carry answers, chosen options, keywords, nicknames or join codes, so privacy
holds for whoever reads the logs too. Point 6 is partly tested. The rule that an
expired question recovers as revealed is tested. The rest was measured on Fly
([multi-user test report](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/blob/main/docs/testing/multi-user-test-report.md)): a restart
and a redeploy in the middle of a timed question kept every space, answer, like
and role, the deadline did not move, and the reveal still came on time with
nobody connected; open pages reconnected by themselves in about 15 seconds; and
with twenty people answering in the same three seconds, the change notification
from every submission reached the other nineteen live connections within 40 ms.
That notification carries only a version number, never an answer; each page
then fetches what it is allowed to see. The figure is for the notification, not
the page redraw, and came from scripts rather than twenty real phones. The app must run on **one machine**: a second one gets its own
empty database, and live updates only reach browsers connected to the same
process.

Point 4, and whether the wall actually improves discussion, can only be judged.
So far I have checked them myself at 1920×1080 and 390×844 with two identities.
These are developer checks, not independent user testing. Next, classmates will run a review
without my help while I note where they get stuck.

## What I chose not to build

- **Accounts.** A browser cookie is the identity, so joining takes one code.
  Switching browsers makes a new person, and the app says so.
- **Several live questions at once**, which would blur the phase.
- **Early reveal or reopening**, which would break the fixed deadline.
- **Author names on results.** Cards are anonymous to participants, though the
  server still knows who wrote what.
- **Chat.** The discussion happens out loud.

## What I read and looked at

- Clay Shirky, [*Situated Software*](https://www.gwern.net/docs/technology/2004-03-30-shirky-situatedsoftware.html)
  (2004): software for one group can lean on that group's context instead of
  scaling for strangers. Hence join codes over accounts, and one room.
- Robin Sloan, [*An app can be a home-cooked meal*](https://www.robinsloan.com/notes/home-cooked-app/)
  (2020): a small tool can be worth making for only a handful of people.
- Solomon E. Asch, [*Studies of independence and conformity: I. A minority of
  one against a unanimous majority*](https://doi.org/10.1037/h0093718),
  Psychological Monographs 70(9), 1956: people go along with a group answer
  even when it is visibly wrong. Silent answering targets that pressure.
- André L. Delbecq and Andrew H. Van de Ven, [*A group process model for problem
  identification and program planning*](https://doi.org/10.1177/002188637100700404),
  Journal of Applied Behavioral Science 7(4), 1971: the nominal group technique,
  write alone, then share. This app automates that step.
- The [final project brief](https://comp.anu.edu.au/courses/comp4020-agentic-coding-studio/assessments/final-project/),
  for the requirement to design for people using the app at the same time.

Decisions are recorded in [`doc/adr/`](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/blob/main/doc/adr/) and the rules the code must
follow in [`CLAUDE.md`](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/blob/main/CLAUDE.md).

## Running it

```sh
pnpm install
pnpm dev            # development server on :8080
pnpm build && pnpm preview   # production build over local HTTP
pnpm check          # typecheck, then the spec against a running app
pnpm check:evidence # process evidence
```
