export * as WaitJournal from "./journal.js"

import { and, eq, inArray } from "drizzle-orm"
import { Context, Effect, Layer } from "effect"
import { Database } from "../database/database.js"
import { makeGlobalNode } from "@opencode/util/effect/app-node"
import { WaitTable } from "./sql.js"

export type Kind = "permission" | "form"
export type State = "pending" | "answered" | "rejected" | "cancelled" | "expired" | "interrupted"
export type Settlement = Exclude<State, "pending">

export interface Source {
  readonly messageID?: string
  readonly callID?: string
}

export interface OpenInput {
  readonly id: string
  readonly kind: Kind
  readonly sessionID: string
  readonly source?: Source
  readonly payload: unknown
}

export interface Info {
  readonly id: string
  readonly kind: Kind
  readonly sessionID: string
  readonly source?: Source
  readonly payload: unknown
  readonly state: State
  readonly timeCreated: number
  readonly timeUpdated: number
}

export interface ListInput {
  readonly sessionID?: string
  readonly kind?: Kind
}

export interface Interface {
  /** Persist a wait before its request is announced. Reopening the same ID is a no-op. */
  readonly open: (input: OpenInput) => Effect.Effect<void>
  /** Record a terminal transition; a settled wait is never overwritten. */
  readonly settle: (id: string, state: Settlement) => Effect.Effect<void>
  /**
   * Mark waits left pending by an earlier process as interrupted and return them.
   * The caller decides how to announce them; nothing is rehydrated or replayed.
   */
  readonly recover: (kind: Kind) => Effect.Effect<Info[]>
  readonly find: (id: string) => Effect.Effect<Info | undefined>
  readonly list: (input?: ListInput) => Effect.Effect<Info[]>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/WaitJournal") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const db = (yield* Database.Service).db

    const open = Effect.fn("WaitJournal.open")(function* (input: OpenInput) {
      yield* db
        .insert(WaitTable)
        .values({
          id: input.id,
          kind: input.kind,
          session_id: input.sessionID,
          source_message_id: input.source?.messageID,
          source_call_id: input.source?.callID,
          payload: input.payload,
          state: "pending",
        })
        .onConflictDoNothing()
        .run()
        .pipe(Effect.orDie)
    })

    const settle = Effect.fn("WaitJournal.settle")(function* (id: string, state: Settlement) {
      yield* db
        .update(WaitTable)
        .set({ state })
        .where(and(eq(WaitTable.id, id), inArray(WaitTable.state, ["pending", "interrupted"])))
        .run()
        .pipe(Effect.orDie)
    })

    const recover = Effect.fn("WaitJournal.recover")(function* (kind: Kind) {
      const rows = yield* db
        .update(WaitTable)
        .set({ state: "interrupted" })
        .where(and(eq(WaitTable.kind, kind), eq(WaitTable.state, "pending")))
        .returning()
        .all()
        .pipe(Effect.orDie)
      return rows.map(info)
    })

    const find = Effect.fn("WaitJournal.find")(function* (id: string) {
      const row = yield* db.select().from(WaitTable).where(eq(WaitTable.id, id)).get().pipe(Effect.orDie)
      return row ? info(row) : undefined
    })

    const list = Effect.fn("WaitJournal.list")(function* (input?: ListInput) {
      const rows = yield* db
        .select()
        .from(WaitTable)
        .where(
          and(
            input?.sessionID === undefined ? undefined : eq(WaitTable.session_id, input.sessionID),
            input?.kind === undefined ? undefined : eq(WaitTable.kind, input.kind),
          ),
        )
        .orderBy(WaitTable.time_created, WaitTable.id)
        .all()
        .pipe(Effect.orDie)
      return rows.map(info)
    })

    return Service.of({ open, settle, recover, find, list })
  }),
)

const info = (row: typeof WaitTable.$inferSelect): Info => ({
  id: row.id,
  kind: row.kind,
  sessionID: row.session_id,
  ...(row.source_message_id === null && row.source_call_id === null
    ? {}
    : {
        source: {
          ...(row.source_message_id === null ? {} : { messageID: row.source_message_id }),
          ...(row.source_call_id === null ? {} : { callID: row.source_call_id }),
        },
      }),
  payload: row.payload,
  state: row.state,
  timeCreated: row.time_created,
  timeUpdated: row.time_updated,
})

export const node = makeGlobalNode({ service: Service, layer, deps: [Database.node] })
