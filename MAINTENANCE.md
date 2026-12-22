# Maintaining the Aboiteau fork

This fork (`wra-sol/opencode`) carries a small, reviewed patch set on top of
upstream OpenCode. Keep it a fork, not a second product: every change should be
proposed upstream.

## Branch model

| Branch | Purpose |
|---|---|
| `aboiteau/2.6.4` | Maintenance line pinned to the upstream release Aboiteau runs |
| `upstream/interaction-wait` | Rebased proposal branch for anomalyco/opencode#36347 |
| `aboiteau/*` feature branches | One reviewed slice each, merged into the maintenance line |

Never rebase the maintenance line onto `dev` for production. Move it to a new
upstream release deliberately, after Aboiteau's runtime pin is ready.

## Current patch set

1. Durable `interaction_wait` journal for permission and form waits.
2. Restart guard: a Session with an unresolved wait is parked, not resumed.
3. Explicit abandonment of an interrupted permission; approval is refused.
4. Form continuation delivered as one synthetic answer message.

## Rebuilding the core consumed by Aboiteau

Aboiteau pins the packed core at
`runtime/opencode/vendor/opencode-core-2.6.4-aboiteau.tgz`.

```sh
cd packages/core
bun run build
bun run pack              # writes dist/npm/opencode-core-2.6.4.tgz
sha256sum dist/npm/opencode-core-2.6.4.tgz
```

Then in the Aboiteau repository replace the vendored tarball, run
`bun install --cwd runtime/opencode`, update the `runtime/opencode` lock digest
in `scripts/portability/matrix.json`, and update the digest pin in
`scripts/public_source.py`. Both digests must match the new tarball.

## Verifying a change

Locally in the fork:

```sh
cd packages/core
bun run typecheck
bun run test test/wait-journal.test.ts test/permission.test.ts test/form.test.ts \
  test/session-decline-restart.test.ts test/durable-tool-restart.test.ts test/subagent-join-restart.test.ts
```

On a real Linux host (the fork's GitHub unit job has unrelated environment
failures), run the same six files in a disposable `oven/bun:1.4.4` container
after installing `git`, `ca-certificates` and `ripgrep`.

## Moving to a new upstream release

1. Fetch the new tag and create a new maintenance branch from it.
2. Cherry-pick the patch commits; resolve generated files by rerunning
   `bun script/migration.ts --name interaction_wait` rather than editing
   `schema.gen.ts` or `migration.gen.ts` by hand.
3. Run typecheck and the six suites above.
4. Repack and update Aboiteau's pin and both digests.
5. Keep the old maintenance branch until Aboiteau's deployment is verified.

## Proposing upstream

Follow upstream CONTRIBUTING: design agreement first. Keep
`upstream/interaction-wait` rebased on `dev` with the migration regenerated.
Post evidence to #36347. Do not open an implementation PR before design
approval.

## Notes and limits

- The vendored tarball is a local reviewed build, not a signed published
  release. Its provenance is the fork commit plus the in-repo digest pin.
- The parked Session resumes on its next service start; there is no live
  answer wake yet.
- The journal has no public replay route yet.
- Aboiteau image promotion is a separate authority decision; a fork change
  does not promote anything.
