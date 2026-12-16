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

  function buildGlossaryEntries(declaredElements, declaredPersonas) {
    const glossaryEntries = [];

    Object.values(declaredElements)
      .filter(item => item && item.type === 'element' && item.label)
      .forEach(item => {
        glossaryEntries.push({
          category: 'Element',
          name: item.label,
          description: item.description || item.comment || ''
        });
      });

    Array.from(declaredPersonas.values()).forEach(persona => {
      glossaryEntries.push({
        category: 'Persona',
        name: persona.name,
        description: persona.description || ''
      });
    });

    return glossaryEntries.sort((left, right) => left.name.localeCompare(right.name));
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
   *   glossaryEntries  [{ category, name, description }] sorted by name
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

    // FIRST PASS: metadata (title:, persona:) and the directory of declared elements.
    lines.forEach((rawLine) => {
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
          registerPersonaValue(personaLabel, declaredPersonas, personaAttributes.description || personaAttributes.comment);
        }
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
            hasFlagsSet: attributes.hasFlagsSet
          };
        }
      }
    });

    // SECOND PASS: visual nodes, resolving references to declared elements.
    lines.forEach((rawLine, index) => {
      const lineStr = rawLine.replace(/\r/g, '');
      if (isSkippableLine(lineStr)) return;

      const cleanLine = lineStr.trim();
      if (cleanLine.toLowerCase().startsWith('title:') || cleanLine.toLowerCase().startsWith('persona:')) {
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

    const result = {
      title,
      personas: declaredPersonas,
      elements: declaredElements,
      glossaryEntries: buildGlossaryEntries(declaredElements, declaredPersonas),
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
    buildGlossaryEntries
  };
});
