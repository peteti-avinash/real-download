import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { hashFile, Sha256 } from '../src/sha256.js';

const right = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('every length around a block, in one piece and in many', () => {
  for (let length = 0; length < 200; length++) {
    const bytes = randomBytes(length);
    assert.equal(new Sha256().update(bytes).hex(), right(bytes), `${length}`);
    const sha = new Sha256();
    for (let at = 0; at < length;) { const size = 1 + Math.floor(Math.random() * 70); sha.update(bytes.subarray(at, at + size)); at += size; }
    assert.equal(sha.hex(), right(bytes), `${length} in pieces`);
  }
});

test('a file, with progress', async () => {
  const bytes = randomBytes(1_000_003);
  const steps = [];
  assert.equal(await hashFile(new Blob([bytes]), (part) => steps.push(part), 300_000), right(bytes));
  assert.deepEqual([steps.length, steps.at(-1)], [4, 1]);
  assert.equal(await hashFile(new Blob([])), right(''));
});
