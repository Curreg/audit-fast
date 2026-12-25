import test from 'node:test';
import assert from 'node:assert/strict';
import { parseToolInput } from '../src/ui/toolInput.js';

test('parseToolInput reads mode, path, and maxFindings from input', () => {
  const parsed = parseToolInput({ mode: 'full', path: 'src', maxFindings: 5 });
  assert.equal(parsed.mode, 'full');
  assert.equal(parsed.path, 'src');
  assert.equal(parsed.maxFindings, 5);
});

test('parseToolInput defaults and clamps out-of-range values', () => {
  assert.deepEqual(parseToolInput(undefined), { mode: 'summary', path: undefined, maxFindings: 20 });
  assert.deepEqual(parseToolInput(null), { mode: 'summary', path: undefined, maxFindings: 20 });
  assert.deepEqual(parseToolInput({}), { mode: 'summary', path: undefined, maxFindings: 20 });
  assert.equal(parseToolInput({ mode: 'bogus' }).mode, 'summary');
  assert.equal(parseToolInput({ maxFindings: 0 }).maxFindings, 1);
  assert.equal(parseToolInput({ maxFindings: 500 }).maxFindings, 100);
  assert.equal(parseToolInput({ maxFindings: '7' }).maxFindings, 7);
  assert.equal(parseToolInput({ maxFindings: 'x' }).maxFindings, 20);
  assert.equal(parseToolInput({ path: 'a'.repeat(300) }).path.length, 200);
  assert.equal(parseToolInput({ path: 42 }).path, undefined);
});
