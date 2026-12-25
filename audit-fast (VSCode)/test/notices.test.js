import test from 'node:test';
import assert from 'node:assert/strict';
import { scopeNotice } from '../src/ui/notices.js';

test('scopeNotice warns when a path scope is requested', () => {
  assert.equal(scopeNotice('src'), 'path scope is not supported in 0.2.0; scanned whole workspace');
  assert.equal(scopeNotice('docs/guide.md'), 'path scope is not supported in 0.2.0; scanned whole workspace');
});

test('scopeNotice returns undefined for empty input', () => {
  assert.equal(scopeNotice(''), undefined);
  assert.equal(scopeNotice(undefined), undefined);
  assert.equal(scopeNotice(null), undefined);
});
