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
      except: [], // wildcard transition (* -> state): states it does not start from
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
      } else if (key === 'except') {
        attributes.except = parseFlagValues(val);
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

    // A retired state whose name is still active elsewhere (another entity's state, a term):
    // the state is deprecated, the word is not, so it is not flagged in text.
    for (let i = glossary.deprecations.length - 1; i >= 0; i--) {
      const dep = glossary.deprecations[i];
      if (dep.ownState && !dep.source && canonical.has(foldText(dep.name).trim())) glossary.deprecations.splice(i, 1);
    }

    const seenDeprecated = new Set();
    glossary.deprecations.forEach(dep => {
      const key = foldText(dep.name).trim();
      if (dep.source) {
        seenDeprecated.add(key);
        return;
      }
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
        code: '', aliases: [], replaces: [], line: dep.line, deprecated: true, replacement: dep.replacement,
        source: dep.source || ''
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
      entity.states.find(state => (state.replaces || []).some(oldName => slugify(oldName) === key)) ||
      null;
  }

  // A warning when ref reaches a state only through one of its old names (deprecated: [..]).
  function oldStateNameWarning(entity, ref) {
    const state = findState(entity, ref);
    const key = slugify(ref);
    if (!state || state.id === cleanAttributeValue(ref) || state.id === key || slugify(state.name) === key) return '';
    const oldName = state.replaces.find(name => slugify(name) === key);
    return `"${oldName}" is an old name for state "${state.name}" of "${entity.name}". Use ${entity.id}.${state.id}.`;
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
    return { entity, state, oldNameWarning: oldStateNameWarning(entity, raw.slice(dot + 1)) };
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
      transitions: [],
      wildcards: [] // "* -> state" declarations, expanded into transitions by validateEntities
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
      replaces: attributes.deprecated || [], // old names (deprecated: [..]): still resolved, with a warning
      replacedByRef: attributes.isDeprecated ? attributes.replacedBy || '' : '',
      replacedBy: '', // id of the state that replaces this deprecated one, set by validateEntities
      line
    };
  }

  function createTransition(label, attributes, line) {
    const parts = cleanAttributeValue(label).split(/\s*(?:->|→)\s*/);
    return {
      // "* -> state": from every state that is not terminal, not the target and not in except:.
      wildcard: parts.length === 2 && parts[0] === '*',
      exceptRefs: attributes.except || [],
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
      if (entity.source) {
        seenEntityIds.add(entity.id);
        return;
      }
      if (seenEntityIds.has(entity.id)) warn(entity.line, `Entity id "${entity.id}" is declared more than once.`);
      seenEntityIds.add(entity.id);
      if (entity.states.length === 0) warn(entity.line, `Entity "${entity.name}" has no states.`);

      const seenStateIds = new Set();
      entity.states.forEach(state => {
        if (seenStateIds.has(state.id)) warn(state.line, `State id "${state.id}" is declared more than once in "${entity.name}".`);
        seenStateIds.add(state.id);
      });
      entity.states.forEach(state => {
        if (!state.replacedByRef) return;
        const target = findState(entity, state.replacedByRef);
        if (!target || target === state) {
          warn(state.line, `replacedBy: entity "${entity.name}" has no other state "${state.replacedByRef}".`);
          return;
        }
        if (target.deprecated) warn(state.line, `"${state.name}" is replaced by "${target.name}", which is also deprecated.`);
        state.replacedBy = target.id;
        if (state.deprecation) state.deprecation.replacement = target.name;
      });
      const initials = entity.states.filter(state => state.initial);
      if (initials.length > 1) {
        warn(initials[1].line, `Entity "${entity.name}" has more than one initial state.`);
      }

      const seenTransitions = new Set();
      const wildcardDeclarations = entity.transitions.filter(transition => transition.wildcard && !transition.malformed);
      entity.transitions = entity.transitions.filter(transition => !wildcardDeclarations.includes(transition));
      entity.transitions.forEach(transition => {
        if (transition.exceptRefs.length > 0) warn(transition.line, 'except: only applies to transitions from any state (* -> state).');
        if (transition.malformed) {
          warn(transition.line, `Transition "${transition.label}" must look like from_state -> to_state.`);
          return;
        }
        const from = findState(entity, transition.fromRef);
        const to = findState(entity, transition.toRef);
        if (!from) warn(transition.line, `Entity "${entity.name}" has no state "${transition.fromRef}".`);
        if (!to) warn(transition.line, `Entity "${entity.name}" has no state "${transition.toRef}".`);
        if (!from || !to) return;
        [transition.fromRef, transition.toRef].forEach(ref => {
          const message = oldStateNameWarning(entity, ref);
          if (message) warn(transition.line, message);
        });
        transition.from = from.id;
        transition.to = to.id;
        const key = `${from.id}->${to.id}`;
        if (seenTransitions.has(key)) warn(transition.line, `Transition "${from.name}" → "${to.name}" is declared more than once.`);
        seenTransitions.add(key);
        if (from.terminal) warn(transition.line, `"${from.name}" is a terminal state but has an outgoing transition.`);
      });

      // Expand each "* -> state" into one transition per source state. A transition declared
      // explicitly for the same pair wins (it carries its own event and personas).
      entity.wildcards = [];
      const seenWildcardTargets = new Set();
      wildcardDeclarations.forEach(declaration => {
        const to = findState(entity, declaration.toRef);
        if (!to) {
          warn(declaration.line, `Entity "${entity.name}" has no state "${declaration.toRef}".`);
          return;
        }
        [declaration.toRef, ...declaration.exceptRefs].forEach(ref => {
          const message = oldStateNameWarning(entity, ref);
          if (message) warn(declaration.line, message);
        });
        if (seenWildcardTargets.has(to.id)) warn(declaration.line, `Transition from any state to "${to.name}" is declared more than once.`);
        seenWildcardTargets.add(to.id);
        const except = new Set();
        declaration.exceptRefs.forEach(ref => {
          const state = findState(entity, ref);
          if (state) except.add(state.id);
          else warn(declaration.line, `except: entity "${entity.name}" has no state "${ref}".`);
        });
        const from = entity.states
          .filter(state => !state.terminal && state.id !== to.id && !except.has(state.id))
          .filter(state => !seenTransitions.has(`${state.id}->${to.id}`))
          .map(state => state.id);
        if (from.length === 0) warn(declaration.line, `Transition from any state to "${to.name}" has no state to start from.`);
        const wildcard = {
          to: to.id,
          from,
          except: [...except],
          on: declaration.on,
          personas: declaration.personas,
          code: declaration.code,
          createsRefs: declaration.createsRefs,
          creates: [],
          line: declaration.line,
          label: declaration.label
        };
        entity.wildcards.push(wildcard);
        from.forEach(fromId => {
          seenTransitions.add(`${fromId}->${to.id}`);
          entity.transitions.push({
            ...declaration,
            fromRef: fromId,
            toRef: to.id,
            from: fromId,
            to: to.id,
            creates: wildcard.creates, // shared: resolved once below
            wildcardTo: to.id
          });
        });
      });
    });

    // creates: needs every entity declared first.
    entities.filter(entity => !entity.source).forEach(entity => [
      ...entity.transitions.filter(transition => !transition.wildcardTo),
      ...(entity.wildcards || [])
    ].forEach(transition => {
      transition.createsRefs.forEach(ref => {
        const resolved = resolveStateRef(entities, ref);
        if (resolved.error) warn(transition.line, `creates: ${resolved.error}`);
        else if (resolved.oldNameWarning) warn(transition.line, `creates: ${resolved.oldNameWarning}`);
        if (!resolved.error) transition.creates.push({ entity: resolved.entity.id, state: resolved.state.id });
      });
    }));

    // A state is reachable if it is initial, a transition target, or created by another entity.
    entities.filter(entity => !entity.source).forEach(entity => entity.states.forEach(state => {
      if (state.initial || state.deprecated) return; // a retired state may only exist in old records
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
        if (resolved.oldNameWarning) warn(node, `sets: ${resolved.oldNameWarning}`);
        if (node.stateAssignments.has(entity.id)) {
          warn(node, `sets: "${entity.name}" is set more than once on the same node.`);
          return;
        }
        if (state.deprecated) {
          const replacement = findState(entity, state.replacedBy);
          warn(node, `State "${state.name}" of "${entity.name}" is deprecated.` +
            (replacement ? ` Use ${entity.id}.${replacement.id} instead.` : ''));
        }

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

  // --- use: imports -----------------------------------------------------------

  function isUseLine(cleanLine) {
    return /^use\s*:/i.test(cleanLine);
  }

  function emptyExports() {
    return {
      personas: new Map(),
      explicitPersonaKeys: new Set(),
      elements: {},
      entries: [],
      deprecations: [],
      extraCanonicalNames: [],
      entities: []
    };
  }

  function cloneEntity(entity, source) {
    return {
      ...entity,
      aliases: [...entity.aliases],
      states: entity.states.map(state => ({ ...state })),
      transitions: entity.transitions.map(transition => ({
        ...transition,
        personas: [...transition.personas],
        creates: transition.creates.map(target => ({ ...target }))
      })),
      wildcards: (entity.wildcards || []).map(wildcard => ({
        ...wildcard,
        from: [...wildcard.from],
        except: [...wildcard.except],
        personas: [...wildcard.personas],
        creates: wildcard.creates.map(target => ({ ...target }))
      })),
      source: entity.source || source
    };
  }

  // Adds one parsed document's declarations to the accumulated imports. Items keep
  // the file they were first declared in as their source.
  function mergeExports(target, exported, source) {
    exported.personas.forEach((persona, key) => {
      if (!target.personas.has(key)) target.personas.set(key, { ...persona });
    });
    exported.explicitPersonaKeys.forEach(key => target.explicitPersonaKeys.add(key));
    Object.entries(exported.elements).forEach(([id, element]) => {
      if (!target.elements[id]) target.elements[id] = { ...element, source: element.source || source };
    });
    exported.entries.forEach(entry => target.entries.push({
      ...entry,
      aliases: [...entry.aliases],
      replaces: [...entry.replaces],
      source: entry.source || source
    }));
    exported.deprecations.forEach(dep => target.deprecations.push({ ...dep, source: dep.source || source }));
    target.extraCanonicalNames.push(...exported.extraCanonicalNames);
    exported.entities.forEach(entity => target.entities.push(cloneEntity(entity, source)));
  }

  // Resolves use: lines through options.resolveUse(ref, fromPath) -> { path, text } | null
  // and parses each used document for its declarations (recursively, without cycles).
  function collectImports(lines, lineOffsets, options) {
    const imports = emptyExports();
    const diagnostics = [];
    const sources = [];
    const visiting = options.visiting || new Set(options.path ? [options.path] : []);

    lines.forEach((rawLine, index) => {
      const cleanLine = rawLine.replace(/\r/g, '').trim();
      if (!isUseLine(cleanLine)) return;

      const ref = cleanAttributeValue(cleanLine.slice(cleanLine.indexOf(':') + 1));
      const warn = message => diagnostics.push(makeDiagnostic(index, lineOffsets, message));
      if (!ref) {
        warn('"use:" needs a file name, e.g. use: glossary.txt');
        return;
      }

      const resolved = options.resolveUse ? options.resolveUse(ref, options.path || '') : null;
      if (!resolved) {
        warn(`Cannot find "${ref}" in the workspace. Open its folder or load it as a document.`);
        return;
      }
      if (visiting.has(resolved.path)) {
        warn(`"${ref}" is already being imported (circular use:).`);
        return;
      }

      const used = parseDocument(resolved.text, {
        path: resolved.path,
        resolveUse: options.resolveUse,
        visiting: new Set([...visiting, resolved.path])
      });
      mergeExports(imports, used.exports, resolved.path);
      sources.push(resolved.path, ...used.sources.filter(path => !sources.includes(path)));

      const ownProblems = used.diagnostics.length + (used.error ? 1 : 0);
      if (ownProblems > 0) {
        warn(`"${resolved.path}" has ${ownProblems} problem${ownProblems === 1 ? '' : 's'} of its own. Open it to see them.`);
      }
    });

    return { imports, diagnostics, sources: [...new Set(sources)] };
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
   *   sources          workspace paths imported through use: (recursively)
   *   exports          declarations other documents get when they use: this one
   *
   * Options:
   *   path             this document's workspace path (for relative use: paths)
   *   resolveUse       (ref, fromPath) => { path, text } | null
   *                    warnings, e.g. deprecated terms used in nodes
   *   nodes            flat list of nodes in source order
   *   rootNodes        top-level nodes; each node has children/parent/pathId
   *   error            null, or { line, message } for the last malformed line.
   *                    When set, nodes/rootNodes hold what was parsed but no tree is built.
   */
  function parseDocument(text, options = {}) {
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

    // Declarations from use: files come first; local ones are added on top.
    const { imports, diagnostics: importDiagnostics, sources } = collectImports(lines, lineOffsets, options);
    const declaredPersonas = imports.personas;
    const declaredElements = imports.elements;
    const glossary = createGlossary();
    glossary.entries.push(...imports.entries);
    glossary.deprecations.push(...imports.deprecations);
    glossary.extraCanonicalNames.push(...imports.extraCanonicalNames);
    const explicitPersonaKeys = imports.explicitPersonaKeys;
    const entities = imports.entities;
    const entityBlockLines = new Set(); // line indices that belong to entity declarations
    const declarationDiagnostics = [...importDiagnostics];
    let currentEntity = null; // { entity, indent } while inside an entity: block

    // FIRST PASS: metadata (title:, persona:, term:) and the directory of declared elements.
    lines.forEach((rawLine, index) => {
      const lineStr = rawLine.replace(/\r/g, '');
      if (isSkippableLine(lineStr)) return;

      const cleanLine = lineStr.trim();
      if (isUseLine(cleanLine)) return;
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
          if (state.deprecated) {
            // The state's own name is now a deprecated term; validateEntities fills in the replacement.
            const deprecation = { category: 'State', name: state.name, replacement: '', description: '', line: index + 1 };
            Object.defineProperty(state, 'deprecation', { value: deprecation, enumerable: false });
            Object.defineProperty(deprecation, 'ownState', { value: true, enumerable: false });
            glossary.deprecations.push(deprecation);
          } else {
            glossary.extraCanonicalNames.push(state.name);
          }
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
      .filter(item => item.type === 'element' && item.label && !item.source)
      .forEach(item => addGlossaryDeclaration(glossary, {
        category: 'Element', name: item.label, attributes: item.glossaryAttributes, line: item.line
      }));

    // SECOND PASS: visual nodes, resolving references to declared elements.
    lines.forEach((rawLine, index) => {
      const lineStr = rawLine.replace(/\r/g, '');
      if (isSkippableLine(lineStr) || entityBlockLines.has(index)) return;

      const cleanLine = lineStr.trim();
      if (cleanLine.toLowerCase().startsWith('title:') || cleanLine.toLowerCase().startsWith('persona:') || isTermLine(cleanLine) || isUseLine(cleanLine)) {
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

    const entityDiagnostics = validateEntities(entities, lineOffsets); // first: resolves replacedBy of states
    validateGlossary(glossary, lineOffsets);
    glossary.entries.forEach(entry => {
      if (entry.category !== 'Entity') return;
      const entity = entities.find(candidate => foldText(candidate.name) === foldText(entry.name));
      entry.states = entity ? entity.states.map(({ id, name, code, initial, terminal, deprecated, replacedBy }) => ({ id, name, code, initial, terminal, deprecated, replacedBy })) : [];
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
      sources, // workspace paths pulled in through use: (recursively)
      exports: {
        personas: declaredPersonas,
        explicitPersonaKeys,
        elements: declaredElements,
        entries: glossary.entries,
        deprecations: glossary.deprecations,
        extraCanonicalNames: glossary.extraCanonicalNames,
        entities
      },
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
