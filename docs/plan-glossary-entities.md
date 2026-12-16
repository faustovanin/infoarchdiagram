# Plan: glossary for agents + entity lifecycles

Status: Phases 0–4 committed; Phase 5 done (uncommitted). All phases built. · Created 2026-12-16

## Goals

1. Make the glossary a reference that coding agents can read and follow, including deprecated terms.
2. Model business entities and their states along a flow, replacing the use of `entry:` / `exit:` labels as states.

## Decisions

| Topic | Decision |
|---|---|
| How agents consume it | Agents read and edit the `.txt` syntax directly, and an exported `glossary.md` is committed to the product repo. |
| Glossary scope | A shared `glossary.txt` that diagrams reference with `use:`. Diagrams may still declare their own local terms. |
| Deprecation | Record the replacement term, aliases and code identifiers, and warn when a deprecated term is used. |
| Entities in the example | Negociação and Operação are two linked entities. A Negociação transition creates an Operação. |
| File access | **Chrome/Edge:** open a folder from the repo (File System Access API). **Safari/Firefox:** load several files as tabs kept in browser storage. |
| State syntax | A `sets:` attribute on any node. `entry:` / `exit:` go back to meaning only flow boundaries. |
| Strictness | States and transitions are declared in the glossary and validated; the editor shows warnings. |
| Visuals | Badges on flow nodes, an entity filter/highlight, and a generated state machine view. |
| Transition data | `on` (event), `personas`, `creates` (linked entity state) and `code` identifiers for states. |
| Export | Markdown only (`glossary.md`). |
| Migration | None. Old files keep rendering. |

## Target syntax

`glossary.txt`, shared by all diagrams in the repo folder:

```
title: Glossário Oken

persona: Cliente { description: "Aquele que toma uma operação de crédito", deprecated: [Tomador] }
persona: Negociador { description: "..." }
term: Termo de barter { code: barter_term, aliases: [Termo], description: "..." }
term: Proposta { deprecated: true }            # deprecated, no replacement

entity: Negociação { id: negociacao, code: Negotiation }
  state: Em aberto { id: em_aberto, code: OPEN, initial: true }
  state: Aguardando assinatura { id: aguardando_assinatura, code: AWAITING_SIGNATURE }
  state: Aguardando mesa de crédito { id: aguardando_mesa, code: AWAITING_DESK }
  state: Formalizada { id: formalizada, code: FORMALIZED, terminal: true }
  transition: em_aberto -> aguardando_assinatura { on: "aceite pelo cliente", personas: [Negociador] }
  transition: aguardando_assinatura -> aguardando_mesa { on: "cliente assinou", personas: [Cliente] }
  transition: aguardando_mesa -> formalizada { on: "mesa assinou", creates: operacao.em_curso }

entity: Operação { id: operacao, code: Operation }
  state: Em curso { id: em_curso, initial: true }
  state: Paga parcialmente { id: paga_parcial }
  state: Concluída { id: concluida, terminal: true }
  transition: em_curso -> paga_parcial { on: "pagamento parcial recebido" }
```

A flow file references the glossary with `use:` and changes states with `sets:`:

```
title: Fluxo status negociação
use: glossary.txt

flow: Negociação
  page: Negociação { sets: negociacao.em_aberto }
    button: Aceite pelo cliente
      page: Criação do termo de barter { sets: negociacao.aguardando_assinatura }
        ...
          page: Revisar termo { id: review_term, sets: negociacao.aguardando_mesa }
```

- A node can change more than one entity: `sets: [negociacao.formalizada, operacao.em_curso]`.
- References use ids. An id defaults to a slug of the label, so `id:` is optional.
- Deprecated terms have two forms:
  - The shorthand `deprecated: [Tomador]` on the canonical term implies the replacement.
  - A standalone `term: X { deprecated: true }` covers a term with no replacement.
- Deprecated-term matching ignores case and accents and matches whole words, in labels and in attribute values.
- **Modeling note:** if the tomador and the mesa can sign in either order, Negociação needs both "aguardando mesa" and "aguardando tomador" states, plus a converging transition.

## Phases

### 0. Extract the parser

- Move the syntax parsing out of `parseAndRender` in `app.js` into a pure `parser.js`, exposed as `parseDocument(text)`.
- Rendering behavior must not change.
- Add `node --test` tests (`npm test`).

### 1. Glossary terms and deprecation

- New `term:` declaration. Personas and terms can carry `aliases`, `deprecated` and `code`.
- The glossary card shows aliases, code ids and a "deprecated → use X" badge.
- A new Problems panel lists diagnostics. Each one jumps to its source line, and the node with the problem gets a warning marker.

### 2. Entities, states and `sets:`

- New `entity:`, `state:` and `transition:` declarations. Transitions can carry `on`, `personas`, `creates` and `code`.
- Validation finds the previous state by walking up from the node to the nearest ancestor `sets:` for the same entity.
  - If it finds one, it warns when no declared transition goes from that state to the new one.
  - If it finds none, it only warns when no declared transition leads into the new state.
  - It also warns on unknown entity or state ids.
- Flow nodes get a badge like **Negociação → Aguardando assinatura**.
- As built:
  - Badges share the row under the card with the `#flag` pills, and turn amber when the change is invalid.
  - A transition's `creates:` counts as an assignment for descendant nodes.
  - A state marked `deprecated: true` warns only when a `sets:` targets it. A state's `deprecated: [old names]` also warns on those names in any text.

### 3. Workspace and `use:`

- A workspace model with several documents.
- **Chrome/Edge:** "Open folder" shows a sidebar of `.txt` files and saves back to disk.
  - The folder handle is kept in IndexedDB between visits.
  - When the window regains focus, the app reloads files whose last-modified time changed, to pick up agent edits.
- **Safari/Firefox:** files are loaded into tabs kept in browser storage.
- `use:` resolves by file name within the workspace.
- As built:
  - `use:` imports only declarations: personas, terms, deprecations, entities and `element:` definitions. Imports are transitive, and cycles and missing files are warned on the `use:` line.
  - Paths are relative to the importing file. A bare file name also resolves when it is unique in the workspace.
  - Folder mode polls the disk every 3 seconds and also checks when the window regains focus.
  - Files you haven't edited reload silently. A file with unsaved edits gets a "Reload from disk / Keep my version" banner.
  - Unsaved folder edits are not stored in the browser. The page warns before you leave.
  - Browser workspace documents are stored through the service worker (localStorage on `file://`). The old single draft is migrated on first load.

### 4. Views

- **Entity filter:** pick an entity to highlight the nodes that touch it and dim the rest.
- **State machine view:** a state diagram for each entity.
  - Each transition is labeled with its event and personas and links to the flow nodes that trigger it.
  - Declared transitions that no flow uses are styled differently.
- As built:
  - Layout and SVG rendering are in `statemachine.js`, with Node tests. States are placed in columns by BFS distance from the initial states, and states that another entity creates also count as starting points.
  - Backward edges take the first clear route: over the top, under the bottom, or sideways between adjacent columns.
  - Usage is collected across all workspace documents. Opening `glossary.txt` shows which flow files use each transition and state.
  - Flows that change a state without a declared transition are listed in an amber box.
  - A transition counts as "used" only when a flow node's previous state is known from an ancestor `sets:`. A flow that starts without an ancestor state only counts as setting that state.

### 5. Agent-facing output

- **Export `glossary.md`** with these sections:
  - Agent rules: use canonical terms, never use deprecated ones.
  - Terms table.
  - Deprecated → replacement table.
  - Personas.
  - Per entity: a states table, a transitions table, and a Mermaid `stateDiagram-v2` block.
- **`SYNTAX.md`:** a reference for the whole syntax that an agent can follow to read and write the `.txt` files.

Each phase ships as its own commit or PR.

## Phase 5: as built

- `export.js` (pure, with Node tests) builds the Markdown. It contains:
  - rules for agents;
  - tables of terms (including elements), personas, and deprecated terms with their replacements;
  - for each entity, a states table (codes, ids, initial/terminal/deprecated, created-by, where each state is set) and a transitions table (event, personas, creates, where it is used);
  - a Mermaid `stateDiagram-v2` block per entity.
- The **Export .md** button is in the glossary card. In a folder, it writes `<document>.md` (path editable) and refuses `.txt`/`.ia` names. Otherwise it downloads the file.
- The state machine view and the export share one usage collector.
- `SYNTAX.md` is the language reference for agents. It ends with a `CLAUDE.md` snippet and a Node script that checks every `.txt` in a folder and exits 1 on problems. Its examples are tested to produce no warnings.

