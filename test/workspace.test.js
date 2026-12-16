const test = require('node:test');
const assert = require('node:assert/strict');
const ws = require('../workspace.js');

test('normalizePath resolves dots and never escapes the root', () => {
  assert.equal(ws.normalizePath('./a/b/../c.txt'), 'a/c.txt');
  assert.equal(ws.normalizePath('../../x.txt'), 'x.txt');
  assert.equal(ws.normalizePath('a\\b.txt'), 'a/b.txt');
  assert.equal(ws.dirname('a/b/c.txt'), 'a/b');
  assert.equal(ws.dirname('c.txt'), '');
  assert.equal(ws.basename('a/b/c.txt'), 'c.txt');
});

test('resolveWorkspacePath: relative, extension-less, and unique bare names', () => {
  const paths = ['glossary.txt', 'flows/negociacao.txt', 'flows/shared.txt', 'other/shared.txt'];
  assert.equal(ws.resolveWorkspacePath('flows/negociacao.txt', '../glossary.txt', paths), 'glossary.txt');
  assert.equal(ws.resolveWorkspacePath('flows/negociacao.txt', 'shared.txt', paths), 'flows/shared.txt');
  assert.equal(ws.resolveWorkspacePath('glossary.txt', 'flows/negociacao', paths), 'flows/negociacao.txt');
  assert.equal(ws.resolveWorkspacePath('flows/negociacao.txt', 'glossary.txt', paths), 'glossary.txt');
  assert.equal(ws.resolveWorkspacePath('glossary.txt', 'shared.txt', paths), null); // ambiguous
  assert.equal(ws.resolveWorkspacePath('glossary.txt', 'nope.txt', paths), null);
  assert.equal(ws.resolveWorkspacePath('glossary.txt', '', paths), null);
});

test('uniqueDocumentName avoids collisions', () => {
  assert.equal(ws.uniqueDocumentName([], 'untitled.txt'), 'untitled.txt');
  assert.equal(ws.uniqueDocumentName(['untitled.txt', 'untitled-2.txt'], 'untitled.txt'), 'untitled-3.txt');
});

// Minimal in-memory stand-in for FileSystemDirectoryHandle / FileSystemFileHandle.
function fakeDirectory(name, tree) {
  const entries = new Map();
  Object.entries(tree).forEach(([entryName, value]) => {
    entries.set(entryName, typeof value === 'string' ? fakeFile(entryName, value) : fakeDirectory(entryName, value));
  });
  return {
    kind: 'directory', name, entries,
    async *values() { yield* entries.values(); },
    async getDirectoryHandle(child, { create } = {}) {
      if (!entries.has(child) && create) entries.set(child, fakeDirectory(child, {}));
      if (!entries.has(child)) throw new Error('NotFound');
      return entries.get(child);
    },
    async getFileHandle(child, { create } = {}) {
      if (!entries.has(child) && create) entries.set(child, fakeFile(child, ''));
      if (!entries.has(child)) throw new Error('NotFound');
      return entries.get(child);
    }
  };
}

function fakeFile(name, content) {
  const handle = {
    kind: 'file', name, content, lastModified: 1,
    async getFile() { return { text: async () => handle.content, lastModified: handle.lastModified }; },
    async createWritable() {
      let buffer = '';
      return { write: async text => { buffer += text; }, close: async () => { handle.content = buffer; handle.lastModified += 1; } };
    }
  };
  return handle;
}

test('scanDirectory lists diagram files recursively, skipping hidden and vendor folders', async () => {
  const root = fakeDirectory('docs', {
    'glossary.txt': 'a',
    'notes.md': 'x',
    '.git': { 'HEAD.txt': 'x' },
    node_modules: { 'x.txt': 'x' },
    flows: { 'b.txt': 'b', 'c.ia': 'c', deep: { 'd.txt': 'd' } }
  });
  const found = await ws.scanDirectory(root);
  assert.deepEqual(found.map(f => f.path), ['flows/b.txt', 'flows/c.ia', 'flows/deep/d.txt', 'glossary.txt']);
});

test('read, write and create files through handles', async () => {
  const root = fakeDirectory('docs', { 'a.txt': 'hello' });
  const handle = await ws.getFileHandleAtPath(root, 'a.txt');
  assert.deepEqual(await ws.readFileHandle(handle), { text: 'hello', lastModified: 1 });
  assert.deepEqual(await ws.writeFileHandle(handle, 'bye'), { lastModified: 2 });
  const created = await ws.getFileHandleAtPath(root, 'new/dir/b.txt', true);
  await ws.writeFileHandle(created, 'b');
  assert.deepEqual((await ws.scanDirectory(root)).map(f => f.path), ['a.txt', 'new/dir/b.txt']);
});
