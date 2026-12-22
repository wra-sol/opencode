import { index, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { Timestamps } from "../database/schema.sql.js"

/** Durable record of an interactive wait, keyed by its public request or form ID. */
export const WaitTable = sqliteTable(
  "interaction_wait",
  {
    id: text().primaryKey(),
    kind: text().$type<"permission" | "form">().notNull(),
    session_id: text().notNull(),
    source_message_id: text(),
    source_call_id: text(),
    payload: text({ mode: "json" }).notNull(),
    state: text().$type<"pending" | "answered" | "rejected" | "cancelled" | "expired" | "interrupted">().notNull(),
    ...Timestamps,
  },
  (table) => [
    index("interaction_wait_session_state_idx").on(table.session_id, table.state),
    index("interaction_wait_state_idx").on(table.state),
  ],
)
