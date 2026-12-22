# Parked-step continuation

Status: design note for the maintained fork. Stage 1 (the durable
`interaction_wait` journal) is merged; this note scopes Stage 2.

## Problem

Pending permission and form waits live in process memory. On restart the
server resumes a suspended session, reconciles the old tool as interrupted and
publishes `Continuing after server restart`. The client never sees the pending
blocker again, and the model may continue as if the question had been answered.

Stage 1 records each wait durably with a stable ID, settles it exactly once and
marks prior-process rows interrupted. It deliberately does not rehydrate the
`Deferred` or replay the tool.

## Invariants for Stage 2

1. A session with an unresolved wait is never resumed automatically.
2. A wait ID is stable across restarts and can be read, but an answer is
   accepted only where it produces a well-defined continuation.
3. A permission for a dead tool continuation is never treated as approved.
4. Every accepted answer settles exactly once and appends its continuation
   message in the same durable step.
5. A tool is never replayed to recover its wait.

## Boundary

Two classes of wait have different safe answers:

### Form/question waits

The question itself is the effect. After restart the original tool is gone,
but the answer is still meaningful to the model. An accepted answer:

- validates against the stored form fields;
- settles the journal row `answered` (or `cancelled`);
- appends a synthetic user-visible message naming the original form and the
  answer;
- wakes the session to continue with that message as a new step.

This is a continuation, not a restoration: the old tool call stays
interrupted, and the model is told the answer belongs to it.

### Permission waits

Approving a permission whose tool attempt is gone would authorize an effect
that will never run, or worse, let a later re-attempt inherit it. The only
accepted transitions after restart are:

- read the original request and its interrupted state;
- explicitly abandon it (`cancelled`), which appends a notice and allows the
  session to resume with no approval.

A real resume of a permission-gated tool needs a resumable tool protocol
(effect boundary before the wait), which is a separate upstream design.

## State machine

```
pending --reply--> answered | rejected
pending --cancel/close--> cancelled
pending --process loss--> interrupted
interrupted --form answer--> answered   (+ continuation message)
interrupted --abandon--> cancelled      (+ notice)
interrupted --permission answer--> refused (no state change)
```

`interrupted` is terminal for the original tool. It is not a synonym for
pending, and it never re-enters pending.

## Restart guard

Before the resume sweep publishes the restart notice for a session:

1. Read unresolved waits for that session from the journal.
2. If any exist, leave the execution claim in place and do not resume.
3. Surface the waits through the existing question/status read paths with
   their `interrupted` state and original IDs.
4. Resume only after each wait is answered (form) or abandoned (permission).

Queued prompts stay queued; the session is paused, not failed.

## Failure cases

- Journal read fails: do not resume. Fail closed and retry the sweep.
- Answer arrives while the row is still `pending` but the process is alive:
  the in-memory path wins and settles the row.
- Duplicate answer: the settled row returns the original outcome.
- Answer for a foreign session or turn: refuse before any state change.
- Continuation message write fails: the answer is not settled; retry is safe
  because the row is still unresolved.
- Malformed stored payload: list it as unavailable, never guess its fields.

## Test plan

- Restart with an interrupted form: no automatic resume, ID visible, answer
  appends one continuation message and settles once.
- Restart with an interrupted permission: no automatic resume, approval
  refused without state change, abandon appends one notice and resumes.
- Duplicate and foreign answers.
- Journal read failure leaves the session parked.
- Live-process answer still settles through the existing in-memory path.

## Slices

1. Restart guard and interrupted-state read path (no answer acceptance).
2. Form answer to continuation message.
3. Permission abandon flow.
4. Resumable tool protocol (upstream-dependent, not scoped here).
