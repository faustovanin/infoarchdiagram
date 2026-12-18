const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDocument, splitAttributeParts, parseAttributes } = require('../parser.js');

test('title defaults and is read from title:', () => {
  assert.equal(parseDocument('page: A').title, 'Untitled Diagram');
  assert.equal(parseDocument('title: My Map\npage: A').title, 'My Map');
});

test('builds the hierarchy from indentation with stable path ids', () => {
  const { rootNodes, nodes } = parseDocument('page: A\n  group: B\n    button: C\n  input: D\npage: E');
  assert.deepEqual(rootNodes.map(n => n.label), ['A', 'E']);
  assert.deepEqual(rootNodes[0].children.map(n => n.label), ['B', 'D']);
  assert.deepEqual(nodes.map(n => n.pathId), ['0', '0.0', '0.0.0', '0.1', '1']);
  assert.equal(nodes[2].parent.label, 'B');
});

test('skips blank lines and comments', () => {
  const { nodes } = parseDocument('# comment\n\n// other\npage: A');
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].index, 3);
});

test('records line offsets for editor sync', () => {
  const { nodes } = parseDocument('page: A\n  button: Bb');
  assert.deepEqual([nodes[1].lineStart, nodes[1].lineEnd], [8, 20]);
});

test('parses attributes: quoted values, lists, colons in values', () => {
  const { nodes } = parseDocument(
    'button: Pay {id: pay, status: Success, flags: [secure, "primary"], comment: "a, b: c", href: done}'
  );
  const [n] = nodes;
  assert.equal(n.id, 'pay');
  assert.equal(n.hasCustomId, true);
  assert.equal(n.status, 'success');
  assert.deepEqual(n.flags, ['secure', 'primary']);
  assert.equal(n.comment, 'a, b: c');
  assert.equal(n.href, 'done');
});

test('nodes without id get a line-based id', () => {
  const { nodes } = parseDocument('page: A\n  button: B');
  assert.deepEqual(nodes.map(n => n.id), ['node-0', 'node-1']);
});

test('declared personas keep first spelling and description, and persona lists resolve to them', () => {
  const { personas, nodes } = parseDocument(
    'persona: Admin { description: "Runs things" }\nbutton: X {personas: [admin, Guest]}'
  );
  assert.deepEqual([...personas.values()], [
    { name: 'Admin', description: 'Runs things' },
    { name: 'Guest', description: '' }
  ]);
  assert.deepEqual(nodes[0].personas, ['Admin', 'Guest']);
});

test('element references inherit declared values unless overridden locally', () => {
  const { nodes } = parseDocument([
    'element: Promo {id: promo, status: warning, flags: [reusable], personas: [Customer], comment: "c", href: x}',
    'page: Checkout',
    '  input: {id: promo}',
    '  input: {id: promo, status: info, comment: "local"}',
    '  input: {id: unknown}'
  ].join('\n'));
  const [, , inherited, overridden, missing] = nodes;
  assert.equal(inherited.label, 'Promo');
  assert.equal(inherited.status, 'warning');
  assert.deepEqual(inherited.flags, ['reusable']);
  assert.deepEqual(inherited.personas, ['Customer']);
  assert.equal(inherited.href, 'x');
  assert.equal(overridden.status, 'info');
  assert.equal(overridden.comment, 'local');
  assert.equal(missing.label, '[unknown]');
});

test('an explicit element: declaration wins over an earlier inline definition', () => {
  const { nodes, glossaryEntries } = parseDocument(
    'page: A\n  button: Inline {id: b}\nelement: Declared {id: b, comment: "doc"}\npage: B\n  button: {id: b}'
  );
  assert.equal(nodes[4].label, 'Declared');
  assert.deepEqual(glossaryEntries.map(({ category, name, description }) => ({ category, name, description })),
    [{ category: 'Element', name: 'Declared', description: 'doc' }]);
});

test('glossary lists elements and personas sorted by name', () => {
  const { glossaryEntries } = parseDocument(
    'persona: Zed\npersona: Ana {description: "x"}\nelement: Middle {id: m}'
  );
  assert.deepEqual(glossaryEntries.map(e => `${e.category}:${e.name}`), ['Persona:Ana', 'Element:Middle', 'Persona:Zed']);
});

test('malformed line reports an error and builds no tree', () => {
  const result = parseDocument('page: A\n  no colon here\n  button: B');
  assert.deepEqual(result.error, {
    line: 2,
    message: "Line 2: Format must look like 'type: Label' or 'type: {id: ID}'"
  });
  assert.deepEqual(result.rootNodes, []);
});

test('splitAttributeParts respects quotes and brackets', () => {
  assert.deepEqual(splitAttributeParts('a: 1, b: [x, y], c: "p, q"'), ['a: 1', ' b: [x, y]', ' c: "p, q"']);
});

test('parseAttributes ignores unknown keys and parts without a colon', () => {
  const attrs = parseAttributes('foo: bar, lonely, condition: "yes"', new Map());
  assert.equal(attrs.condition, 'yes');
  assert.equal(attrs.foo, undefined);
});

// --- Phase 1: glossary terms and deprecation ---

const GLOSSARY = [
  'persona: Cliente { description: "Toma crédito", deprecated: [Tomador], aliases: [Customer], code: customer }',
  'term: Conta escrow { code: escrow_account }',
  'term: Proposta { deprecated: true, replacedBy: Negociação }',
  'term: Negociação { code: Negotiation, aliases: [Deal] }',
  'term: Rascunho { deprecated: true }'
].join('\n');

test('term: lines are glossary declarations, not diagram nodes', () => {
  const { nodes, glossary } = parseDocument(GLOSSARY + '\npage: Home');
  assert.deepEqual(nodes.map(n => n.label), ['Home']);
  const negotiation = glossary.entries.find(e => e.name === 'Negociação');
  assert.deepEqual(
    { category: negotiation.category, code: negotiation.code, aliases: negotiation.aliases, line: negotiation.line },
    { category: 'Term', code: 'Negotiation', aliases: ['Deal'], line: 4 }
  );
});

test('deprecated: [..] and deprecated: true both produce deprecations with their replacement', () => {
  const { glossary } = parseDocument(GLOSSARY);
  assert.deepEqual(
    glossary.deprecations.map(d => [d.name, d.replacement, d.category]),
    [['Tomador', 'Cliente', 'Persona'], ['Proposta', 'Negociação', 'Term'], ['Rascunho', '', 'Term']]
  );
});

test('glossary entries carry code, aliases, replaces and deprecated rows', () => {
  const { glossaryEntries } = parseDocument(GLOSSARY);
  const byName = Object.fromEntries(glossaryEntries.map(e => [e.name, e]));
  assert.deepEqual(byName.Cliente.replaces, ['Tomador']);
  assert.equal(byName.Cliente.code, 'customer');
  assert.equal(byName.Tomador.deprecated, true);
  assert.equal(byName.Tomador.replacement, 'Cliente');
  assert.equal(byName.Rascunho.replacement, '');
  assert.equal(byName['Conta escrow'].deprecated, false);
});

test('warns when a node uses a deprecated term, ignoring case and accents', () => {
  const { diagnostics } = parseDocument(GLOSSARY + '\nflow: Revisão TOMADOR\n  page: Link proposta {comment: "rascunho salvo"}');
  assert.deepEqual(diagnostics.map(d => [d.line, d.nodeIndex, d.message]), [
    [6, 5, '"Tomador" is a deprecated term. Use "Cliente" instead.'],
    [7, 6, '"Proposta" is a deprecated term. Use "Negociação" instead.'],
    [7, 6, '"Rascunho" is a deprecated term.']
  ]);
  assert.equal(diagnostics[0].severity, 'warning');
});

test('matches whole words only and checks personas, flags, condition and action', () => {
  const { diagnostics } = parseDocument([
    GLOSSARY,
    'page: Tomadores',
    '  button: Ok {personas: [Tomador]}',
    '  button: Go {flags: [proposta]}',
    '  page: X {condition: "tomador logado"}'
  ].join('\n'));
  assert.deepEqual(diagnostics.map(d => d.line), [7, 8, 9]);
});

test('accent-insensitive matching works for deprecated names with accents too', () => {
  const { diagnostics } = parseDocument('term: Operação {deprecated: true}\npage: Operacao paga');
  assert.equal(diagnostics.length, 1);
});

test('a deprecated word inside an active term is not reported', () => {
  const { diagnostics } = parseDocument('term: Conta escrow\nterm: Conta {deprecated: true}\npage: Abrir conta escrow\npage: Minha conta');
  assert.deepEqual(diagnostics.map(d => d.line), [4]);
});

test('reports each deprecated term once per node', () => {
  const { diagnostics } = parseDocument(GLOSSARY + '\npage: Tomador e tomador {comment: "tomador"}');
  assert.equal(diagnostics.length, 1);
});

test('warns about inconsistent glossary declarations', () => {
  const { diagnostics } = parseDocument([
    'term: Cliente {deprecated: [Usuario]}',
    'term: Usuario',
    'term: Lead {deprecated: true, replacedBy: Prospect}',
    'term: Lead {deprecated: true}'
  ].join('\n'));
  assert.deepEqual(diagnostics.map(d => [d.line, d.message]), [
    [1, '"Usuario" is declared deprecated but is also an active term.'],
    [3, '"Lead" is replaced by "Prospect", which is not a declared term, persona or element.'],
    [4, '"Lead" is declared deprecated more than once.']
  ]);
});

test('element: declarations can carry glossary attributes', () => {
  const { glossaryEntries, diagnostics } = parseDocument(
    'element: Promo Code {id: promo, code: promo_code, deprecated: [Coupon]}\npage: Apply coupon'
  );
  assert.deepEqual(glossaryEntries.map(e => [e.category, e.name, e.deprecated]),
    [['Element', 'Coupon', true], ['Element', 'Promo Code', false]]);
  assert.equal(glossaryEntries[1].code, 'promo_code');
  assert.deepEqual(diagnostics.map(d => d.line), [2]);
});

test('a persona only referenced under a deprecated name gets no active glossary row', () => {
  const { glossaryEntries } = parseDocument('persona: Cliente {deprecated: [Tomador]}\nbutton: X {personas: [Tomador, Guest]}');
  assert.deepEqual(glossaryEntries.map(e => [e.name, e.deprecated]), [['Cliente', false], ['Guest', false], ['Tomador', true]]);
});

test('repeated declarations of the same term merge', () => {
  const { glossary } = parseDocument('term: Lote {aliases: [Batch]}\nterm: lote {description: "d", aliases: [Lot]}');
  assert.equal(glossary.entries.length, 1);
  assert.deepEqual(glossary.entries[0].aliases, ['Batch', 'Lot']);
  assert.equal(glossary.entries[0].description, 'd');
});

test('deprecating an alias names the term it belongs to', () => {
  const { diagnostics } = parseDocument('term: Cliente {aliases: [Customer]}\nterm: Customer {deprecated: true}');
  assert.equal(diagnostics[0].message, '"Customer" is declared deprecated but is also an alias of "Cliente".');
});

test('documents without a glossary produce no diagnostics', () => {
  assert.deepEqual(parseDocument('page: A\n  button: Tomador').diagnostics, []);
});

// --- Phase 2: entities, states, transitions and sets: ---

const LIFECYCLE = [
  'persona: Negociador',
  'entity: Negociação { code: Negotiation, description: "Acordo comercial" }',
  '  state: Em aberto { code: OPEN, initial: true }',
  '  state: Aguardando assinatura { code: AWAITING_SIGNATURE }',
  '  state: Formalizada { id: formalizada, terminal: true }',
  '  transition: em_aberto -> aguardando_assinatura { on: "aceite pelo cliente", personas: [Negociador] }',
  '  transition: aguardando_assinatura -> formalizada { on: "assinado", creates: operacao.em_curso }',
  'entity: Operação { id: operacao }',
  '  state: Em curso',
  '  state: Paga { terminal: true }',
  '  transition: em_curso -> paga'
].join('\n'); // 11 lines

const flow = (...lines) => parseDocument(LIFECYCLE + '\n' + lines.join('\n'));

test('entity blocks declare states and transitions and are not drawn', () => {
  const { entities, nodes, diagnostics } = flow('page: Home');
  assert.deepEqual(nodes.map(n => n.label), ['Home']);
  assert.deepEqual(diagnostics, []);
  const [negociacao, operacao] = entities;
  assert.equal(negociacao.id, 'negociacao');
  assert.equal(negociacao.code, 'Negotiation');
  assert.deepEqual(negociacao.states.map(s => [s.id, s.code, s.initial, s.terminal]), [
    ['em_aberto', 'OPEN', true, false],
    ['aguardando_assinatura', 'AWAITING_SIGNATURE', false, false],
    ['formalizada', '', false, true]
  ]);
  assert.deepEqual(negociacao.transitions.map(t => [t.from, t.to, t.on, t.personas]), [
    ['em_aberto', 'aguardando_assinatura', 'aceite pelo cliente', ['Negociador']],
    ['aguardando_assinatura', 'formalizada', 'assinado', []]
  ]);
  assert.deepEqual(negociacao.transitions[1].creates, [{ entity: 'operacao', state: 'em_curso' }]);
  assert.equal(operacao.id, 'operacao');
});

test('sets: records state changes with the previous state taken from ancestors', () => {
  const { nodes, diagnostics } = flow(
    'page: Negociação {sets: negociacao.em_aberto}',
    '  button: Aceite',
    '    page: Termo {sets: negociacao.aguardando_assinatura}'
  );
  assert.deepEqual(diagnostics, []);
  const [, , termo] = nodes;
  assert.deepEqual(
    termo.stateChanges.map(c => [c.entityName, c.fromName, c.stateName, c.valid, c.transition.on]),
    [['Negociação', 'Em aberto', 'Aguardando assinatura', true, 'aceite pelo cliente']]
  );
  assert.equal(nodes[0].stateChanges[0].from, null);
});

test('a state change without a declared transition is reported on the node', () => {
  const { nodes, diagnostics } = flow(
    'page: A {sets: negociacao.em_aberto}',
    '  page: B {sets: negociacao.formalizada}'
  );
  assert.deepEqual(diagnostics.map(d => [d.line, d.nodeIndex, d.message]), [
    [13, 12, 'No declared transition for "Negociação": "Em aberto" → "Formalizada".']
  ]);
  assert.equal(nodes[1].stateChanges[0].valid, false);
});

test('without an ancestor state, any declared state is accepted', () => {
  const { diagnostics } = flow('page: Monitoramento {sets: operacao.paga}');
  assert.deepEqual(diagnostics, []);
});

test('setting the same state as the ancestor is not a transition', () => {
  const { nodes, diagnostics } = flow('page: A {sets: negociacao.em_aberto}\n  page: B {sets: negociacao.em_aberto}');
  assert.deepEqual(diagnostics, []);
  assert.equal(nodes[1].stateChanges[0].transition, null);
});

test('creates: on a transition sets the linked entity state for descendants', () => {
  const { diagnostics } = flow(
    'page: A {sets: negociacao.aguardando_assinatura}',
    '  page: B {sets: negociacao.formalizada}',
    '    page: C {sets: operacao.paga}',
    '    page: D {sets: operacao.em_curso}'
  );
  assert.deepEqual(diagnostics, []);
});

test('sets: accepts several entities, labels instead of ids, and reports bad references', () => {
  const { nodes, diagnostics } = flow(
    'page: A {sets: [Negociação.Em aberto, operacao.em_curso]}',
    'page: B {sets: [nope.x, negociacao.nope, broken, negociacao.em_aberto, negociacao.formalizada]}'
  );
  assert.deepEqual(nodes[0].stateChanges.map(c => `${c.entity}.${c.state}`), ['negociacao.em_aberto', 'operacao.em_curso']);
  assert.deepEqual(diagnostics.map(d => d.message), [
    'sets: Unknown entity "nope" in "nope.x".',
    'sets: Entity "Negociação" has no state "nope".',
    'sets: "broken" must look like entity.state (e.g. negociacao.em_aberto).',
    'sets: "Negociação" is set more than once on the same node.'
  ]);
});

test('element references inherit sets:', () => {
  const { nodes } = flow('element: Aceitar {id: accept, sets: negociacao.aguardando_assinatura}', 'page: X', '  button: {id: accept}');
  assert.equal(nodes[2].stateChanges[0].state, 'aguardando_assinatura');
});

test('reports problems in entity declarations', () => {
  const { diagnostics } = parseDocument([
    'state: Solta',                                    // 1 outside entity
    'entity: Lote',                                    // 2
    '  state: Novo {initial: true}',                   // 3
    '  state: Outro {initial: true}',                  // 4 second initial
    '  state: Fim {terminal: true}',                   // 5
    '  state: Esquecido',                              // 6 unreachable
    '  state: Novo',                                   // 7 duplicate id
    '  transition: novo -> fim',                       // 8
    '  transition: novo -> fim',                       // 9 duplicate
    '  transition: fim -> novo',                       // 10 from terminal
    '  transition: novo -> inexistente',               // 11 unknown state
    '  transition: sem seta',                          // 12 malformed
    '  transition: novo -> outro {creates: x.y}',      // 13 unknown creates entity
    '  page: Intrusa',                                 // 14 not allowed inside entity
    'entity: Vazia'                                    // 15 no states
  ].join('\n'));
  assert.deepEqual(diagnostics.map(d => [d.line, d.message]), [
    [1, '"state:" must be indented under an "entity:" declaration.'],
    [4, 'Entity "Lote" has more than one initial state.'],
    [6, 'State "Esquecido" of "Lote" is unreachable: it is not initial and no transition or creates leads to it.'],
    [7, 'State id "novo" is declared more than once in "Lote".'],
    [9, 'Transition "Novo" → "Fim" is declared more than once.'],
    [10, '"Fim" is a terminal state but has an outgoing transition.'],
    [11, 'Entity "Lote" has no state "inexistente".'],
    [12, 'Transition "sem seta" must look like from_state -> to_state.'],
    [13, 'creates: Unknown entity "x" in "x.y".'],
    [14, 'Only "state:" and "transition:" lines belong inside an "entity:" declaration.'],
    [15, 'Entity "Vazia" has no states.']
  ]);
});

test('an entity block ends at the next line that is not indented under it', () => {
  const { nodes, entities } = parseDocument('entity: E\n  state: S {initial: true}\npage: After\n  button: Child');
  assert.deepEqual(nodes.map(n => n.label), ['After', 'Child']);
  assert.equal(entities[0].states.length, 1);
});

test('entities appear in the glossary with their states; state names are protected from deprecation matches', () => {
  const { glossaryEntries, diagnostics } = parseDocument([
    'entity: Conta {code: Account}',
    '  state: Conta aberta {initial: true, code: OPEN, deprecated: [Ativa]}',
    'term: Aberta {deprecated: true}',
    'page: Conta aberta',
    'page: Conta ativa'
  ].join('\n'));
  const conta = glossaryEntries.find(e => e.name === 'Conta');
  assert.equal(conta.category, 'Entity');
  assert.deepEqual(conta.states, [{ id: 'conta_aberta', name: 'Conta aberta', code: 'OPEN', initial: true, terminal: false, deprecated: false, replacedBy: '' }]);
  assert.deepEqual(diagnostics.map(d => [d.line, d.message]), [
    [5, '"Ativa" is a deprecated term. Use "Conta aberta" instead.']
  ]);
});

test('setting a deprecated state warns', () => {
  const { diagnostics } = parseDocument('entity: E\n  state: Velho {initial: true, deprecated: true}\npage: P {sets: e.velho}');
  assert.deepEqual(diagnostics.map(d => d.message), ['State "Velho" of "E" is deprecated.']);
});

// --- Phase 3: use: imports ---

const workspaceResolver = files => (ref, fromPath) => {
  const { resolveWorkspacePath } = require('../workspace.js');
  const path = resolveWorkspacePath(fromPath, ref, Object.keys(files));
  return path ? { path, text: files[path] } : null;
};

const SHARED = {
  'glossary.txt': [
    'title: Glossário',
    'persona: Cliente {deprecated: [Tomador], code: customer}',
    'term: Proposta {deprecated: true, replacedBy: Negociação}',
    'term: Negociação',
    'element: Aceitar {id: accept, sets: negociacao.aguardando}',
    'entity: Negociação',
    '  state: Em aberto {initial: true}',
    '  state: Aguardando',
    '  transition: em_aberto -> aguardando {creates: operacao.em_curso}',
    'entity: Operação',
    '  state: Em curso',
    '  state: Paga',
    '  transition: em_curso -> paga',
    'page: Not imported'
  ].join('\n')
};

test('use: imports personas, terms, deprecations, elements and entities but not nodes', () => {
  const files = {
    ...SHARED,
    'flows/negociacao.txt': [
      'title: Fluxo',
      'use: ../glossary.txt',
      'page: Revisão tomador {sets: negociacao.em_aberto, personas: [Cliente]}',
      '  button: {id: accept}',
      '    page: Pagamento {sets: operacao.paga}'
    ].join('\n')
  };
  const result = parseDocument(files['flows/negociacao.txt'], { path: 'flows/negociacao.txt', resolveUse: workspaceResolver(files) });
  assert.equal(result.title, 'Fluxo');
  assert.deepEqual(result.nodes.map(n => n.label), ['Revisão tomador', 'Aceitar', 'Pagamento']);
  assert.deepEqual(result.sources, ['glossary.txt']);
  assert.deepEqual(result.diagnostics.map(d => [d.line, d.message]), [
    [3, '"Tomador" is a deprecated term. Use "Cliente" instead.']
  ]);
  assert.deepEqual(result.nodes[2].stateChanges.map(c => [c.fromName, c.stateName, c.valid]), [['Em curso', 'Paga', true]]);
  assert.deepEqual([...result.personas.values()].map(p => p.name), ['Cliente']);
  const cliente = result.glossaryEntries.find(e => e.name === 'Cliente');
  assert.equal(cliente.source, 'glossary.txt');
  assert.equal(result.glossaryEntries.find(e => e.name === 'Tomador').source, 'glossary.txt');
});

test('local declarations add to imported ones and get their own warnings', () => {
  const files = {
    ...SHARED,
    'flow.txt': 'use: glossary\nterm: Lote\nentity: Negociação\n  state: X {initial: true}\nterm: Cliente {deprecated: true}'
  };
  const result = parseDocument(files['flow.txt'], { path: 'flow.txt', resolveUse: workspaceResolver(files) });
  assert.deepEqual(result.diagnostics.map(d => [d.line, d.message]), [
    [3, 'Entity id "negociacao" is declared more than once.'],
    [5, '"Cliente" is declared deprecated but is also an active term.']
  ]);
  assert.equal(result.glossaryEntries.find(e => e.name === 'Lote').source, undefined);
});

test('use: reports missing files, cycles and problems inside the used file', () => {
  const files = {
    'a.txt': 'use: b.txt\nuse: missing.txt\nuse:',
    'b.txt': 'use: a.txt\nterm: X {deprecated: true, replacedBy: Nope}'
  };
  const result = parseDocument(files['a.txt'], { path: 'a.txt', resolveUse: workspaceResolver(files) });
  assert.deepEqual(result.diagnostics.map(d => [d.line, d.message]), [
    [1, '"b.txt" has 2 problems of its own. Open it to see them.'],
    [2, 'Cannot find "missing.txt" in the workspace. Open its folder or load it as a document.'],
    [3, '"use:" needs a file name, e.g. use: glossary.txt']
  ]);
});

test('use: without a resolver warns instead of failing', () => {
  const result = parseDocument('use: glossary.txt\npage: A');
  assert.deepEqual(result.nodes.map(n => n.label), ['A']);
  assert.equal(result.diagnostics.length, 1);
});

test('imports are transitive', () => {
  const files = {
    'base.txt': 'term: Base {deprecated: [Old]}',
    'mid.txt': 'use: base.txt\nterm: Mid',
    'top.txt': 'use: mid.txt\npage: Old screen'
  };
  const result = parseDocument(files['top.txt'], { path: 'top.txt', resolveUse: workspaceResolver(files) });
  assert.deepEqual(result.sources, ['mid.txt', 'base.txt']);
  assert.deepEqual(result.diagnostics.map(d => d.message), ['"Old" is a deprecated term. Use "Base" instead.']);
  assert.equal(result.glossaryEntries.find(e => e.name === 'Base').source, 'base.txt');
});

test('wildcard transitions expand from every non-terminal state except listed ones', () => {
  const result = parseDocument([
    'entity: Deal',
    '  state: Draft {initial: true}',
    '  state: Sent',
    '  state: Accepted',
    '  state: Pending cancel',
    '  state: Cancelled',
    '  state: Done {terminal: true}',
    '  transition: draft -> sent',
    '  transition: sent -> accepted',
    '  transition: accepted -> pending_cancel',
    '  transition: accepted -> done',
    '  transition: * -> cancelled {on: cancel, personas: [Seller], except: [pending_cancel]}',
    '  transition: accepted -> cancelled {on: "manager cancels"}',
    'page: Deal {sets: deal.draft}',
    '  page: Cancel {sets: deal.cancelled}'
  ].join('\n'));
  const deal = result.entities[0];
  assert.deepEqual(result.diagnostics.map(d => d.message), []);
  assert.equal(deal.wildcards.length, 1);
  assert.deepEqual(deal.wildcards[0].from, ['draft', 'sent'], 'explicit accepted->cancelled wins; target, terminal and except skipped');
  assert.deepEqual(deal.wildcards[0].except, ['pending_cancel']);
  const expanded = deal.transitions.filter(t => t.wildcardTo === 'cancelled');
  assert.deepEqual(expanded.map(t => `${t.from}->${t.to}:${t.on}`), ['draft->cancelled:cancel', 'sent->cancelled:cancel']);
  assert.equal(deal.transitions.find(t => t.from === 'accepted' && t.to === 'cancelled').on, 'manager cancels');
  const change = result.nodes.find(n => n.label === 'Cancel').stateChanges[0];
  assert.equal(change.valid, true);
  assert.equal(change.transition.wildcardTo, 'cancelled');
});

test('wildcard transition problems are reported', () => {
  const result = parseDocument([
    'entity: E',
    '  state: A {initial: true}',
    '  state: B {terminal: true}',
    '  transition: * -> b {except: [nope]}',
    '  transition: * -> b',
    '  transition: * -> missing',
    '  transition: a -> b {except: [a]}',
    '  transition: * -> a'
  ].join('\n'));
  const messages = result.diagnostics.map(d => d.message);
  assert.ok(messages.includes('except: entity "E" has no state "nope".'));
  assert.ok(messages.includes('Transition from any state to "B" is declared more than once.'));
  assert.ok(messages.includes('Entity "E" has no state "missing".'));
  assert.ok(messages.includes('except: only applies to transitions from any state (* -> state).'));
  assert.ok(messages.includes('Transition from any state to "A" has no state to start from.'));
});

test('wildcards survive use: imports', () => {
  const glossary = 'entity: E\n  state: A {initial: true}\n  state: B\n  state: X {terminal: true}\n  transition: a -> b\n  transition: * -> x {on: abort}';
  const result = parseDocument('use: g.txt\npage: P {sets: e.b}\n  page: Q {sets: e.x}', {
    path: 'f.txt', resolveUse: () => ({ path: 'g.txt', text: glossary })
  });
  assert.deepEqual(result.diagnostics.map(d => d.message), []);
  assert.deepEqual(result.entities[0].wildcards[0].from, ['a', 'b']);
});

test('old state names resolve to the current state with a warning', () => {
  const result = parseDocument([
    'entity: Deal',
    '  state: Draft {initial: true}',
    '  state: Awaiting signatures {deprecated: [Open, Pending]}',
    '  state: Done {terminal: true}',
    '  transition: draft -> open',
    '  transition: * -> done {except: [pending]}',
    'page: Start {sets: deal.draft}',
    '  page: Send {sets: deal.open}'
  ].join('\n'));
  const messages = result.diagnostics.map(d => d.message);
  const hint = '"Open" is an old name for state "Awaiting signatures" of "Deal". Use deal.awaiting_signatures.';
  assert.ok(messages.includes(hint));
  assert.ok(messages.includes(`sets: ${hint}`));
  assert.ok(messages.includes('"Pending" is an old name for state "Awaiting signatures" of "Deal". Use deal.awaiting_signatures.'));
  assert.ok(!messages.some(message => message.startsWith('No declared transition')));
  assert.equal(result.entities[0].transitions[0].to, 'awaiting_signatures');
  assert.deepEqual(result.entities[0].wildcards[0].from, ['draft']);
});

test('a deprecated state names its replacement and its name is flagged in text', () => {
  const result = parseDocument([
    'entity: Deal',
    '  state: Draft {initial: true}',
    '  state: Open {deprecated: true, replacedBy: Pending}',
    '  state: Pending',
    '  state: Old {deprecated: true, replacedBy: nowhere}',
    '  transition: draft -> open',
    '  transition: draft -> pending',
    '  transition: open -> pending',
    '  transition: draft -> old',
    'page: A {sets: deal.draft}',
    '  page: B {sets: deal.open}',
    '  page: Deal open'
  ].join('\n'));
  const messages = result.diagnostics.map(d => d.message);
  assert.ok(messages.includes('State "Open" of "Deal" is deprecated. Use deal.pending instead.'));
  assert.ok(messages.includes('"Open" is a deprecated term. Use "Pending" instead.'));
  assert.ok(messages.includes('replacedBy: entity "Deal" has no other state "nowhere".'));
  assert.ok(!messages.some(message => message.includes('declared deprecated but is also')));
  assert.equal(result.entities[0].states[1].replacedBy, 'pending');
  assert.deepEqual(result.glossary.deprecations.find(dep => dep.name === 'Open'),
    { category: 'State', name: 'Open', replacement: 'Pending', description: '', line: 3 });
});

test('a retired state whose name is active in another entity is not flagged in text', () => {
  const result = parseDocument([
    'entity: Onboarding',
    '  state: Pending {initial: true}',
    '  state: Approved {deprecated: true}',
    'entity: Deal',
    '  state: Draft {initial: true}',
    '  state: Approved',
    '  transition: draft -> approved',
    'page: Approved deals'
  ].join('\n'));
  assert.deepEqual(result.diagnostics.map(d => d.message), []);
  assert.equal(result.entities[0].states[1].deprecated, true);
});
