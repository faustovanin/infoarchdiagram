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
  assert.deepEqual(glossaryEntries, [{ category: 'Element', name: 'Declared', description: 'doc' }]);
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
