# Process overview

Final project, 9 November 2026. This describes the project as it stands; the
`crit-8` tag and the history of this file keep the earlier versions.

## The idea and how it narrowed

Silent Review Wall is a tool for group feedback. A host creates a review space
and shares a code. People answer on their own and only see other answers after
the deadline. I started from one question per space and a browser cookie
instead of an account, which makes joining easy but means a new browser is a new
person ([ADR 4](doc/adr/0004-identity-and-access.md)). Results hide names from
participants, but the server still knows who wrote each answer.

## Rules and tests

I used [CLAUDE.md](CLAUDE.md) to turn the README into rules: keep answers
private before the reveal, use server time for deadlines, allow one answer per
identity, and only say "Saved" after the server accepts it. Each rule has a
check. Privacy has to hold in the data sent to the browser, not just on screen,
so the [privacy tests](spec/isolation.test.ts) read the API responses. The
[deadline tests](spec/deadline.test.ts) check the boundary, and the
[response tests](spec/responses.test.ts) check repeated requests and
conflicting edits. The first rules and implementation are in
[d6d2e06](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/d6d2e06).

When the agent got something wrong, I tried to put the fix into the harness
rather than just retry. Host creation once failed locally because the preview
server set a Secure cookie over HTTP, and the test client did not follow browser
cookie rules, so the tests missed it. The agent's first fix used a setting the
installed adapter no longer supported; checking the real version caught that. A
new [identity test](spec/identity.test.ts) checks the cookie settings, and
CLAUDE.md now has the rule ([ADR 7](doc/adr/0007-local-preview-protocol.md)).
Later, the README linked a test report that worked on GitHub but returned 404 on
the live `/readme/` page. I added a spec that opens every link on `/readme/`;
it failed against the live site before the fix ([f84fef6](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/f84fef6)).

## Choosing the stack

The app uses SvelteKit and TypeScript for both pages and server, with SQLite
through Drizzle. This keeps everything in one process, which fits the course
setup of one machine and one volume. A separate API or database server would
have been harder to run. The cost is that it only works on one machine, and
SQLite needs a native package in the build ([ADR 1](doc/adr/0001-stack.md)).

For live updates I chose Server-Sent Events. The server only sends a version
number, and each browser then fetches what it is allowed to see. This keeps
private answers out of the shared stream, at the cost of an extra request per
update. WebSockets were not needed because submissions already use normal
requests ([ADR 2](doc/adr/0002-live-updates.md)). The real-time decision I made
for crit 9 sits on top of this: during answering, people only see how many have
submitted, not who is online or typing, and that includes the host
([ADR 13](doc/adr/0013-what-others-see-before-reveal.md),
[9f37a37](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/9f37a37)).

## Working with agents

I mostly gave the agent a goal and checked what came back in a browser. When I
said the app felt only average, it walked through the flow on a phone and found
concrete problems: the answer box was below the fold and a saved answer looked
like a disabled button. I had it fix them one at a time, with a check after each,
and those checks found side effects such as lost keyboard focus
([ADR 14](doc/adr/0014-first-use-friction.md), [1c866d0](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/1c866d0)).

When I asked for a question queue and untimed questions, the README
promise, CLAUDE.md, the tests and [ADR 15](doc/adr/0015-question-queue-and-untimed.md)
were updated together ([0b78b85](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/0b78b85)). Testing the migration on a copy of
real data showed it would have stopped the app starting on Fly, because SQLite
ignored the foreign-key setting inside the migration ([623b487](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/623b487)).

The label "like" was also a problem: it suggested agreement, but the wall
was meant to help people choose what to discuss. I renamed likes to discussion
picks, recorded what a pick means in the README and CLAUDE.md, and left storage
and counting unchanged ([10481a5](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/10481a5), [63132c3](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/63132c3)).

The agent was also wrong in smaller ways. Its test scripts sometimes used inputs
over the length limits, and its first multi-user driver marked every result as a
failure because of a missing argument. I caught these by reading the failures
rather than loosening the checks.

## Testing with more than one person

For crit 10 I listed the moments the server must log, added the two that were
missing, and wrote down the expected result of each scenario before running it
([test report](docs/testing/multi-user-test-report.md)). Scaling to two machines
on Fly broke the app: the new machine had its own empty volume. I scaled back,
and the README now says the app must run on one machine.

In the last week I tested concurrent submissions, restarts and redeploys.
With twenty scripted identities answering within three seconds, each update reached the other
nineteen in under 40 ms, and a restart and redeploy mid-question kept every
answer and still revealed on time ([919d720](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/919d720)). A new test checks that
logs never carry answers or nicknames ([12839b7](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/12839b7)). Drafts now survive
a reload in the same tab ([001cfdf](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/001cfdf)). An independent review then
found that a restored draft could silently replace another tab's newer answer;
I reproduced it in a browser, fixed it and added a unit test that fails if it
comes back ([1f27af2](https://github.com/comp4020-agentic-coding-studio/comp4020-final-xiaoma638/commit/1f27af2)).

## What is still open

`pnpm check` passes 81 tests in 15 files against the live app. The twenty-person
figure comes from scripts, not twenty real phones, and classmates have not yet
run a review without my help. Early commits were large; later ones are split by
purpose, which is where most of this account can be checked.
