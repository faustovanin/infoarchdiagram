    // --- Predefined Templates ---
    const templates = {
      ecom: `title: Checkout funnel Flow
# Declare personas for roles-based view filtering
persona: Customer
persona: Admin

# Reusable Components Master Library
element: Promo Code {id: discount_code, status: warning, flags: [reusable], comment: "Applies coupon discounts"}
element: Apply Discount {id: apply_code}
element: Proceed to Pay {id: pay_btn_primary, flags: [primary], href: payment_details_group}

page: Checkout Funnel {status: success, id: start_checkout_page}
  group: Step 1: Shopping Cart
    input: {id: discount_code}
    button: {id: apply_code}
    button: {id: pay_btn_primary}
  group: Step 2: Payment Details {id: payment_details_group}
    input: Credit Card Number {id: card_num, personas: [Customer, Admin], comment: "Accepts Visa, Mastercard, Amex"}
    calendar: Expiry Date {id: card_expiry, personas: [Customer]}
    input: {id: discount_code, flags: [optional], comment: "Double-check before applying coupon"}
    button: {id: apply_code}
    button: Submit Payment {id: pay_btn_submit, status: success, flags: [secure, primary], href: receipt_page}
  group: Step 3: Success Confirmation
    page: Receipt Screen {id: receipt_page}
      button: Print Invoice {id: print_invoice, status: info}
      button: Print Discount Coupon {id: print_discount, status: draft, href: start_checkout_page}
      button: Refund Transaction {id: refund_btn, status: danger, personas: [Admin], comment: "System Admins only"}`,

      saas: `title: SaaS Dashboard Map
persona: Moderator
persona: Member

# Sidebar navigation reference template
element: Dashboard Home {id: link_dash}
element: Settings Screen {id: link_settings}
element: Workspace Title {id: ws_name, flags: [required]}

page: User Admin Portal
  group: Nav Sidebar
    button: {id: link_dash}
    button: {id: link_settings, href: settings_panel_group}
    button: Quick Search {id: global_search, status: info, comment: "Global cross-index finder"}
  group: Dashboard View
    group: Main Control Panel
      button: Open Search Panel {id: global_search, flags: [popup]}
      input: {id: ws_name}
    group: Settings Panel {status: warning, id: settings_panel_group}
      input: {id: ws_name, flags: [disabled], comment: "Modifiable inside root billing portal only"}
      button: Save Configuration {id: save_all_configs, status: success, personas: [Moderator]}
      button: Return Home {id: link_dash}`,

      simple: `title: Standard Registration
persona: Applicant
persona: Reviewer

element: Master Input {id: user_input, flags: [required], comment: "Master profile input template"}

page: Home Screen
  group: Form Section
    input: {id: user_input, personas: [Applicant]}
    input: User Profile Name {id: user_input, comment: "Must match passport spelling"}
    button: Submit {status: success, personas: [Applicant]}
    button: Accept Profile {status: success, personas: [Reviewer]}
    button: Reject Profile {status: error, personas: [Reviewer]}`,

      conditional: `title: Conditional Access Journey
persona: Member
persona: Admin

page: Sign In
  input: Email Address
  button: Submit Credentials {action: "start authentication"}
  decision: Credentials valid?
    page: Workspace Home {condition: "yes"}
      selector: Available modules
        page: Reports {condition: "analytics enabled"}
        page: Billing {condition: "billing access"}
    branch: Recovery route {condition: "no"}
      page: Reset Password {condition: "known email"}
      continue: Contact Support {condition: "account locked"}
  concurrent: Notify & redirect
    file: Audit Log {action: "write security event"}
    reference: MFA Flow {id: mfa_reference, href: mfa_flow, action: "challenge required"}

flow: MFA Flow {id: mfa_flow}
  entry: One-time code
  decision: Code accepted?
    exit: Resume sign in {condition: "verified"}
    page: Retry MFA {condition: "failed"}`,
      selectorcluster: `title: Selector & Cluster (VisVocab)

page: Account plan
  branch: Choose tier
    page: Free tier {condition: "free"}
    cluster: Premium bundle {condition: "premium"}
      page: Advanced Dashboard
      page: Priority Support
      page: Custom Reports

page: Search
  selector: Search results
    page: Products {condition: "matches query"}
    page: Articles {condition: "matches query"}
    page: People {condition: "matches query"}`,

      lifecycle: `title: Order Lifecycle
persona: Customer
persona: Support {deprecated: [Helpdesk]}

term: Cart {code: cart, aliases: [Basket]}

# Entities: states, and the transitions allowed between them
entity: Order {code: Order, description: "A customer's confirmed purchase"}
  state: Draft {code: DRAFT, initial: true}
  state: Awaiting payment {code: AWAITING_PAYMENT}
  state: Paid {code: PAID}
  state: Cancelled {code: CANCELLED, terminal: true}
  state: Shipped {code: SHIPPED, terminal: true}
  transition: draft -> awaiting_payment {on: "checkout submitted", personas: [Customer]}
  transition: awaiting_payment -> paid {on: "payment captured", creates: shipment.preparing}
  transition: awaiting_payment -> cancelled {on: "payment declined"}
  transition: paid -> shipped {on: "carrier pickup"}

entity: Shipment {code: Shipment}
  state: Preparing {code: PREPARING}
  state: In transit {code: IN_TRANSIT}
  state: Delivered {code: DELIVERED, terminal: true}
  transition: preparing -> in_transit {on: "carrier pickup"}
  transition: in_transit -> delivered {on: "proof of delivery"}

# Flow steps change entity states with sets:
page: Cart {sets: order.draft}
  button: Checkout {personas: [Customer]}
    page: Payment {sets: order.awaiting_payment}
      decision: Payment approved?
        page: Confirmation {condition: "yes", sets: order.paid}
          page: Shipment tracking {sets: shipment.in_transit}
        page: Payment declined {condition: "no", sets: order.cancelled}
  button: Contact helpdesk {comment: "Deprecated term: shows a warning"}`
    };

    // --- State Variables ---
    let zoomLevel = 1.0;
    let panX = 40;
    let panY = 50;
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let orientation = 'horizontal'; // 'horizontal' or 'vertical'
    let showConnections = true;
    let activeNodes = [];
    let hoveredNodeId = null; // Stores shared ID of hovered element to glow connection paths
    let selectedNodePathId = null; // Store path identifier of selected card
    const collapsedPaths = new Set(); // Store hierarchy path identifiers of collapsed nodes
    const collapsedTextLines = new Set(); // Store folded source line indices in the editor
    let selectedPersona = 'all'; // Current persona filter: 'all' or specific persona name
    let selectedTag = 'all'; // Current tag selector: 'all' or a specific node flag
    let currentErrorMessage = null; // Active parse error message (null when valid)
    let currentErrorLineIndex = null; // 0-based source line the active error points at
    let showInspector = false; // Collapsible Right sidebar Inspector toggle state
    let activeTopMenu = null; // Active top-bar persona/tag/glossary panel
    let hasPersonaMenu = false;
    let hasTagMenu = false;
    let hasGlossaryMenu = false;
    let hasProblemsMenu = false;
    let hasEntityMenu = false;
    let selectedEntityFilter = 'all'; // 'all', 'entityId' or 'entityId.stateId'
    let currentEntities = []; // entities visible to the active document (local + use:)
    let entityHighlight = null; // { matches: Set<node.index>, context: Set<node.index> } while filtering
    let stateMachineEntityId = null;
    let selectedStateMachineTransition = null;
    let currentDiagnostics = []; // Parser warnings for the current document
    let diagnosticsByNodeIndex = new Map(); // source line index -> warnings, for node markers
    let warningsByLineIndex = new Map(); // source line index -> warning messages, for the gutter
    let serviceWorkerReadyPromise = null;
    let draftSaveTimer = null;
    let isRestoringDraft = false;
    let fullSyntaxText = '';
    let visibleEditorLineIndices = [];
    let editorMetricsProbe = null;

    // Setup color cache for shared instances
    const idColorCache = {};

    const DRAFT_SAVE_DELAY_MS = 300;
    const LOCAL_DRAFT_STORAGE_KEY = `infoarchdiagram-draft:${window.location.pathname}`; // legacy single draft
    const LOCAL_WORKSPACE_STORAGE_KEY = `infoarchdiagram-workspace:${window.location.pathname}`;
    const FOLDER_STORAGE_KEY = 'folder';
    const FOLDER_POLL_INTERVAL_MS = 3000;
    const WS = window.IAWorkspace;

    // Documents being edited. 'browser' mode keeps them in browser storage; 'folder' mode
    // reads and writes files in a folder picked with the File System Access API.
    // doc: { path, text, savedText, handle, lastModified, conflict, diskText, diskLastModified }
    const workspace = {
      mode: 'browser',
      docs: [],
      activePath: null,
      dirHandle: null,
      folderName: '',
      pendingFolder: null, // remembered folder that needs permission again: { handle, activePath }
      listOpen: true,
      sources: new Set(), // paths the active document pulls in through use:
      refreshing: false
    };

    // --- Dom Elements ---
    const diagramSvg = document.getElementById('diagramSvg');
    const viewport = document.getElementById('viewport');
    const canvasContainer = document.getElementById('canvas-container');
    const syntaxInput = document.getElementById('syntaxInput');
    const lineNumbersContent = document.getElementById('lineNumbersContent');
    const emptyState = document.getElementById('empty-state');
    const btnOrientHorizontal = document.getElementById('btn-orient-horizontal');
    const btnOrientVertical = document.getElementById('btn-orient-vertical');
    const btnToggleConnections = document.getElementById('btn-toggle-connections');

    function shouldUseLocalDraftStorage() {
      return window.location.protocol === 'file:' || !('serviceWorker' in navigator);
    }

    function loadDraftFromLocalStorage() {
      try {
        const raw = localStorage.getItem(LOCAL_DRAFT_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.text !== 'string') return null;
        return parsed;
      } catch (error) {
        console.warn('Local draft restore failed.', error);
        return null;
      }
    }

    function isFoldableEditorLine(line) {
      const trimmed = line.trim();
      return Boolean(trimmed) && !trimmed.startsWith('#') && !trimmed.startsWith('//');
    }

    function isEditorMetadataLine(line) {
      const trimmed = line.trim().toLowerCase();
      return trimmed.startsWith('title:') || trimmed.startsWith('persona:') || /^(term|use)\s*:/.test(trimmed);
    }

    function isEditorHierarchyLine(line) {
      if (!isFoldableEditorLine(line) || isEditorMetadataLine(line)) {
        return false;
      }

      return line.trim().includes(':');
    }

    function getEditorLineIndent(line) {
      const indentMatch = line.match(/^(\s*)/);
      return indentMatch ? indentMatch[1].length : 0;
    }

    function getEditorFoldRegions(lines) {
      const foldRegions = new Map();
      const hierarchyLines = [];

      lines.forEach((line, index) => {
        if (!isEditorHierarchyLine(line)) return;
        hierarchyLines.push({
          index,
          indent: getEditorLineIndent(line)
        });
      });

      hierarchyLines.forEach((node, hierarchyIndex) => {
        const nextNode = hierarchyLines[hierarchyIndex + 1];
        if (!nextNode || nextNode.indent <= node.indent) return;

        let endIndex = node.index;
        for (let cursor = node.index + 1; cursor < lines.length; cursor += 1) {
          const cursorLine = lines[cursor];
          if (isFoldableEditorLine(cursorLine) && getEditorLineIndent(cursorLine) <= node.indent) {
            break;
          }
          endIndex = cursor;
        }

        if (endIndex > node.index) {
          foldRegions.set(node.index, endIndex);
        }
      });

      return foldRegions;
    }

    function translateVisibleOffsetToFullOffset(offset) {
      const clampedOffset = Math.max(0, Math.min(Number(offset) || 0, syntaxInput?.value.length || 0));
      const sourceLines = fullSyntaxText.split('\n');

      if (visibleEditorLineIndices.length === 0) {
        return Math.min(clampedOffset, fullSyntaxText.length);
      }

      let remainingOffset = clampedOffset;

      for (let visibleIndex = 0; visibleIndex < visibleEditorLineIndices.length; visibleIndex += 1) {
        const sourceLineIndex = visibleEditorLineIndices[visibleIndex];
        const sourceLine = sourceLines[sourceLineIndex] ?? '';
        const visibleLineLength = sourceLine.length;
        const lineSpan = visibleLineLength + (visibleIndex < visibleEditorLineIndices.length - 1 ? 1 : 0);

        if (remainingOffset <= lineSpan) {
          const columnOffset = Math.min(remainingOffset, visibleLineLength);
          let fullOffset = 0;
          for (let sourceIndex = 0; sourceIndex < sourceLineIndex; sourceIndex += 1) {
            fullOffset += (sourceLines[sourceIndex] ?? '').length + 1;
          }
          return fullOffset + columnOffset;
        }

        remainingOffset -= lineSpan;
      }

      return fullSyntaxText.length;
    }

    function getSourcePositionFromFullOffset(offset) {
      const sourceLines = fullSyntaxText.split('\n');
      const clampedOffset = Math.max(0, Math.min(Number(offset) || 0, fullSyntaxText.length));
      let remainingOffset = clampedOffset;

      for (let lineIndex = 0; lineIndex < sourceLines.length; lineIndex += 1) {
        const sourceLine = sourceLines[lineIndex] ?? '';
        if (remainingOffset <= sourceLine.length) {
          return {
            lineIndex,
            columnOffset: remainingOffset
          };
        }

        remainingOffset -= sourceLine.length;
        if (lineIndex < sourceLines.length - 1) {
          if (remainingOffset === 0) {
            return {
              lineIndex: lineIndex + 1,
              columnOffset: 0
            };
          }
          remainingOffset -= 1;
        }
      }

      return {
        lineIndex: Math.max(sourceLines.length - 1, 0),
        columnOffset: (sourceLines[sourceLines.length - 1] || '').length
      };
    }

    function getCollapsedEditorAncestorLine(lineIndex) {
      const foldRegions = getEditorFoldRegions(fullSyntaxText.split('\n'));
      let collapsedAncestor = null;

      Array.from(collapsedTextLines).forEach((collapsedLineIndex) => {
        const endIndex = foldRegions.get(collapsedLineIndex);
        if (!endIndex) return;

        if (lineIndex > collapsedLineIndex && lineIndex <= endIndex) {
          if (collapsedAncestor === null || collapsedLineIndex > collapsedAncestor) {
            collapsedAncestor = collapsedLineIndex;
          }
        }
      });

      return collapsedAncestor;
    }

    function translateFullOffsetToVisibleOffset(offset, options = {}) {
      const { lineIndex, columnOffset } = getSourcePositionFromFullOffset(offset);
      let targetLineIndex = lineIndex;
      let targetColumnOffset = columnOffset;
      const visibleLineIndex = visibleEditorLineIndices.indexOf(lineIndex);

      if (visibleLineIndex === -1) {
        const collapsedAncestor = getCollapsedEditorAncestorLine(lineIndex);
        if (collapsedAncestor === null) {
          return null;
        }

        targetLineIndex = collapsedAncestor;
        targetColumnOffset = options.snapToCollapsedLineStart ? 0 : Math.min(columnOffset, (fullSyntaxText.split('\n')[collapsedAncestor] ?? '').length);
      }

      const resolvedVisibleLineIndex = visibleEditorLineIndices.indexOf(targetLineIndex);

      if (resolvedVisibleLineIndex === -1) {
        return null;
      }

      let visibleOffset = 0;
      const sourceLines = fullSyntaxText.split('\n');
      for (let i = 0; i < resolvedVisibleLineIndex; i += 1) {
        const sourceLineIndex = visibleEditorLineIndices[i];
        visibleOffset += (sourceLines[sourceLineIndex] ?? '').length + 1;
      }

      const visibleLineLength = (sourceLines[targetLineIndex] ?? '').length;
      return visibleOffset + Math.min(targetColumnOffset, visibleLineLength);
    }

    function syncLineNumberScroll() {
      if (!syntaxInput || !lineNumbersContent) return;
      lineNumbersContent.style.transform = `translateY(-${syntaxInput.scrollTop}px)`;
    }

    function ensureEditorMetricsProbe() {
      if (editorMetricsProbe || typeof document === 'undefined') return editorMetricsProbe;

      editorMetricsProbe = document.createElement('div');
      editorMetricsProbe.setAttribute('aria-hidden', 'true');
      editorMetricsProbe.style.position = 'absolute';
      editorMetricsProbe.style.visibility = 'hidden';
      editorMetricsProbe.style.pointerEvents = 'none';
      editorMetricsProbe.style.left = '-99999px';
      editorMetricsProbe.style.top = '0';
      editorMetricsProbe.style.whiteSpace = 'pre-wrap';
      editorMetricsProbe.style.overflowWrap = 'anywhere';
      editorMetricsProbe.style.wordBreak = 'break-word';
      editorMetricsProbe.style.boxSizing = 'content-box';
      editorMetricsProbe.style.padding = '0';
      editorMetricsProbe.style.border = '0';
      document.body.appendChild(editorMetricsProbe);

      return editorMetricsProbe;
    }

    function getEditorWrappedLayout(lines = fullSyntaxText.split('\n')) {
      if (!syntaxInput) {
        return {
          lineHeight: 18,
          rowCounts: lines.map(() => 1)
        };
      }

      const computedStyle = window.getComputedStyle(syntaxInput);
      const lineHeight = parseFloat(computedStyle.lineHeight) || 18;
      const contentWidth = Math.max(
        syntaxInput.clientWidth - parseFloat(computedStyle.paddingLeft || '0') - parseFloat(computedStyle.paddingRight || '0'),
        1
      );
      const probe = ensureEditorMetricsProbe();

      if (!probe) {
        return {
          lineHeight,
          rowCounts: lines.map(() => 1)
        };
      }

      probe.style.width = `${contentWidth}px`;
      probe.style.font = computedStyle.font;
      probe.style.fontSize = computedStyle.fontSize;
      probe.style.fontFamily = computedStyle.fontFamily;
      probe.style.fontWeight = computedStyle.fontWeight;
      probe.style.fontStyle = computedStyle.fontStyle;
      probe.style.letterSpacing = computedStyle.letterSpacing;
      probe.style.lineHeight = computedStyle.lineHeight;
      probe.style.tabSize = computedStyle.tabSize;
      probe.style.textTransform = computedStyle.textTransform;
      probe.style.textIndent = computedStyle.textIndent;

      const rowCounts = lines.map((line) => {
        probe.textContent = line.length > 0 ? line : '\u00a0';
        const measuredHeight = probe.getBoundingClientRect().height;
        return Math.max(1, Math.ceil(measuredHeight / lineHeight));
      });

      probe.textContent = '';

      return { lineHeight, rowCounts };
    }

    function getVisualRowsBeforeOffset(offset) {
      const clampedOffset = Math.max(0, Math.min(Number(offset) || 0, fullSyntaxText.length));
      const sourceLines = fullSyntaxText.split('\n');
      const { lineHeight, rowCounts } = getEditorWrappedLayout(sourceLines);
      const { lineIndex, columnOffset } = getSourcePositionFromFullOffset(clampedOffset);
      let visualRows = 0;

      for (let i = 0; i < lineIndex; i += 1) {
        visualRows += rowCounts[i] || 1;
      }

      const currentLine = sourceLines[lineIndex] ?? '';
      const currentLinePrefix = currentLine.slice(0, columnOffset);
      const { rowCounts: partialRows } = getEditorWrappedLayout([currentLinePrefix.length > 0 ? currentLinePrefix : '\u00a0']);
      visualRows += Math.max((partialRows[0] || 1) - 1, 0);

      return { visualRows, lineHeight };
    }

    function renderEditorText() {
      if (!syntaxInput || !lineNumbersContent) return;
      // Re-renders (resize, gutter updates) must not overwrite text still being typed.
      if (hasPendingEditorInput) fullSyntaxText = syntaxInput.value;

      const selectionStart = syntaxInput.selectionStart;
      const selectionEnd = syntaxInput.selectionEnd;
      const scrollTop = syntaxInput.scrollTop;
      const sourceLines = fullSyntaxText.split('\n');
      const { lineHeight, rowCounts } = getEditorWrappedLayout(sourceLines);
      const gutterRows = [];

      sourceLines.forEach((line, index) => {
        const totalRows = rowCounts[index] || 1;
        if (index === currentErrorLineIndex) {
          gutterRows.push(`
            <div style="height:${lineHeight}px" class="pr-2 flex items-center justify-end gap-1 whitespace-nowrap">
              <button type="button" onclick="openErrorPopover(event)" title="${escapeHtml(currentErrorMessage || '')}" class="material-symbols-outlined text-[14px] text-rose-500 hover:text-rose-400 cursor-pointer leading-none animate-pulse">error</button>
              <span class="w-6 text-right block text-rose-400 font-bold">${index + 1}</span>
            </div>
          `);
        } else if (warningsByLineIndex.has(index)) {
          gutterRows.push(`
            <div style="height:${lineHeight}px" class="pr-2 flex items-center justify-end gap-1 whitespace-nowrap">
              <button type="button" onclick="openTopMenu('problems')" title="${escapeHtml(warningsByLineIndex.get(index).join('\n'))}" class="material-symbols-outlined text-[14px] text-amber-400 hover:text-amber-300 cursor-pointer leading-none">warning</button>
              <span class="w-6 text-right block text-amber-300 font-bold">${index + 1}</span>
            </div>
          `);
        } else {
          gutterRows.push(`
            <div style="height:${lineHeight}px" class="pr-3 flex items-center justify-end whitespace-nowrap">
              <span class="w-8 text-right block">${index + 1}</span>
            </div>
          `);
        }

        for (let rowIndex = 1; rowIndex < totalRows; rowIndex += 1) {
          gutterRows.push(`
            <div style="height:${lineHeight}px" class="pr-3 flex items-center justify-end whitespace-nowrap">
              <span class="w-8 text-right block">&nbsp;</span>
            </div>
          `);
        }
      });

      syntaxInput.value = fullSyntaxText;
      visibleEditorLineIndices = sourceLines.map((_, index) => index);
      collapsedTextLines.clear();
      syntaxInput.readOnly = false;
      syntaxInput.selectionStart = Math.min(selectionStart, syntaxInput.value.length);
      syntaxInput.selectionEnd = Math.min(selectionEnd, syntaxInput.value.length);
      syntaxInput.scrollTop = scrollTop;
      lineNumbersContent.innerHTML = gutterRows.join('');
      syncLineNumberScroll();
    }

    function toggleTextFold() {
      return;
    }

    function setFullSyntaxText(text) {
      // A programmatic change (switching documents, templates, reloads) wins over pending typing.
      clearTimeout(typingTimer);
      hasPendingEditorInput = false;
      fullSyntaxText = String(text ?? '');
      collapsedTextLines.clear();
      renderEditorText();
    }

    function expandAllTextFolds() {
      return;
    }

    function sendServiceWorkerMessage(type, payload = {}) {
      if (!('serviceWorker' in navigator)) {
        return Promise.resolve(null);
      }

      return ensureServiceWorkerReady().then((worker) => {
        if (!worker) return null;

        return new Promise((resolve, reject) => {
          const channel = new MessageChannel();
          const timeoutId = window.setTimeout(() => reject(new Error(`Service worker message timed out: ${type}`)), 4000);

          channel.port1.onmessage = (event) => {
            window.clearTimeout(timeoutId);
            const data = event.data || {};
            if (data.ok === false) {
              reject(new Error(data.error || `Service worker request failed: ${type}`));
              return;
            }
            resolve(data.payload ?? null);
          };

          worker.postMessage({ type, payload }, [channel.port2]);
        });
      });
    }

    function ensureServiceWorkerReady() {
      if (!('serviceWorker' in navigator)) {
        return Promise.resolve(null);
      }

      if (!serviceWorkerReadyPromise) {
        serviceWorkerReadyPromise = navigator.serviceWorker
          .register('./service-worker.js')
          .then(() => navigator.serviceWorker.ready)
          .then((registration) => registration.active || registration.waiting || registration.installing || null)
          .catch((error) => {
            console.warn('Service worker registration failed.', error);
            return null;
          });
      }

      return serviceWorkerReadyPromise;
    }

    // --- Workspace -------------------------------------------------------------

    function getActiveDoc() {
      return workspace.docs.find(doc => doc.path === workspace.activePath) || null;
    }

    function createDoc(path, text = '', extra = {}) {
      return { path, text, savedText: text, handle: null, lastModified: null, conflict: null, ...extra };
    }

    function isDocDirty(doc) {
      return workspace.mode === 'folder' && doc.text !== doc.savedText;
    }

    function syncActiveDocFromEditor() {
      const doc = getActiveDoc();
      if (doc) doc.text = fullSyntaxText;
    }

    // Resolver handed to the parser for use: lines (reads unsaved text too).
    function resolveUse(ref, fromPath) {
      const path = WS.resolveWorkspacePath(fromPath, ref, workspace.docs.map(doc => doc.path));
      if (!path) return null;
      const doc = workspace.docs.find(candidate => candidate.path === path);
      return { path, text: doc.text };
    }

    function resetViewStateForNewDocument() {
      selectedNodePathId = null;
      collapsedPaths.clear();
      selectedPersona = 'all';
      selectedTag = 'all';
    }

    function showDocument(path) {
      const doc = workspace.docs.find(candidate => candidate.path === path);
      if (!doc) return;
      workspace.activePath = doc.path;
      setFullSyntaxText(doc.text);
      resetViewStateForNewDocument();
      parseAndRender();
      resetZoom();
    }

    function switchToDocument(path) {
      if (path === workspace.activePath) return;
      syncActiveDocFromEditor();
      showDocument(path);
      persistDraftNow();
    }

    function switchToDocumentAt(index) {
      const doc = workspace.docs[index];
      if (doc) switchToDocument(doc.path);
    }

    function addDocument(path, text) {
      const doc = createDoc(WS.uniqueDocumentName(workspace.docs.map(d => d.path), path), text);
      workspace.docs.push(doc);
      workspace.docs.sort((left, right) => left.path.localeCompare(right.path));
      return doc;
    }

    async function newDocument() {
      const suggested = WS.uniqueDocumentName(workspace.docs.map(doc => doc.path), 'untitled.txt');
      const name = window.prompt('Name of the new document', suggested);
      if (!name || !WS.normalizePath(name)) return;
      let path = WS.normalizePath(name);
      if (!WS.isDocumentName(path)) path += '.txt';
      if (workspace.docs.some(doc => doc.path === path)) {
        window.alert(`"${path}" already exists.`);
        return;
      }

      syncActiveDocFromEditor();
      const doc = addDocument(path, '');
      if (workspace.mode === 'folder') {
        try {
          doc.handle = await WS.getFileHandleAtPath(workspace.dirHandle, doc.path, true);
          doc.lastModified = (await WS.readFileHandle(doc.handle)).lastModified;
        } catch (error) {
          workspace.docs = workspace.docs.filter(candidate => candidate !== doc);
          window.alert(`Could not create "${doc.path}": ${error.message}`);
          return;
        }
      }
      showDocument(doc.path);
      persistDraftNow();
    }

    function renameDocumentAt(index) {
      const doc = workspace.docs[index];
      if (!doc || workspace.mode !== 'browser') return;
      const name = window.prompt('Rename document', doc.path);
      if (!name || !WS.normalizePath(name)) return;
      let path = WS.normalizePath(name);
      if (!WS.isDocumentName(path)) path += '.txt';
      if (path === doc.path) return;
      if (workspace.docs.some(candidate => candidate.path === path)) {
        window.alert(`"${path}" already exists.`);
        return;
      }
      if (workspace.activePath === doc.path) workspace.activePath = path;
      doc.path = path;
      workspace.docs.sort((left, right) => left.path.localeCompare(right.path));
      parseAndRender();
      persistDraftNow();
    }

    function removeDocumentAt(index) {
      const doc = workspace.docs[index];
      if (!doc || workspace.mode !== 'browser') return;
      if (doc.text.trim() && !window.confirm(`Remove "${doc.path}" from this browser? Use Save File first if you need a copy.`)) return;

      syncActiveDocFromEditor();
      workspace.docs = workspace.docs.filter(candidate => candidate !== doc);
      if (workspace.docs.length === 0) workspace.docs.push(createDoc('untitled.txt'));
      if (workspace.activePath === doc.path || !getActiveDoc()) {
        showDocument(workspace.docs[0].path);
      } else {
        parseAndRender();
      }
      persistDraftNow();
    }

    function toggleWorkspaceList() {
      workspace.listOpen = !workspace.listOpen;
      renderWorkspacePanel();
    }

    function renderWorkspacePanel() {
      const title = document.getElementById('workspace-title');
      const icon = document.getElementById('workspace-icon');
      const chevron = document.getElementById('workspace-chevron');
      const list = document.getElementById('workspace-list');
      const activeName = document.getElementById('active-document-name');
      if (!title || !list) return;

      const isFolder = workspace.mode === 'folder';
      title.textContent = isFolder ? workspace.folderName : 'Browser workspace';
      title.title = isFolder
        ? 'Files in the folder you opened. Save writes back to disk.'
        : 'Documents kept in this browser. Save File downloads a copy.';
      if (icon) icon.textContent = isFolder ? 'folder_open' : 'inventory_2';
      if (chevron) chevron.textContent = workspace.listOpen ? 'expand_less' : 'expand_more';

      const supportsFolders = 'showDirectoryPicker' in window;
      document.getElementById('btn-open-folder')?.classList.toggle('hidden', !supportsFolders || isFolder);
      document.getElementById('btn-close-folder')?.classList.toggle('hidden', !isFolder);
      const reopen = document.getElementById('btn-reopen-folder');
      if (reopen) {
        const showReopen = !isFolder && Boolean(workspace.pendingFolder);
        reopen.classList.toggle('hidden', !showReopen);
        if (showReopen) reopen.querySelector('span:last-child').textContent = workspace.pendingFolder.handle.name;
      }

      const activeDoc = getActiveDoc();
      if (activeName) {
        activeName.textContent = activeDoc ? activeDoc.path : 'Diagram Syntax';
        activeName.title = activeDoc ? activeDoc.path : '';
      }

      list.classList.toggle('hidden', !workspace.listOpen);
      list.innerHTML = workspace.docs.map((doc, index) => {
        const isActive = doc.path === workspace.activePath;
        const folder = WS.dirname(doc.path);
        const markers = [];
        if (workspace.sources.has(doc.path)) {
          markers.push('<span class="material-symbols-outlined text-[13px] text-teal-500" title="Used by the open document (use:)">link</span>');
        }
        if (doc.conflict) {
          markers.push('<span class="material-symbols-outlined text-[13px] text-amber-500" title="Changed on disk while you had unsaved edits">sync_problem</span>');
        }
        if (isDocDirty(doc)) {
          markers.push('<span class="w-1.5 h-1.5 rounded-full bg-amber-500" title="Unsaved changes"></span>');
        }
        const browserActions = workspace.mode === 'browser' ? `
          <button type="button" onclick="event.stopPropagation(); renameDocumentAt(${index})" class="hidden group-hover:inline-flex material-symbols-outlined text-[13px] text-slate-400 hover:text-brand-500" title="Rename">edit</button>
          <button type="button" onclick="event.stopPropagation(); removeDocumentAt(${index})" class="hidden group-hover:inline-flex material-symbols-outlined text-[13px] text-slate-400 hover:text-rose-500" title="Remove from browser">close</button>` : '';
        return `
          <div onclick="switchToDocumentAt(${index})" class="group flex items-center gap-1.5 px-3 py-1 cursor-pointer ${isActive ? 'bg-indigo-50 dark:bg-slate-700/70 text-brand-700 dark:text-white font-semibold' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/40'}" title="${escapeHtml(doc.path)}">
            <span class="material-symbols-outlined text-[14px] ${isActive ? 'text-brand-500' : 'text-slate-400'}">description</span>
            <span class="truncate grow">${folder ? `<span class="text-slate-400 font-normal">${escapeHtml(folder)}/</span>` : ''}${escapeHtml(WS.basename(doc.path))}</span>
            ${markers.join('')}
            ${browserActions}
          </div>`;
      }).join('');

      renderConflictBanner();
    }

    function renderConflictBanner() {
      const banner = document.getElementById('workspace-conflict');
      const doc = getActiveDoc();
      if (!banner) return;
      const show = Boolean(doc && doc.conflict);
      banner.classList.toggle('hidden', !show);
      if (show) {
        document.getElementById('workspace-conflict-message').textContent = doc.conflict === 'deleted'
          ? `"${doc.path}" was deleted on disk. Save to recreate it.`
          : `"${doc.path}" changed on disk while you had unsaved edits.`;
        document.getElementById('btn-conflict-reload').classList.toggle('hidden', doc.conflict === 'deleted');
      }
    }

    function resolveConflict(choice) {
      const doc = getActiveDoc();
      if (!doc || !doc.conflict) return;
      if (choice === 'reload' && doc.conflict === 'changed') {
        doc.text = doc.savedText = doc.diskText;
        doc.lastModified = doc.diskLastModified;
        doc.conflict = null;
        setFullSyntaxText(doc.text);
      } else {
        // Keep mine: the next save overwrites the disk version without asking again.
        if (doc.conflict === 'changed') doc.lastModified = doc.diskLastModified;
        doc.conflict = null;
      }
      parseAndRender();
    }

    // --- Browser workspace persistence ---

    function getBrowserWorkspaceSnapshot() {
      return {
        version: 1,
        docs: workspace.docs.map(doc => ({ path: doc.path, text: doc.text })),
        activePath: workspace.activePath
      };
    }

    function persistDraftNow() {
      if (isRestoringDraft) return Promise.resolve();
      syncActiveDocFromEditor();

      if (workspace.mode === 'folder') {
        // Files are saved explicitly; only remember which folder and file are open.
        if (persistDraftNow.lastFolder === workspace.dirHandle && persistDraftNow.lastPath === workspace.activePath) {
          return Promise.resolve();
        }
        persistDraftNow.lastFolder = workspace.dirHandle;
        persistDraftNow.lastPath = workspace.activePath;
        return WS.kvSet(FOLDER_STORAGE_KEY, { handle: workspace.dirHandle, activePath: workspace.activePath })
          .catch(error => console.warn('Remembering the folder failed.', error));
      }

      const snapshot = getBrowserWorkspaceSnapshot();
      if (shouldUseLocalDraftStorage()) {
        try {
          localStorage.setItem(LOCAL_WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot));
        } catch (error) {
          console.warn('Workspace saving failed.', error);
        }
        return Promise.resolve();
      }

      return sendServiceWorkerMessage('save-workspace', { workspace: snapshot }).catch((error) => {
        console.warn('Workspace saving failed.', error);
      });
    }

    function scheduleDraftSave() {
      if (isRestoringDraft) return;

      window.clearTimeout(draftSaveTimer);
      draftSaveTimer = window.setTimeout(() => {
        persistDraftNow();
      }, DRAFT_SAVE_DELAY_MS);
    }

    async function loadBrowserWorkspace() {
      let snapshot = null;
      let legacyText = '';

      if (shouldUseLocalDraftStorage()) {
        try {
          snapshot = JSON.parse(localStorage.getItem(LOCAL_WORKSPACE_STORAGE_KEY) || 'null');
        } catch (error) {
          console.warn('Workspace restore failed.', error);
        }
        if (!snapshot) legacyText = (loadDraftFromLocalStorage() || {}).text || '';
      } else {
        try {
          const payload = await sendServiceWorkerMessage('load-workspace');
          snapshot = payload && payload.workspace;
        } catch (error) {
          console.warn('Workspace restore failed.', error);
        }
        if (!snapshot) {
          try {
            const payload = await sendServiceWorkerMessage('load-draft');
            legacyText = (payload && payload.text) || '';
          } catch (error) {
            console.warn('Draft restore failed.', error);
          }
        }
      }

      const docs = snapshot && Array.isArray(snapshot.docs)
        ? snapshot.docs.filter(doc => doc && typeof doc.path === 'string' && typeof doc.text === 'string')
        : [];
      workspace.mode = 'browser';
      workspace.dirHandle = null;
      workspace.folderName = '';
      workspace.docs = docs.length > 0
        ? docs.map(doc => createDoc(WS.normalizePath(doc.path) || 'untitled.txt', doc.text))
        : [createDoc('untitled.txt', legacyText)];
      workspace.activePath = workspace.docs.some(doc => doc.path === (snapshot && snapshot.activePath))
        ? snapshot.activePath
        : workspace.docs[0].path;
    }

    async function restoreDraftFromServiceWorker() {
      isRestoringDraft = true;
      try {
        let folderRecord = null;
        if ('showDirectoryPicker' in window) {
          folderRecord = await WS.kvGet(FOLDER_STORAGE_KEY).catch(() => null);
        }
        if (folderRecord && folderRecord.handle) {
          const permission = await folderRecord.handle.queryPermission({ mode: 'readwrite' }).catch(() => 'denied');
          if (permission === 'granted' && await openFolderFromHandle(folderRecord.handle, folderRecord.activePath, { quiet: true })) {
            return;
          }
          workspace.pendingFolder = folderRecord;
        }
        await loadBrowserWorkspace();
        setFullSyntaxText(getActiveDoc().text);
      } finally {
        isRestoringDraft = false;
        renderWorkspacePanel();
      }
    }

    // --- Folder workspace ---

    async function openFolder() {
      if (!('showDirectoryPicker' in window)) {
        window.alert('Opening a folder needs Chrome or Edge. In other browsers, load files with Load File; they are kept in this browser.');
        return;
      }
      let handle;
      try {
        handle = await window.showDirectoryPicker({ id: 'infoarchdiagram', mode: 'readwrite' });
      } catch (error) {
        if (error && error.name !== 'AbortError') window.alert(`Could not open the folder: ${error.message}`);
        return;
      }
      if (workspace.mode === 'browser') await persistDraftNow(); // keep the browser workspace for later
      await openFolderFromHandle(handle, null);
    }

    async function reopenFolder() {
      const record = workspace.pendingFolder;
      if (!record) return;
      const permission = await record.handle.requestPermission({ mode: 'readwrite' }).catch(() => 'denied');
      if (permission !== 'granted') return;
      if (workspace.mode === 'browser') await persistDraftNow();
      await openFolderFromHandle(record.handle, record.activePath);
    }

    async function readFolderDocs(handle) {
      const files = await WS.scanDirectory(handle);
      return Promise.all(files.map(async ({ path, handle: fileHandle }) => {
        const { text, lastModified } = await WS.readFileHandle(fileHandle);
        return createDoc(path, text, { handle: fileHandle, lastModified });
      }));
    }

    async function openFolderFromHandle(handle, preferredPath, { quiet = false } = {}) {
      let docs;
      try {
        docs = await readFolderDocs(handle);
      } catch (error) {
        if (!quiet) window.alert(`Could not read the folder: ${error.message}`);
        return false;
      }

      workspace.mode = 'folder';
      workspace.dirHandle = handle;
      workspace.folderName = handle.name;
      workspace.pendingFolder = null;
      workspace.docs = docs.length > 0 ? docs : [createDoc('diagram.txt')]; // saved on first Save
      const preferred = workspace.docs.find(doc => doc.path === preferredPath);
      const restoring = isRestoringDraft;
      isRestoringDraft = false;
      showDocument((preferred || workspace.docs[0]).path);
      await persistDraftNow();
      isRestoringDraft = restoring;
      return true;
    }

    async function closeFolder() {
      if (workspace.mode !== 'folder') return;
      syncActiveDocFromEditor();
      const dirty = workspace.docs.filter(isDocDirty);
      if (dirty.length > 0 && !window.confirm(`Close the folder and discard unsaved changes in ${dirty.map(doc => doc.path).join(', ')}?`)) return;

      await WS.kvDelete(FOLDER_STORAGE_KEY).catch(() => {});
      await loadBrowserWorkspace();
      showDocument(workspace.activePath);
    }

    async function saveActiveDocument() {
      syncActiveDocFromEditor();
      const doc = getActiveDoc();
      if (!doc || workspace.mode !== 'folder') return;

      try {
        if (!doc.handle) doc.handle = await WS.getFileHandleAtPath(workspace.dirHandle, doc.path, true);
        const onDisk = await doc.handle.getFile();
        const changedSinceRead = doc.lastModified !== null && onDisk.lastModified !== doc.lastModified;
        if (changedSinceRead && !window.confirm(`"${doc.path}" changed on disk since it was loaded. Overwrite it with your version?`)) return;

        const textToSave = doc.text;
        const { lastModified } = await WS.writeFileHandle(doc.handle, textToSave);
        doc.savedText = textToSave;
        doc.lastModified = lastModified;
        doc.conflict = null;
        flashParsingBadge(`Saved ${WS.basename(doc.path)}`);
      } catch (error) {
        window.alert(`Could not save "${doc.path}": ${error.message}`);
      }
      renderWorkspacePanel();
    }

    function flashParsingBadge(message) {
      const badge = document.getElementById('parsing-badge');
      if (!badge || currentErrorMessage) return;
      badge.innerHTML = `<span class="material-symbols-outlined text-[12px] mr-1">check</span> ${escapeHtml(message)}`;
      window.clearTimeout(flashParsingBadge.timer);
      flashParsingBadge.timer = window.setTimeout(() => {
        if (!currentErrorMessage) hideError();
      }, 1500);
    }

    // Picks up edits made outside the app (e.g. by an agent): reloads files without
    // unsaved changes, flags conflicts on the ones with, and adds or drops files.
    async function refreshFolderFromDisk() {
      if (workspace.mode !== 'folder' || workspace.refreshing || document.visibilityState !== 'visible') return;
      if (hasPendingEditorInput || syntaxInput.value !== fullSyntaxText) return; // typing not synced yet; try on the next tick
      workspace.refreshing = true;
      try {
        syncActiveDocFromEditor();
        const files = await WS.scanDirectory(workspace.dirHandle);
        const onDisk = new Map(files.map(file => [file.path, file.handle]));
        let changed = false;
        let activeReloaded = false;

        for (const doc of workspace.docs) {
          const fileHandle = onDisk.get(doc.path);
          if (!fileHandle) {
            if (doc.handle && !isDocDirty(doc)) {
              doc.removed = true;
              changed = true;
            } else if (doc.handle && doc.conflict !== 'deleted') {
              doc.conflict = 'deleted';
              changed = true;
            }
            continue;
          }
          const { lastModified } = await fileHandle.getFile();
          if (lastModified === doc.lastModified || lastModified === doc.diskLastModified) continue;

          const { text } = await WS.readFileHandle(fileHandle);
          doc.handle = fileHandle;
          if (!isDocDirty(doc)) {
            doc.text = doc.savedText = text;
            doc.lastModified = lastModified;
            doc.conflict = null;
            if (doc.path === workspace.activePath) activeReloaded = true;
          } else if (text !== doc.text) {
            doc.conflict = 'changed';
            doc.diskText = text;
            doc.diskLastModified = lastModified;
          } else {
            doc.savedText = text;
            doc.lastModified = lastModified;
          }
          changed = true;
        }

        for (const [path, fileHandle] of onDisk) {
          if (workspace.docs.some(doc => doc.path === path)) continue;
          const { text, lastModified } = await WS.readFileHandle(fileHandle);
          workspace.docs.push(createDoc(path, text, { handle: fileHandle, lastModified }));
          changed = true;
        }

        if (!changed) return;
        workspace.docs = workspace.docs.filter(doc => !doc.removed);
        workspace.docs.sort((left, right) => left.path.localeCompare(right.path));
        if (workspace.docs.length === 0) workspace.docs.push(createDoc('diagram.txt'));
        if (!getActiveDoc()) {
          showDocument(workspace.docs[0].path);
          return;
        }
        if (activeReloaded) setFullSyntaxText(getActiveDoc().text);
        parseAndRender(); // a used file may have changed too
      } catch (error) {
        console.warn('Refreshing the folder failed.', error);
      } finally {
        workspace.refreshing = false;
      }
    }

        // --- Initialization ---
    window.addEventListener('load', async () => {
      // Start completely blank/empty as requested
      setFullSyntaxText("");
      
      // Auto-detect theme preference
      if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
        document.documentElement.classList.add('dark');
        const themeIcon = document.getElementById('theme-icon');
        if (themeIcon) themeIcon.textContent = 'light_mode';
      } else {
        const themeIcon = document.getElementById('theme-icon');
        if (themeIcon) themeIcon.textContent = 'dark_mode';
      }

      // Add Mouse Pan Event Listeners
      canvasContainer.addEventListener('mousedown', startPan);
      window.addEventListener('mousemove', dragPan);
      window.addEventListener('mouseup', endPan);
      canvasContainer.addEventListener('wheel', handleWheel, { passive: false });

      // Add touch capabilities
      canvasContainer.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
          isDragging = true;
          startX = e.touches[0].clientX - panX;
          startY = e.touches[0].clientY - panY;
        }
      });
      canvasContainer.addEventListener('touchmove', (e) => {
        if (isDragging && e.touches.length === 1) {
          panX = e.touches[0].clientX - startX;
          panY = e.touches[0].clientY - startY;
          applyTransform();
        }
      });
      canvasContainer.addEventListener('touchend', () => { isDragging = false; });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          window.clearTimeout(draftSaveTimer);
          persistDraftNow();
        } else {
          refreshFolderFromDisk();
        }
      });
      window.addEventListener('focus', refreshFolderFromDisk);
      window.setInterval(refreshFolderFromDisk, FOLDER_POLL_INTERVAL_MS);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeStateMachine();
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          saveToFile();
        }
      });
      window.addEventListener('beforeunload', (e) => {
        syncActiveDocFromEditor();
        if (workspace.docs.some(isDocDirty)) {
          e.preventDefault();
          e.returnValue = '';
        }
      });
      window.addEventListener('pagehide', () => {
        window.clearTimeout(draftSaveTimer);
        persistDraftNow();
      });
      syntaxInput.addEventListener('scroll', syncLineNumberScroll);
      window.addEventListener('resize', renderEditorText);
      // Dismiss the error popover on any click outside it (except the gutter icon that opens it).
      document.addEventListener('mousedown', (e) => {
        const popover = document.getElementById('error-popover');
        if (!popover || popover.classList.contains('hidden')) return;
        if (popover.contains(e.target)) return;
        if (e.target.closest && e.target.closest('button[onclick^="openErrorPopover"]')) return;
        closeErrorPopover();
      });
      if ('ResizeObserver' in window) {
        const editorResizeObserver = new ResizeObserver(() => {
          renderEditorText();
        });
        editorResizeObserver.observe(syntaxInput);
        const editorPanel = document.getElementById('editor-panel');
        if (editorPanel) {
          editorResizeObserver.observe(editorPanel);
        }
      }

      // Add custom Tab key handler to the syntax editor
      setupTabKeyHandler();

      await restoreDraftFromServiceWorker();
      renderEditorText();
      renderWorkspacePanel();
      document.body.dataset.workspaceReady = 'true'; // restore finished (used by automated checks)

      // Run initial parse (will show empty/guide view)
      parseAndRender();
    });

    // --- File Import System ---
    function triggerFileInput() {
      const fileInput = document.getElementById('fileInput');
      if (fileInput) fileInput.click();
    }

    // Load File: adds the chosen files as documents (in folder mode, as new files in the folder).
    async function handleFileUpload(event) {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      if (files.length === 0) return;

      syncActiveDocFromEditor();
      let lastDoc = null;
      for (const file of files) {
        const text = await file.text();
        const active = getActiveDoc();
        const replaceEmptyActive = workspace.mode === 'browser' && active && !active.text.trim() &&
          workspace.docs.length === 1 && active.path === 'untitled.txt';
        if (replaceEmptyActive) {
          active.path = WS.normalizePath(file.name) || active.path;
          active.text = active.savedText = text;
          workspace.activePath = active.path;
          lastDoc = active;
          continue;
        }
        const existing = workspace.mode === 'browser' && workspace.docs.find(doc => doc.path === WS.normalizePath(file.name));
        if (existing && window.confirm(`Replace "${existing.path}" with the file you loaded?`)) {
          existing.text = existing.savedText = text;
          lastDoc = existing;
          continue;
        }
        const doc = addDocument(WS.normalizePath(file.name) || 'untitled.txt', text);
        if (workspace.mode === 'folder') {
          try {
            doc.handle = await WS.getFileHandleAtPath(workspace.dirHandle, doc.path, true);
            doc.lastModified = (await WS.writeFileHandle(doc.handle, text)).lastModified;
          } catch (error) {
            window.alert(`Could not add "${doc.path}" to the folder: ${error.message}`);
          }
        }
        lastDoc = doc;
      }
      if (lastDoc) showDocument(lastDoc.path);
      persistDraftNow();
    }

    // --- File Save System ---
    // Folder mode writes the file back to disk; browser mode downloads a copy.
    function saveToFile() {
      if (workspace.mode === 'folder') {
        saveActiveDocument();
        return;
      }

      const text = fullSyntaxText;
      const activeDoc = getActiveDoc();
      let filename = activeDoc && activeDoc.path !== 'untitled.txt' ? WS.basename(activeDoc.path) : 'untitled-diagram.txt';

      // Untitled documents are named after their title
      const titleMatch = text.match(/^title:\s*(.+)$/m);
      if ((!activeDoc || activeDoc.path === 'untitled.txt') && titleMatch && titleMatch[1].trim()) {
        const sanitizedTitle = titleMatch[1].trim()
          .toLowerCase()
          .replace(/[^a-z0-9\s_-]/g, '')
          .replace(/\s+/g, '-');
        if (sanitizedTitle) {
          filename = `${sanitizedTitle}.txt`;
        }
      }

      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }

        // --- Tab key and Shift+Tab handler ---
    function setupTabKeyHandler() {
      syntaxInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();

          const start = this.selectionStart;
          const end = this.selectionEnd;
          const value = this.value;
          const beforeCursor = value.substring(0, start);
          const lineStartPos = beforeCursor.lastIndexOf('\n') + 1;
          const currentLine = value.substring(lineStartPos, start);
          const leadingWhitespace = currentLine.match(/^\s*/)?.[0] || '';
          const insertion = `\n${leadingWhitespace}`;

          this.value = value.substring(0, start) + insertion + value.substring(end);
          this.selectionStart = this.selectionEnd = start + insertion.length;

          fullSyntaxText = this.value;
          renderEditorText();
          parseAndRender();
          scheduleDraftSave();
          return;
        }

        if (e.key === 'Tab') {
          e.preventDefault(); // Stop focus navigation
          
          const start = this.selectionStart;
          const end = this.selectionEnd;
          const value = this.value;
          const tabChar = "  "; // Using 2 spaces for a clean standard indent layout

          if (!e.shiftKey) {
            // CASE 1: Standard Indentation
            if (start === end) {
              // No text highlighted: Insert 2 spaces at current cursor position
              this.value = value.substring(0, start) + tabChar + value.substring(end);
              this.selectionStart = this.selectionEnd = start + tabChar.length;
            } else {
              // Text highlighted: Indent all lines within the selection
              const selectedText = value.substring(start, end);
              const lines = selectedText.split('\n');
              const indentedLines = lines.map(line => tabChar + line);
              const newText = indentedLines.join('\n');
              
              this.value = value.substring(0, start) + newText + value.substring(end);
              this.selectionStart = start;
              this.selectionEnd = start + newText.length;
            }
          } else {
            // CASE 2: Outdent (Shift + Tab)
            if (start === end) {
              // Single line unindentation
              const beforeCursor = value.substring(0, start);
              const lineStartPos = beforeCursor.lastIndexOf('\n') + 1;
              const currentLine = value.substring(lineStartPos, start);
              
              if (currentLine.startsWith('  ')) {
                this.value = value.substring(0, lineStartPos) + currentLine.substring(2) + value.substring(start);
                this.selectionStart = this.selectionEnd = start - 2;
              } else if (currentLine.startsWith(' ')) {
                this.value = value.substring(0, lineStartPos) + currentLine.substring(1) + value.substring(start);
                this.selectionStart = this.selectionEnd = start - 1;
              } else if (currentLine.startsWith('\t')) {
                this.value = value.substring(0, lineStartPos) + currentLine.substring(1) + value.substring(start);
                this.selectionStart = this.selectionEnd = start - 1;
              }
            } else {
              // Block selection unindentation
              const selectedText = value.substring(start, end);
              const lines = selectedText.split('\n');
              const outdentedLines = lines.map(line => {
                if (line.startsWith('  ')) return line.substring(2);
                if (line.startsWith(' ')) return line.substring(1);
                if (line.startsWith('\t')) return line.substring(1);
                return line;
              });
              const newText = outdentedLines.join('\n');
              
              this.value = value.substring(0, start) + newText + value.substring(end);
              this.selectionStart = start;
              this.selectionEnd = start + newText.length;
            }
          }

          // Trigger rendering engine on key modification
          fullSyntaxText = this.value;
          renderEditorText();
          parseAndRender();
          scheduleDraftSave();
        }
      });
    }

    // Syntax parsing lives in parser.js (pure, testable with `npm test`).
    const { parseDocument, normalizePersonaValue, normalizeTagValue, slugify } = window.IADiagramParser;

    function escapeHtml(value) {
      return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function isStructuralNodeType(type) {
      return type === 'page' || type === 'group' || type === 'field group' || type === 'fieldgroup';
    }

    function isConditionalNodeType(type) {
      return ['decision', 'branch', 'selector', 'cluster'].includes(type);
    }

    function isFlowNavigationNodeType(type) {
      return ['flow', 'reference', 'continue', 'entry', 'exit', 'concurrent', 'file'].includes(type);
    }

    function isSpecialFlowNodeType(type) {
      return isConditionalNodeType(type) || isFlowNavigationNodeType(type);
    }

    function getNodeDimensions(type) {
      if (isStructuralNodeType(type)) {
        return { width: 220, height: 76 };
      }

      const nonStructuralWidthBoost = 40;

      switch (type) {
        case 'decision':
          return { width: 170 + nonStructuralWidthBoost, height: 92 };
        case 'branch':
          return { width: 158 + nonStructuralWidthBoost, height: 96 };
        case 'selector':
          return { width: 182 + nonStructuralWidthBoost, height: 92 };
        case 'cluster':
          return { width: 96 + nonStructuralWidthBoost, height: 96 };
        case 'concurrent':
          return { width: 156 + nonStructuralWidthBoost, height: 82 };
        case 'flow':
        case 'reference':
          return { width: 188 + nonStructuralWidthBoost, height: 74 };
        case 'continue':
        case 'entry':
        case 'exit':
          return { width: 172 + nonStructuralWidthBoost, height: 70 };
        case 'file':
          return { width: 160 + nonStructuralWidthBoost, height: 68 };
        default:
          return { width: 220 + nonStructuralWidthBoost, height: 44 };
      }
    }

    function getConnectorLabel(node) {
      return node.condition || node.action || '';
    }

    function isConditionalConnector(parentNode, childNode) {
      // VisVocab cluster ("one decision, many paths"): the condition is evaluated on the
      // edge INTO the cluster; the edges OUT of it lead to paths that are all presented
      // together, so those outgoing connectors are solid/non-conditional — unless the child
      // is itself a conditional element (e.g. a nested branch/selector).
      if (parentNode.type === 'cluster') {
        return isConditionalNodeType(childNode.type);
      }
      return Boolean(childNode.condition) || isConditionalNodeType(parentNode.type) || isConditionalNodeType(childNode.type);
    }

    // VisVocab choice semantics shown as a small pill at a node's output:
    //   branch   -> exactly one downstream path is presented ("1 of")
    //   selector -> one OR MORE downstream paths may be presented ("1+ of")
    //   cluster  -> all downstream paths are presented together ("all of")
    function getChoiceBadgeSpec(type) {
      switch (type) {
        case 'branch':
          return { text: '1 of', pill: 'fill-rose-100 dark:fill-rose-950 stroke-rose-300 dark:stroke-rose-800', label: 'fill-rose-700 dark:fill-rose-200' };
        case 'selector':
          return { text: '1+ of', pill: 'fill-cyan-100 dark:fill-cyan-950 stroke-cyan-300 dark:stroke-cyan-800', label: 'fill-cyan-700 dark:fill-cyan-200' };
        case 'cluster':
          return { text: 'all of', pill: 'fill-fuchsia-100 dark:fill-fuchsia-950 stroke-fuchsia-300 dark:stroke-fuchsia-800', label: 'fill-fuchsia-700 dark:fill-fuchsia-200' };
        default:
          return null;
      }
    }

    function shouldRenderArrowHead(parentNode, childNode) {
      if (isConditionalNodeType(childNode.type) && !isConditionalNodeType(parentNode.type)) {
        return false;
      }

      return true;
    }

    function getFlowNodeSpec(node) {
      const base = {
        bg: 'bg-white dark:bg-slate-800',
        border: 'border-slate-300 dark:border-slate-600',
        icon: 'description',
        accent: 'bg-sky-400',
        labelClass: 'text-slate-800 dark:text-white',
        typeClass: 'text-slate-500 dark:text-slate-400',
        clipPath: '',
        borderRadius: '14px',
        customShape: false
      };

      if (node.type === 'page') {
        return { ...base, bg: 'bg-indigo-50 dark:bg-indigo-950', border: 'border-indigo-200 dark:border-indigo-900', icon: 'web', accent: 'bg-indigo-600' };
      }
      if (node.type === 'group' || node.type === 'field group' || node.type === 'fieldgroup') {
        return { ...base, bg: 'bg-amber-50 dark:bg-amber-950', border: 'border-amber-200 dark:border-amber-900', icon: 'folder', accent: 'bg-amber-500' };
      }
      if (node.type === 'element') {
        return { ...base, bg: 'bg-slate-100 dark:bg-slate-800', border: 'border-slate-300 dark:border-slate-600 border-dashed border-2', icon: 'widgets', accent: 'bg-slate-400 dark:bg-slate-500' };
      }

      switch (node.type) {
        case 'button':
          return { ...base, icon: 'smart_button', accent: 'bg-purple-500' };
        case 'input':
          return { ...base, icon: 'text_fields' };
        case 'select':
          return { ...base, icon: 'arrow_drop_down_circle' };
        case 'calendar':
          return { ...base, icon: 'calendar_month' };
        case 'textarea':
          return { ...base, icon: 'notes' };
        case 'paragraph':
          return { ...base, icon: 'subject' };
        case 'checkbox':
          return { ...base, icon: 'check_box' };
        case 'radio':
          return { ...base, icon: 'radio_button_checked' };
        case 'table':
          return { ...base, icon: 'table_chart' };
        case 'row':
          return { ...base, icon: 'view_stream' };
        case 'decision':
          return { ...base, bg: 'bg-rose-50 dark:bg-rose-950/60', border: 'border-rose-300 dark:border-rose-800', icon: 'alt_route', labelClass: 'text-rose-800 dark:text-rose-100', typeClass: 'text-rose-600 dark:text-rose-300', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)', borderRadius: '0', customShape: true };
        case 'branch':
          return { ...base, bg: 'bg-amber-50 dark:bg-amber-950/60', border: 'border-amber-300 dark:border-amber-800', icon: 'fork_right', labelClass: 'text-amber-900 dark:text-amber-100', typeClass: 'text-amber-700 dark:text-amber-300', clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)', borderRadius: '0', customShape: true };
        case 'selector':
          return { ...base, bg: 'bg-cyan-50 dark:bg-cyan-950/60', border: 'border-cyan-300 dark:border-cyan-800', icon: 'rule', labelClass: 'text-cyan-900 dark:text-cyan-100', typeClass: 'text-cyan-700 dark:text-cyan-300', clipPath: 'polygon(18% 0%, 82% 0%, 100% 100%, 0% 100%)', borderRadius: '0', customShape: true };
        case 'cluster':
          return { ...base, bg: 'bg-fuchsia-50 dark:bg-fuchsia-950/60', border: 'border-fuchsia-300 dark:border-fuchsia-800', icon: 'hub', labelClass: 'text-fuchsia-900 dark:text-fuchsia-100', typeClass: 'text-fuchsia-700 dark:text-fuchsia-300', borderRadius: '9999px', customShape: true };
        case 'flow':
          return { ...base, bg: 'bg-indigo-50 dark:bg-indigo-950/70', border: 'border-indigo-300 dark:border-indigo-800 border-dashed', icon: 'route', labelClass: 'text-indigo-900 dark:text-indigo-100', typeClass: 'text-indigo-700 dark:text-indigo-300', clipPath: 'polygon(10% 0%, 90% 0%, 100% 24%, 100% 76%, 90% 100%, 10% 100%, 0% 76%, 0% 24%)', borderRadius: '0', customShape: true };
        case 'reference':
          return { ...base, bg: 'bg-violet-50 dark:bg-violet-950/70', border: 'border-violet-300 dark:border-violet-800 border-dashed', icon: 'bookmark', labelClass: 'text-violet-900 dark:text-violet-100', typeClass: 'text-violet-700 dark:text-violet-300', clipPath: 'polygon(10% 0%, 90% 0%, 100% 24%, 100% 76%, 90% 100%, 10% 100%, 0% 76%, 0% 24%)', borderRadius: '0', customShape: true };
        case 'continue':
          return { ...base, bg: 'bg-slate-50 dark:bg-slate-900', border: 'border-slate-400 dark:border-slate-600 border-dashed', icon: 'more_horiz', clipPath: 'polygon(10% 0%, 90% 0%, 90% 18%, 100% 18%, 100% 82%, 90% 82%, 90% 100%, 10% 100%, 10% 82%, 0% 82%, 0% 18%, 10% 18%)', borderRadius: '0', customShape: true };
        case 'entry':
          return { ...base, bg: 'bg-emerald-50 dark:bg-emerald-950/60', border: 'border-emerald-300 dark:border-emerald-800 border-dashed', icon: 'login', labelClass: 'text-emerald-900 dark:text-emerald-100', typeClass: 'text-emerald-700 dark:text-emerald-300', clipPath: 'polygon(10% 0%, 90% 0%, 90% 18%, 100% 18%, 100% 82%, 90% 82%, 90% 100%, 10% 100%, 10% 82%, 0% 82%, 0% 18%, 10% 18%)', borderRadius: '0', customShape: true };
        case 'exit':
          return { ...base, bg: 'bg-orange-50 dark:bg-orange-950/60', border: 'border-orange-300 dark:border-orange-800 border-dashed', icon: 'logout', labelClass: 'text-orange-900 dark:text-orange-100', typeClass: 'text-orange-700 dark:text-orange-300', clipPath: 'polygon(10% 0%, 90% 0%, 90% 18%, 100% 18%, 100% 82%, 90% 82%, 90% 100%, 10% 100%, 10% 82%, 0% 82%, 0% 18%, 10% 18%)', borderRadius: '0', customShape: true };
        case 'concurrent':
          return { ...base, bg: 'bg-sky-50 dark:bg-sky-950/60', border: 'border-sky-300 dark:border-sky-800', icon: 'splitscreen', labelClass: 'text-sky-900 dark:text-sky-100', typeClass: 'text-sky-700 dark:text-sky-300', borderRadius: orientation === 'horizontal' ? '9999px 0 0 9999px' : '9999px 9999px 0 0', customShape: true };
        case 'file':
          return { ...base, bg: 'bg-slate-50 dark:bg-slate-800', border: 'border-slate-300 dark:border-slate-600', icon: 'description', clipPath: 'polygon(0 0, 78% 0, 100% 22%, 100% 100%, 0 100%)', borderRadius: '0', customShape: true };
        default:
          return base;
      }
    }

    function getLayoutDepthStep() {
      return orientation === 'horizontal' ? 290 : 160;
    }

    function getLeafGap() {
      return orientation === 'horizontal' ? 40 : 56;
    }

    function getCompactLeafGap() {
      return orientation === 'horizontal' ? 24 : 36;
    }

    function getGapBetweenLeaves(previousNode, nextNode) {
      if (!previousNode || !nextNode) return 0;

      return isStructuralNodeType(previousNode.type) || isStructuralNodeType(nextNode.type)
        ? getLeafGap()
        : getCompactLeafGap();
    }

    function placeLeafNode(node, depth, tracker) {
      tracker.cursor += getGapBetweenLeaves(tracker.previousLeaf, node);

      if (orientation === 'horizontal') {
        node.x = depth * getLayoutDepthStep() + 50;
        node.y = tracker.cursor;
        tracker.cursor += node.height;
      } else {
        node.x = tracker.cursor;
        node.y = depth * getLayoutDepthStep() + 40;
        tracker.cursor += node.width;
      }

      tracker.previousLeaf = node;
    }

    // --- Helper to check if node has a collapsed ancestor ---
    function isNodeHidden(node) {
      let current = node.parent;
      while (current) {
        if (collapsedPaths.has(current.pathId)) {
          return true;
        }
        current = current.parent;
      }
      return false;
    }

    // --- Helper to check if node matches the currently selected persona filter ---
    function matchesSelectedPersona(node) {
      if (selectedPersona === 'all') return true;
      if (!node.personas || node.personas.length === 0) return true;
      const selectedPersonaKey = normalizePersonaValue(selectedPersona);
      return node.personas.some(persona => normalizePersonaValue(persona) === selectedPersonaKey);
    }

    function matchesSelectedTag(node) {
      if (selectedTag === 'all') return true;
      if (!node.flags || node.flags.length === 0) return false;
      const selectedTagKey = normalizeTagValue(selectedTag);
      return node.flags.some(flag => normalizeTagValue(flag) === selectedTagKey);
    }

    function matchesActiveFilters(node) {
      return matchesSelectedPersona(node);
    }

    // --- Node selection & sync editor scrolling handler ---
    function selectNode(pathId) {
      selectedNodePathId = pathId;
      parseAndRender();
    }

    function highlightAndScrollToLine(start, end) {
      const visibleStart = translateFullOffsetToVisibleOffset(start, { snapToCollapsedLineStart: true });
      const visibleEnd = translateFullOffsetToVisibleOffset(end);
      if (visibleStart === null || visibleEnd === null) return;

      syntaxInput.focus();
      syntaxInput.setSelectionRange(visibleStart, visibleEnd);
      
      const { visualRows, lineHeight } = getVisualRowsBeforeOffset(visibleStart);
      
      // Scroll smoothly to position selection safely in view
      syntaxInput.scrollTo({
        top: Math.max((visualRows - 4) * lineHeight, 0),
        behavior: 'smooth'
      });
    }

    function handleNodeClick(e, pathId, lineStart, lineEnd) {
      if (e) e.stopPropagation();
      selectNode(pathId);
      highlightAndScrollToLine(lineStart, lineEnd);
      
      // Also automatically center the canvas on this selected node!
      const targetedNode = activeNodes.find(n => n.pathId === pathId);
      if (targetedNode) {
        centerOnNode(targetedNode);
      }
    }

    function focusNodeByPath(pathId) {
      const targetNode = activeNodes.find(node => node.pathId === pathId);
      if (!targetNode) return;

      let current = targetNode.parent;
      while (current) {
        collapsedPaths.delete(current.pathId);
        current = current.parent;
      }

      selectedNodePathId = pathId;
      parseAndRender();
      highlightAndScrollToLine(targetNode.lineStart, targetNode.lineEnd);

      const refreshedNode = activeNodes.find(node => node.pathId === pathId && !node.hidden);
      if (refreshedNode) {
        centerOnNode(refreshedNode);
      }
    }

    // --- Pan/Scroll Viewport directly to focus a Node ---
    function centerOnNode(node) {
      if (!node || node.x === undefined || node.y === undefined) return;
      const rect = canvasContainer.getBoundingClientRect();
      const dimensions = getNodeDimensions(node.type);
      const nodeW = dimensions.width;
      const nodeH = dimensions.height;
      
      // Calculate panX and panY to place card directly in viewport center
      panX = (rect.width / 2) - (node.x + nodeW / 2) * zoomLevel;
      panY = (rect.height / 2) - (node.y + nodeH / 2) * zoomLevel;
      applyTransform();
    }

    // --- Focus/Center Viewport on the Main root Node card ---
    function focusMainCard() {
      // Find the first top-level root node that is visible (not filtered by persona)
      const mainCard = activeNodes.find(n => n.depth === 0 && !n.hidden);
      if (mainCard) {
        centerOnNode(mainCard);
        selectNode(mainCard.pathId);
      } else {
        resetZoom();
      }
    }

    // --- Inspector Panel Toggle ---
    function toggleInspector() {
      showInspector = !showInspector;
      const panel = document.getElementById('inspector-panel');
      const btn = document.getElementById('btn-toggle-inspector');
      if (showInspector) {
        if (panel) panel.classList.remove('hidden');
        if (btn) btn.classList.add('bg-indigo-50', 'dark:bg-slate-700', 'text-brand-500');
        populateInspector();
      } else {
        if (panel) panel.classList.add('hidden');
        if (btn) btn.classList.remove('bg-indigo-50', 'dark:bg-slate-700', 'text-brand-500');
      }
    }

    function refreshTopMenuPanels() {
      const panelContainer = document.getElementById('top-filter-panels');
      const menuConfig = [
        { key: 'persona', available: hasPersonaMenu, buttonId: 'btn-toggle-persona-menu', cardId: 'persona-filter-card' },
        { key: 'tag', available: hasTagMenu, buttonId: 'btn-toggle-tag-menu', cardId: 'tag-filter-card' },
        { key: 'glossary', available: hasGlossaryMenu, buttonId: 'btn-toggle-glossary-menu', cardId: 'glossary-card' },
        { key: 'entity', available: hasEntityMenu, buttonId: 'btn-toggle-entity-menu', cardId: 'entity-filter-card' },
        { key: 'problems', available: hasProblemsMenu, buttonId: 'btn-toggle-problems-menu', cardId: 'problems-card' }
      ];

      let hasOpenPanel = false;

      menuConfig.forEach(({ key, available, buttonId, cardId }) => {
        const button = document.getElementById(buttonId);
        const card = document.getElementById(cardId);
        if (!button || !card) return;

        if (!available) {
          button.classList.add('hidden');
          button.classList.remove('bg-indigo-50', 'dark:bg-slate-600', 'text-brand-500');
          card.classList.add('hidden');
          if (activeTopMenu === key) {
            activeTopMenu = null;
          }
          return;
        }

        button.classList.remove('hidden');
        const isActive = activeTopMenu === key;
        if (isActive) {
          button.classList.add('bg-indigo-50', 'dark:bg-slate-600', 'text-brand-500');
          card.classList.remove('hidden');
          hasOpenPanel = true;
        } else {
          button.classList.remove('bg-indigo-50', 'dark:bg-slate-600', 'text-brand-500');
          card.classList.add('hidden');
        }
      });

      if (panelContainer) {
        panelContainer.classList.toggle('hidden', !hasOpenPanel);
      }
    }

    function toggleTopMenu(menuKey) {
      const menuAvailability = {
        persona: hasPersonaMenu,
        tag: hasTagMenu,
        glossary: hasGlossaryMenu,
        entity: hasEntityMenu,
        problems: hasProblemsMenu
      };

      if (!menuAvailability[menuKey]) return;

      activeTopMenu = activeTopMenu === menuKey ? null : menuKey;
      refreshTopMenuPanels();
    }

    function openTopMenu(menuKey) {
      if (activeTopMenu !== menuKey) toggleTopMenu(menuKey);
    }

    // --- Populate and Render Right Inspector Menu ---
    function populateInspector() {
      if (!showInspector) return;

      const statusList = document.getElementById('inspector-status-list');
      const flagsList = document.getElementById('inspector-flags-list');
      const personasList = document.getElementById('inspector-personas-list');

      if (!statusList || !flagsList || !personasList) return;

      statusList.innerHTML = '';
      flagsList.innerHTML = '';
      personasList.innerHTML = '';

      const statusesMap = {};
      const flagsMap = {};
      const personasMap = {};

      activeNodes.forEach(node => {
        if (node.hidden) return;

        // Group by status
        if (node.status && node.status !== 'default') {
          if (!statusesMap[node.status]) statusesMap[node.status] = [];
          statusesMap[node.status].push(node);
        }

        // Group by flags
        if (node.flags && node.flags.length > 0) {
          node.flags.forEach(flag => {
            if (!flagsMap[flag]) flagsMap[flag] = [];
            flagsMap[flag].push(node);
          });
        }

        // Group by personas
        if (node.personas && node.personas.length > 0) {
          node.personas.forEach(persona => {
            if (!personasMap[persona]) personasMap[persona] = [];
            personasMap[persona].push(node);
          });
        }
      });

      // RENDER STATUSES
      const statusKeys = Object.keys(statusesMap);
      if (statusKeys.length === 0) {
        statusList.innerHTML = '<p class="text-slate-400 italic">No custom statuses configured</p>';
      } else {
        statusKeys.forEach(status => {
          const section = document.createElement('div');
          section.className = 'mb-2';
          section.innerHTML = `
            <div class="font-semibold text-slate-700 dark:text-slate-300 capitalize flex items-center justify-between mb-1 bg-slate-50 dark:bg-slate-900/40 p-1.5 rounded">
              <span>${status}</span>
              <span class="bg-indigo-50 dark:bg-slate-800 text-brand-600 dark:text-brand-400 px-1.5 py-0.5 rounded text-[10px]">${statusesMap[status].length}</span>
            </div>
            <div class="space-y-1 pl-2">
              ${statusesMap[status].map(node => `
                <button onclick="handleNodeClick(null, '${node.pathId}', ${node.lineStart}, ${node.lineEnd})" class="w-full text-left truncate text-slate-500 dark:text-slate-400 hover:text-brand-500 hover:underline flex items-center space-x-1.5">
                  <span class="material-symbols-outlined text-[12px]">subdirectory_arrow_right</span>
                  <span class="truncate">${node.label}</span>
                </button>
              `).join('')}
            </div>
          `;
          statusList.appendChild(section);
        });
      }

      // RENDER FLAGS
      const flagKeys = Object.keys(flagsMap);
      if (flagKeys.length === 0) {
        flagsList.innerHTML = '<p class="text-slate-400 italic">No custom flags declared</p>';
      } else {
        flagKeys.forEach(flag => {
          const section = document.createElement('div');
          section.className = 'mb-2';
          section.innerHTML = `
            <div class="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between mb-1 bg-slate-50 dark:bg-slate-900/40 p-1.5 rounded">
              <span>#${flag}</span>
              <span class="bg-indigo-50 dark:bg-slate-800 text-brand-600 dark:text-brand-400 px-1.5 py-0.5 rounded text-[10px]">${flagsMap[flag].length}</span>
            </div>
            <div class="space-y-1 pl-2">
              ${flagsMap[flag].map(node => `
                <button onclick="handleNodeClick(null, '${node.pathId}', ${node.lineStart}, ${node.lineEnd})" class="w-full text-left truncate text-slate-500 dark:text-slate-400 hover:text-brand-500 hover:underline flex items-center space-x-1.5">
                  <span class="material-symbols-outlined text-[12px]">subdirectory_arrow_right</span>
                  <span class="truncate">${node.label}</span>
                </button>
              `).join('')}
            </div>
          `;
          flagsList.appendChild(section);
        });
      }

      // RENDER PERSONAS
      const personaKeys = Object.keys(personasMap);
      if (personaKeys.length === 0) {
        personasList.innerHTML = '<p class="text-slate-400 italic">No persona restrictions specified</p>';
      } else {
        personaKeys.forEach(persona => {
          const section = document.createElement('div');
          section.className = 'mb-2';
          section.innerHTML = `
            <div class="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between mb-1 bg-slate-50 dark:bg-slate-900/40 p-1.5 rounded">
              <span>${persona}</span>
              <span class="bg-indigo-50 dark:bg-slate-800 text-brand-600 dark:text-brand-400 px-1.5 py-0.5 rounded text-[10px]">${personasMap[persona].length}</span>
            </div>
            <div class="space-y-1 pl-2">
              ${personasMap[persona].map(node => `
                <button onclick="handleNodeClick(null, '${node.pathId}', ${node.lineStart}, ${node.lineEnd})" class="w-full text-left truncate text-slate-500 dark:text-slate-400 hover:text-brand-500 hover:underline flex items-center space-x-1.5">
                  <span class="material-symbols-outlined text-[12px]">subdirectory_arrow_right</span>
                  <span class="truncate">${node.label}</span>
                </button>
              `).join('')}
            </div>
          `;
          personasList.appendChild(section);
        });
      }
    }

    // Badge for a sets: state change, e.g. "Order → Paid"
    function renderStateChangePill(change) {
      const details = [
        `${change.entityName}: ${change.fromName ? `${change.fromName} → ` : ''}${change.stateName}`
      ];
      if (change.transition && change.transition.on) details.push(`On: ${change.transition.on}`);
      if (change.transition && change.transition.personas.length > 0) details.push(`By: ${change.transition.personas.join(', ')}`);
      if (!change.valid) details.push('No declared transition from the previous state');
      const colors = change.valid
        ? 'bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-200 border-teal-300 dark:border-teal-800'
        : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-800';
      return `<span class="inline-flex items-center gap-0.5 max-w-[200px] px-1 py-0.5 rounded border text-[8px] font-semibold font-sans ${colors}" title="${escapeHtml(details.join('\n'))}">
        <span class="material-symbols-outlined text-[10px] leading-none">${change.valid ? 'swap_horiz' : 'warning'}</span>
        <span class="truncate">${escapeHtml(change.entityName)} → ${escapeHtml(change.stateName)}</span>
      </span>`;
    }

    function renderGlossaryEntry(entry) {
      const pill = (text, classes) => `<span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${classes}">${escapeHtml(text)}</span>`;
      const nameClass = entry.deprecated
        ? 'font-semibold text-slate-400 dark:text-slate-500 line-through'
        : 'font-semibold text-slate-800 dark:text-slate-100';
      const badges = [pill(entry.category, 'bg-indigo-50 dark:bg-slate-800 text-brand-600 dark:text-brand-400')];
      if (entry.deprecated) badges.unshift(pill('Deprecated', 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'));

      const details = [];
      if (entry.deprecated) {
        details.push(entry.replacement
          ? `<p class="text-[11px] text-amber-700 dark:text-amber-300">Use <strong>${escapeHtml(entry.replacement)}</strong> instead</p>`
          : `<p class="text-[11px] text-amber-700 dark:text-amber-300">Do not use. No replacement.</p>`);
      }
      if (entry.code) {
        details.push(`<p class="text-[11px] text-slate-500 dark:text-slate-400">Code: <code class="font-mono text-indigo-600 dark:text-indigo-300">${escapeHtml(entry.code)}</code></p>`);
      }
      if (entry.aliases && entry.aliases.length > 0) {
        details.push(`<p class="text-[11px] text-slate-500 dark:text-slate-400">Also: ${entry.aliases.map(escapeHtml).join(', ')}</p>`);
      }
      if (entry.states && entry.states.length > 0) {
        const stateLabels = entry.states.map(state => {
          const replacement = state.replacedBy && entry.states.find(candidate => candidate.id === state.replacedBy);
          const markers = [state.initial ? 'initial' : '', state.terminal ? 'terminal' : '',
            state.deprecated ? (replacement ? `deprecated: use ${replacement.name}` : 'deprecated') : ''].filter(Boolean);
          const code = state.code ? ` <code class="font-mono text-indigo-600 dark:text-indigo-300">${escapeHtml(state.code)}</code>` : '';
          const suffix = markers.length > 0 ? ` <span class="text-slate-400">(${markers.join(', ')})</span>` : '';
          const nameHtml = state.deprecated ? `<span class="line-through">${escapeHtml(state.name)}</span>` : escapeHtml(state.name);
          return `<li>${nameHtml}${code}${suffix}</li>`;
        });
        details.push(`<div class="text-[11px] text-slate-500 dark:text-slate-400">States:<ul class="list-disc pl-4 mt-0.5">${stateLabels.join('')}</ul></div>`);
        const entity = currentEntities.find(candidate => candidate.name === entry.name);
        if (entity) {
          details.push(`<button type="button" onclick="openStateMachine('${escapeHtml(entity.id)}')" class="text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:underline flex items-center gap-0.5"><span class="material-symbols-outlined text-[13px]">account_tree</span>State machine</button>`);
        }
      }
      if (entry.replaces && entry.replaces.length > 0) {
        details.push(`<p class="text-[11px] text-slate-500 dark:text-slate-400">Replaces: <span class="line-through">${entry.replaces.map(escapeHtml).join(', ')}</span></p>`);
      }
      if (entry.source) {
        details.push(`<p class="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-0.5"><span class="material-symbols-outlined text-[11px]">link</span>From ${escapeHtml(entry.source)}</p>`);
      }
      if (!entry.deprecated || entry.description) {
        details.push(`<p class="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">${escapeHtml(entry.description || 'No description provided.')}</p>`);
      }

      return `
        <div class="rounded-xl border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-3">
          <div class="flex items-start justify-between gap-2">
            <span class="${nameClass}">${escapeHtml(entry.name)}</span>
            <span class="flex gap-1">${badges.join('')}</span>
          </div>
          <div class="mt-2 space-y-1">${details.join('')}</div>
        </div>
      `;
    }

    function updateProblems(diagnostics) {
      currentDiagnostics = diagnostics || [];

      diagnosticsByNodeIndex = new Map();
      const nextWarningsByLine = new Map();
      currentDiagnostics.forEach(diagnostic => {
        if (diagnostic.nodeIndex !== undefined) {
          if (!diagnosticsByNodeIndex.has(diagnostic.nodeIndex)) diagnosticsByNodeIndex.set(diagnostic.nodeIndex, []);
          diagnosticsByNodeIndex.get(diagnostic.nodeIndex).push(diagnostic);
        }
        const lineIndex = diagnostic.line - 1;
        if (!nextWarningsByLine.has(lineIndex)) nextWarningsByLine.set(lineIndex, []);
        nextWarningsByLine.get(lineIndex).push(diagnostic.message);
      });

      // Re-render the gutter only when the warnings actually changed.
      const signature = map => JSON.stringify(Array.from(map.entries()));
      const gutterChanged = signature(nextWarningsByLine) !== signature(warningsByLineIndex);
      warningsByLineIndex = nextWarningsByLine;
      if (gutterChanged) renderEditorText();

      const list = document.getElementById('problems-list');
      const count = document.getElementById('problems-count');
      hasProblemsMenu = currentDiagnostics.length > 0;
      if (count) count.textContent = currentDiagnostics.length > 99 ? '99+' : String(currentDiagnostics.length);
      if (list) {
        list.innerHTML = currentDiagnostics.map((diagnostic, index) => `
          <button type="button" onclick="focusDiagnostic(${index})" class="w-full text-left flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-amber-50 dark:hover:bg-slate-700/60 transition-colors">
            <span class="material-symbols-outlined text-[14px] text-amber-500 shrink-0 mt-px">warning</span>
            <span class="grow text-slate-700 dark:text-slate-200">${escapeHtml(diagnostic.message)}</span>
            <span class="shrink-0 font-mono text-[10px] text-slate-400">L${diagnostic.line}</span>
          </button>
        `).join('');
      }
      refreshTopMenuPanels();
    }

    function focusDiagnostic(index) {
      const diagnostic = currentDiagnostics[index];
      if (!diagnostic) return;

      const node = diagnostic.nodeIndex !== undefined
        ? activeNodes.find(candidate => candidate.index === diagnostic.nodeIndex)
        : null;
      if (node && node.pathId !== undefined) {
        focusNodeByPath(node.pathId);
      } else {
        highlightAndScrollToLine(diagnostic.lineStart, diagnostic.lineEnd);
      }
    }

    function updateGlossaryCard(glossaryEntries) {
      const card = document.getElementById('glossary-card');
      const list = document.getElementById('glossary-list');

      if (!card || !list) return;

      if (!glossaryEntries || glossaryEntries.length === 0) {
        hasGlossaryMenu = false;
        card.classList.add('hidden');
        list.innerHTML = '';
        refreshTopMenuPanels();
        return;
      }

      hasGlossaryMenu = true;
      card.classList.remove('hidden');
      list.innerHTML = glossaryEntries.map(renderGlossaryEntry).join('');
      refreshTopMenuPanels();
    }

    // --- Core Parser logic ---
    function parseAndRender() {
      const text = fullSyntaxText;
      syncActiveDocFromEditor();
      if (!text.trim()) {
        emptyState.classList.remove('hidden');
        const personaCard = document.getElementById('persona-filter-card');
        const tagCard = document.getElementById('tag-filter-card');
        const glossaryCard = document.getElementById('glossary-card');
        const tagResultsSummary = document.getElementById('tag-results-summary');
        const tagResultsList = document.getElementById('tag-results-list');
        const glossaryList = document.getElementById('glossary-list');
        if (personaCard) personaCard.classList.add('hidden');
        if (tagCard) tagCard.classList.add('hidden');
        if (glossaryCard) glossaryCard.classList.add('hidden');
        hasPersonaMenu = false;
        hasTagMenu = false;
        hasGlossaryMenu = false;
        activeTopMenu = null;
        if (tagResultsSummary) tagResultsSummary.textContent = 'Select a tag to list matching cards';
        if (tagResultsList) tagResultsList.innerHTML = '';
        if (glossaryList) glossaryList.innerHTML = '';
        updateProblems([]);
        currentEntities = [];
        updateEntityFilter([]);
        workspace.sources = new Set();
        renderWorkspacePanel();
        document.getElementById('tree-branches').innerHTML = '';
        document.getElementById('tree-nodes').innerHTML = '';
        document.getElementById('cross-connections').innerHTML = '';
        document.getElementById('nav-connections').innerHTML = '';
        document.getElementById('header-diagram-title').innerText = "Untitled Diagram";
        refreshTopMenuPanels();
        return;
      }
      emptyState.classList.add('hidden');

      const parsed = parseDocument(text, { path: workspace.activePath || '', resolveUse });
      workspace.sources = new Set(parsed.sources);
      currentEntities = parsed.entities;
      renderWorkspacePanel();

      document.getElementById('header-diagram-title').innerText = parsed.title;
      updatePersonaDropdown(parsed.personas);
      updateGlossaryCard(parsed.glossaryEntries);
      updateProblems(parsed.diagnostics);

      if (parsed.error) {
        showError(parsed.error.message);
        return;
      }

      hideError();

      const nodes = parsed.nodes;
      const rootNodes = parsed.rootNodes;
      updateEntityFilter(nodes);

      // Clean up deleted node selection
      activeNodes = nodes;
      updateTagDropdown(activeNodes);
      const selectExists = activeNodes.some(n => n.pathId === selectedNodePathId);
      if (!selectExists) {
        selectedNodePathId = null;
      }

      // Draw the Diagram tree
      renderTree(rootNodes);
      populateInspector();
    }

    // --- Dynamic Persona Dropdown Manager ---
    function updatePersonaDropdown(personasMap) {
      const card = document.getElementById('persona-filter-card');
      const select = document.getElementById('personaSelect');
      
      if (!select) return;
      if (personasMap.size === 0) {
        hasPersonaMenu = false;
        if (card) card.classList.add('hidden');
        refreshTopMenuPanels();
        return;
      }
      
      hasPersonaMenu = true;
      if (card) card.classList.remove('hidden');
      const previousSelection = selectedPersona;
      
      select.innerHTML = '<option value="all">👥 Show All Personas</option>';
      Array.from(personasMap.values())
        .sort((left, right) => left.name.localeCompare(right.name))
        .forEach(persona => {
        const option = document.createElement('option');
        option.value = persona.name;
        option.textContent = `👤 ${persona.name}`;
        if (persona.name === previousSelection) {
          option.selected = true;
        }
        select.appendChild(option);
      });

      const availablePersonaKeys = new Set(Array.from(personasMap.keys()));
      if (previousSelection !== 'all' && !availablePersonaKeys.has(normalizePersonaValue(previousSelection))) {
        selectedPersona = 'all';
      }
      refreshTopMenuPanels();
    }

    function updateTagDropdown(nodes) {
      const card = document.getElementById('tag-filter-card');
      const select = document.getElementById('tagSelect');
      const summary = document.getElementById('tag-results-summary');
      const resultsList = document.getElementById('tag-results-list');

      if (!select || !summary || !resultsList) return;

      const availableTags = new Map();
      nodes.forEach(node => {
        if (!node.flags || node.flags.length === 0) return;

        node.flags.forEach(flag => {
          const tagKey = normalizeTagValue(flag);
          if (tagKey && !availableTags.has(tagKey)) {
            availableTags.set(tagKey, flag);
          }
        });
      });

      if (availableTags.size === 0) {
        hasTagMenu = false;
        if (card) card.classList.add('hidden');
        selectedTag = 'all';
        summary.textContent = 'Select a tag to list matching cards';
        resultsList.innerHTML = '';
        refreshTopMenuPanels();
        return;
      }

      hasTagMenu = true;
      if (card) card.classList.remove('hidden');
      const previousSelection = selectedTag;

      select.innerHTML = '<option value="all">🏷 Show All Tags</option>';
      Array.from(availableTags.values())
        .sort((left, right) => left.localeCompare(right))
        .forEach(tag => {
          const option = document.createElement('option');
          option.value = tag;
          option.textContent = `🏷 ${tag}`;
          if (normalizeTagValue(tag) === normalizeTagValue(previousSelection)) {
            option.selected = true;
          }
          select.appendChild(option);
        });

      if (previousSelection !== 'all' && !availableTags.has(normalizeTagValue(previousSelection))) {
        selectedTag = 'all';
        select.value = 'all';
      }

      updateTagResultsList(nodes);
      refreshTopMenuPanels();
    }

    function updateTagResultsList(nodes) {
      const summary = document.getElementById('tag-results-summary');
      const resultsList = document.getElementById('tag-results-list');

      if (!summary || !resultsList) return;

      if (selectedTag === 'all') {
        summary.textContent = 'Select a tag to list matching cards';
        resultsList.innerHTML = '<p class="text-slate-400 italic">All cards remain visible until you choose a tag.</p>';
        return;
      }

      const matches = nodes.filter(node => matchesSelectedPersona(node) && matchesSelectedTag(node));
      const matchCount = matches.length;
      summary.textContent = `${matchCount} card${matchCount === 1 ? '' : 's'} tagged #${selectedTag}`;

      if (matchCount === 0) {
        resultsList.innerHTML = '<p class="text-slate-400 italic">No cards match the selected tag.</p>';
        return;
      }

      resultsList.innerHTML = matches.map(node => `
        <button onclick="focusNodeByPath('${node.pathId}')" class="w-full text-left p-2 rounded-lg border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 hover:border-brand-200 dark:hover:border-brand-700 hover:bg-white dark:hover:bg-slate-900 transition-colors">
          <div class="flex items-center justify-between gap-2">
            <span class="truncate font-semibold text-slate-700 dark:text-slate-200" title="${escapeHtml(node.label)}">${escapeHtml(node.label)}</span>
            <span class="shrink-0 text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">${escapeHtml(node.type)}</span>
          </div>
        </button>
      `).join('');
    }

    // --- Entity filter ---------------------------------------------------------

    function nodeMatchesEntityFilter(node, filter = selectedEntityFilter) {
      if (filter === 'all' || !node.stateChanges) return false;
      const [entityId, stateId] = filter.split('.');
      return node.stateChanges.some(change => change.entity === entityId && (!stateId || change.state === stateId));
    }

    function updateEntityFilter(nodes) {
      const select = document.getElementById('entitySelect');
      const summary = document.getElementById('entity-results-summary');
      const resultsList = document.getElementById('entity-results-list');
      hasEntityMenu = currentEntities.length > 0;
      entityHighlight = null;
      if (!select || !summary || !resultsList) return;

      if (!hasEntityMenu) {
        selectedEntityFilter = 'all';
        select.innerHTML = '';
        resultsList.innerHTML = '';
        refreshTopMenuPanels();
        return;
      }

      const validValues = new Set(['all']);
      const options = ['<option value="all">Highlight: none</option>'];
      currentEntities.forEach(entity => {
        validValues.add(entity.id);
        const group = [`<option value="${escapeHtml(entity.id)}">${escapeHtml(entity.name)}: any state</option>`];
        entity.states.forEach(state => {
          validValues.add(`${entity.id}.${state.id}`);
          group.push(`<option value="${escapeHtml(`${entity.id}.${state.id}`)}">${escapeHtml(entity.name)} → ${escapeHtml(state.name)}</option>`);
        });
        options.push(`<optgroup label="${escapeHtml(entity.name)}${entity.source ? ` (${escapeHtml(entity.source)})` : ''}">${group.join('')}</optgroup>`);
      });
      select.innerHTML = options.join('');
      if (!validValues.has(selectedEntityFilter)) selectedEntityFilter = 'all';
      select.value = selectedEntityFilter;

      if (selectedEntityFilter === 'all') {
        summary.textContent = 'Pick an entity or state to highlight the nodes that change it';
        resultsList.innerHTML = currentEntities.map((entity, index) => `
          <button type="button" onclick="openStateMachine('${escapeHtml(entity.id)}')" class="w-full text-left p-2 rounded-lg border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 hover:border-teal-200 dark:hover:border-teal-700 transition-colors flex items-center justify-between gap-2">
            <span class="truncate font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(entity.name)}</span>
            <span class="shrink-0 text-[10px] text-slate-400">${entity.states.length} states · ${entity.transitions.length} transitions</span>
          </button>`).join('');
        refreshTopMenuPanels();
        return;
      }

      const matches = nodes.filter(node => nodeMatchesEntityFilter(node));
      const context = new Set();
      matches.forEach(node => {
        for (let current = node; current; current = current.parent) context.add(current.index);
      });
      entityHighlight = { matches: new Set(matches.map(node => node.index)), context };

      summary.textContent = `${matches.length} node${matches.length === 1 ? '' : 's'} in this document change it`;
      resultsList.innerHTML = matches.length === 0
        ? '<p class="text-slate-400 italic">No node in this document changes it. Other documents may: see the state machine view.</p>'
        : matches.map(node => {
          const changes = node.stateChanges
            .filter(change => nodeMatchesEntityFilter({ stateChanges: [change] }))
            .map(change => `${change.fromName ? `${escapeHtml(change.fromName)} → ` : ''}${escapeHtml(change.stateName)}`)
            .join(', ');
          return `
          <button type="button" onclick="focusNodeByPath('${node.pathId}')" class="w-full text-left p-2 rounded-lg border border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 hover:border-teal-200 dark:hover:border-teal-700 hover:bg-white dark:hover:bg-slate-900 transition-colors">
            <div class="flex items-center justify-between gap-2">
              <span class="truncate font-semibold text-slate-700 dark:text-slate-200" title="${escapeHtml(node.label)}">${escapeHtml(node.label)}</span>
              <span class="shrink-0 text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">${escapeHtml(node.type)}</span>
            </div>
            <div class="mt-0.5 text-[10px] text-teal-700 dark:text-teal-300 truncate">${changes}</div>
          </button>`;
        }).join('');
      refreshTopMenuPanels();
    }

    function setEntityFilter(value) {
      selectedEntityFilter = value;
      parseAndRender();
    }

    // --- State machine view ----------------------------------------------------

    // Where each entity's transitions and states are used, across every workspace document:
    // Map entityId -> { transitions: Map "from->to" -> items, states: Map stateId -> items,
    // undeclared: Map "from->to" -> items }. items: [{ path, nodeIndex, label, type, change }]
    function collectWorkspaceUsage() {
      syncActiveDocFromEditor();
      const usage = new Map();
      const entityUsage = entityId => {
        if (!usage.has(entityId)) usage.set(entityId, { transitions: new Map(), states: new Map(), undeclared: new Map() });
        return usage.get(entityId);
      };
      const add = (map, key, item) => {
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(item);
      };

      workspace.docs.forEach(doc => {
        let parsed;
        try {
          parsed = parseDocument(doc.text, { path: doc.path, resolveUse });
        } catch (error) {
          console.warn(`Could not parse ${doc.path}`, error);
          return;
        }
        if (parsed.error) return; // no tree, so no reliable state changes
        parsed.nodes.forEach(node => {
          (node.stateChanges || []).forEach(change => {
            const target = entityUsage(change.entity);
            const item = { path: doc.path, nodeIndex: node.index, label: node.label, type: node.type, change };
            add(target.states, change.state, item);
            if (change.transition) add(target.transitions, IAStateMachine.transitionKey(change.from, change.state), item);
            if (!change.valid) add(target.undeclared, IAStateMachine.transitionKey(change.from, change.state), item);
          });
        });
      });
      return usage;
    }

    function collectEntityUsage(entityId) {
      return collectWorkspaceUsage().get(entityId) || { transitions: new Map(), states: new Map(), undeclared: new Map() };
    }

    // --- Markdown export for agents ---------------------------------------------

    async function exportGlossaryMarkdown() {
      syncActiveDocFromEditor();
      const doc = getActiveDoc();
      const parsed = parseDocument(fullSyntaxText, { path: workspace.activePath || '', resolveUse });
      if (parsed.glossaryEntries.length === 0 && parsed.entities.length === 0) {
        window.alert('Nothing to export: this document has no terms, personas, elements or entities (its own or from use:).');
        return;
      }

      const sourcePath = doc ? doc.path : 'diagram.txt';
      const markdown = IAExport.buildGlossaryMarkdown({
        title: parsed.title,
        sourcePath,
        generatedOn: new Date().toISOString().slice(0, 10),
        glossaryEntries: parsed.glossaryEntries,
        entities: parsed.entities,
        usage: collectWorkspaceUsage()
      });
      const defaultPath = sourcePath.replace(/\.[^./]+$/, '') + '.md';

      if (workspace.mode === 'folder') {
        const target = window.prompt('Write the Markdown export to (path inside the folder)', defaultPath);
        if (!target || !WS.normalizePath(target)) return;
        const path = WS.normalizePath(target);
        if (WS.isDocumentName(path)) {
          window.alert('Choose a .md file name: .txt and .ia files are diagram documents.');
          return;
        }
        try {
          const handle = await WS.getFileHandleAtPath(workspace.dirHandle, path, true);
          await WS.writeFileHandle(handle, markdown);
          flashParsingBadge(`Exported ${WS.basename(path)}`);
        } catch (error) {
          window.alert(`Could not write "${path}": ${error.message}`);
        }
        return;
      }

      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      downloadBlob(blob, WS.basename(defaultPath));
    }

    function openStateMachine(entityId) {
      if (currentEntities.length === 0) return;
      const fromFilter = selectedEntityFilter !== 'all' ? selectedEntityFilter.split('.')[0] : null;
      const wanted = entityId || fromFilter || stateMachineEntityId;
      stateMachineEntityId = currentEntities.some(entity => entity.id === wanted) ? wanted : currentEntities[0].id;
      selectedStateMachineTransition = null;
      document.getElementById('stateMachineModal').classList.remove('hidden');
      renderStateMachine();
    }

    function closeStateMachine() {
      document.getElementById('stateMachineModal').classList.add('hidden');
    }

    function selectStateMachineEntity(entityId) {
      stateMachineEntityId = entityId;
      selectedStateMachineTransition = null;
      renderStateMachine();
    }

    function selectStateMachineTransition(index) {
      selectedStateMachineTransition = selectedStateMachineTransition === index ? null : index;
      renderStateMachine();
      const row = document.querySelector(`#sm-details [data-transition-row="${index}"]`);
      if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function selectStateMachineWildcard(index) {
      selectStateMachineTransition(`w${index}`);
    }

    function openEntityUsage(path, nodeIndex) {
      closeStateMachine();
      if (path !== workspace.activePath) switchToDocument(path);
      const node = activeNodes.find(candidate => candidate.index === nodeIndex);
      if (node) focusNodeByPath(node.pathId);
    }

    function renderUsageLinks(items) {
      if (!items || items.length === 0) return '<span class="text-slate-400 italic">not used</span>';
      return items.map(item => {
        const where = item.path !== workspace.activePath ? `<span class="text-slate-400">${escapeHtml(item.path)} › </span>` : '';
        return `<button type="button" onclick='openEntityUsage(${escapeHtml(JSON.stringify(item.path))}, ${item.nodeIndex})' class="block text-left whitespace-nowrap hover:underline text-brand-600 dark:text-brand-300">${where}${escapeHtml(item.label)}</button>`;
      }).join('');
    }

    // --- State machine as an image --------------------------------------------------

    let stateMachineImageSource = null; // { entity, layout } of the tab on screen

    const SM_IMAGE_SCALE = 2;
    const SM_IMAGE_TITLE_HEIGHT = 34;
    const SM_STYLE_PROPERTIES = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-size', 'font-weight', 'font-family', 'text-decoration'];

    // The SVG uses Tailwind classes, which an <img>/canvas cannot see. Render it
    // (without the selection highlight) in the live page so the current theme's
    // classes apply, copy the computed colours onto each element, then serialize.
    function buildStateMachineImageSvg() {
      if (!stateMachineImageSource) return null;
      const { entity, layout } = stateMachineImageSource;
      const dark = document.documentElement.classList.contains('dark');
      const background = dark ? '#0f172a' : '#ffffff';
      const titleColor = dark ? '#f1f5f9' : '#0f172a';
      const subtitleColor = dark ? '#a5b4fc' : '#4f46e5';

      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none;';
      host.innerHTML = IAStateMachine.renderStateMachineSvg(layout, {});
      document.body.appendChild(host);
      try {
        const svg = host.querySelector('svg');
        // Crop to what is drawn (states, edges, labels), with some padding.
        const box = svg.getBBox();
        const pad = 20;
        svg.querySelectorAll('*').forEach(element => {
          const computed = getComputedStyle(element);
          SM_STYLE_PROPERTIES.forEach(property => {
            const value = computed.getPropertyValue(property);
            if (value) element.style.setProperty(property, value);
          });
          element.removeAttribute('class');
          element.removeAttribute('onclick');
        });

        const width = Math.ceil(Math.max(box.width + pad * 2, 240));
        const height = Math.ceil(box.height + pad + SM_IMAGE_TITLE_HEIGHT + 8);
        const ns = 'http://www.w3.org/2000/svg';
        const content = document.createElementNS(ns, 'g');
        content.setAttribute('transform', `translate(${(pad - box.x).toFixed(1)} ${(SM_IMAGE_TITLE_HEIGHT + 8 - box.y).toFixed(1)})`);
        [...svg.childNodes].forEach(child => { if (child.nodeName !== 'defs') content.appendChild(child); });

        const backgroundRect = document.createElementNS(ns, 'rect');
        backgroundRect.setAttribute('width', width);
        backgroundRect.setAttribute('height', height);
        backgroundRect.setAttribute('fill', background);
        const title = document.createElementNS(ns, 'text');
        title.setAttribute('x', pad);
        title.setAttribute('y', 24);
        title.setAttribute('font-size', '15');
        title.setAttribute('font-weight', '700');
        title.setAttribute('fill', titleColor);
        title.textContent = entity.name;
        if (entity.code) {
          const code = document.createElementNS(ns, 'tspan');
          code.setAttribute('dx', '10');
          code.setAttribute('font-size', '11');
          code.setAttribute('font-weight', '400');
          code.setAttribute('font-family', 'ui-monospace, monospace');
          code.setAttribute('fill', subtitleColor);
          code.textContent = entity.code;
          title.appendChild(code);
        }

        svg.setAttribute('width', width);
        svg.setAttribute('height', height);
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        svg.insertBefore(backgroundRect, svg.querySelector('defs').nextSibling);
        svg.appendChild(title);
        svg.appendChild(content);
        return { svg: new XMLSerializer().serializeToString(svg), width, height, name: entity.name };
      } finally {
        host.remove();
      }
    }

    function stateMachinePngBlob() {
      const image = buildStateMachineImageSvg();
      if (!image) return Promise.reject(new Error('No state machine on screen.'));
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(image.width * SM_IMAGE_SCALE);
          canvas.height = Math.ceil(image.height * SM_IMAGE_SCALE);
          const context = canvas.getContext('2d');
          context.scale(SM_IMAGE_SCALE, SM_IMAGE_SCALE);
          context.drawImage(img, 0, 0, image.width, image.height);
          canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Could not create the image.'))), 'image/png');
        };
        img.onerror = () => reject(new Error('Could not draw the state machine.'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(image.svg);
      });
    }

    function stateMachineFileName(extension) {
      const name = stateMachineImageSource ? slugify(stateMachineImageSource.entity.name) || 'entity' : 'entity';
      return `${name}-state-machine.${extension}`;
    }

    function flashStateMachineButton(id, text) {
      const button = document.getElementById(id);
      if (!button) return;
      const label = button.querySelector('[data-label]');
      const original = label.textContent;
      label.textContent = text;
      setTimeout(() => { label.textContent = original; }, 1600);
    }

    async function copyStateMachineImage() {
      try {
        if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('unsupported');
        // Pass the promise straight to ClipboardItem: Safari needs the write to start
        // inside the click handler.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': stateMachinePngBlob() })]);
        flashStateMachineButton('btn-sm-copy', 'Copied');
      } catch (error) {
        console.warn('Copy image failed', error);
        try {
          downloadBlob(await stateMachinePngBlob(), stateMachineFileName('png'));
          flashStateMachineButton('btn-sm-copy', 'Downloaded');
        } catch (downloadError) {
          window.alert(`Could not copy the image: ${downloadError.message}`);
        }
      }
    }

    async function downloadStateMachineImage(format) {
      try {
        if (format === 'svg') {
          const image = buildStateMachineImageSvg();
          if (!image) return;
          downloadBlob(new Blob([image.svg], { type: 'image/svg+xml;charset=utf-8' }), stateMachineFileName('svg'));
        } else {
          downloadBlob(await stateMachinePngBlob(), stateMachineFileName('png'));
        }
      } catch (error) {
        window.alert(`Could not export the image: ${error.message}`);
      }
    }

    function renderStateMachine() {
      const entity = currentEntities.find(candidate => candidate.id === stateMachineEntityId);
      const tabs = document.getElementById('sm-tabs');
      const diagram = document.getElementById('sm-diagram');
      const details = document.getElementById('sm-details');
      if (!entity || !tabs || !diagram || !details) return;

      tabs.innerHTML = currentEntities.map(candidate => `
        <button type="button" onclick="selectStateMachineEntity('${escapeHtml(candidate.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${candidate.id === entity.id ? 'bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}">${escapeHtml(candidate.name)}</button>
      `).join('');

      const usage = collectEntityUsage(entity.id);
      const createdBy = new Map();
      currentEntities.forEach(other => other.transitions.forEach(transition => {
        (transition.creates || []).filter(target => target.entity === entity.id).forEach(target => {
          if (!createdBy.has(target.state)) createdBy.set(target.state, []);
          if (!createdBy.get(target.state).includes(other.name)) createdBy.get(target.state).push(other.name);
        });
      }));

      const layout = IAStateMachine.layoutStateMachine(entity, {
        usedTransitions: new Set(usage.transitions.keys()),
        createdBy
      });
      stateMachineImageSource = { entity, layout };
      diagram.innerHTML = `<div class="p-2 min-w-max">${IAStateMachine.renderStateMachineSvg(layout, {
        onTransitionClick: 'selectStateMachineTransition',
        onWildcardClick: 'selectStateMachineWildcard',
        selectedTransition: selectedStateMachineTransition
      })}</div>`;

      const stateName = id => (entity.states.find(state => state.id === id) || { name: id || '?' }).name;
      const header = `
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
          <h4 class="text-sm font-bold text-slate-900 dark:text-white">${escapeHtml(entity.name)}</h4>
          ${entity.code ? `<code class="font-mono text-indigo-600 dark:text-indigo-300">${escapeHtml(entity.code)}</code>` : ''}
          ${entity.source ? `<span class="text-slate-400 flex items-center gap-0.5"><span class="material-symbols-outlined text-[12px]">link</span>from ${escapeHtml(entity.source)}</span>` : ''}
          ${entity.description ? `<span class="text-slate-500 dark:text-slate-400">${escapeHtml(entity.description)}</span>` : ''}
        </div>`;

      const createsText = creates => (creates || []).map(target => {
        const targetEntity = currentEntities.find(candidate => candidate.id === target.entity);
        const targetState = targetEntity && targetEntity.states.find(state => state.id === target.state);
        return `${escapeHtml(targetEntity ? targetEntity.name : target.entity)} → ${escapeHtml(targetState ? targetState.name : target.state)}`;
      }).join(', ');
      // "* -> state" declarations: one row each, with the states they start from.
      const wildcardRows = (entity.wildcards || []).map((wildcard, index) => {
        const selectionKey = `w${index}`;
        const isSelected = selectedStateMachineTransition === selectionKey;
        const items = wildcard.from.flatMap(fromId => usage.transitions.get(IAStateMachine.transitionKey(fromId, wildcard.to)) || []);
        const except = wildcard.except.length > 0 ? ` (except ${wildcard.except.map(stateName).join(', ')})` : '';
        return `
          <tr data-transition-row="${selectionKey}" onclick="selectStateMachineTransition('${selectionKey}')" class="cursor-pointer align-top border-t border-slate-100 dark:border-slate-700 ${isSelected ? 'bg-indigo-50 dark:bg-slate-700/60' : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'}">
            <td class="py-1.5 pr-3"><span class="font-semibold whitespace-nowrap"><em>Any state</em> → ${escapeHtml(stateName(wildcard.to))}</span>
              <div class="text-[10px] text-slate-500 dark:text-slate-400">from ${escapeHtml(wildcard.from.map(stateName).join(', '))}${escapeHtml(except)}</div></td>
            <td class="py-1.5 pr-3">${escapeHtml(wildcard.on || '')}</td>
            <td class="py-1.5 pr-3">${escapeHtml((wildcard.personas || []).join(', '))}</td>
            <td class="py-1.5 pr-3">${createsText(wildcard.creates)}</td>
            <td class="py-1.5" onclick="event.stopPropagation()">${renderUsageLinks(items.length ? items : undefined)}</td>
          </tr>`;
      }).join('');

      const transitionRows = entity.transitions.map((transition, index) => {
        if (!transition.from || !transition.to || transition.wildcardTo) return '';
        const key = IAStateMachine.transitionKey(transition.from, transition.to);
        const isSelected = selectedStateMachineTransition === index;
        const creates = (transition.creates || []).map(target => {
          const targetEntity = currentEntities.find(candidate => candidate.id === target.entity);
          const targetState = targetEntity && targetEntity.states.find(state => state.id === target.state);
          return `${escapeHtml(targetEntity ? targetEntity.name : target.entity)} → ${escapeHtml(targetState ? targetState.name : target.state)}`;
        }).join(', ');
        return `
          <tr data-transition-row="${index}" onclick="selectStateMachineTransition(${index})" class="cursor-pointer align-top border-t border-slate-100 dark:border-slate-700 ${isSelected ? 'bg-indigo-50 dark:bg-slate-700/60' : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'}">
            <td class="py-1.5 pr-3 font-semibold whitespace-nowrap">${escapeHtml(stateName(transition.from))} → ${escapeHtml(stateName(transition.to))}</td>
            <td class="py-1.5 pr-3">${escapeHtml(transition.on || '')}</td>
            <td class="py-1.5 pr-3">${escapeHtml((transition.personas || []).join(', '))}</td>
            <td class="py-1.5 pr-3">${creates}</td>
            <td class="py-1.5" onclick="event.stopPropagation()">${renderUsageLinks(usage.transitions.get(key))}</td>
          </tr>`;
      }).join('') + wildcardRows;

      const stateRows = entity.states.map(state => {
        const replacement = state.replacedBy && entity.states.find(candidate => candidate.id === state.replacedBy);
        const markers = [state.initial ? 'initial' : '', state.terminal ? 'terminal' : '',
          state.deprecated ? (replacement ? `deprecated: use ${replacement.name}` : 'deprecated') : '',
          createdBy.has(state.id) ? `created by ${createdBy.get(state.id).join(', ')}` : ''].filter(Boolean).join(', ');
        return `
          <tr class="align-top border-t border-slate-100 dark:border-slate-700">
            <td class="py-1.5 pr-3 font-semibold ${state.deprecated ? 'line-through text-slate-400' : ''}">${escapeHtml(state.name)}</td>
            <td class="py-1.5 pr-3"><code class="font-mono text-indigo-600 dark:text-indigo-300">${escapeHtml(state.code || '')}</code></td>
            <td class="py-1.5 pr-3 text-slate-500 dark:text-slate-400">${escapeHtml(markers)}</td>
            <td class="py-1.5">${renderUsageLinks(usage.states.get(state.id))}</td>
          </tr>`;
      }).join('');

      const undeclared = [...usage.undeclared.entries()].map(([key, items]) => {
        const [from, to] = key.split('->');
        return `<li><strong>${escapeHtml(stateName(from))} → ${escapeHtml(stateName(to))}</strong>: ${renderUsageLinks(items).replace(/class="block /g, 'class="inline mr-2 ')}</li>`;
      }).join('');

      const th = text => `<th class="text-left font-semibold text-[10px] uppercase tracking-wider text-slate-400 pb-1 pr-3">${text}</th>`;
      details.innerHTML = `
        ${header}
        ${undeclared ? `<div class="mb-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-amber-800 dark:text-amber-200">
          <p class="font-semibold mb-1">Flows change this entity's state without a declared transition:</p><ul class="space-y-1">${undeclared}</ul></div>` : ''}
        <div class="space-y-6">
          <div>
            <p class="font-bold mb-1">Transitions</p>
            <table class="w-full"><thead><tr>${th('Transition')}${th('Event')}${th('Personas')}${th('Creates')}${th('Used in')}</tr></thead><tbody>${transitionRows || '<tr><td class="text-slate-400 italic">No transitions declared.</td></tr>'}</tbody></table>
          </div>
          <div>
            <p class="font-bold mb-1">States</p>
            <table class="w-full"><thead><tr>${th('State')}${th('Code')}${th('')}${th('Set in')}</tr></thead><tbody>${stateRows}</tbody></table>
          </div>
        </div>`;
    }

    function setPersonaFilter(value) {
      selectedPersona = value;
      parseAndRender();
    }

    function setTagFilter(value) {
      selectedTag = value;
      parseAndRender();
    }

    // --- Layout & Rendering Algorithm ---
    function renderTree(roots) {
      const gBranches = document.getElementById('tree-branches');
      const gNodes = document.getElementById('tree-nodes');
      const gCrossConnections = document.getElementById('cross-connections');
      const gNavConnections = document.getElementById('nav-connections');

      if (!gBranches || !gNodes || !gCrossConnections || !gNavConnections) return;

      // Clear layers
      gBranches.innerHTML = '';
      gNodes.innerHTML = '';
      gCrossConnections.innerHTML = '';
      gNavConnections.innerHTML = '';

      if (roots.length === 0) return;

      // Track layouts
      const leafTracker = { count: 0, cursor: 40, previousLeaf: null };
      
      // Calculate coordinates dynamically respecting expanded/collapsed and persona states
      roots.forEach(root => {
        assignPositions(root, 0, leafTracker);
      });

      // Render hierarchical connectors/branches
      roots.forEach(root => {
        drawBranches(root, gBranches);
      });

      // Render physical interactive cards (filtering out hidden ones)
      activeNodes.forEach(node => {
        if (!node.hidden) {
          drawNodeCard(node, gNodes);
        }
      });

      // Find and Render cross connection links between reusable fields of same ID
      drawSharedConnections(gCrossConnections);

      // Find and Render navigation pointer links (href pointers)
      drawNavigationConnections(gNavConnections);

      // Dynamically adapt global expand/collapse tooltips
      const btnExpand = document.getElementById('btn-global-expand');
      const btnCollapse = document.getElementById('btn-global-collapse');
      if (btnExpand && btnCollapse) {
        if (selectedNodePathId) {
          const selectedNode = activeNodes.find(n => n.pathId === selectedNodePathId);
          const label = selectedNode ? `"${selectedNode.label}"` : 'Selected Element';
          btnExpand.setAttribute('title', `Expand Selected Branch: ${label}`);
          btnCollapse.setAttribute('title', `Collapse Selected Branch: ${label}`);
          btnExpand.classList.add('text-indigo-500', 'dark:text-indigo-400');
          btnCollapse.classList.add('text-indigo-500', 'dark:text-indigo-400');
        } else {
          btnExpand.setAttribute('title', 'Expand All (Whole Model)');
          btnCollapse.setAttribute('title', 'Collapse All (Whole Model)');
          btnExpand.classList.remove('text-indigo-500', 'dark:text-indigo-400');
          btnCollapse.classList.remove('text-indigo-500', 'dark:text-indigo-400');
        }
      }
    }

    // Positioning algorithm - optimized to prevent trailing hidden elements from counting as visible leaves
    // Packed extremely close together to offer compact layout sizing!
    function assignPositions(node, depth, tracker) {
      // 1. If an ancestor is collapsed, or this node doesn't match active personas, flag as hidden
      if (isNodeHidden(node) || !matchesActiveFilters(node)) {
        node.hidden = true;
        return;
      }
      node.hidden = false;
      node.depth = depth;

      // 2. Identify visible children that match the active quick filters and are not collapsed
      const visibleChildrenByFilter = node.children.filter(child => matchesActiveFilters(child));
      const hasVisibleChildren = visibleChildrenByFilter.length > 0 && !collapsedPaths.has(node.pathId);

      const dimensions = getNodeDimensions(node.type);
      node.width = dimensions.width;
      node.height = dimensions.height;

      if (!hasVisibleChildren) {
        // If node has no visible child branches (or is collapsed), it acts as a visual leaf terminal
        node.leafIndex = tracker.count;
        tracker.count += 1;
        placeLeafNode(node, depth, tracker);
      } else {
        // Recursively position active child paths ONLY
        node.children.forEach(child => {
          assignPositions(child, depth + 1, tracker);
        });

        // 3. Center this node precisely between its VISIBLE child cards
        const visibleChildren = node.children.filter(c => !c.hidden);
        if (visibleChildren.length > 0) {
          const firstChild = visibleChildren[0];
          const lastChild = visibleChildren[visibleChildren.length - 1];
          const firstChildCenterY = firstChild.y + (firstChild.height / 2);
          const lastChildCenterY = lastChild.y + (lastChild.height / 2);
          const firstChildCenterX = firstChild.x + (firstChild.width / 2);
          const lastChildCenterX = lastChild.x + (lastChild.width / 2);

          if (orientation === 'horizontal') {
            node.x = depth * getLayoutDepthStep() + 50;
            node.y = ((firstChildCenterY + lastChildCenterY) / 2) - (node.height / 2);
          } else {
            node.x = ((firstChildCenterX + lastChildCenterX) / 2) - (node.width / 2);
            node.y = depth * getLayoutDepthStep() + 40;
          }
        } else {
          // Fallback if children calculated as hidden during recursive resolution
          node.leafIndex = tracker.count;
          tracker.count += 1;
          placeLeafNode(node, depth, tracker);
        }
      }
    }

    // Draws hierarchical layout branch connectors
    function drawBranches(node, svgGroup) {
      if (node.hidden || collapsedPaths.has(node.pathId)) return;

      // Draw the VisVocab choice-semantics badge at the output of branch/selector/cluster nodes.
      const choiceBadge = getChoiceBadgeSpec(node.type);
      if (choiceBadge && node.children.some(c => !c.hidden)) {
        drawChoiceBadge(node, choiceBadge, svgGroup);
      }

      node.children.forEach(child => {
        if (child.hidden) return;
        
        let pathData = '';
        let startX = 0;
        let startY = 0;
        let endX = 0;
        let endY = 0;
        if (orientation === 'horizontal') {
          startX = node.x + node.width;
          startY = node.y + (node.height / 2);
          endX = child.x;
          endY = child.y + (child.height / 2);
          const horizontalGap = Math.max(0, endX - startX);
          const bendOffset = Math.max(14, Math.min(40, horizontalGap / 2));
          const cpX1 = startX + bendOffset;
          const cpX2 = endX - bendOffset;
          pathData = `M ${startX} ${startY} C ${cpX1} ${startY}, ${cpX2} ${endY}, ${endX} ${endY}`;
        } else {
          startX = node.x + (node.width / 2);
          startY = node.y + node.height;
          endX = child.x + (child.width / 2);
          endY = child.y;
          const verticalGap = Math.max(0, endY - startY);
          const bendOffset = Math.max(14, Math.min(32, verticalGap / 2));
          const cpY1 = startY + bendOffset;
          const cpY2 = endY - bendOffset;
          pathData = `M ${startX} ${startY} C ${startX} ${cpY1}, ${endX} ${cpY2}, ${endX} ${endY}`;
        }

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', pathData);
        const conditionalConnector = isConditionalConnector(node, child);
        const navigationConnector = isFlowNavigationNodeType(node.type) || isFlowNavigationNodeType(child.type);
        // Non-exclusive selector paths (dashed cyan) vs. "presented together" cluster paths (solid fuchsia).
        const selectorOutgoing = node.type === 'selector';
        const clusterOutgoing = node.type === 'cluster' && !isConditionalNodeType(child.type);

        let strokeClass;
        if (clusterOutgoing) {
          strokeClass = 'stroke-fuchsia-400 dark:stroke-fuchsia-600';
        } else if (selectorOutgoing) {
          strokeClass = 'stroke-cyan-400 dark:stroke-cyan-600';
        } else if (navigationConnector) {
          strokeClass = 'stroke-indigo-300 dark:stroke-indigo-600';
        } else {
          strokeClass = 'stroke-slate-300 dark:stroke-slate-600';
        }
        path.setAttribute('class', `${strokeClass} fill-none transition-all`);
        path.setAttribute('stroke-width', (conditionalConnector || clusterOutgoing) ? '2' : '1.5');
        if (conditionalConnector) {
          path.setAttribute('stroke-dasharray', '6,4');
        }
        if (shouldRenderArrowHead(node, child)) {
          path.setAttribute('marker-end', document.documentElement.classList.contains('dark') ? 'url(#arrow-dark)' : 'url(#arrow)');
        }
        svgGroup.appendChild(path);

        const connectorLabel = getConnectorLabel(child);
        if (connectorLabel) {
          const labelGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          const labelX = (startX + endX) / 2;
          const labelY = orientation === 'horizontal' ? ((startY + endY) / 2) - 10 : ((startY + endY) / 2) - 12;
          const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          text.setAttribute('x', String(labelX));
          text.setAttribute('y', String(labelY));
          text.setAttribute('text-anchor', 'middle');
          text.setAttribute('dominant-baseline', 'middle');
          text.setAttribute('font-size', '10');
          text.setAttribute('font-weight', '700');
          // Selector paths are non-exclusive -> tint their condition pills cyan to distinguish
          // from a branch's mutually-exclusive (rose) paths.
          let textClass, rectClass;
          if (selectorOutgoing && child.condition) {
            textClass = 'fill-cyan-700 dark:fill-cyan-300';
            rectClass = 'fill-cyan-50 dark:fill-cyan-950/90 stroke-cyan-200 dark:stroke-cyan-800';
          } else if (child.condition) {
            textClass = 'fill-rose-600 dark:fill-rose-300';
            rectClass = 'fill-rose-50 dark:fill-rose-950/90 stroke-rose-200 dark:stroke-rose-800';
          } else {
            textClass = 'fill-sky-600 dark:fill-sky-300';
            rectClass = 'fill-sky-50 dark:fill-sky-950/90 stroke-sky-200 dark:stroke-sky-800';
          }
          text.setAttribute('class', textClass);
          text.textContent = connectorLabel;

          const estimatedWidth = Math.max(44, connectorLabel.length * 6.5 + 12);
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          rect.setAttribute('x', String(labelX - estimatedWidth / 2));
          rect.setAttribute('y', String(labelY - 9));
          rect.setAttribute('width', String(estimatedWidth));
          rect.setAttribute('height', '18');
          rect.setAttribute('rx', '9');
          rect.setAttribute('class', rectClass);

          labelGroup.appendChild(rect);
          labelGroup.appendChild(text);
          svgGroup.appendChild(labelGroup);
        }

        drawBranches(child, svgGroup);
      });
    }

    // Small pill rendered at the output of a branch/selector/cluster node describing how many
    // of its downstream paths are presented (VisVocab choice semantics).
    function drawChoiceBadge(node, spec, svgGroup) {
      let cx, cy;
      if (orientation === 'horizontal') {
        cx = node.x + node.width + 4;
        cy = node.y + (node.height / 2) - 15;
      } else {
        cx = node.x + node.width / 2 + 18;
        cy = node.y + node.height + 4;
      }

      const badgeWidth = Math.max(30, spec.text.length * 6 + 14);
      const badgeHeight = 15;

      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', String(cx));
      rect.setAttribute('y', String(cy - badgeHeight / 2));
      rect.setAttribute('width', String(badgeWidth));
      rect.setAttribute('height', String(badgeHeight));
      rect.setAttribute('rx', '7.5');
      rect.setAttribute('class', `${spec.pill} transition-all`);

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', String(cx + badgeWidth / 2));
      text.setAttribute('y', String(cy + 0.5));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'middle');
      text.setAttribute('font-size', '9');
      text.setAttribute('font-weight', '700');
      text.setAttribute('letter-spacing', '0.02em');
      text.setAttribute('class', spec.label);
      text.textContent = spec.text;

      group.appendChild(rect);
      group.appendChild(text);
      svgGroup.appendChild(group);
    }

    // Toggle Collapse of parent node
    function toggleNodeCollapse(pathId) {
      if (collapsedPaths.has(pathId)) {
        collapsedPaths.delete(pathId);
      } else {
        collapsedPaths.add(pathId);
      }
      parseAndRender();
    }

    // Pan viewport smoothly to focus on an arbitrary Node ID string
    function scrollToNodeId(targetId) {
      if (!targetId) return;
      const target = activeNodes.find(n => n.id === targetId && !n.hidden);
      if (target) {
        centerOnNode(target);
        selectNode(target.pathId);
      }
    }

    // Creates interactive styled SVG visual boxes for tree nodes
    function drawNodeCard(node, svgGroup) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(${node.x}, ${node.y})`);
      g.setAttribute('class', 'group node-transition');
      g.setAttribute('id', `dom-node-${node.index}`);

      const spec = getFlowNodeSpec(node);
      const isStructural = isStructuralNodeType(node.type);
      const isSpecialFlowNode = isSpecialFlowNodeType(node.type);

      // Handle custom statuses
      let statusStyle = '';
      let badgeHtml = '';
      if (node.status && node.status !== 'default') {
        switch (node.status) {
          case 'success':
            statusStyle = 'ring-2 ring-emerald-500/50 shadow-md shadow-emerald-500/5';
            badgeHtml = `<span class="bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">Success</span>`;
            break;
          case 'warning':
            statusStyle = 'ring-2 ring-amber-500/50 shadow-md shadow-emerald-500/5';
            badgeHtml = `<span class="bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">Warning</span>`;
            break;
          case 'danger':
            statusStyle = 'ring-2 ring-rose-500/50 shadow-md shadow-rose-500/5';
            badgeHtml = `<span class="bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">Danger</span>`;
            break;
          case 'error':
            statusStyle = 'ring-2 ring-red-500/60 shadow-md shadow-red-500/10 dark:ring-red-500/80';
            badgeHtml = `<span class="bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider">Error</span>`;
            break;
          case 'info':
            statusStyle = 'ring-2 ring-sky-500/50 shadow-md shadow-sky-500/5';
            badgeHtml = `<span class="bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">Info</span>`;
            break;
          case 'draft':
            statusStyle = 'opacity-65 border-dashed border-2';
            badgeHtml = `<span class="bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase">Draft</span>`;
            break;
        }
      }

      // Entity filter: highlight nodes that change the entity, dim unrelated ones
      if (entityHighlight) {
        if (entityHighlight.matches.has(node.index)) {
          statusStyle += ' ring-2 ring-teal-500 shadow-lg shadow-teal-500/20';
        } else if (!entityHighlight.context.has(node.index)) {
          g.setAttribute('opacity', '0.25');
        }
      }

      // Selection override styling
      const isSelected = (selectedNodePathId === node.pathId);
      if (isSelected) {
        statusStyle += ' ring-4 ring-brand-500/80 shadow-indigo-500/10 shadow-xl z-40';
      }

      const totalInstances = activeNodes.filter(n => n.id === node.id).length;
      const isReused = totalInstances > 1 && node.hasCustomId;
      const sharedIndicatorHtml = isReused 
        ? `<div class="flex items-center space-x-0.5 text-indigo-500 dark:text-indigo-400 font-semibold text-[9px]" title="This unique field is reused across your tree.">
             <span class="material-symbols-outlined text-[14px]">link</span>
             <span>x${totalInstances}</span>
           </div>`
        : '';

      // Inline Expand / Collapse button on parent nodes
      let collapseBtnHtml = '';
      let floatingCollapseBtnHtml = '';
      if (node.children.length > 0) {
        const isCollapsed = collapsedPaths.has(node.pathId);
        collapseBtnHtml = `
          <button onclick="event.stopPropagation(); toggleNodeCollapse('${node.pathId}')" 
                  class="p-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 transition-all flex items-center justify-center text-slate-500 dark:text-slate-300 shrink-0" 
                  title="${isCollapsed ? 'Expand Children' : 'Collapse Children'}">
            <span class="material-symbols-outlined text-[16px]">${isCollapsed ? 'expand_content' : 'collapse_content'}</span>
          </button>
        `;
        floatingCollapseBtnHtml = `
          <button onclick="event.stopPropagation(); toggleNodeCollapse('${node.pathId}')" 
                  class="p-1 rounded-full border border-slate-300/90 dark:border-slate-500 bg-white/95 dark:bg-slate-900/95 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-lg backdrop-blur-sm transition-all flex items-center justify-center text-slate-700 dark:text-slate-100 shrink-0" 
                  title="${isCollapsed ? 'Expand Children' : 'Collapse Children'}">
            <span class="material-symbols-outlined text-[16px]">${isCollapsed ? 'expand_content' : 'collapse_content'}</span>
          </button>
        `;
      }

      // Flags pill badges
      let flagsHtml = '';
      const stateChanges = node.stateChanges || [];
      if ((node.flags && node.flags.length > 0) || stateChanges.length > 0) {
        flagsHtml = `<div class="flex flex-wrap gap-1">
          ${stateChanges.map(renderStateChangePill).join('')}
          ${(node.flags || []).map(f => `<span class="bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-1 py-0.5 rounded text-[8px] font-medium tracking-wide font-sans">#${escapeHtml(f)}</span>`).join('')}
        </div>`;
      }

      // Render personas limit constraints directly in card body
      let personasHtml = '';
      if (node.personas && node.personas.length > 0) {
        personasHtml = `
          <div class="flex items-center space-x-1 text-[8px] text-indigo-500 dark:text-indigo-400 font-bold truncate max-w-[140px]" title="Access Persona: ${node.personas.join(', ')}">
            <span class="material-symbols-outlined text-[10px] shrink-0 mr-0.5">person</span>
            <span class="truncate">${node.personas.join(', ')}</span>
          </div>
        `;
      }

      // Display Helper Info Icon with hover tooltip when comments exist
      let commentHtml = '';
      const nodeDiagnostics = diagnosticsByNodeIndex.get(node.index);
      if (nodeDiagnostics) {
        commentHtml += `
          <span class="material-symbols-outlined text-[14px] text-amber-500 shrink-0 cursor-help select-none"
                title="${escapeHtml(nodeDiagnostics.map(diagnostic => diagnostic.message).join('\n'))}">
            warning
          </span>
        `;
      }
      if (node.comment) {
        const escapedComment = escapeHtml(node.comment);
        commentHtml += `
          <span class="material-symbols-outlined text-[14px] text-slate-400 dark:text-slate-500 hover:text-indigo-500 dark:hover:text-indigo-400 shrink-0 cursor-help select-none transition-colors" 
                title="${escapedComment}">
            info
          </span>
        `;
      }

      // Navigation href quick jump button on card
      let hrefLinkHtml = '';
      if (node.href) {
        hrefLinkHtml = `
          <button onclick="event.stopPropagation(); scrollToNodeId('${node.href}')" 
                  class="p-0.5 rounded bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 transition-colors flex items-center justify-center shrink-0" 
                  title="Follow navigation path to: ${escapeHtml(node.href)}">
            <span class="material-symbols-outlined text-[13px]">arrow_right_alt</span>
          </button>
        `;
      }

      const foreignObject = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
      foreignObject.setAttribute('width', String(node.width));
      const extraForeignObjectHeight = flagsHtml
        ? (isSpecialFlowNode ? 58 : 32)
        : (isSpecialFlowNode ? 44 : 25);
      foreignObject.setAttribute('height', String(node.height + extraForeignObjectHeight));

      // Design distinct layout profiles based on Structural nodes (Page/Group) vs Slim Leaf nodes
      let cardInnerHtml = '';

      if (isSpecialFlowNode) {
        const shapeStyle = [
          `height: ${node.height}px`,
          'display: flex',
          'align-items: center',
          'justify-content: center',
          'text-align: center',
          'padding: 10px',
          `border-radius: ${spec.borderRadius}`,
          spec.clipPath ? `clip-path: ${spec.clipPath}` : '',
          spec.clipPath ? `-webkit-clip-path: ${spec.clipPath}` : ''
        ].filter(Boolean).join('; ');

        const topBadgeHtml = node.condition
          ? `<div class="absolute top-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/90 border border-rose-200 dark:border-rose-800 text-[8px] font-bold text-rose-600 dark:text-rose-300 max-w-[120px] truncate z-10">${escapeHtml(node.condition)}</div>`
          : (node.action
            ? `<div class="absolute top-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/90 border border-sky-200 dark:border-sky-800 text-[8px] font-bold text-sky-600 dark:text-sky-300 max-w-[120px] truncate z-10">${escapeHtml(node.action)}</div>`
            : '');

        cardInnerHtml = `
          <div xmlns="http://www.w3.org/1999/xhtml" class="relative w-full h-full overflow-visible">
            ${topBadgeHtml}
            <div class="w-full border ${spec.border} ${spec.bg} ${statusStyle} shadow-sm dark:shadow-slate-950/20 cursor-pointer relative overflow-hidden" 
                style="${shapeStyle}"
                onclick="handleNodeClick(event, '${node.pathId}', ${node.lineStart}, ${node.lineEnd})"
                onmouseenter="handleNodeHover('${node.id}', true)" 
                onmouseleave="handleNodeHover('${node.id}', false)">
             <div class="flex flex-col items-center justify-center gap-1 w-full h-full px-2">
               <span class="material-symbols-outlined text-[18px] ${spec.typeClass}">${spec.icon}</span>
               ${node.label ? `<span class="font-bold text-[10px] leading-tight ${spec.labelClass} max-w-full break-words">${escapeHtml(node.label)}</span>` : ''}
               <span class="text-[8px] uppercase font-mono tracking-wide ${spec.typeClass}">${escapeHtml(node.type)}</span>
             </div>
             <div class="absolute top-2 right-2 flex items-center space-x-1">
               ${commentHtml}
               ${hrefLinkHtml}
             </div>
             ${sharedIndicatorHtml ? `<div class="absolute bottom-1.5 left-2">${sharedIndicatorHtml}</div>` : ''}
            </div>
            ${flagsHtml ? `<div class="absolute left-3 right-3" style="top: ${node.height + 6}px">${flagsHtml}</div>` : ''}
            ${floatingCollapseBtnHtml ? `<div class="absolute top-1/2 right-1 z-30 -translate-y-1/2">${floatingCollapseBtnHtml}</div>` : ''}
          </div>
        `;
      } else if (isStructural) {
        // High Contrast structural layout with extra room for persona metadata
        cardInnerHtml = `
          <div xmlns="http://www.w3.org/1999/xhtml" class="p-2 rounded-xl border ${spec.border} ${spec.bg} ${statusStyle} select-none shadow-sm relative group-hover:shadow-lg dark:shadow-slate-950/20 cursor-pointer" 
              style="height: 76px; display: flex; flex-direction: column; justify-content: space-between;"
               onclick="handleNodeClick(event, '${node.pathId}', ${node.lineStart}, ${node.lineEnd})"
               onmouseenter="handleNodeHover('${node.id}', true)" 
               onmouseleave="handleNodeHover('${node.id}', false)">
             
            <div class="absolute left-0 top-2 bottom-2 w-1 rounded-r-md ${spec.accent}"></div>
             
            <div class="flex items-start justify-between w-full overflow-hidden">
              <div class="flex flex-col truncate pr-2 w-full">
                <div class="flex items-center space-x-1.5 truncate w-full">
                  <span class="material-symbols-outlined text-[15px] text-slate-500">${spec.icon}</span>
                  <span class="font-bold text-[10px] truncate ${spec.labelClass}" title="${escapeHtml(node.label)}">${escapeHtml(node.label)}</span>
                  ${commentHtml}
                  ${hrefLinkHtml}
                </div>
                ${personasHtml}
              </div>
              ${sharedIndicatorHtml}
            </div>

            <div class="flex items-center justify-between mt-auto w-full">
              <span class="text-[8px] font-mono font-medium ${spec.typeClass} uppercase">${escapeHtml(node.type)}</span>
              <div class="flex items-center space-x-1.5 font-sans">
                ${badgeHtml}
                ${collapseBtnHtml}
              </div>
            </div>
            
            <!-- Flags Overlay positioned cleanly at bottom -->
            ${flagsHtml ? `<div class="absolute -bottom-3 left-2 right-2">${flagsHtml}</div>` : ''}
          </div>
        `;
      } else {
        // Compact leaf layout with room for tags and filter metadata
        cardInnerHtml = `
          <div xmlns="http://www.w3.org/1999/xhtml" class="p-2 rounded-lg border ${spec.border} ${spec.bg} ${statusStyle} select-none shadow-sm relative group-hover:shadow-lg dark:shadow-slate-950/20 cursor-pointer animate-none overflow-visible" 
               style="height: 44px; display: flex; align-items: center;"
               onclick="handleNodeClick(event, '${node.pathId}', ${node.lineStart}, ${node.lineEnd})"
               onmouseenter="handleNodeHover('${node.id}', true)" 
               onmouseleave="handleNodeHover('${node.id}', false)">
            
            <div class="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-md ${spec.accent}"></div>
            
            <div class="flex items-center justify-between w-full overflow-hidden">
              <!-- Label, Icon and comments -->
              <div class="flex items-center space-x-1.5 truncate pr-1">
                <span class="material-symbols-outlined text-[14px] text-slate-500 shrink-0">${spec.icon}</span>
                <span class="font-bold text-[10px] truncate ${spec.labelClass}" title="${escapeHtml(node.label)}">${escapeHtml(node.label)}</span>
                ${commentHtml}
                ${hrefLinkHtml}
              </div>

              <!-- Badges and controls aligned cleanly on right -->
              <div class="flex items-center space-x-1 shrink-0 font-sans">
                ${badgeHtml}
                ${personasHtml}
                ${collapseBtnHtml}
                ${sharedIndicatorHtml}
              </div>
            </div>
            ${flagsHtml ? `<div class="absolute -bottom-3 left-2 right-2">${flagsHtml}</div>` : ''}
          </div>
        `;
      }

      foreignObject.innerHTML = cardInnerHtml;
      g.appendChild(foreignObject);
      svgGroup.appendChild(g);
    }

    // --- Draw Reused Instance Connections (Arcs linking nodes with identical Custom IDs) ---
    function drawSharedConnections(svgGroup) {
      if (!showConnections) return;

      const sharedGroups = {};
      activeNodes.forEach(node => {
        // Only map elements that are currently visible/not hidden
        if (node.hasCustomId && !node.hidden) {
          if (!sharedGroups[node.id]) {
            sharedGroups[node.id] = [];
          }
          sharedGroups[node.id].push(node);
        }
      });

      let reusableLinesCount = 0;

      Object.keys(sharedGroups).forEach(id => {
        const instances = sharedGroups[id];
        if (instances.length <= 1) return;

        reusableLinesCount += (instances.length - 1);

        if (!idColorCache[id]) {
          idColorCache[id] = getBeautifulAccentColor(Object.keys(idColorCache).length);
        }
        const strokeColor = idColorCache[id];

        const isCurrentlyHighlighted = (hoveredNodeId === id);
        const strokeOpacity = isCurrentlyHighlighted ? '0.95' : '0.4';
        const strokeWidth = isCurrentlyHighlighted ? '3.5' : '1.8';
        const lineStyle = isCurrentlyHighlighted ? 'filter: url(#glow);' : '';

        for (let i = 0; i < instances.length - 1; i++) {
          const fromNode = instances[i];
          const toNode = instances[i + 1];

          let startX, startY, endX, endY, cp1X, cp1Y, cp2X, cp2Y;

          if (orientation === 'horizontal') {
            startX = fromNode.x + fromNode.width; 
            startY = fromNode.y + (fromNode.height / 2);
            endX = toNode.x;
            endY = toNode.y + (toNode.height / 2);

            const deltaX = Math.abs(endX - startX);
            const deltaY = Math.abs(endY - startY);
            cp1X = startX + deltaX * 0.5 + 40;
            cp1Y = startY + (endY > startY ? -20 : 20);
            cp2X = endX - deltaX * 0.5 - 40;
            cp2Y = endY + (endY > startY ? 20 : -20);
          } else {
            startX = fromNode.x + (fromNode.width / 2);
            startY = fromNode.y + fromNode.height;
            endX = toNode.x + (toNode.width / 2);
            endY = toNode.y;

            const deltaY = Math.abs(endY - startY);
            cp1X = startX + (endX > startX ? 40 : -40);
            cp1Y = startY + deltaY * 0.5 + 30;
            cp2X = endX + (endX > startX ? -40 : 40);
            cp2Y = endY - deltaY * 0.5 - 30;
          }

          const pathData = `M ${startX} ${startY} C ${cp1X} ${cp1Y}, ${cp2X} ${cp2Y}, ${endX} ${endY}`;

          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', pathData);
          path.setAttribute('class', 'connection-line fill-none');
          path.setAttribute('stroke', strokeColor);
          path.setAttribute('stroke-width', strokeWidth);
          path.setAttribute('stroke-dasharray', isCurrentlyHighlighted ? '6,3' : '5,5');
          path.setAttribute('style', `opacity: ${strokeOpacity}; ${lineStyle}`);
          
          path.addEventListener('mouseenter', () => handleNodeHover(id, true));
          path.addEventListener('mouseleave', () => handleNodeHover(id, false));

          svgGroup.appendChild(path);
        }
      });

      // Safely update the reused badge metrics only if it exists in the DOM
      const reusedBadge = document.getElementById('reused-count-badge');
      if (reusedBadge) {
        reusedBadge.innerText = `${reusableLinesCount} shared links`;
      }
    }

    // --- Draw Navigation Link Connections (Teledotted pointers derived from href) ---
    function drawNavigationConnections(svgGroup) {
      activeNodes.forEach(node => {
        if (!node.href || node.hidden) return;

        const targetNode = activeNodes.find(n => n.id === node.href && !n.hidden);
        if (!targetNode) return;

        let startX, startY, endX, endY, cp1X, cp1Y, cp2X, cp2Y;

        if (orientation === 'horizontal') {
          // Exit from right edge of source card
          startX = node.x + node.width;
          startY = node.y + (node.height / 2);
          // Entry in left edge of target card
          endX = targetNode.x;
          endY = targetNode.y + (targetNode.height / 2);

          const deltaX = Math.abs(endX - startX);
          cp1X = startX + deltaX * 0.4 + 20;
          cp1Y = startY + (endY > startY ? 40 : -40);
          cp2X = endX - deltaX * 0.4 - 20;
          cp2Y = endY + (endY > startY ? -40 : 40);
        } else {
          // Exit bottom of source card
          startX = node.x + (node.width / 2);
          startY = node.y + node.height;
          // Entry top of target card
          endX = targetNode.x + (targetNode.width / 2);
          endY = targetNode.y;

          const deltaY = Math.abs(endY - startY);
          cp1X = startX + (endX > startX ? 50 : -50);
          cp1Y = startY + deltaY * 0.4 + 20;
          cp2X = endX + (endX > startX ? -50 : 50);
          cp2Y = endY - deltaY * 0.4 - 20;
        }

        const pathData = `M ${startX} ${startY} C ${cp1X} ${cp1Y}, ${cp2X} ${cp2Y}, ${endX} ${endY}`;

        // Create elegant styled dotted curve with dedicated nav arrowhead
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', pathData);
        path.setAttribute('class', 'stroke-sky-500 dark:stroke-sky-400 fill-none opacity-70 hover:opacity-100 transition-opacity');
        path.setAttribute('stroke-width', '1.8');
        path.setAttribute('stroke-dasharray', '3,3');
        path.setAttribute('marker-end', 'url(#nav-arrow)');
        
        svgGroup.appendChild(path);
      });
    }

    // --- Hover Highlight System (Smooth ring outlines without structural jittering) ---
    function handleNodeHover(nodeId, isEntering) {
      if (!showConnections) return;
      hoveredNodeId = isEntering ? nodeId : null;

      activeNodes.forEach(node => {
        const cardDom = document.getElementById('dom-node-' + node.index);
        if (!cardDom) return;

        if (isEntering && node.id === nodeId && node.hasCustomId) {
          cardDom.classList.add('z-50');
          const innerCard = cardDom.querySelector('div');
          if (innerCard) {
            innerCard.classList.add('ring-4', 'ring-brand-500/50', 'dark:ring-indigo-400/80');
          }
        } else {
          const isSelected = (selectedNodePathId === node.pathId);
          cardDom.classList.remove('z-50');
          if (!isSelected) {
            const innerCard = cardDom.querySelector('div');
            if (innerCard) {
              innerCard.classList.remove('ring-4', 'ring-brand-500/50', 'dark:ring-indigo-400/80');
            }
          }
        }
      });

      const gCrossConnections = document.getElementById('cross-connections');
      if (gCrossConnections) {
        gCrossConnections.innerHTML = '';
        drawSharedConnections(gCrossConnections);
      }
    }

    // --- Global Expand/Collapse Controllers ---
    function handleGlobalCollapse() {
      if (selectedNodePathId) {
        collapsedPaths.add(selectedNodePathId);
      } else {
        activeNodes.forEach(node => {
          if (node.children && node.children.length > 0) {
            collapsedPaths.add(node.pathId);
          }
        });
      }
      parseAndRender();
    }

    function handleGlobalExpand() {
      if (selectedNodePathId) {
        collapsedPaths.delete(selectedNodePathId);
      } else {
        collapsedPaths.clear();
      }
      parseAndRender();
    }

    // --- Helpers & Visual Utilities ---
    function getBeautifulAccentColor(index) {
      const palette = [
        '#6366f1', // Indigo
        '#ec4899', // Pink
        '#10b981', // Emerald
        '#f59e0b', // Amber
        '#8b5cf6', // Violet
        '#ef4444', // Red
        '#06b6d4', // Cyan
        '#f97316', // Orange
      ];
      return palette[index % palette.length];
    }

    let typingTimer;
    // True while typed text in the textarea has not reached fullSyntaxText yet (debounce).
    let hasPendingEditorInput = false;
    function handleInputChange() {
      hasPendingEditorInput = true;
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => {
        hasPendingEditorInput = false;
        fullSyntaxText = syntaxInput.value;
        renderEditorText();
        parseAndRender();
        scheduleDraftSave();
      }, 250);
    }

    // Insert structural elements on click
    function insertTemplate(type) {
      expandAllTextFolds();
      const selectionStart = syntaxInput.selectionStart;
      const selectionEnd = syntaxInput.selectionEnd;
      const text = fullSyntaxText;

      let codeSnippet = '';
      switch (type) {
        case 'title':
          codeSnippet = 'title: My New Site Architecture\n';
          break;
        case 'persona':
          codeSnippet = 'persona: Admin\n';
          break;
        case 'element':
          codeSnippet = '\nelement: Master Field Name {id: field_id, flags: [reusable], comment: "Short guide description"}';
          break;
        case 'page':
          codeSnippet = '\npage: New View Screen';
          break;
        case 'group':
          codeSnippet = '\n  group: New Section Area';
          break;
        case 'field':
          codeSnippet = '\n    input: {id: field_id}';
          break;
        case 'button':
          codeSnippet = '\n    button: Submit Action {id: submit_id, status: success}';
          break;
        case 'decision':
          codeSnippet = '\n  decision: Condition met?';
          break;
        case 'branch':
          codeSnippet = '\n    branch: Choose downstream path {condition: "no"}';
          break;
        case 'reference':
          codeSnippet = '\n  reference: Reusable Flow {id: flow_ref, href: flow_id, action: "jump to flow"}';
          break;
      }

      setFullSyntaxText(text.slice(0, selectionStart) + codeSnippet + text.slice(selectionEnd));
      syntaxInput.focus();
      parseAndRender();
      scheduleDraftSave();
    }

    function clearEditor() {
      setFullSyntaxText('');
      selectedNodePathId = null;
      collapsedPaths.clear();
      selectedPersona = 'all';
      selectedTag = 'all';
      parseAndRender();
      persistDraftNow();
    }

    // loadTemplate function
    function loadTemplate(key) {
      if (templates[key]) {
        setFullSyntaxText(templates[key]);
        selectedNodePathId = null;
        collapsedPaths.clear();
        selectedPersona = 'all';
        selectedTag = 'all';
        parseAndRender();
        resetZoom();
        persistDraftNow();
      }
    }

    // --- Orientation Switch ---
    function setOrientation(orient) {
      orientation = orient;

      if (orient === 'horizontal') {
        if (btnOrientHorizontal) btnOrientHorizontal.className = "px-2.5 py-1 rounded text-xs font-semibold flex items-center space-x-1 transition-all bg-white dark:bg-slate-600 shadow-sm text-brand-600 dark:text-white";
        if (btnOrientVertical) btnOrientVertical.className = "px-2.5 py-1 rounded text-xs font-semibold flex items-center space-x-1 transition-all text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white";
      } else {
        if (btnOrientVertical) btnOrientVertical.className = "px-2.5 py-1 rounded text-xs font-semibold flex items-center space-x-1 transition-all bg-white dark:bg-slate-600 shadow-sm text-brand-600 dark:text-white";
        if (btnOrientHorizontal) btnOrientHorizontal.className = "px-2.5 py-1 rounded text-xs font-semibold flex items-center space-x-1 transition-all text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white";
      }

      parseAndRender();
    }

    // --- Connection Tracer lines toggle ---
    function toggleConnections() {
      showConnections = !showConnections;
      const dot = document.getElementById('connections-active-dot');
      if (showConnections) {
        if (btnToggleConnections) btnToggleConnections.className = "p-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-indigo-50 dark:bg-slate-655 hover:bg-indigo-100 dark:hover:bg-slate-500 text-indigo-600 dark:text-white relative transition-colors";
        if (dot) dot.classList.remove('hidden');
      } else {
        if (btnToggleConnections) btnToggleConnections.className = "p-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 text-slate-500 dark:text-slate-400 relative transition-colors";
        if (dot) dot.classList.add('hidden');
      }
      parseAndRender();
    }

    // --- Set Zoom Level directly from dropdown selector ---
    function setZoomFromMenu(val) {
      zoomLevel = parseFloat(val);
      applyTransform();
    }

    // --- Synchronize the Dropdown value with the active zoom level ---
    function updateZoomSelect() {
      const select = document.getElementById('zoomSelect');
      if (!select) return;
      const pct = Math.round(zoomLevel * 100);
      select.value = zoomLevel.toFixed(2);
      
      let found = false;
      for (let i = 0; i < select.options.length; i++) {
        if (parseFloat(select.options[i].value).toFixed(2) === zoomLevel.toFixed(2)) {
          select.selectedIndex = i;
          found = true;
          break;
        }
      }
      if (!found) {
        let customOpt = document.getElementById('zoom-custom-opt');
        if (!customOpt) {
          customOpt = document.createElement('option');
          customOpt.id = 'zoom-custom-opt';
          select.appendChild(customOpt);
        }
        customOpt.value = zoomLevel.toFixed(2);
        customOpt.textContent = `${pct}%`;
        select.value = zoomLevel.toFixed(2);
      }
    }

    function showError(msg) {
      const match = /^Line (\d+):/.exec(msg);
      const newLineIndex = match ? parseInt(match[1], 10) - 1 : null;
      const lineChanged = newLineIndex !== currentErrorLineIndex;
      currentErrorMessage = msg;
      currentErrorLineIndex = newLineIndex;

      // Keep an already-open popover's text in sync with the latest error.
      const msgEl = document.getElementById('error-message');
      if (msgEl) msgEl.innerText = msg;
      // Refresh the gutter marker only when the flagged line actually moves.
      if (lineChanged) renderEditorText();

      const badge = document.getElementById('parsing-badge');
      if (badge) {
        badge.className = "px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300 flex items-center";
        badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-rose-500 mr-1"></span> Error`;
      }
    }

    function hideError() {
      const hadError = currentErrorMessage !== null || currentErrorLineIndex !== null;
      currentErrorMessage = null;
      currentErrorLineIndex = null;
      closeErrorPopover();
      if (hadError) renderEditorText();

      const badge = document.getElementById('parsing-badge');
      if (badge) {
        badge.className = "px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 flex items-center";
        badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1 animate-pulse"></span> Sync Active`;
      }
    }

    // Open the syntax-hint popover anchored next to the clicked gutter error icon.
    function openErrorPopover(e) {
      if (e) e.stopPropagation();
      const popover = document.getElementById('error-popover');
      if (!popover || !currentErrorMessage) return;

      const msgEl = document.getElementById('error-message');
      if (msgEl) msgEl.innerText = currentErrorMessage;

      popover.classList.remove('hidden');

      const iconEl = e && e.currentTarget ? e.currentTarget : null;
      if (iconEl) {
        const iconRect = iconEl.getBoundingClientRect();
        const popRect = popover.getBoundingClientRect();
        let left = iconRect.right + 8;
        let top = iconRect.top - 4;
        if (left + popRect.width > window.innerWidth - 8) {
          left = Math.max(8, iconRect.left - popRect.width - 8);
        }
        if (top + popRect.height > window.innerHeight - 8) {
          top = Math.max(8, window.innerHeight - popRect.height - 8);
        }
        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`;
      }
    }

    function closeErrorPopover() {
      const popover = document.getElementById('error-popover');
      if (popover) popover.classList.add('hidden');
    }

    // --- Infinite Canvas Zoom & Pan Management ---
    function startPan(e) {
      if (e.target.closest('foreignObject')) return;
      
      // Clear selection if clicking on the blank background of the canvas
      if (selectedNodePathId !== null) {
        selectNode(null);
      }

      isDragging = true;
      startX = e.clientX - panX;
      startY = e.clientY - panY;
    }

    function dragPan(e) {
      if (!isDragging) return;
      panX = e.clientX - startX;
      panY = e.clientY - startY;
      applyTransform();
    }

    function endPan() {
      isDragging = false;
    }

    function handleWheel(e) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        // Zoom behavior with modifier key (trackpad pinch fires wheel with ctrlKey).
        const zoomFactor = 1.1;
        const oldZoom = zoomLevel;
        let newZoom = e.deltaY < 0 ? oldZoom * zoomFactor : oldZoom / zoomFactor;
        newZoom = Math.max(0.15, Math.min(3.0, newZoom));

        if (newZoom !== oldZoom) {
          // Anchor the zoom on the pointer: keep the world point under the cursor fixed.
          const rect = canvasContainer.getBoundingClientRect();
          const pointerX = e.clientX - rect.left;
          const pointerY = e.clientY - rect.top;
          const ratio = newZoom / oldZoom;
          panX = pointerX - (pointerX - panX) * ratio;
          panY = pointerY - (pointerY - panY) * ratio;
          zoomLevel = newZoom;
        }
      } else {
        // Natural viewport panning / scrolling
        panX -= e.deltaX;
        panY -= e.deltaY;
      }
      applyTransform();
    }

    function zoomIn() {
      zoomLevel = Math.min(3.0, zoomLevel * 1.25);
      applyTransform();
    }

    function zoomOut() {
      zoomLevel = Math.max(0.18, zoomLevel / 1.25);
      applyTransform();
    }

    function resetZoom() {
      zoomLevel = 0.85;
      panX = 30;
      panY = orientation === 'horizontal' ? 60 : 40;
      applyTransform();
    }

    function applyTransform() {
      if (viewport) viewport.setAttribute('transform', `translate(${panX}, ${panY}) scale(${zoomLevel})`);
      updateZoomSelect();
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const downloadLink = document.createElement('a');
      downloadLink.href = url;
      downloadLink.download = filename;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      URL.revokeObjectURL(url);
    }

    function getWholeDiagramBounds() {
      const visibleNodes = activeNodes.filter(node => !node.hidden && Number.isFinite(node.x) && Number.isFinite(node.y) && Number.isFinite(node.width) && Number.isFinite(node.height));
      if (visibleNodes.length === 0) return null;

      const bounds = visibleNodes.reduce((acc, node) => ({
        minX: Math.min(acc.minX, node.x),
        minY: Math.min(acc.minY, node.y),
        maxX: Math.max(acc.maxX, node.x + node.width),
        maxY: Math.max(acc.maxY, node.y + node.height)
      }), {
        minX: Infinity,
        minY: Infinity,
        maxX: -Infinity,
        maxY: -Infinity
      });

      return {
        minX: bounds.minX,
        minY: bounds.minY,
        width: bounds.maxX - bounds.minX,
        height: bounds.maxY - bounds.minY
      };
    }

    // --- Export whole rendered diagram as PNG ---
    async function exportToPNG() {
      if (!canvasContainer || !viewport || !window.htmlToImage || typeof window.htmlToImage.toBlob !== 'function') return;

      const bounds = getWholeDiagramBounds();
      if (!bounds) return;

      const padding = 50;
      const exportWidth = Math.max(1, Math.ceil(bounds.width + padding * 2));
      const exportHeight = Math.max(1, Math.ceil(bounds.height + padding * 2));

      const text = fullSyntaxText;
      let filename = 'infoarch-diagram.png';
      const titleMatch = text.match(/^title:\s*(.+)$/m);
      if (titleMatch && titleMatch[1].trim()) {
        const sanitizedTitle = titleMatch[1].trim()
          .toLowerCase()
          .replace(/[^a-z0-9\s_-]/g, '')
          .replace(/\s+/g, '-');
        if (sanitizedTitle) {
          filename = `${sanitizedTitle}.png`;
        }
      }

      const originalCanvasStyles = {
        width: canvasContainer.style.width,
        height: canvasContainer.style.height,
        minWidth: canvasContainer.style.minWidth,
        minHeight: canvasContainer.style.minHeight,
        maxWidth: canvasContainer.style.maxWidth,
        maxHeight: canvasContainer.style.maxHeight
      };
      const originalTransform = viewport.getAttribute('transform') || '';

      try {
        canvasContainer.style.width = `${exportWidth}px`;
        canvasContainer.style.height = `${exportHeight}px`;
        canvasContainer.style.minWidth = `${exportWidth}px`;
        canvasContainer.style.minHeight = `${exportHeight}px`;
        canvasContainer.style.maxWidth = 'none';
        canvasContainer.style.maxHeight = 'none';
        viewport.setAttribute('transform', `translate(${padding - bounds.minX}, ${padding - bounds.minY}) scale(1)`);

        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        const blob = await window.htmlToImage.toBlob(canvasContainer, {
          cacheBust: true,
          pixelRatio: Math.max(1, window.devicePixelRatio || 1),
          backgroundColor: document.documentElement.classList.contains('dark') ? '#0f172a' : '#f8fafc'
        });

        if (blob) {
          downloadBlob(blob, filename);
        }
      } catch (error) {
        console.error('PNG export failed.', error);
      } finally {
        canvasContainer.style.width = originalCanvasStyles.width;
        canvasContainer.style.height = originalCanvasStyles.height;
        canvasContainer.style.minWidth = originalCanvasStyles.minWidth;
        canvasContainer.style.minHeight = originalCanvasStyles.minHeight;
        canvasContainer.style.maxWidth = originalCanvasStyles.maxWidth;
        canvasContainer.style.maxHeight = originalCanvasStyles.maxHeight;

        if (originalTransform) {
          viewport.setAttribute('transform', originalTransform);
        } else {
          applyTransform();
        }
      }
    }

    function toggleHelpModal(show) {
      const modal = document.getElementById('helpModal');
      if (modal) {
        if (show) {
          modal.classList.remove('hidden');
        } else {
          modal.classList.add('hidden');
        }
      }
    }

    function toggleDonateModal(show) {
      const modal = document.getElementById('donateModal');
      if (modal) {
        if (show) {
          modal.classList.remove('hidden');
        } else {
          modal.classList.add('hidden');
          const feedback = document.getElementById('donate-copy-feedback');
          if (feedback) feedback.classList.add('hidden');
        }
      }
    }

    function copyDonateAddress() {
      const addressEl = document.getElementById('donate-address');
      if (!addressEl) return;
      const address = addressEl.textContent.trim();
      const feedback = document.getElementById('donate-copy-feedback');
      const copyIcon = document.getElementById('donate-copy-icon');

      const showCopied = () => {
        if (feedback) feedback.classList.remove('hidden');
        if (copyIcon) {
          copyIcon.textContent = 'check';
          setTimeout(() => { copyIcon.textContent = 'content_copy'; }, 2000);
        }
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(address).then(showCopied).catch(() => fallbackCopy(address, showCopied));
      } else {
        fallbackCopy(address, showCopied);
      }
    }

    function fallbackCopy(text, onSuccess) {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        if (onSuccess) onSuccess();
      } catch (err) {
        /* clipboard unavailable */
      }
      document.body.removeChild(textarea);
    }

    function toggleTheme() {
      const html = document.documentElement;
      const themeIcon = document.getElementById('theme-icon');
      if (html.classList.contains('dark')) {
        html.classList.remove('dark');
        if (themeIcon) themeIcon.textContent = 'dark_mode';
      } else {
        html.classList.add('dark');
        if (themeIcon) themeIcon.textContent = 'light_mode';
      }
      parseAndRender();
    }

    Object.assign(window, {
      triggerFileInput,
      handleFileUpload,
      saveToFile,
      setOrientation,
      toggleConnections,
      toggleInspector,
      toggleTopMenu,
      openTopMenu,
      openFolder,
      reopenFolder,
      closeFolder,
      newDocument,
      switchToDocumentAt,
      renameDocumentAt,
      removeDocumentAt,
      toggleWorkspaceList,
      resolveConflict,
      setEntityFilter,
      openStateMachine,
      closeStateMachine,
      selectStateMachineEntity,
      selectStateMachineTransition,
      openEntityUsage,
      selectStateMachineWildcard,
      copyStateMachineImage,
      downloadStateMachineImage,
      exportGlossaryMarkdown,
      focusDiagnostic,
      toggleTheme,
      toggleHelpModal,
      toggleDonateModal,
      copyDonateAddress,
      openErrorPopover,
      closeErrorPopover,
      insertTemplate,
      clearEditor,
      loadTemplate,
      setPersonaFilter,
      setTagFilter,
      toggleTextFold,
      setZoomFromMenu,
      zoomIn,
      zoomOut,
      focusMainCard,
      handleGlobalExpand,
      handleGlobalCollapse,
      exportToPNG,
      handleNodeClick,
      toggleNodeCollapse,
      scrollToNodeId,
      focusNodeByPath
    });
