// The sites that projects name as their own must never get a warning
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Checker } from '../src/check.js';

const script = `
import json, sys
sys.path.insert(0, sys.argv[1])
import build_data as b, pages
programs, _ = pages.load()
places = b.Places({"com", "org", "net", "io", "app", "dev", "pro", "live", "uk", "co.uk", "be", "fr", "info", "software"}, json.loads((pages.HERE / "shared-hosts.json").read_text()))
sites = [(p["name"], pages.official(p)) for p in programs.values() if p["warnings"]]
apps, _ = b.build([], [], places, {}, official=sites)
print(json.dumps({"sites": sites, "lists": {"apps": apps, "shared": places.shared, "warned": pages.warned(programs)}}))
`;
const { sites, lists } = JSON.parse(execFileSync('python3', ['-c', script, fileURLToPath(new URL('../build', import.meta.url))], { encoding: 'utf8' }));
const checker = new Checker(lists);

test('sites that projects name as their own', () => {
  assert.ok(sites.length > 50);
  for (const [name, urls] of sites) for (const url of urls) assert.equal(checker.check(url).verdict, 'site', `${name}: ${url}`);
});

test('addresses in warnings.json', () => {
  for (const address of Object.keys(lists.warned)) assert.equal(checker.check(address).verdict, 'warned', address);
});

test('other sites with the same name get no warning', () => {
  for (const address of ['whisper.com', 'arnis.com', 'larastan.com', 'woeusb.org']) assert.equal(checker.check(address).verdict, 'unlisted', address);
});
