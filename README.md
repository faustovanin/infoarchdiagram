# infoarchdiagram
Information Architecture Diagram Builder

A vibe-coded application to allow users to model information architecture diagrams for their apps.
This is an important UX tool for many designers and developers.

The editor works on a workspace of documents:

- **Browser workspace** (any browser): Load File adds documents, which are kept in browser storage. Over HTTP(S) that storage goes through a service worker; with `file://` it falls back to local storage. Reloading the page restores them.
- **Folder workspace** (Chrome/Edge): Open folder works directly on a folder in your repo, such as `docs/ia/`. Save File (or Cmd/Ctrl+S) writes back to disk. Changes made outside the app, for example by a coding agent, are picked up automatically.

Diagrams can share a glossary with `use: glossary.txt`. [SYNTAX.md](SYNTAX.md) is the full language reference: terms, deprecated terms, entities, states and transitions. It is written for people and for coding agents.

For agents, **Export .md** in the glossary card generates a `glossary.md`. It lists the canonical terms, deprecated terms and their replacements, and each entity's states and transitions, with Mermaid diagrams. Commit it next to your diagrams and point your agent instructions to it. SYNTAX.md includes a ready-to-paste `CLAUDE.md` snippet and a command-line check.

Run the parser tests with `npm test` (Node 18+).

Hope you like it!
