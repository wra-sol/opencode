import type { DatabaseMigration } from "../migration.js"

const migration: DatabaseMigration.Migration = {
  id: "20261222210931_interaction_wait",
  statements: [
    `
        CREATE TABLE \`interaction_wait\` (
          \`id\` text PRIMARY KEY,
          \`kind\` text NOT NULL,
          \`session_id\` text NOT NULL,
          \`source_message_id\` text,
          \`source_call_id\` text,
          \`payload\` text NOT NULL,
          \`state\` text NOT NULL,
          \`time_created\` integer NOT NULL,
          \`time_updated\` integer NOT NULL
        );
      `,
    `CREATE INDEX \`interaction_wait_session_state_idx\` ON \`interaction_wait\` (\`session_id\`,\`state\`);`,
    `CREATE INDEX \`interaction_wait_state_idx\` ON \`interaction_wait\` (\`state\`);`,
  ],
}

export default migration
