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
    return { entries: [], deprecations: [], diagnostics: [] };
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
    glossary.entries.forEach(entry => {
      [entry.name, ...entry.aliases].forEach(name => {
        const matcher = buildPhraseMatcher(name);
        if (matcher) protectedMatchers.push(matcher);
      });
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

    // FIRST PASS: metadata (title:, persona:, term:) and the directory of declared elements.
    lines.forEach((rawLine, index) => {
      const lineStr = rawLine.replace(/\r/g, '');
      if (isSkippableLine(lineStr)) return;

      const cleanLine = lineStr.trim();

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
      if (isSkippableLine(lineStr)) return;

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
        lineStart: lineOffsets[index].start,
        lineEnd: lineOffsets[index].end,
        hidden: true, // Collapsed branches must not leak undefined rendering parameters
        children: [],
        parent: null
      });
    });

    validateGlossary(glossary, lineOffsets);
    const diagnostics = [
      ...glossary.diagnostics,
      ...findDeprecatedUsages(nodes, glossary, lineOffsets)
    ].sort((left, right) => left.line - right.line);

    const result = {
      title,
      personas: declaredPersonas,
      elements: declaredElements,
      glossary: { entries: glossary.entries, deprecations: glossary.deprecations },
      glossaryEntries: buildGlossaryEntries(glossary, declaredPersonas, explicitPersonaKeys),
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

    return result;
  }

  return {
    parseDocument,
    parseAttributes,
    splitAttributeParts,
    cleanAttributeValue,
    normalizePersonaValue,
    normalizeTagValue,
    foldText
  };
});
