# Crit 10 — More than one

## What was the breakthrough that moved the work forward?

The breakthrough was deciding what the logs had to say before running any test. I listed six moments the server must record, including when it broadcasts an update and when it sends one person a snapshot. Two were missing, so I added them, along with the machine each line came from. Then I wrote down the expected result for every scenario before driving two browsers through it.

Six scenarios passed on one machine. When I scaled to two, the app did not just sync slowly. It broke. Fly gave the new machine its own empty volume, so the same browser got a 404 on every few requests. The logs showed the second machine reporting `participantId: null`, a person it had never seen. Every one of my 75 tests had passed, but they all ran against one process. "Real-time" had quietly meant one database and one memory. Restarting the machine went better: both pages showed they were reconnecting and recovered on their own in about 15 seconds.

## What did this work change about who I want to be as a software developer?

I want to be a developer who decides what evidence will look like before looking for it. Writing the expected result first stopped me from reading a passing screen as success. The agent wrote the driver scripts quickly, but its first version marked every result as a failure because one argument was missing. I only noticed because I had already written what success should be. I also want to test the setup I'll actually run on, not just the code. The failure was not in any function. It came from an assumption about where the code runs, and only the live logs could show it.
