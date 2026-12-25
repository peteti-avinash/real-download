import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Checker, oneApart } from '../src/check.js';
import { known, lists } from './lists.js';

const checker = new Checker(structuredClone(lists), known);
const check = (text) => {
  const r = checker.check(text);
  return { ...r, names: r.apps?.map((index) => checker.apps[index].n) };
};
const expect = (verdict, name, addresses) => {
  for (const address of addresses) {
    const r = check(address);
    assert.equal(r.verdict, verdict, address);
    if (name !== undefined) assert.equal(r.names[0], name ?? undefined, address);
  }
};

test('the listed site, however it is written', () => {
  expect('site', '7-Zip', ['7-zip.org', 'www.7-zip.org', 'https://7-zip.org/download.html', 'HTTPS://7-ZIP.ORG', '7-zip.org.', '7-zip.org:443/a', 'hxxps://7-zip[.]org', ' <https://7-zip.org/> ', 'https://user@7-zip.org/']);
  expect('site', 'Double Commander', ['doublecmd.sourceforge.io']);
  expect('site', 'Stackless Python', ['https://github.com/Stackless-Dev/stackless.git', 'github.com/stackless-dev/stackless/releases']);
});

test('addresses that a project warns about', () => {
  for (const address of ['notepad.plus', 'https://www.notepad.plus/downloads', 'dl.notepad.plus', 'NOTEPAD.PLUS.']) {
    const r = check(address);
    assert.equal(r.verdict, 'warned', address);
    assert.equal(r.place, 'notepad.plus');
    assert.equal(r.warning.name, 'Notepad++');
  }
  assert.equal(check('fake-7-zip.example').warning.by, 'Example Security');
  assert.equal(check('https://www.google.com/url?q=https://notepad.plus/').next.verdict, 'warned');
  for (const address of ['mynotepad.plus', 'notepad.plus.example.com']) assert.notEqual(check(address).verdict, 'warned', address);
});

test('where the lists download from', () => {
  expect('source', 'PuTTY', ['https://the.earth.li/putty/latest/w64/putty.exe']);
  expect('source', 'OBS Studio', ['https://github.com/obsproject/obs-studio/releases/download/1/a.exe']);
  expect('source', 'Double Commander', ['https://downloads.sourceforge.net/project/doublecmd/a.exe', 'https://sourceforge.net/projects/doublecmd/files/']);
});

test('addresses that only look like the listed one', () => {
  expect('similar', '7-Zip', ['7zip.com', '7-zip.org.example.com', 'https://7-zip.org@example.com/a', 'https://7-zip.org%2Fdownload@example.com', 'https://7-zip.org%@example.com', '7-zip.org-download.example.com', 'www-7zip.com', '7zip-download.net', '7-zip.co.uk']);
  expect('similar', 'KeePass', ['keepass.fr', 'getkeepass.com', 'keepass-download.org', 'keepas.info', 'kеepass.info', 'xn--kepass-3of.info', 'keepass.info.example.com']);
  expect('similar', 'OBS Studio', ['obsstudio.net', 'obsprojcet.com', '0bsproject.com', 'obsproject.org']);
  expect('similar', 'Notepad++', ['notepadplusplus.org', 'notepad-plus-plus.com']);
  expect('similar', 'CPUID CPU-Z', ['cpuid-info.com', 'cpu-z.net']);
  expect('similar', 'KeePass', ['keepass.sourceforge.io']);
});

test('never says "listed site" for an address where anyone can publish', () => {
  expect('anyone', undefined, ['sites.google.com/view/chrome', 'github.com/evil/obs-studio', 'github.com/evil', 'github.com', 'sourceforge.net/projects/evil', 'someone.github.io',
    'https://claude.ai/public/artifacts/1', 'https://claude.ai/share/1', 'https://www.chiark.greenend.org.uk/~evil/', 'https://www.chiark.greenend.org.uk/%7Eevil/', 'evil.slack.com']);
  expect('related', undefined, ['evil.sourceforge.io', 'evil.earth.li', 'greenend.org.uk', 'evil.obsidian.md', 'files.obsproject.com']);
  expect('anyone', undefined, ['https://github.com/obsproject/obs-studio/files/1/a.zip', 'https://github.com/stackless-dev/stackless/issues/1', 'publish.obsidian.md/x', 'google.com/search?q=7zip', 'google.com/amp/s/example.com']);
  assert.equal(check('https://claude.ai/download').verdict, 'site');
  expect('anyone', '7-Zip', ['download-7zip.pages.dev']);
  expect('anyone', 'OBS Studio', ['github.com/evil/obs-studio']);
});

test('links that lead somewhere else', () => {
  const ad = check('https://www.google.com/aclk?sa=l&adurl=https%3A%2F%2F7zip.com%2F');
  assert.equal(ad.verdict, 'forward');
  assert.equal(ad.next.verdict, 'similar');
  assert.equal(check('https://www.google.com/url?q=https://7-zip.org/').next.verdict, 'site');
  assert.deepEqual([check('bit.ly/abc').verdict, check('bit.ly/abc').next], ['forward', null]);
  assert.equal(check('https://www.google.com/chrome/').verdict, 'site');
  // A chain of links that points at itself ends
  let deep = 'https://7-zip.org/';
  for (let i = 0; i < 6; i++) deep = `https://www.google.com/url?q=${encodeURIComponent(deep)}`;
  assert.equal(check(deep).verdict, 'forward');
});

test('other websites', () => {
  expect('known', undefined, ['softonic.com', 'en.softonic.com', 'weather.com']);
  expect('known', 'PuTTY', ['putty.org']);
  assert.deepEqual(check('weather.com').names, [], 'not a little known program with the same name');
  expect('unlisted', 'Double Commander', ['doublecommander.com']);
  expect('similar', 'Double Commander', ['dоublecommander.com']);
  expect('unlisted', undefined, ['example.com', 'bank.example', 'http://192.168.0.1/', 'observatory.org', 'pythagoras.org']);
});

test('names', () => {
  const first = (name) => check(name).names[0];
  assert.equal(first('7zip'), '7-Zip');
  assert.equal(first('chrome'), 'Google Chrome (EXE)');
  assert.equal(first('Python'), 'Python 3.14');
  assert.equal(first('fire'), 'Mozilla Firefox (en-US)');
  assert.equal(first('notepad++'), 'Notepad++');
  assert.equal(first('cpu-z'), 'CPUID CPU-Z');
  assert.equal(first('keepas'), 'KeePass');
  assert.deepEqual(check('firefox').names, ['Mozilla Firefox (en-US)'], 'one line for all languages');
  assert.deepEqual([check('python').exact, check('pyth').exact, check('zzzz').names], [true, false, []]);
  assert.deepEqual(check('+++').names, []);
  assert.equal(checker.check('   '), null);
});

test('files', () => {
  const hash = 'ab'.repeat(32);
  assert.equal(check(hash.toUpperCase()).kind, 'hash');
  const lines = `2026-01-01T00:00:00Z\n${hash.slice(2, 26)} 10 2.57 beta\n${'0'.repeat(24)} 1 1\n${hash.slice(2, 26)} 999 1\n`;
  assert.deepEqual(checker.file(hash, lines), [{ index: 10, version: '2.57 beta' }]);
  assert.deepEqual(checker.file('cd'.repeat(32), lines), []);
});

test('one typing mistake', () => {
  for (const [a, b] of [['keepass', 'keepas'], ['keepass', 'keeepass'], ['keepass', 'keepaas'], ['keepass', 'kepeass'], ['a', 'a']]) assert.ok(oneApart(a, b) && oneApart(b, a), `${a} ${b}`);
  for (const [a, b] of [['keepass', 'keepa'], ['keepass', 'kepaas'], ['abcd', 'badc']]) assert.ok(!oneApart(a, b) && !oneApart(b, a), `${a} ${b}`);
});
