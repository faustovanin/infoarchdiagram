// Layout and SVG rendering for an entity's state machine. Pure: no DOM access.
// Loaded by index.html (window.IAStateMachine) and by Node tests via require().
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.IAStateMachine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const NODE_HEIGHT = 46;
  const MIN_NODE_WIDTH = 116;
  const CHAR_WIDTH = 6.6; // approximate width of an 11px bold character
  const COLUMN_GAP = 132; // room for transition labels between columns
  const ROW_GAP = 58;
  const MARGIN = 48;
  const MAX_LABEL_CHARS = 34;

  function transitionKey(from, to) {
    return `${from}->${to}`;
  }

  function truncate(text, max) {
    const value = String(text || '');
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }

  function escapeXml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Rank = shortest distance from an entry state (initial, or created by another entity).
  // With no entry state, states without incoming transitions start; unreached states
  // go in a last column.
  function computeRanks(entity, createdStateIds) {
    const transitions = entity.transitions.filter(t => t.from && t.to);
    let entries = entity.states.filter(s => s.initial || createdStateIds.has(s.id)).map(s => s.id);
    if (entries.length === 0) {
      entries = entity.states.filter(s => !transitions.some(t => t.to === s.id)).map(s => s.id);
    }
    if (entries.length === 0 && entity.states.length > 0) entries = [entity.states[0].id];

    const rank = new Map(entries.map(id => [id, 0]));
    const queue = [...entries];
    while (queue.length > 0) {
      const current = queue.shift();
      transitions.filter(t => t.from === current).forEach(t => {
        if (!rank.has(t.to)) {
          rank.set(t.to, rank.get(current) + 1);
          queue.push(t.to);
        }
      });
    }
    const maxRank = Math.max(0, ...rank.values());
    entity.states.forEach(state => {
      if (!rank.has(state.id)) rank.set(state.id, maxRank + 1);
    });
    return rank;
  }

  function bezierPoint(p0, c1, c2, p3, t) {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y
    };
  }

  /**
   * entity: { name, states: [{ id, name, code, initial, terminal, deprecated }],
   *           transitions: [{ from, to, on, personas, creates }] }
   * options.usedTransitions: Set of "from->to" keys that some flow uses
   * options.createdBy: Map stateId -> [entity names whose transitions create it]
   */
  function layoutStateMachine(entity, options = {}) {
    const usedTransitions = options.usedTransitions || new Set();
    const createdBy = options.createdBy || new Map();
    const rank = computeRanks(entity, new Set(createdBy.keys()));

    const columns = [];
    entity.states.forEach(state => {
      const column = rank.get(state.id);
      (columns[column] = columns[column] || []).push(state);
    });

    const columnWidths = columns.map(column => Math.max(MIN_NODE_WIDTH,
      ...(column || []).map(state => Math.ceil(Math.max(state.name.length, (state.code || '').length * 0.85) * CHAR_WIDTH) + 30)));
    const columnHeights = columns.map(column => (column || []).length * NODE_HEIGHT + Math.max(0, (column || []).length - 1) * ROW_GAP);
    const tallest = Math.max(NODE_HEIGHT, ...columnHeights);

    const positioned = new Map();
    let x = MARGIN + 30; // room for the initial-state marker
    columns.forEach((column, columnIndex) => {
      const width = columnWidths[columnIndex];
      let y = MARGIN + (tallest - columnHeights[columnIndex]) / 2;
      (column || []).forEach((state, row) => {
        positioned.set(state.id, {
          ...state,
          rank: columnIndex,
          row,
          x,
          y,
          w: width,
          h: NODE_HEIGHT,
          createdBy: createdBy.get(state.id) || []
        });
        y += NODE_HEIGHT + ROW_GAP;
      });
      x += width + COLUMN_GAP;
    });

    let maxBottom = MARGIN + tallest;
    let minTop = MARGIN;
    const transitions = [];
    entity.transitions.forEach((transition, index) => {
      const from = positioned.get(transition.from);
      const to = positioned.get(transition.to);
      if (!from || !to) return;

      let p0;
      let c1;
      let c2;
      let p3;
      if (from.id === to.id) {
        // Self loop above the state
        const cx = from.x + from.w / 2;
        p0 = { x: cx - 14, y: from.y };
        p3 = { x: cx + 14, y: from.y };
        c1 = { x: cx - 36, y: from.y - 44 };
        c2 = { x: cx + 36, y: from.y - 44 };
      } else if (to.rank > from.rank) {
        // Forward: right side to left side
        p0 = { x: from.x + from.w, y: from.y + from.h / 2 };
        p3 = { x: to.x - 2, y: to.y + to.h / 2 };
        const dx = (p3.x - p0.x) / 2;
        c1 = { x: p0.x + dx, y: p0.y };
        c2 = { x: p3.x - dx, y: p3.y };
      } else if (to.rank === from.rank) {
        // Same column: arc on the right
        const bulge = 46 + 12 * Math.abs(to.row - from.row);
        p0 = { x: from.x + from.w, y: from.y + from.h / 2 + (to.row > from.row ? 8 : -8) };
        p3 = { x: to.x + to.w + 2, y: to.y + to.h / 2 + (to.row > from.row ? -8 : 8) };
        c1 = { x: p0.x + bulge, y: p0.y };
        c2 = { x: p3.x + bulge, y: p3.y };
      } else {
        // Backward: go over the top or under the bottom when that side is clear of
        // other states in both columns; otherwise (adjacent columns) cut across sideways.
        const span = to.rank - from.rank; // negative
        const fromColumn = columns[from.rank];
        const toColumn = columns[to.rank];
        const topClear = from.row === 0 && to.row === 0;
        const bottomClear = from.row === fromColumn.length - 1 && to.row === toColumn.length - 1;
        if (topClear || (!bottomClear && span < -1)) {
          const depth = 30 + 18 * -span;
          p0 = { x: from.x + from.w / 2 - 10, y: from.y };
          p3 = { x: to.x + to.w / 2 + 10, y: to.y - 2 };
          const top = Math.min(p0.y, p3.y) - depth;
          c1 = { x: p0.x, y: top };
          c2 = { x: p3.x, y: top };
          minTop = Math.min(minTop, top);
        } else if (bottomClear) {
          const depth = 34 + 22 * -span;
          p0 = { x: from.x + from.w / 2 - 10, y: from.y + from.h };
          p3 = { x: to.x + to.w / 2 + 10, y: to.y + to.h + 2 };
          const bottom = Math.max(p0.y, p3.y) + depth;
          c1 = { x: p0.x, y: bottom };
          c2 = { x: p3.x, y: bottom };
          maxBottom = Math.max(maxBottom, bottom);
        } else {
          // Left side of the source to the right side of the target, offset from any
          // forward edge between the same states.
          p0 = { x: from.x, y: from.y + from.h / 2 + 10 };
          p3 = { x: to.x + to.w + 2, y: to.y + to.h / 2 + 10 };
          const dx = (p0.x - p3.x) / 2;
          c1 = { x: p0.x - dx, y: p0.y + 14 };
          c2 = { x: p3.x + dx, y: p3.y + 14 };
        }
      }

      const mid = bezierPoint(p0, c1, c2, p3, 0.5);
      transitions.push({
        index,
        from: from.id,
        to: to.id,
        path: `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
        labelX: mid.x,
        labelY: mid.y,
        label: truncate(transition.on || '', MAX_LABEL_CHARS),
        on: transition.on || '',
        personas: transition.personas || [],
        creates: transition.creates || [],
        used: usedTransitions.has(transitionKey(from.id, to.id))
      });
    });

    // Arcs routed over the top can go above the margin: shift everything down.
    const shift = Math.max(0, MARGIN - 20 - minTop);
    const states = [...positioned.values()];
    if (shift > 0) {
      states.forEach(state => { state.y += shift; });
      transitions.forEach(transition => {
        transition.labelY += shift;
        transition.path = transition.path.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g,
          (match, px, py) => `${px} ${(Number(py) + shift).toFixed(1)}`);
      });
    }

    return {
      width: Math.ceil(x - COLUMN_GAP + MARGIN + 60),
      height: Math.ceil(maxBottom + MARGIN + shift),
      states,
      transitions
    };
  }

  /**
   * Renders a layout as an SVG string. options.onTransitionClick and
   * options.onStateClick name global functions called with the transition index
   * or state id.
   */
  function renderStateMachineSvg(layout, options = {}) {
    const selected = options.selectedTransition;
    const transitionClick = index => options.onTransitionClick ? ` onclick="${options.onTransitionClick}(${index})"` : '';
    const stateClick = id => options.onStateClick ? ` onclick="${options.onStateClick}('${escapeXml(id)}')"` : '';

    const edges = layout.transitions.map(t => {
      const isSelected = selected === t.index;
      const stroke = isSelected
        ? 'stroke-brand-500 dark:stroke-brand-300'
        : (t.used ? 'stroke-teal-600 dark:stroke-teal-400' : 'stroke-slate-400 dark:stroke-slate-500');
      const tooltip = [
        t.on ? `On: ${t.on}` : 'No event named',
        t.personas.length ? `By: ${t.personas.join(', ')}` : '',
        t.used ? 'Used in a flow' : 'Not used in any flow yet'
      ].filter(Boolean).join('\n');
      return `<g class="sm-edge cursor-pointer" data-transition="${t.index}"${transitionClick(t.index)}>
        <title>${escapeXml(tooltip)}</title>
        <path d="${t.path}" fill="none" stroke="transparent" stroke-width="12"/>
        <path d="${t.path}" fill="none" class="${stroke}" stroke-width="${isSelected ? 2.5 : 1.6}"${t.used ? '' : ' stroke-dasharray="5 4"'} marker-end="url(#sm-arrow-${isSelected ? 'selected' : (t.used ? 'used' : 'unused')})"/>
      </g>`;
    }).join('');

    const labels = layout.transitions.filter(t => t.label).map(t => {
      const width = Math.ceil(t.label.length * 5.6) + 12;
      const isSelected = selected === t.index;
      return `<g class="cursor-pointer" data-transition-label="${t.index}"${transitionClick(t.index)}>
        <rect x="${(t.labelX - width / 2).toFixed(1)}" y="${(t.labelY - 9).toFixed(1)}" width="${width}" height="18" rx="9"
              class="${isSelected ? 'fill-indigo-50 stroke-brand-400 dark:fill-slate-800' : 'fill-white stroke-slate-200 dark:fill-slate-900 dark:stroke-slate-700'}" stroke-width="1"/>
        <text x="${t.labelX.toFixed(1)}" y="${(t.labelY + 3.5).toFixed(1)}" text-anchor="middle" font-size="10"
              class="${t.used ? 'fill-slate-700 dark:fill-slate-200' : 'fill-slate-400 dark:fill-slate-500'}">${escapeXml(t.label)}</text>
      </g>`;
    }).join('');

    const states = layout.states.map(s => {
      const border = s.deprecated
        ? 'stroke-amber-500'
        : (s.terminal ? 'stroke-slate-600 dark:stroke-slate-300' : 'stroke-teal-500 dark:stroke-teal-400');
      const initialMarker = s.initial ? `
        <circle cx="${s.x - 26}" cy="${s.y + s.h / 2}" r="5" class="fill-slate-700 dark:fill-slate-200"/>
        <line x1="${s.x - 21}" y1="${s.y + s.h / 2}" x2="${s.x - 3}" y2="${s.y + s.h / 2}" class="stroke-slate-700 dark:stroke-slate-200" stroke-width="1.5" marker-end="url(#sm-arrow-initial)"/>` : '';
      const terminalInner = s.terminal
        ? `<rect x="${s.x + 3}" y="${s.y + 3}" width="${s.w - 6}" height="${s.h - 6}" rx="8" fill="none" class="${border}" stroke-width="1"/>`
        : '';
      const createdLabel = s.createdBy.length > 0
        ? `<text x="${s.x + s.w / 2}" y="${s.y - 7}" text-anchor="middle" font-size="9" class="fill-teal-700 dark:fill-teal-300">created by ${escapeXml(s.createdBy.join(', '))}</text>`
        : '';
      const name = `<text x="${s.x + s.w / 2}" y="${s.y + (s.code ? 20 : 27)}" text-anchor="middle" font-size="11" font-weight="700"
              class="fill-slate-800 dark:fill-slate-100"${s.deprecated ? ' text-decoration="line-through"' : ''}>${escapeXml(s.name)}</text>`;
      const code = s.code
        ? `<text x="${s.x + s.w / 2}" y="${s.y + 35}" text-anchor="middle" font-size="9" font-family="ui-monospace, monospace" class="fill-indigo-600 dark:fill-indigo-300">${escapeXml(s.code)}</text>`
        : '';
      return `<g class="sm-state${options.onStateClick ? ' cursor-pointer' : ''}" data-state="${escapeXml(s.id)}"${stateClick(s.id)}>
        <title>${escapeXml([s.name, s.code, s.initial ? 'initial' : '', s.terminal ? 'terminal' : '', s.deprecated ? 'deprecated' : ''].filter(Boolean).join(' · '))}</title>
        ${initialMarker}
        <rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="11" class="fill-white dark:fill-slate-800 ${border}" stroke-width="${s.terminal ? 1 : 1.6}"${s.deprecated ? ' stroke-dasharray="4 3"' : ''}/>
        ${terminalInner}${createdLabel}${name}${code}
      </g>`;
    }).join('');

    const marker = (id, classes) => `<marker id="sm-arrow-${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" class="${classes}"/></marker>`;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" font-family="Inter, system-ui, sans-serif">
      <defs>
        ${marker('used', 'fill-teal-600 dark:fill-teal-400')}
        ${marker('unused', 'fill-slate-400 dark:fill-slate-500')}
        ${marker('selected', 'fill-brand-500 dark:fill-brand-300')}
        ${marker('initial', 'fill-slate-700 dark:fill-slate-200')}
      </defs>
      ${edges}${states}${labels}
    </svg>`;
  }

  return { layoutStateMachine, renderStateMachineSvg, transitionKey, computeRanks };
});
