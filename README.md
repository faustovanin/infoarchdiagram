# infoarchdiagram
Information Architecture Diagram Builder

A vibe-coded application to allow users to model information architecture diagrams for their apps.
This is an important UX tool for many designers and developers.

The editor works on a workspace of documents:

- **Browser workspace** (any browser): Load File adds documents, which are kept in browser storage. Over HTTP(S) that storage goes through a service worker; with `file://` it falls back to local storage. Reloading the page restores them.
- **Folder workspace** (Chrome/Edge): Open folder works directly on a folder in your repo, such as `docs/ia/`. Save File (or Cmd/Ctrl+S) writes back to disk. Changes made outside the app, for example by a coding agent, are picked up automatically.

Diagrams can share a glossary with `use: glossary.txt`. See the in-app syntax guide for terms, deprecated terms, entities, states and transitions.

Run the parser tests with `npm test` (Node 18+).

Hope you like it!
