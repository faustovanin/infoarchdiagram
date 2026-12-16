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
