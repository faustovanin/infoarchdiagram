# InfoArch diagram syntax

A reference for people and coding agents who read or write InfoArch `.txt` files: information architecture diagrams, user flows, shared glossaries and entity lifecycles.

The app (https://infoarchdiagram.org) is a renderer and checker. The files are plain text, so you can edit them anywhere and open them in the app (Open folder in Chrome/Edge, or Load File).

## Lines

Every meaningful line has the form

```
type: Label {attribute: value, attribute: value}
```

- **Hierarchy comes from indentation.** A line indented under another is its child, and in a flow the child is the next step. Use 2 spaces per level.
- **Comments:** lines starting with `#` or `//` are ignored, and so are blank lines.
- **Attributes** go in `{...}` at the end of the line.
  - Wrap values in quotes when they contain commas or colons: `comment: "a, b: c"`.
  - Lists use brackets: `flags: [primary, secure]`.
- **Ids:** a label can be left empty when an `id` points to a declared element: `button: {id: pay_btn}`.

## Declarations (not drawn)

| Line | Meaning |
| --- | --- |
| `title: Checkout flow` | Diagram title. |
| `use: glossary.txt` | Import the declarations of another file. See [Shared glossaries](#shared-glossaries-use). |
| `persona: Customer {description: "..."}` | A role. Nodes can be limited to personas with `personas: [Customer]`. |
| `term: Cart {code: cart, aliases: [Basket]}` | A glossary term. |
| `entity: Order` with indented `state:` and `transition:` lines | A business entity and its lifecycle. See [Entities](#entities-states-and-transitions). |

`element: Name {id: x, ...}` declares a reusable component. Other nodes reference it with `{id: x}`. Unlike the declarations above, an `element:` line is also drawn.

## Node types

| Kind | Types |
| --- | --- |
| Structure | `page`, `group`, `field group` |
| Fields and content | `input`, `select`, `calendar`, `textarea`, `checkbox`, `radio`, `button`, `paragraph`, `table`, `row` |
| Choices | `decision` (a question), `branch` (exactly one path), `selector` (one or more paths), `cluster` (all paths together) |
| Navigation | `flow` (a reusable flow), `reference` (points to another flow), `continue`, `entry`, `exit` (flow boundaries), `concurrent`, `file` |

`entry:` and `exit:` mark where a flow starts and ends. Do not use them for business states; use `sets:` instead.

## Node attributes

| Attribute | Example | Meaning |
| --- | --- | --- |
| `id` | `id: pay_btn` | Stable identifier. Reusing it links instances, and `href` targets it. |
| `href` | `href: receipt_page` | Navigation to the node with that id. |
| `condition` | `condition: "approved"` | Label on the incoming path, usually under a choice. |
| `action` | `action: "submit"` | Label on the incoming path for an action. |
| `personas` | `personas: [Admin]` | Who sees or uses this node. |
| `status` | `status: warning` | Visual status: `success`, `warning`, `danger`, `error`, `info` or `draft`. This is not a business state. |
| `flags` | `flags: [primary, secure]` | Free-form tags (the tag filter uses them). |
| `comment` | `comment: "Shown as a tooltip"` | Note on the node. |
| `description` | `description: "..."` | Glossary description (on declarations). |
| `sets` | `sets: order.paid` or `sets: [order.paid, shipment.preparing]` | This step changes an entity's state. |

## Glossary terms and deprecated terms

`term:`, `persona:`, `element:` and `entity:` can all carry:

| Attribute | Meaning |
| --- | --- |
| `code: Negotiation` | The identifier used in code: class, enum, table or constant. |
| `aliases: [Deal]` | Other accepted names for the same thing. |
| `deprecated: [OldName, Other]` | Old names this term replaces. Using them is flagged. |
| `deprecated: true` | This name itself is deprecated. Add `replacedBy: NewName` if something replaces it. |

```
persona: Customer {description: "Buys things", deprecated: [Client]}
term: Cart {code: cart}
term: Basket {deprecated: true, replacedBy: Cart}
term: Wishlist {deprecated: true}
```

The app warns when a node uses a deprecated name in its label, comment, condition, action, personas or flags.

- Matching ignores case and accents and only counts whole words.
- A deprecated word inside an active term is not flagged. For example, if "Account" is deprecated but "Account statement" is a term, "Account statement" is fine.

## Entities, states and transitions

```
entity: Order {code: Order, description: "A confirmed purchase"}
  state: Draft {code: DRAFT, initial: true}
  state: Awaiting payment {code: AWAITING_PAYMENT}
  state: Paid {code: PAID}
  state: Cancelled {code: CANCELLED, terminal: true}
  transition: draft -> awaiting_payment {on: "checkout submitted", personas: [Customer]}
  transition: awaiting_payment -> paid {on: "payment captured", creates: shipment.preparing}
  transition: awaiting_payment -> cancelled {on: "payment declined"}

entity: Shipment
  state: Preparing
  state: Delivered {terminal: true}
  transition: preparing -> delivered
```

- **Ids** default to the label in lowercase, without accents, with non-alphanumeric characters turned into `_`. So `Awaiting payment` becomes `awaiting_payment` and `Negociação` becomes `negociacao`. Set `id:` to choose a different one. References also accept labels.
- **`state:` attributes:** `id`, `code`, `initial: true`, `terminal: true`, `deprecated: true` or `deprecated: [old names]`, and `description`.
- **Old state names:** `state: Awaiting signatures {deprecated: [Open, Pending]}` records names the state used to have.
  - Node text that uses an old name is flagged like any deprecated term.
  - `sets:`, `creates:` and transitions that refer to an old name (`deal.open`) still reach the state, with a warning naming the current reference.
  - The Markdown export lists them in the state's notes ("formerly Open, Pending") and in the deprecated terms table.
- **Deprecated states:** `state: Open {deprecated: true, replacedBy: Pending}` marks a status that still exists in old records but should no longer be set.
  - Keep its transitions if old records still move out of it.
  - `sets:` to it warns and names the replacement (`Use deal.pending instead.`). Its name in node text is flagged like a deprecated term.
  - `replacedBy:` takes another state of the same entity, by id or label. Leave it out when nothing replaces the state.
  - The state machine view draws it dashed and struck through. The export notes "deprecated: use Pending instead" and styles it dashed in Mermaid.
- **`transition: from -> to` attributes:**
  - `on`: the event.
  - `personas`: who triggers it.
  - `code`.
  - `creates: entity.state`: the transition starts another entity in that state.
- **From any state:** `transition: * -> cancelled {on: "cancel", except: [shipped]}` is shorthand for one transition from every state that is not terminal, not the target and not listed in `except:`.
  - A transition declared explicitly for the same pair takes precedence, so you can give one state a different event or personas.
  - Use it for exits that are allowed almost everywhere, such as cancelling or archiving. The state machine view and the Mermaid diagram show it once instead of drawing an arrow from every state.
- **The block** ends at the first line that is not indented under `entity:`. Only `state:` and `transition:` lines belong inside it.

### Changing state in a flow

Any node can change one or more entity states with `sets:`:

```
page: Cart {sets: order.draft}
  button: Checkout
    page: Payment {sets: order.awaiting_payment}
      decision: Payment approved?
        page: Confirmation {condition: "yes", sets: order.paid}
          page: Tracking {sets: shipment.delivered}
        page: Payment declined {condition: "no", sets: order.cancelled}
```

**Validation**

- **Previous state:** the nearest ancestor with a `sets:` for the same entity gives the previous state. States started by an ancestor's `creates:` count too.
- **Transitions:** if no declared transition leads from the previous state to the new one, the node is flagged.
- **Nodes with no earlier state:** a node with no earlier state for that entity may set any declared state. Start each flow by setting the state it begins in, so the transitions after it can be checked and counted as used.
- **Declaration problems** are flagged too:
  - duplicate ids and unknown states;
  - malformed transitions and duplicate transitions;
  - more than one initial state;
  - unreachable states;
  - terminal states with outgoing transitions;
  - `state:` or `transition:` lines outside an entity.

## Shared glossaries (`use:`)

```
title: Checkout flow
use: ../glossary.txt
```

- **What's imported:** a file gets the used file's personas, terms, deprecations, entities and `element:` definitions, but not its nodes. Imports chain through used files.
- **Paths:** relative to the current file. A bare file name also works when only one document in the workspace has that name, and `.txt` may be left out.
- **Problems:** a missing file or a circular import is flagged on the `use:` line.

A typical repo layout:

```
docs/ia/
  glossary.txt          # personas, terms, deprecations, entities
  glossary.md           # generated with Export .md; commit it
  flows/
    checkout.txt        # use: ../glossary.txt
    returns.txt         # use: ../glossary.txt
```

## Instructions for coding agents

Add something like this to the product repo's `CLAUDE.md` (or your agent's instructions file):

```markdown
## Domain vocabulary and lifecycles
- `docs/ia/glossary.md` is the source of truth for domain names, deprecated terms and entity state machines.
  Use its canonical names and codes; never introduce a deprecated term.
- Entity state changes must follow the transitions listed there. A new transition is a product decision: ask first.
- `docs/ia/*.txt` are InfoArch diagrams (syntax: https://github.com/faustovanin/infoarchdiagram/blob/main/SYNTAX.md).
  When a change adds or renames a term, state or transition, update `docs/ia/glossary.txt` too and keep
  `glossary.md` in sync (regenerate it with Export .md in InfoArch, or ask a human to).
```

When editing the `.txt` files yourself:

1. Keep the indentation consistent. A child must be indented more than its parent.
2. Reference states by id (`sets: order.paid`), and add new states and transitions to the entity before using them.
3. Do not use `entry:`, `exit:` or `status:` to express business states.
4. Check for warnings in the app's Problems panel, or with the command-line check below.

### Checking a file from the command line

The parser has no dependencies and runs in Node:

```js
const fs = require('fs');
const path = require('path');
const { parseDocument } = require('./parser.js');
const { resolveWorkspacePath } = require('./workspace.js');

const root = 'docs/ia';
const files = {}; // relative path -> text, for every .txt under root
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.txt')) files[path.relative(root, full)] = fs.readFileSync(full, 'utf8');
  }
})(root);

const resolveUse = (ref, fromPath) => {
  const found = resolveWorkspacePath(fromPath, ref, Object.keys(files));
  return found ? { path: found, text: files[found] } : null;
};

let problems = 0;
for (const [file, text] of Object.entries(files)) {
  const result = parseDocument(text, { path: file, resolveUse });
  if (result.error) { problems++; console.log(`${file}: ${result.error.message}`); }
  for (const d of result.diagnostics) { problems++; console.log(`${file}:${d.line}: ${d.message}`); }
}
process.exit(problems ? 1 : 0);
```
