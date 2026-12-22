import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Database } from "@opencode/core/database/database"
import { WaitJournal } from "@opencode/core/wait/journal"
import { testEffect } from "./lib/effect"

const it = testEffect(AppNodeBuilder.build(LayerNode.group([Database.node, WaitJournal.node])))

describe("WaitJournal", () => {
  it.effect("keeps the first open, settles once and lists by session and kind", () =>
    Effect.gen(function* () {
      const journal = yield* WaitJournal.Service
      yield* journal.open({
        id: "per_1",
        kind: "permission",
        sessionID: "ses_1",
        source: { messageID: "msg_1", callID: "call_1" },
        payload: { id: "per_1" },
      })
      // A reopened ID never rewrites the recorded wait.
      yield* journal.open({ id: "per_1", kind: "permission", sessionID: "ses_1", payload: { id: "changed" } })
      yield* journal.open({ id: "frm_1", kind: "form", sessionID: "ses_2", payload: { id: "frm_1" } })
      expect(yield* journal.list({ sessionID: "ses_1" })).toMatchObject([
        {
          id: "per_1",
          kind: "permission",
          state: "pending",
          source: { messageID: "msg_1", callID: "call_1" },
          payload: { id: "per_1" },
        },
      ])
      yield* journal.settle("per_1", "answered")
      // A terminal transition is never overwritten.
      yield* journal.settle("per_1", "cancelled")
      expect((yield* journal.list({ kind: "permission" })).map((item) => [item.id, item.state])).toEqual([
        ["per_1", "answered"],
      ])
      expect((yield* journal.list({ kind: "form" })).map((item) => [item.id, item.state])).toEqual([
        ["frm_1", "pending"],
      ])
    }),
  )

  it.effect("marks only the requested kind's pending waits interrupted, exactly once", () =>
    Effect.gen(function* () {
      const journal = yield* WaitJournal.Service
      yield* journal.open({ id: "per_a", kind: "permission", sessionID: "ses_1", payload: {} })
      yield* journal.open({ id: "per_b", kind: "permission", sessionID: "ses_1", payload: {} })
      yield* journal.open({ id: "frm_a", kind: "form", sessionID: "ses_1", payload: {} })
      yield* journal.settle("per_b", "rejected")
      expect((yield* journal.recover("permission")).map((item) => [item.id, item.state])).toEqual([
        ["per_a", "interrupted"],
      ])
      expect(yield* journal.recover("permission")).toEqual([])
      expect(new Map((yield* journal.list()).map((item) => [item.id, item.state]))).toEqual(
        new Map([
          ["per_a", "interrupted"],
          ["per_b", "rejected"],
          ["frm_a", "pending"],
        ]),
      )
      expect((yield* journal.recover("form")).map((item) => item.id)).toEqual(["frm_a"])
    }),
  )
})
