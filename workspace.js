// Workspace helpers: path resolution for use:, folder scanning through the File System
// Access API, and a tiny IndexedDB key-value store for the folder handle.
// Loaded by index.html (window.IAWorkspace) and by Node tests via require().
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.IAWorkspace = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DOCUMENT_EXTENSIONS = ['.txt', '.ia'];
  const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'build']);
  const MAX_SCAN_DEPTH = 4;

  // "a/./b/../c.txt" -> "a/c.txt". Paths never start with "/" and never escape the root.
  function normalizePath(path) {
    const parts = [];
    String(path || '').replace(/\\/g, '/').split('/').forEach(part => {
      if (!part || part === '.') return;
      if (part === '..') parts.pop();
      else parts.push(part);
    });
    return parts.join('/');
  }

  function dirname(path) {
    const normalized = normalizePath(path);
    const slash = normalized.lastIndexOf('/');
    return slash === -1 ? '' : normalized.slice(0, slash);
  }

  function basename(path) {
    const normalized = normalizePath(path);
    return normalized.slice(normalized.lastIndexOf('/') + 1);
  }

  function isDocumentName(name) {
    const lower = String(name || '').toLowerCase();
    return DOCUMENT_EXTENSIONS.some(extension => lower.endsWith(extension));
  }

  /**
   * Resolves a use: reference against the workspace paths.
   * 1. Relative to the importing document's folder ("../glossary.txt" works).
   * 2. The same, with ".txt" appended when the reference has no extension.
   * 3. A bare file name matching exactly one document anywhere in the workspace.
   * Returns the matching path, or null.
   */
  function resolveWorkspacePath(fromPath, ref, paths) {
    const available = new Set(paths);
    const cleanRef = String(ref || '').trim();
    if (!cleanRef) return null;

    const base = dirname(fromPath);
    const candidates = [cleanRef];
    if (!isDocumentName(cleanRef)) candidates.push(`${cleanRef}.txt`);

    for (const candidate of candidates) {
      const relative = normalizePath(base ? `${base}/${candidate}` : candidate);
      if (available.has(relative)) return relative;
    }

    if (!cleanRef.includes('/')) {
      for (const candidate of candidates) {
        const matches = paths.filter(path => basename(path) === candidate);
        if (matches.length === 1) return matches[0];
      }
    }
    return null;
  }

  // Name for a new document that does not collide with existing paths.
  function uniqueDocumentName(paths, wanted = 'untitled.txt') {
    const taken = new Set(paths);
    const normalized = normalizePath(wanted) || 'untitled.txt';
    if (!taken.has(normalized)) return normalized;
    const dot = normalized.lastIndexOf('.');
    const stem = dot > 0 ? normalized.slice(0, dot) : normalized;
    const extension = dot > 0 ? normalized.slice(dot) : '';
    for (let index = 2; ; index += 1) {
      const candidate = `${stem}-${index}${extension}`;
      if (!taken.has(candidate)) return candidate;
    }
  }

  // Lists diagram documents under a FileSystemDirectoryHandle: [{ path, handle }], sorted.
  async function scanDirectory(directoryHandle, prefix = '', depth = 0) {
    const found = [];
    for await (const entry of directoryHandle.values()) {
      if (entry.name.startsWith('.')) continue;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === 'file' && isDocumentName(entry.name)) {
        found.push({ path, handle: entry });
      } else if (entry.kind === 'directory' && depth < MAX_SCAN_DEPTH && !SKIPPED_FOLDERS.has(entry.name)) {
        found.push(...await scanDirectory(entry, path, depth + 1));
      }
    }
    return found.sort((left, right) => left.path.localeCompare(right.path));
  }

  // Creates (or opens) a file at a relative path, creating folders on the way.
  async function getFileHandleAtPath(directoryHandle, path, create = false) {
    const parts = normalizePath(path).split('/');
    let current = directoryHandle;
    for (const part of parts.slice(0, -1)) {
      current = await current.getDirectoryHandle(part, { create });
    }
    return current.getFileHandle(parts[parts.length - 1], { create });
  }

  async function readFileHandle(fileHandle) {
    const file = await fileHandle.getFile();
    return { text: await file.text(), lastModified: file.lastModified };
  }

  async function writeFileHandle(fileHandle, text) {
    const writable = await fileHandle.createWritable();
    await writable.write(text);
    await writable.close();
    const file = await fileHandle.getFile();
    return { lastModified: file.lastModified };
  }

  // --- IndexedDB key-value store (directory handles are structured-cloneable) ---

  const DB_NAME = 'infoarchdiagram';
  const STORE_NAME = 'kv';

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is not available'));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function storeRequest(mode, operation) {
    const db = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const request = operation(transaction.objectStore(STORE_NAME));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  }

  const kvGet = key => storeRequest('readonly', store => store.get(key));
  const kvSet = (key, value) => storeRequest('readwrite', store => store.put(value, key));
  const kvDelete = key => storeRequest('readwrite', store => store.delete(key));

  return {
    normalizePath,
    dirname,
    basename,
    isDocumentName,
    resolveWorkspacePath,
    uniqueDocumentName,
    scanDirectory,
    getFileHandleAtPath,
    readFileHandle,
    writeFileHandle,
    kvGet,
    kvSet,
    kvDelete
  };
});
