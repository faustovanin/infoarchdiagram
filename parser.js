// Pure parser for the diagram syntax. No DOM access: loaded by index.html before
// app.js (exposed as window.IADiagramParser) and by Node tests via require().
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.IADiagramParser = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function normalizePersonaValue(value) {
    if (!value) return '';

    let normalized = String(value).trim();
    if (
      (normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'"))
    ) {
      normalized = normalized.substring(1, normalized.length - 1).trim();
    }

    return normalized.toLowerCase();
  }

  function normalizeTagValue(value) {
    return String(value || '').trim().toLowerCase();
  }

  function createAttributeState() {
    return {
      id: '',
      status: 'default',
      flags: [],
      personas: [],
      comment: '',
      description: '',
      href: '',
      condition: '',
      action: '',
      code: '',
      aliases: [],
      deprecated: [], // names this declaration replaces (deprecated: [A, B])
      isDeprecated: false, // the declaration itself is deprecated (deprecated: true)
      replacedBy: '',
      sets: [], // entity state changes: [entity.state, ...]
      hasSetsSet: false,
      on: '', // transition event
      creates: [], // transition side effect: [entity.state, ...]
      initial: false,
      terminal: false,
      customIdSet: false,
      hasStatusSet: false,
      hasFlagsSet: false
    };
  }

  function splitAttributeParts(rawAttr) {
    const parts = [];
    let currentPart = '';
    let inQuotes = false;
    let quoteChar = '';
    let bracketDepth = 0;

    for (let i = 0; i < rawAttr.length; i += 1) {
      const char = rawAttr[i];
      if ((char === '"' || char === "'") && (i === 0 || rawAttr[i - 1] !== '\\')) {
        if (inQuotes && char === quoteChar) {
          inQuotes = false;
        } else if (!inQuotes) {
          inQuotes = true;
          quoteChar = char;
        }
      }
      if (!inQuotes) {
        if (char === '[') bracketDepth += 1;
        if (char === ']') bracketDepth -= 1;
      }

      if (char === ',' && !inQuotes && bracketDepth === 0) {
        parts.push(currentPart);
        currentPart = '';
      } else {
        currentPart += char;
      }
    }

    if (currentPart) {
      parts.push(currentPart);
    }

    return parts;
  }

  function cleanAttributeValue(value) {
    let cleaned = String(value || '').trim();
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.substring(1, cleaned.length - 1).trim();
    }
    return cleaned;
  }

  function registerPersonaValue(rawPersona, personasMap, description = '') {
    const personaLabel = String(rawPersona || '').trim().replace(/^['"]|['"]$/g, '').trim();
    const personaKey = normalizePersonaValue(personaLabel);
    const cleanDescription = cleanAttributeValue(description);

    if (!personaKey) return '';
    if (!personasMap.has(personaKey)) {
      personasMap.set(personaKey, {
        name: personaLabel,
        description: cleanDescription
      });
    } else if (cleanDescription && !personasMap.get(personaKey).description) {
      const existingPersona = personasMap.get(personaKey);
      personasMap.set(personaKey, {
        ...existingPersona,
        description: cleanDescription
      });
    }

    return personasMap.get(personaKey).name;
  }

  function parsePersonaValues(rawValue, personasMap) {
    const personaMatch = String(rawValue || '').trim().match(/^\[(.*)\]$/);
    const rawPersonas = personaMatch ? personaMatch[1].split(',') : [rawValue];

    return rawPersonas
      .map(persona => registerPersonaValue(persona, personasMap))
      .filter(Boolean);
  }

  function parseFlagValues(rawValue) {
    const normalized = String(rawValue || '').trim();
    const flagMatch = normalized.match(/^\[(.*)\]$/);
    const rawFlags = flagMatch ? flagMatch[1].split(',') : [normalized];

    return rawFlags
      .map(flag => cleanAttributeValue(flag))
      .map(flag => flag.trim())
      .filter(Boolean);
  }

  function parseAttributes(rawAttr, personasMap, baseAttributes = createAttributeState()) {
    const attributes = { ...baseAttributes };
    if (!rawAttr) return attributes;

    splitAttributeParts(rawAttr).forEach(part => {
      const kv = part.split(':');
      if (kv.length < 2) return;

      const key = kv[0].trim().toLowerCase();
      const val = kv.slice(1).join(':').trim();

      if (key === 'id') {
        attributes.id = val;
        attributes.customIdSet = true;
      } else if (key === 'status') {
        attributes.status = val.toLowerCase();
        attributes.hasStatusSet = true;
      } else if (key === 'comment') {
        attributes.comment = cleanAttributeValue(val);
      } else if (key === 'description') {
        attributes.description = cleanAttributeValue(val);
      } else if (key === 'href') {
        attributes.href = val.trim();
      } else if (key === 'condition') {
        attributes.condition = cleanAttributeValue(val);
      } else if (key === 'action') {
        attributes.action = cleanAttributeValue(val);
      } else if (key === 'flags') {
        attributes.flags = parseFlagValues(val);
        if (attributes.flags.length > 0) {
          attributes.hasFlagsSet = true;
        }
      } else if (key === 'personas' || key === 'persona') {
        attributes.personas = parsePersonaValues(val, personasMap);
      } else if (key === 'code') {
        attributes.code = cleanAttributeValue(val);
      } else if (key === 'aliases' || key === 'alias') {
        attributes.aliases = parseFlagValues(val);
      } else if (key === 'deprecated') {
        const lowered = cleanAttributeValue(val).toLowerCase();
        if (lowered === 'true') {
          attributes.isDeprecated = true;
        } else if (lowered !== 'false') {
          attributes.deprecated = parseFlagValues(val);
        }
      } else if (key === 'replacedby' || key === 'replaced_by') {
        attributes.replacedBy = cleanAttributeValue(val);
      } else if (key === 'sets') {
        attributes.sets = parseFlagValues(val);
        attributes.hasSetsSet = attributes.sets.length > 0;
      } else if (key === 'on') {
        attributes.on = cleanAttributeValue(val);
      } else if (key === 'creates') {
        attributes.creates = parseFlagValues(val);
      } else if (key === 'initial') {
        attributes.initial = cleanAttributeValue(val).toLowerCase() === 'true';
      } else if (key === 'terminal') {
        attributes.terminal = cleanAttributeValue(val).toLowerCase() === 'true';
      }
    });

    return attributes;
  }

  // --- Recursive path identifier generator ---
  function assignPaths(node, parentPath = '') {
    const currentPath = parentPath === '' ? String(node.indexInParent) : `${parentPath}.${node.indexInParent}`;
    node.pathId = currentPath;
    node.children.forEach((child, idx) => {
      child.indexInParent = idx;
      assignPaths(child, currentPath);
    });
  }

  // --- Glossary model -------------------------------------------------------

  // Case- and accent-insensitive form used for matching terms in text.
  function foldText(value) {
    return String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Whole-word matcher for a (possibly multi-word) phrase over folded text.
  function buildPhraseMatcher(phrase) {
    const folded = foldText(phrase).trim();
    if (!folded) return null;
    const body = folded.split(/\s+/).map(escapeRegExp).join('\\s+');
    return new RegExp(`(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`, 'gu');
  }

  function findSpans(foldedText, matcher) {
    const spans = [];
    matcher.lastIndex = 0;
    let match;
    while ((match = matcher.exec(foldedText)) !== null) {
      spans.push([match.index, match.index + match[0].length]);
      if (match[0].length === 0) matcher.lastIndex += 1;
    }
    return spans;
  }

  /**
   * Glossary declarations come from `term:`, `persona:` and `element:` lines.
   * Each can carry code, aliases, deprecated: [old names] (replaced by this one),
   * deprecated: true (this name itself is deprecated) and replacedBy.
   */
  function createGlossary() {
    // extraCanonicalNames: active names that are not glossary rows (entity state names).
    return { entries: [], deprecations: [], diagnostics: [], extraCanonicalNames: [] };
  }

  function addGlossaryDeclaration(glossary, { category, name, attributes, line }) {
    if (!name) return;
    const description = attributes.description || attributes.comment || '';

    if (attributes.isDeprecated) {
      glossary.deprecations.push({
        category,
        name,
        replacement: attributes.replacedBy || '',
        description,
        line
      });
    } else {
      const existing = glossary.entries.find(entry =>
        entry.category === category && foldText(entry.name).trim() === foldText(name).trim());
      if (existing) {
        if (!existing.description) existing.description = description;
        if (!existing.code) existing.code = attributes.code || '';
        existing.aliases = [...new Set([...existing.aliases, ...(attributes.aliases || [])])];
        existing.replaces = [...new Set([...existing.replaces, ...(attributes.deprecated || [])])];
      } else glossary.entries.push({
        category,
        name,
        description,
        code: attributes.code || '',
        aliases: attributes.aliases || [],
        replaces: attributes.deprecated || [],
        line
      });
    }

    (attributes.deprecated || []).forEach(oldName => {
      glossary.deprecations.push({ category, name: oldName, replacement: name, description: '', line });
    });
  }

  function makeDiagnostic(lineIndex, lineOffsets, message, extra = {}) {
    const offsets = lineOffsets[lineIndex] || { start: 0, end: 0 };
    return {
      severity: 'warning',
      line: lineIndex + 1,
      lineStart: offsets.start,
      lineEnd: offsets.end,
      message,
      ...extra
    };
  }

  function validateGlossary(glossary, lineOffsets) {
    const canonical = new Map(); // folded name/alias -> entry
    glossary.entries.forEach(entry => {
      [entry.name, ...entry.aliases].forEach(name => {
        const key = foldText(name).trim();
        if (key && !canonical.has(key)) canonical.set(key, entry);
      });
    });
    glossary.extraCanonicalNames.forEach(name => {
      const key = foldText(name).trim();
      if (key && !canonical.has(key)) canonical.set(key, { name });
    });

    const seenDeprecated = new Set();
    glossary.deprecations.forEach(dep => {
      const key = foldText(dep.name).trim();
      if (canonical.has(key)) {
        const active = canonical.get(key);
        const conflict = foldText(active.name).trim() === key ? 'an active term' : `an alias of "${active.name}"`;
        glossary.diagnostics.push(makeDiagnostic(dep.line - 1, lineOffsets,
          `"${dep.name}" is declared deprecated but is also ${conflict}.`));
      }
      if (seenDeprecated.has(key)) {
        glossary.diagnostics.push(makeDiagnostic(dep.line - 1, lineOffsets,
          `"${dep.name}" is declared deprecated more than once.`));
      }
      seenDeprecated.add(key);
      if (dep.replacement && !canonical.has(foldText(dep.replacement).trim())) {
        glossary.diagnostics.push(makeDiagnostic(dep.line - 1, lineOffsets,
          `"${dep.name}" is replaced by "${dep.replacement}", which is not a declared term, persona or element.`));
      }
    });
  }

  // Warns once per node and deprecated name found in the node's text. A deprecated
  // word inside an active term (e.g. "Conta" in "Conta escrow") is not reported.
  function findDeprecatedUsages(nodes, glossary, lineOffsets) {
    if (glossary.deprecations.length === 0) return [];

    const protectedMatchers = [];
    const protectedNames = glossary.entries.flatMap(entry => [entry.name, ...entry.aliases])
      .concat(glossary.extraCanonicalNames);
    protectedNames.forEach(name => {
      const matcher = buildPhraseMatcher(name);
      if (matcher) protectedMatchers.push(matcher);
    });
    const deprecatedMatchers = glossary.deprecations
      .map(dep => ({ dep, matcher: buildPhraseMatcher(dep.name) }))
      .filter(item => item.matcher);

    const diagnostics = [];
    nodes.forEach(node => {
      const texts = [node.label, node.comment, node.condition, node.action, ...node.personas, ...node.flags]
        .filter(Boolean)
        .map(foldText);
      const reported = new Set();

      texts.forEach(text => {
        const protectedSpans = protectedMatchers.flatMap(matcher => findSpans(text, matcher));
        deprecatedMatchers.forEach(({ dep, matcher }) => {
          if (reported.has(dep)) return;
          const hit = findSpans(text, matcher).some(([start, end]) =>
            !protectedSpans.some(([pStart, pEnd]) => pStart <= start && end <= pEnd && (pEnd - pStart) > (end - start))
          );
          if (!hit) return;
          reported.add(dep);
          const advice = dep.replacement ? ` Use "${dep.replacement}" instead.` : '';
          diagnostics.push(makeDiagnostic(node.index, lineOffsets,
            `"${dep.name}" is a deprecated term.${advice}`, { nodeIndex: node.index, term: dep.name }));
        });
      });
    });
    return diagnostics;
  }

  // Flat, sorted list for the glossary panel. Deprecated names appear as their own rows.
  function buildGlossaryEntries(glossary, declaredPersonas, explicitPersonaKeys) {
    const entries = glossary.entries.map(entry => ({ ...entry, deprecated: false, replacement: '' }));
    const deprecatedKeys = new Set(glossary.deprecations.map(dep => foldText(dep.name).trim()));
    const listedPersonaKeys = new Set(entries.filter(e => e.category === 'Persona').map(e => normalizePersonaValue(e.name)));

    // Personas only referenced in personas: [...] lists still get a glossary row,
    // except deprecated names (those already have their own deprecated row).
    declaredPersonas.forEach((persona, key) => {
      if (listedPersonaKeys.has(key) || explicitPersonaKeys.has(key)) return;
      if (deprecatedKeys.has(foldText(persona.name).trim())) return;
      entries.push({
        category: 'Persona', name: persona.name, description: persona.description || '',
        code: '', aliases: [], replaces: [], line: null, deprecated: false, replacement: ''
      });
    });

    glossary.deprecations.forEach(dep => {
      entries.push({
        category: dep.category, name: dep.name, description: dep.description,
        code: '', aliases: [], replaces: [], line: dep.line, deprecated: true, replacement: dep.replacement
      });
    });

    return entries.sort((left, right) => left.name.localeCompare(right.name));
  }

  // --- Entities, states and transitions ---------------------------------------

  // "Aguardando assinatura" -> "aguardando_assinatura"
  function slugify(value) {
    return foldText(cleanAttributeValue(value)).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  function declarationKind(cleanLine) {
    const match = /^(entity|state|transition)\s*:/i.exec(cleanLine);
    return match ? match[1].toLowerCase() : '';
  }

  function findEntity(entities, ref) {
    const key = slugify(ref);
    if (!key) return null;
    return entities.find(entity => entity.id === cleanAttributeValue(ref) || entity.id === key) ||
      entities.find(entity => [entity.name, ...entity.aliases].some(name => slugify(name) === key)) ||
      null;
  }

  function findState(entity, ref) {
    const key = slugify(ref);
    if (!entity || !key) return null;
    return entity.states.find(state => state.id === cleanAttributeValue(ref) || state.id === key) ||
      entity.states.find(state => slugify(state.name) === key) ||
      null;
  }

  // "negociacao.em_aberto" -> { entity, state } or { error }
  function resolveStateRef(entities, ref) {
    const raw = cleanAttributeValue(ref);
    const dot = raw.indexOf('.');
    if (dot <= 0 || dot === raw.length - 1) {
      return { error: `"${raw}" must look like entity.state (e.g. negociacao.em_aberto).` };
    }
    const entity = findEntity(entities, raw.slice(0, dot));
    if (!entity) return { error: `Unknown entity "${raw.slice(0, dot)}" in "${raw}".` };
    const state = findState(entity, raw.slice(dot + 1));
    if (!state) return { error: `Entity "${entity.name}" has no state "${raw.slice(dot + 1)}".` };
    return { entity, state };
  }

  function createEntity(label, attributes, line) {
    const name = cleanAttributeValue(label);
    return {
      id: attributes.customIdSet ? cleanAttributeValue(attributes.id) : slugify(name),
      name,
      code: attributes.code,
      description: attributes.description || attributes.comment || '',
      aliases: attributes.aliases,
      line,
      states: [],
      transitions: []
    };
  }

  function createState(label, attributes, line) {
    const name = cleanAttributeValue(label);
    return {
      id: attributes.customIdSet ? cleanAttributeValue(attributes.id) : slugify(name),
      name,
      code: attributes.code,
      description: attributes.description || attributes.comment || '',
      initial: attributes.initial,
      terminal: attributes.terminal,
      deprecated: attributes.isDeprecated,
      line
    };
  }

  function createTransition(label, attributes, line) {
    const parts = cleanAttributeValue(label).split(/\s*(?:->|→)\s*/);
    return {
      fromRef: parts.length === 2 ? parts[0] : '',
      toRef: parts.length === 2 ? parts[1] : '',
      malformed: parts.length !== 2 || !parts[0] || !parts[1],
      label: cleanAttributeValue(label),
      from: null, // state ids, resolved in validateEntities
      to: null,
      on: attributes.on,
      personas: attributes.personas,
      code: attributes.code,
      createsRefs: attributes.creates,
      creates: [], // [{ entity, state }] ids, resolved in validateEntities
      line
    };
  }

  // Resolves transition endpoints and reports declaration problems.
  function validateEntities(entities, lineOffsets) {
    const diagnostics = [];
    const warn = (line, message) => diagnostics.push(makeDiagnostic(line - 1, lineOffsets, message));

    const seenEntityIds = new Set();
    entities.forEach(entity => {
      if (seenEntityIds.has(entity.id)) warn(entity.line, `Entity id "${entity.id}" is declared more than once.`);
      seenEntityIds.add(entity.id);
      if (entity.states.length === 0) warn(entity.line, `Entity "${entity.name}" has no states.`);

      const seenStateIds = new Set();
      entity.states.forEach(state => {
        if (seenStateIds.has(state.id)) warn(state.line, `State id "${state.id}" is declared more than once in "${entity.name}".`);
        seenStateIds.add(state.id);
      });
      const initials = entity.states.filter(state => state.initial);
      if (initials.length > 1) {
        warn(initials[1].line, `Entity "${entity.name}" has more than one initial state.`);
      }

      const seenTransitions = new Set();
      entity.transitions.forEach(transition => {
        if (transition.malformed) {
          warn(transition.line, `Transition "${transition.label}" must look like from_state -> to_state.`);
          return;
        }
        const from = findState(entity, transition.fromRef);
        const to = findState(entity, transition.toRef);
        if (!from) warn(transition.line, `Entity "${entity.name}" has no state "${transition.fromRef}".`);
        if (!to) warn(transition.line, `Entity "${entity.name}" has no state "${transition.toRef}".`);
        if (!from || !to) return;
        transition.from = from.id;
        transition.to = to.id;
        const key = `${from.id}->${to.id}`;
        if (seenTransitions.has(key)) warn(transition.line, `Transition "${from.name}" → "${to.name}" is declared more than once.`);
        seenTransitions.add(key);
        if (from.terminal) warn(transition.line, `"${from.name}" is a terminal state but has an outgoing transition.`);
      });
    });

    // creates: needs every entity declared first.
    entities.forEach(entity => entity.transitions.forEach(transition => {
      transition.createsRefs.forEach(ref => {
        const resolved = resolveStateRef(entities, ref);
        if (resolved.error) warn(transition.line, `creates: ${resolved.error}`);
        else transition.creates.push({ entity: resolved.entity.id, state: resolved.state.id });
      });
    }));

    // A state is reachable if it is initial, a transition target, or created by another entity.
    entities.forEach(entity => entity.states.forEach(state => {
      if (state.initial) return;
      const reachedByTransition = entity.transitions.some(transition => transition.to === state.id);
      const reachedByCreates = entities.some(other => other.transitions.some(transition =>
        transition.creates.some(target => target.entity === entity.id && target.state === state.id)));
      if (!reachedByTransition && !reachedByCreates) {
        warn(state.line, `State "${state.name}" of "${entity.name}" is unreachable: it is not initial and no transition or creates leads to it.`);
      }
    }));

    return diagnostics;
  }

  // Resolves each node's sets: and checks it against the declared transitions. The
  // previous state is the nearest ancestor assignment for the same entity, including
  // states created by an ancestor's transition (creates:).
  function applyStateChanges(nodes, entities, lineOffsets) {
    const diagnostics = [];
    const warn = (node, message) => diagnostics.push(makeDiagnostic(node.index, lineOffsets, message, { nodeIndex: node.index }));

    const previousStateFor = (node, entityId) => {
      for (let current = node.parent; current; current = current.parent) {
        if (current.stateAssignments && current.stateAssignments.has(entityId)) {
          return current.stateAssignments.get(entityId);
        }
      }
      return null;
    };

    nodes.forEach(node => {
      node.stateChanges = [];
      node.stateAssignments = new Map();
      if (!node.sets || node.sets.length === 0) return;

      node.sets.forEach(ref => {
        const resolved = resolveStateRef(entities, ref);
        if (resolved.error) {
          warn(node, `sets: ${resolved.error}`);
          return;
        }
        const { entity, state } = resolved;
        if (node.stateAssignments.has(entity.id)) {
          warn(node, `sets: "${entity.name}" is set more than once on the same node.`);
          return;
        }
        if (state.deprecated) warn(node, `State "${state.name}" of "${entity.name}" is deprecated.`);

        const fromId = previousStateFor(node, entity.id);
        const from = fromId ? findState(entity, fromId) : null;
        let transition = null;
        let valid = true;
        if (from && from.id !== state.id) {
          transition = entity.transitions.find(candidate => candidate.from === from.id && candidate.to === state.id) || null;
          if (!transition) {
            valid = false;
            warn(node, `No declared transition for "${entity.name}": "${from.name}" → "${state.name}".`);
          }
        }

        node.stateAssignments.set(entity.id, state.id);
        if (transition) {
          transition.creates.forEach(target => {
            if (!node.stateAssignments.has(target.entity)) node.stateAssignments.set(target.entity, target.state);
          });
        }

        node.stateChanges.push({
          entity: entity.id,
          entityName: entity.name,
          state: state.id,
          stateName: state.name,
          from: from ? from.id : null,
          fromName: from ? from.name : '',
          transition,
          valid
        });
      });
    });

    return diagnostics;
  }

  function isTermLine(cleanLine) {
    return /^term\s*:/i.test(cleanLine);
  }

  function isSkippableLine(lineStr) {
    const trimmed = lineStr.trim();
    return !trimmed || trimmed.startsWith('#') || trimmed.startsWith('//');
  }

  // Splits "type: Label {attrs}" into its parts. Returns null when there is no colon.
  function splitDeclaration(cleanLine) {
    const colonIndex = cleanLine.indexOf(':');
    if (colonIndex === -1) return null;

    const type = cleanLine.substring(0, colonIndex).trim().toLowerCase();
    const rest = cleanLine.substring(colonIndex + 1).trim();

    let label = rest;
    let rawAttr = '';
    const attrMatch = rest.match(/\{([^}]+)\}$/);
    if (attrMatch) {
      rawAttr = attrMatch[1].trim();
      label = rest.substring(0, rest.lastIndexOf('{')).trim();
    }

    return { type, label, rawAttr };
  }

  /**
   * Parses diagram syntax into a model. Pure: no DOM, no global state.
   *
   * Returns:
   *   title            diagram title ('Untitled Diagram' when absent)
   *   personas         Map<normalizedKey, { name, description }>
   *   elements         { [customId]: declaration } directory used to resolve references
   *   glossary         { entries, deprecations } declared via term:/persona:/element:
   *   glossaryEntries  [{ category, name, description, code, aliases, replaces,
   *                       deprecated, replacement, line }] sorted by name
   *   entities         [{ id, name, code, description, aliases, line, states: [..],
   *                       transitions: [{ from, to, on, personas, code, creates, line }] }]
   *   diagnostics      [{ severity, line, lineStart, lineEnd, message, nodeIndex? }]
   *                    warnings, e.g. deprecated terms used in nodes
   *   nodes            flat list of nodes in source order
   *   rootNodes        top-level nodes; each node has children/parent/pathId
   *   error            null, or { line, message } for the last malformed line.
   *                    When set, nodes/rootNodes hold what was parsed but no tree is built.
   */
  function parseDocument(text) {
    const lines = String(text || '').split('\n');
    const nodes = [];
    let error = null;

    // Character offsets of every line, for editor <-> diagram sync.
    let currentPos = 0;
    const lineOffsets = [];
    lines.forEach((line) => {
      lineOffsets.push({ start: currentPos, end: currentPos + line.length });
      currentPos += line.length + 1; // +1 for the newline character
    });

    let title = 'Untitled Diagram';
    const declaredPersonas = new Map();
    const declaredElements = {};
    const glossary = createGlossary();
    const explicitPersonaKeys = new Set();
    const entities = [];
    const entityBlockLines = new Set(); // line indices that belong to entity declarations
    const declarationDiagnostics = [];
    let currentEntity = null; // { entity, indent } while inside an entity: block

    // FIRST PASS: metadata (title:, persona:, term:) and the directory of declared elements.
    lines.forEach((rawLine, index) => {
      const lineStr = rawLine.replace(/\r/g, '');
      if (isSkippableLine(lineStr)) return;

      const cleanLine = lineStr.trim();
      const indent = lineStr.match(/^(\s*)/)[1].length;
      if (currentEntity && indent <= currentEntity.indent) currentEntity = null;

      const kind = declarationKind(cleanLine);
      if (kind || currentEntity) {
        entityBlockLines.add(index);
        const { label, rawAttr } = splitDeclaration(cleanLine) || { label: '', rawAttr: '' };
        const attributes = parseAttributes(rawAttr, declaredPersonas);

        if (kind === 'entity') {
          const entity = createEntity(label, attributes, index + 1);
          entities.push(entity);
          currentEntity = { entity, indent };
          addGlossaryDeclaration(glossary, { category: 'Entity', name: entity.name, attributes, line: index + 1 });
        } else if (!currentEntity) {
          declarationDiagnostics.push(makeDiagnostic(index, lineOffsets,
            `"${kind}:" must be indented under an "entity:" declaration.`));
        } else if (kind === 'state') {
          const state = createState(label, attributes, index + 1);
          currentEntity.entity.states.push(state);
          glossary.extraCanonicalNames.push(state.name);
          attributes.deprecated.forEach(oldName => glossary.deprecations.push({
            category: 'State', name: oldName, replacement: state.name, description: '', line: index + 1
          }));
        } else if (kind === 'transition') {
          currentEntity.entity.transitions.push(createTransition(label, attributes, index + 1));
        } else {
          declarationDiagnostics.push(makeDiagnostic(index, lineOffsets,
            'Only "state:" and "transition:" lines belong inside an "entity:" declaration.'));
        }
        return;
      }

      if (cleanLine.toLowerCase().startsWith('title:')) {
        title = cleanLine.substring(6).trim();
        return;
      }

      if (cleanLine.toLowerCase().startsWith('persona:')) {
        const personaRest = cleanLine.substring(8).trim();
        let personaLabel = personaRest;
        let personaRawAttr = '';
        const personaAttrMatch = personaRest.match(/\{([^}]+)\}$/);
        if (personaAttrMatch) {
          personaRawAttr = personaAttrMatch[1].trim();
          personaLabel = personaRest.substring(0, personaRest.lastIndexOf('{')).trim();
        }

        if (personaLabel) {
          const personaAttributes = parseAttributes(personaRawAttr, declaredPersonas);
          const name = registerPersonaValue(personaLabel, declaredPersonas, personaAttributes.description || personaAttributes.comment);
          explicitPersonaKeys.add(normalizePersonaValue(personaLabel));
          addGlossaryDeclaration(glossary, { category: 'Persona', name, attributes: personaAttributes, line: index + 1 });
        }
        return;
      }

      if (isTermLine(cleanLine)) {
        const { label, rawAttr } = splitDeclaration(cleanLine);
        addGlossaryDeclaration(glossary, {
          category: 'Term',
          name: cleanAttributeValue(label),
          attributes: parseAttributes(rawAttr, declaredPersonas),
          line: index + 1
        });
        return;
      }

      const declaration = splitDeclaration(cleanLine);
      if (!declaration) return;
      const { type, label, rawAttr } = declaration;

      const attributes = parseAttributes(rawAttr, declaredPersonas);
      const customId = attributes.customIdSet ? attributes.id : '';

      // Do not overwrite an explicit "element:" declaration with inline leaf definitions.
      if (customId && label !== '') {
        const existing = declaredElements[customId];
        if (!existing || (existing.type !== 'element' && type === 'element')) {
          declaredElements[customId] = {
            type,
            label,
            status: attributes.status,
            flags: attributes.flags,
            personas: attributes.personas,
            description: attributes.description || attributes.comment,
            comment: attributes.comment,
            href: attributes.href,
            condition: attributes.condition,
            action: attributes.action,
            hasStatusSet: attributes.hasStatusSet,
            hasFlagsSet: attributes.hasFlagsSet,
            sets: attributes.sets,
            hasSetsSet: attributes.hasSetsSet,
            glossaryAttributes: attributes,
            line: index + 1
          };
        }
      }
    });

    Object.values(declaredElements)
      .filter(item => item.type === 'element' && item.label)
      .forEach(item => addGlossaryDeclaration(glossary, {
        category: 'Element', name: item.label, attributes: item.glossaryAttributes, line: item.line
      }));

    // SECOND PASS: visual nodes, resolving references to declared elements.
    lines.forEach((rawLine, index) => {
      const lineStr = rawLine.replace(/\r/g, '');
      if (isSkippableLine(lineStr) || entityBlockLines.has(index)) return;

      const cleanLine = lineStr.trim();
      if (cleanLine.toLowerCase().startsWith('title:') || cleanLine.toLowerCase().startsWith('persona:') || isTermLine(cleanLine)) {
        return;
      }

      const indentMatch = lineStr.match(/^(\s*)/);
      const indentLength = indentMatch ? indentMatch[1].length : 0;

      const declaration = splitDeclaration(cleanLine);
      if (!declaration) {
        error = {
          line: index + 1,
          message: `Line ${index + 1}: Format must look like 'type: Label' or 'type: {id: ID}'`
        };
        return;
      }
      const { type, label, rawAttr } = declaration;

      const attributes = parseAttributes(rawAttr, declaredPersonas, {
        ...createAttributeState(),
        id: `node-${index}`
      });

      let resolvedType = type;
      let resolvedLabel = label;
      let resolvedStatus = attributes.status;
      let resolvedFlags = attributes.flags;
      let resolvedPersonas = attributes.personas;
      let resolvedComment = attributes.comment;
      let resolvedHref = attributes.href;
      let resolvedCondition = attributes.condition;
      let resolvedAction = attributes.action;
      let resolvedSets = attributes.sets;

      if (attributes.customIdSet && declaredElements[attributes.id]) {
        const stored = declaredElements[attributes.id];

        // Use the stored type if the local one is blank (never take on the 'element' type).
        if (type === '' && stored.type !== 'element') resolvedType = stored.type;
        if (label === '') resolvedLabel = stored.label;
        if (!attributes.hasStatusSet && stored.hasStatusSet) resolvedStatus = stored.status;
        if (!attributes.hasFlagsSet && stored.hasFlagsSet) resolvedFlags = stored.flags;
        if (attributes.personas.length === 0 && stored.personas && stored.personas.length > 0) {
          resolvedPersonas = stored.personas;
        }
        if (!attributes.comment && stored.comment) resolvedComment = stored.comment;
        if (!attributes.href && stored.href) resolvedHref = stored.href;
        if (!attributes.condition && stored.condition) resolvedCondition = stored.condition;
        if (!attributes.action && stored.action) resolvedAction = stored.action;
        if (!attributes.hasSetsSet && stored.hasSetsSet) resolvedSets = stored.sets;
      } else if (label === '' && attributes.customIdSet) {
        resolvedLabel = `[${attributes.id}]`;
      }

      nodes.push({
        index,
        indent: indentLength,
        type: resolvedType,
        label: resolvedLabel,
        id: attributes.id,
        hasCustomId: attributes.customIdSet,
        status: resolvedStatus,
        flags: resolvedFlags,
        personas: resolvedPersonas,
        comment: resolvedComment,
        href: resolvedHref,
        condition: resolvedCondition,
        action: resolvedAction,
        sets: resolvedSets,
        lineStart: lineOffsets[index].start,
        lineEnd: lineOffsets[index].end,
        hidden: true, // Collapsed branches must not leak undefined rendering parameters
        children: [],
        parent: null
      });
    });

    validateGlossary(glossary, lineOffsets);
    const entityDiagnostics = validateEntities(entities, lineOffsets);
    glossary.entries.forEach(entry => {
      if (entry.category !== 'Entity') return;
      const entity = entities.find(candidate => foldText(candidate.name) === foldText(entry.name));
      entry.states = entity ? entity.states.map(({ name, code, initial, terminal, deprecated }) => ({ name, code, initial, terminal, deprecated })) : [];
    });
    const diagnostics = [
      ...declarationDiagnostics,
      ...glossary.diagnostics,
      ...entityDiagnostics,
      ...findDeprecatedUsages(nodes, glossary, lineOffsets)
    ];
    const sortDiagnostics = () => diagnostics.sort((left, right) => left.line - right.line);
    sortDiagnostics();

    const result = {
      title,
      personas: declaredPersonas,
      elements: declaredElements,
      glossary: { entries: glossary.entries, deprecations: glossary.deprecations },
      glossaryEntries: buildGlossaryEntries(glossary, declaredPersonas, explicitPersonaKeys),
      entities,
      diagnostics,
      nodes,
      rootNodes: [],
      error
    };

    if (error) return result;

    // Build the hierarchy from indentation.
    const stack = [];
    nodes.forEach(node => {
      while (stack.length > 0 && stack[stack.length - 1].indent >= node.indent) {
        stack.pop();
      }

      if (stack.length === 0) {
        node.indexInParent = result.rootNodes.length;
        result.rootNodes.push(node);
      } else {
        const parent = stack[stack.length - 1];
        node.indexInParent = parent.children.length;
        parent.children.push(node);
        node.parent = parent;
      }
      stack.push(node);
    });

    result.rootNodes.forEach((rootNode, idx) => {
      rootNode.indexInParent = idx;
      assignPaths(rootNode, '');
    });

    // State changes need the tree (previous state comes from ancestors).
    diagnostics.push(...applyStateChanges(nodes, entities, lineOffsets));
    sortDiagnostics();

    return result;
  }

  return {
    parseDocument,
    parseAttributes,
    splitAttributeParts,
    cleanAttributeValue,
    normalizePersonaValue,
    normalizeTagValue,
    foldText,
    slugify
  };
});
