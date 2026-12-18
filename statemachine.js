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
    // Transitions from "any state" (* -> x) would pull every target next to the start.
    const transitions = entity.transitions.filter(t => t.from && t.to && !t.wildcardTo);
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

  function labelWidth(text) {
    return Math.ceil(String(text || '').length * 5.6) + 12;
  }

  function labelBox(x, y, text) {
    const width = labelWidth(text);
    return { x: x - width / 2, y: y - 9, w: width, h: 18 };
  }

  function overlapArea(a, b, pad = 0) {
    const w = Math.min(a.x + a.w, b.x + b.w + pad) - Math.max(a.x, b.x - pad);
    const h = Math.min(a.y + a.h, b.y + b.h + pad) - Math.max(a.y, b.y - pad);
    return w > 0 && h > 0 ? w * h : 0;
  }

  // Moves each edge label along its curve (and then a little up or down) to the first
  // spot that covers no state and no label placed before it; failing that, the spot
  // with the least overlap.
  const LABEL_STEPS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78];
  const LABEL_NUDGES = [0, -14, 14, -26, 26];
  function placeLabels(transitions, wildcards, states) {
    const obstacles = states.map(state => ({ x: state.x, y: state.y, w: state.w, h: state.h, pad: 4 }));
    wildcards.forEach(wildcard => obstacles.push({ ...labelBox(wildcard.labelX, wildcard.labelY, wildcard.label), pad: 3 }));
    transitions.forEach(transition => {
      if (!transition.label || !transition.curve) return;
      const [p0, c1, c2, p3] = transition.curve;
      let best = null;
      for (const nudge of LABEL_NUDGES) {
        for (const t of LABEL_STEPS) {
          const point = bezierPoint(p0, c1, c2, p3, t);
          const box = labelBox(point.x, point.y + nudge, transition.label);
          const cost = obstacles.reduce((sum, obstacle) => sum + overlapArea(box, obstacle, obstacle.pad), 0);
          if (!best || cost < best.cost) best = { cost, x: point.x, y: point.y + nudge };
          if (cost === 0) break;
        }
        if (best.cost === 0) break;
      }
      transition.labelX = best.x;
      transition.labelY = best.y;
      obstacles.push({ ...labelBox(best.x, best.y, transition.label), pad: 3 });
    });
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

    const tabWidth = new Map((entity.wildcards || []).map(wildcard => [wildcard.to,
      labelWidth(truncate(`✱ from any state${wildcard.on ? ` · ${wildcard.on}` : ''}`, MAX_LABEL_CHARS + 14)) + 16]));
    const columnWidths = columns.map(column => Math.max(MIN_NODE_WIDTH,
      ...(column || []).map(state => Math.max(tabWidth.get(state.id) || 0,
        Math.ceil(Math.max(state.name.length, (state.code || '').length * 0.85) * CHAR_WIDTH) + 30))));
    const columnHeights = columns.map(column => (column || []).length * NODE_HEIGHT + Math.max(0, (column || []).length - 1) * ROW_GAP);
    const tallest = Math.max(NODE_HEIGHT, ...columnHeights);

    const positioned = new Map();
    let x = MARGIN + 30; // room for the initial-state marker
    columns.forEach((column, columnIndex) => {
      const width = columnWidths[columnIndex];
      let y = MARGIN + (tallest - columnHeights[columnIndex]) / 2;
      (column || []).forEach((state, row) => {
        const replacement = state.replacedBy && entity.states.find(candidate => candidate.id === state.replacedBy);
        positioned.set(state.id, {
          ...state,
          replacedByName: replacement ? replacement.name : '',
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

    // One marker per "* -> state": a tab on the target's top border, so it reads as part
    // of that state ("reachable from any state") and not as an edge from a neighbour.
    const wildcards = [];
    (entity.wildcards || []).forEach((wildcard, wildcardIndex) => {
      const to = positioned.get(wildcard.to);
      if (!to) return;
      const label = truncate(`✱ from any state${wildcard.on ? ` · ${wildcard.on}` : ''}`, MAX_LABEL_CHARS + 14);
      const cx = to.x + to.w / 2;
      const pillY = to.y - (to.createdBy.length > 0 ? 14 : 2);
      minTop = Math.min(minTop, pillY - 12);
      wildcards.push({
        index: wildcardIndex,
        to: to.id,
        label,
        on: wildcard.on || '',
        personas: wildcard.personas || [],
        from: wildcard.from,
        except: wildcard.except || [],
        labelX: cx,
        labelY: pillY,
        path: '',
        used: wildcard.from.some(fromId => usedTransitions.has(transitionKey(fromId, to.id)))
      });
    });

    entity.transitions.forEach((transition, index) => {
      if (transition.wildcardTo) return;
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
        curve: [p0, c1, c2, p3],
        labelX: mid.x,
        labelY: mid.y,
        label: truncate(transition.on || '', MAX_LABEL_CHARS),
        on: transition.on || '',
        personas: transition.personas || [],
        creates: transition.creates || [],
        used: usedTransitions.has(transitionKey(from.id, to.id))
      });
    });

    const states = [...positioned.values()];
    placeLabels(transitions, wildcards, states);
    transitions.forEach(transition => {
      minTop = Math.min(minTop, transition.labelY - 12);
      maxBottom = Math.max(maxBottom, transition.labelY + 12);
      delete transition.curve;
    });

    // Arcs and labels above the margin: shift everything down.
    const shift = Math.max(0, MARGIN - 20 - minTop);
    if (shift > 0) {
      const shiftPath = path => path.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g,
        (match, px, py) => `${px} ${(Number(py) + shift).toFixed(1)}`);
      states.forEach(state => { state.y += shift; });
      [...transitions, ...wildcards].forEach(item => {
        item.labelY += shift;
        if (item.path) item.path = shiftPath(item.path);
      });
    }

    return {
      width: Math.ceil(x - COLUMN_GAP + MARGIN + 60),
      height: Math.ceil(maxBottom + MARGIN + shift),
      states,
      transitions,
      wildcards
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

    const wildcards = (layout.wildcards || []).map(w => {
      const width = labelWidth(w.label);
      const tooltip = [
        `From any state${w.except.length ? ` except ${w.except.join(', ')}` : ''}: ${w.from.join(', ')}`,
        w.personas.length ? `By: ${w.personas.join(', ')}` : '',
        w.used ? 'Used in a flow' : 'Not used in any flow yet'
      ].filter(Boolean).join('\n');
      const isSelected = selected === `w${w.index}`;
      const stroke = isSelected ? 'stroke-brand-500 dark:stroke-brand-300' : 'stroke-violet-500 dark:stroke-violet-400';
      const click = options.onWildcardClick ? ` onclick="${options.onWildcardClick}(${w.index})"` : '';
      return `<g class="sm-wildcard${click ? ' cursor-pointer' : ''}" data-wildcard="${w.index}"${click}>
        <title>${escapeXml(tooltip)}</title>
        <rect x="${(w.labelX - width / 2).toFixed(1)}" y="${(w.labelY - 9).toFixed(1)}" width="${width}" height="18" rx="9"
              class="fill-violet-50 dark:fill-violet-950 ${stroke}" stroke-width="1.2"/>
        <text x="${w.labelX.toFixed(1)}" y="${(w.labelY + 3.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600"
              class="fill-violet-700 dark:fill-violet-200">${escapeXml(w.label)}</text>
      </g>`;
    }).join('');

    const labels = layout.transitions.filter(t => t.label).map(t => {
      const width = labelWidth(t.label);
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
      const nameY = s.y + (s.code ? 20 : 27);
      const name = `<text x="${s.x + s.w / 2}" y="${nameY}" text-anchor="middle" font-size="11" font-weight="700"
              class="${s.deprecated ? 'fill-slate-400 dark:fill-slate-500' : 'fill-slate-800 dark:fill-slate-100'}">${escapeXml(s.name)}</text>`;
      // A drawn dashed strike, like the border: text-decoration is not drawn everywhere (nor in the copied image).
      const strikeHalf = Math.min(s.name.length * CHAR_WIDTH, s.w - 12) / 2;
      const strike = s.deprecated
        ? `<line x1="${s.x + s.w / 2 - strikeHalf}" y1="${nameY - 4}" x2="${s.x + s.w / 2 + strikeHalf}" y2="${nameY - 4}" class="stroke-amber-500" stroke-width="1.3" stroke-dasharray="4 3"/>`
        : '';
      const code = s.code
        ? `<text x="${s.x + s.w / 2}" y="${s.y + 35}" text-anchor="middle" font-size="9" font-family="ui-monospace, monospace" class="${s.deprecated ? 'fill-slate-400 dark:fill-slate-500' : 'fill-indigo-600 dark:fill-indigo-300'}">${escapeXml(s.code)}</text>`
        : '';
      return `<g class="sm-state${options.onStateClick ? ' cursor-pointer' : ''}" data-state="${escapeXml(s.id)}"${stateClick(s.id)}>
        <title>${escapeXml([s.name, s.code, s.initial ? 'initial' : '', s.terminal ? 'terminal' : '', s.deprecated ? `deprecated${s.replacedByName ? `: use ${s.replacedByName}` : ''}` : ''].filter(Boolean).join(' · '))}</title>
        ${initialMarker}
        <rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="11" class="fill-white dark:fill-slate-800 ${border}" stroke-width="${s.terminal ? 1 : 1.6}"${s.deprecated ? ' stroke-dasharray="4 3"' : ''}/>
        ${terminalInner}${createdLabel}${name}${strike}${code}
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
      ${edges}${states}${wildcards}${labels}
    </svg>`;
  }

  return { layoutStateMachine, renderStateMachineSvg, transitionKey, computeRanks };
});
