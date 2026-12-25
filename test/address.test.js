import assert from 'node:assert/strict';
import { test } from 'node:test';
import { domainToUnicode } from 'node:url';
import { latin, read, unicode } from '../src/address.js';

test('tells addresses, names and fingerprints apart', () => {
  const kinds = { 'example.com': 'address', 'https://localhost/a': 'address', '10.0.0.1/a': 'address', 'bücher.example': 'address', 'OBS Studio': 'name', 'paint.net': 'address', 'Node.js 22': 'name', '7-Zip': 'name', 'javascript:alert(1)': 'name', 'file:///etc/passwd': 'name', [`${'a'.repeat(64)}`]: 'hash' };
  for (const [text, kind] of Object.entries(kinds)) assert.equal(read(text)?.kind, kind, text);
  assert.equal(read(''), null);
});

test('reads the xn-- form like Node does', () => {
  for (const name of ['bücher', 'gооgle', 'пример', '例え', 'mañana-x', 'ü', '😀a', 'faß', 'ελληνικά']) {
    const label = new URL(`https://${name}.com`).hostname.split('.')[0];
    assert.equal(unicode(label), domainToUnicode(label), name);
  }
  for (const label of ['xn--', 'xn--!!', 'xn--99999999999', 'plain']) assert.equal(typeof unicode(label), 'string');
});

test('letters that look the same', () => {
  assert.equal(latin('Ünï'), 'uni');
  assert.equal(latin('kеерaѕѕ'), 'keepass');
});
