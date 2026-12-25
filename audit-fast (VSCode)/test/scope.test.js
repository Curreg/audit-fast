import test from 'node:test';
import assert from 'node:assert/strict';
import { scopeToPatterns } from '../src/ui/scope.js';

const folders = ['alpha', 'beta'];

test('empty or missing path scopes to every folder', () => {
  for (const input of [undefined, null, '', '   ']) {
    assert.deepEqual(scopeToPatterns(input, folders), [
      { folderIndex: 0, glob: '**/*' },
      { folderIndex: 1, glob: '**/*' }
    ]);
  }
});

test('bare directory path expands to glob and file match per folder', () => {
  const entries = scopeToPatterns('src', folders);
  assert.equal(entries.length, 4);
  assert.deepEqual(entries.filter((entry) => entry.folderIndex === 0).map((entry) => entry.glob), ['src/**', 'src']);
  assert.deepEqual(entries.filter((entry) => entry.folderIndex === 1).map((entry) => entry.glob), ['src/**', 'src']);
});

test('folder-name prefix limits the scope to that folder', () => {
  const entries = scopeToPatterns('alpha/src', folders);
  assert.ok(entries.length > 0);
  assert.ok(entries.every((entry) => entry.folderIndex === 0));
  assert.ok(entries.some((entry) => entry.glob === 'src/**'));
});

test('unsafe paths are rejected', () => {
  for (const input of ['../x', 'a/../b', '/abs/path', 'C:/x', 'c:\\x']) {
    assert.deepEqual(scopeToPatterns(input, folders), [], input);
  }
});
