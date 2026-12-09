<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Graphify

- Start codebase and architecture questions with `graphify query "<question>"` or `graphify-out/GRAPH_REPORT.md`. Verify behavior in the source files before making changes.
- After changing code, run `graphify update .` from the repository root. After changing project documentation, use the Graphify skill to refresh the semantic index.
- If `graphify-out/graph.json` is missing, use the Graphify skill to build it. `.graphifyignore` defines the repository's scan exclusions.
