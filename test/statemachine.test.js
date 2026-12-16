const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDocument } = require('../parser.js');
const sm = require('../statemachine.js');

const entityFrom = text => parseDocument(text).entities[0];

const ORDER = entityFrom([
  'entity: Order',
  '  state: Draft {initial: true, code: DRAFT}',
  '  state: Awaiting payment',
  '  state: Paid',
  '  state: Cancelled {terminal: true}',
  '  state: Orphan',
  '  transition: draft -> awaiting_payment {on: "checkout", personas: [Customer]}',
  '  transition: awaiting_payment -> paid {on: "captured"}',
  '  transition: awaiting_payment -> cancelled',
  '  transition: paid -> draft {on: "reopened"}',
  '  transition: paid -> paid {on: "receipt resent"}',
  '  transition: awaiting_payment -> nope'
].join('\n'));

test('ranks are BFS distance from initial states; unreached states go last', () => {
  const ranks = sm.computeRanks(ORDER, new Set());
  assert.deepEqual(Object.fromEntries(ranks), { draft: 0, awaiting_payment: 1, paid: 2, cancelled: 2, orphan: 3 });
});

test('states created by another entity are entry points', () => {
  const entity = entityFrom('entity: Op\n  state: A\n  state: B\n  transition: a -> b');
  assert.deepEqual(Object.fromEntries(sm.computeRanks(entity, new Set(['b']))), { b: 0, a: 1 });
});

test('without an initial state, states with no incoming transition start', () => {
  const entity = entityFrom('entity: Op\n  state: A\n  state: B\n  transition: a -> b');
  assert.deepEqual(Object.fromEntries(sm.computeRanks(entity, new Set())), { a: 0, b: 1 });
});

test('layout places columns left to right and routes every resolvable transition', () => {
  const layout = sm.layoutStateMachine(ORDER, { usedTransitions: new Set(['draft->awaiting_payment']) });
  const byId = Object.fromEntries(layout.states.map(s => [s.id, s]));
  assert.ok(byId.draft.x < byId.awaiting_payment.x && byId.awaiting_payment.x < byId.paid.x);
  assert.equal(byId.paid.x, byId.cancelled.x);
  assert.notEqual(byId.paid.y, byId.cancelled.y);
  // the transition to an unknown state is skipped
  assert.deepEqual(layout.transitions.map(t => `${t.from}->${t.to}`),
    ['draft->awaiting_payment', 'awaiting_payment->paid', 'awaiting_payment->cancelled', 'paid->draft', 'paid->paid']);
  assert.deepEqual(layout.transitions.map(t => t.used), [true, false, false, false, false]);
  layout.states.forEach(s => {
    assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= layout.width && s.y + s.h <= layout.height, s.id);
  });
  const back = layout.transitions.find(t => t.to === 'draft');
  assert.ok(layout.height > back.labelY, 'backward arc fits in the canvas');
});

test('svg marks initial, terminal, unused and selected transitions, and escapes text', () => {
  const entity = entityFrom('entity: E\n  state: A <b> {initial: true}\n  state: Z {terminal: true}\n  transition: a_b -> z {on: "x & y"}');
  const layout = sm.layoutStateMachine(entity);
  const svg = sm.renderStateMachineSvg(layout, { onTransitionClick: 'pick', selectedTransition: 0 });
  assert.match(svg, /^<svg /);
  assert.ok(svg.includes('A &lt;b&gt;'));
  assert.ok(svg.includes('x &amp; y'));
  assert.ok(svg.includes('onclick="pick(0)"'));
  assert.ok(svg.includes('marker-end="url(#sm-arrow-selected)"'));
  assert.equal((svg.match(/<circle /g) || []).length, 1, 'one initial marker');
  const unselected = sm.renderStateMachineSvg(layout);
  assert.ok(unselected.includes('stroke-dasharray="5 4"'), 'unused transition is dashed');
});

test('created-by label appears on created states', () => {
  const entity = entityFrom('entity: Op\n  state: Em curso\n  state: Paga\n  transition: em_curso -> paga');
  const layout = sm.layoutStateMachine(entity, { createdBy: new Map([['em_curso', ['Negociação']]]) });
  assert.ok(sm.renderStateMachineSvg(layout).includes('created by Negociação'));
});

test('backward edges avoid states in their columns', () => {
  // operacao-like: paga_parcial (top of its column) -> recebido (second in its column)
  const entity = entityFrom([
    'entity: Op',
    '  state: Em curso {initial: true}',
    '  state: Alerta',
    '  state: Recebido',
    '  state: Parcial',
    '  state: Paga',
    '  transition: em_curso -> alerta',
    '  transition: em_curso -> recebido',
    '  transition: recebido -> parcial',
    '  transition: recebido -> paga',
    '  transition: parcial -> recebido',
    '  transition: paga -> em_curso'
  ].join('\n'));
  const layout = sm.layoutStateMachine(entity);
  const numbers = path => path.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const boxes = layout.states;
  const crossesState = (transition) => {
    const [x0, y0, cx1, cy1, cx2, cy2, x3, y3] = numbers(transition.path);
    for (let t = 0.1; t < 0.9; t += 0.05) {
      const u = 1 - t;
      const x = u * u * u * x0 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * x3;
      const y = u * u * u * y0 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * y3;
      const hit = boxes.find(b => b.id !== transition.from && b.id !== transition.to &&
        x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
      if (hit) return hit.id;
    }
    return null;
  };
  const back = layout.transitions.filter(t => t.from === 'parcial' || t.from === 'paga');
  back.forEach(t => assert.equal(crossesState(t), null, `${t.from}->${t.to} crosses a state`));
  layout.states.forEach(s => assert.ok(s.y >= 0 && s.y + s.h <= layout.height));
  layout.transitions.forEach(t => assert.ok(t.labelY > 0 && t.labelY < layout.height, `${t.from}->${t.to} label inside`));
});
