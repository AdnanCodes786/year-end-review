import { parseFile } from "./files.js";

/** The sample engineer's own notes and expenses, read by the same code as a real import. */
const JOURNAL = `# Work journal 2026

## 2026-01-16 Duplicate charges
Long day on the duplicate charge reports for PAY-142. Stressful, but I finally understand how the retries hit us.

## 2026-02-20 Fix is out
The idempotency key fix shipped. Relieved. I want to write designs before code more often, it saved us here.

## 2026-03-03 It came back
PAY-142 was reopened. Partial refunds still duplicate. I felt embarrassed and worked late three evenings in a row.

## 2026-03-30 Tired
March was draining: the reopened bug, checkout design debates and support pings every day. I skipped the gym all month.

## 2026-05-14 In the zone
Best week of the year. No meetings on Tuesday and Thursday, and the single-page checkout came together.

## 2026-06-12 Checkout launch
PAY-188 is live and the rollout was calm. Proud of this one.

## 2026-08-21 First talk
I gave the OpenTelemetry brown bag. Nervous before, energised after. People asked for a follow-up. I want to do more teaching.

## 2026-10-09 Same flaky test again
The iframe timeout is back for the third time. I keep patching it instead of fixing the cause.

## 2026-11-13 Talk with Dana #private
Dana and I talked about a possible promotion. Not sure I want to lead people yet.

## 2026-11-21 Stuck
PLAT-12 is blocked on Redis access and I can't do much about it. Frustrating month, I feel I am waiting on others most days.
`;

const EXPENSES = `Date,Description,Category,Amount (USD)
2026-03-06,Late dinner at the office,Meals,24
2026-03-17,Taxi home after late release,Transport,31
2026-03-24,Late dinner at the office,Meals,22
2026-08-03,Public speaking course,Learning,180
2026-09-05,Postgres internals book,Learning,45
`;

const read = (name: string, text: string) => parseFile({ name, text, date: "2026-01-01" }).activities;

export const SAMPLE_FILE_ENTRIES = [...read("journal-2026.md", JOURNAL), ...read("expenses-2026.csv", EXPENSES)];
