// Compares addresses, names and files with the list. Nothing here uses the network or the page.
import { forward, latin, read, readable, writtenByAnyone } from './address.js';

const squeeze = (text) => latin(text).replace(/[^a-z0-9]/g, '');
// Digits and letter pairs that are used in place of a letter
const plainer = (text) => text.replace(/0/g, 'o').replace(/[1!|]/g, 'l').replace(/rn/g, 'm').replace(/vv/g, 'w');
// Ordinary words that are also the name of some program
const COMMON = new Set(['online', 'group', 'world', 'media', 'photo', 'photos', 'video', 'music', 'mobile', 'cloud', 'store', 'global', 'digital', 'games', 'school', 'market', 'travel', 'health', 'radio', 'press', 'design', 'smart', 'first', 'super', 'files', 'notes', 'tools', 'agent', 'studio',
  'docs', 'download', 'downloads', 'support', 'developer', 'help', 'wiki', 'apps', 'blog', 'forum', 'mail', 'store', 'shop', 'static', 'account', 'login', 'update', 'updates', 'status', 'community', 'learn', 'news']);
// Words that copies of a site add to the name
const EXTRA = /downloads?|downloader|get|install(?:er)?|setup|official|free|full|latest|new|app|apps|pc|for|windows|win(?:10|11|dows)?|macos|mac|desktop|software|online|web|site|the|my|try|use|org|com|net|pro|plus|program/g;

function* wordsOf(label) {
  const whole = squeeze(label);
  yield whole;
  const parts = latin(label).split(/[^a-z0-9]+/).filter(Boolean);
  if (parts.length > 1) {
    const kept = parts.filter((part) => part.replace(EXTRA, '') !== '');
    if (kept.length && kept.length < parts.length) yield kept.join('');
  }
  // getkeepass, keepassdownload
  const start = whole.replace(/^(?:www|get|downloads?|install|official|free|try|my|the)(?=.{4})/, '');
  yield start;
  yield start.replace(/(?<=.{4})(?:-?(?:downloads?|official|free|installer|install|setup|app|pc|windows|win11|win10|win|macos|mac|desktop|online|software|web|org|com|player|browser|editor|reader|client))+$/, '');
}

/** Whether two words are one typing mistake apart */
export function oneApart(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) return true;
  return a.slice(a.length >= b.length ? i + 1 : i) === b.slice(b.length >= a.length ? i + 1 : i);
}

/** One spelling for the places on shared sites; build_data.py does the same */
export const tidy = (place) => place.toLowerCase().replace(/\.git$/, '').replace(/^(?:[a-z0-9-]+\.)*sourceforge\.net\/projects?\//, 'sourceforge.net/projects/');

// Where everybody can put a page under a name of their choice
const HOSTING = /\.(?:github\.io|gitlab\.io|codeberg\.page|pages\.dev|workers\.dev|r2\.dev|netlify\.app|vercel\.app|web\.app|firebaseapp\.com|herokuapp\.com|onrender\.com|webflow\.io|framer\.(?:website|app)|toolforge\.org|readthedocs\.io|is-a\.dev|surge\.sh|glitch\.me|repl\.co|replit\.app|lovable\.app|neocities\.org|tiiny\.site|sourceforge\.io|free\.fr)$/;

const decoded = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

export class Checker {
  /** known: well-known websites, so that netflix.com isn't called a copy of some program named Netflix */
  constructor(data, known = []) {
    this.apps = data.apps;
    this.known = new Set(known);
    this.warned = new Map(Object.entries(data.warned ?? {}));
    this.shared = Object.entries(data.shared);
    this.places = new Map();
    this.domains = new Map();
    this.words = new Map();
    this.apps.forEach((app, index) => {
      for (const word of this.#namesOf(app)) this.#add(this.words, word, index);
      // doublecmd|sourceforge.io is a host below a registered domain
      for (const field of ['s', 'd']) {
        app[field] = app[field]?.map((place) => {
          if (place.includes('|')) this.#add(this.domains, place.split('|')[1].split('/')[0], index);
          return place.replace('|', '.');
        });
      }
      for (const place of app.s ?? []) this.#add(this.places, place, { index, site: true });
      for (const place of app.d ?? []) this.#add(this.places, place, { index, site: false });
    });
  }

  #add(map, key, value) {
    const list = map.get(key);
    if (list) list.push(value); else map.set(key, [value]);
  }

  #namesOf(app) {
    const names = new Set([app.n, app.n.replace(/\s*[([].*$/, ''), app.a ?? ''].map(squeeze));
    // Only the first place: the others are often the site of the company. A host below a domain says little: docs.example.com
    const [site = '/'] = app.s ?? [];
    if (!/[/|]/.test(site)) names.add(squeeze(site.split('.')[0]));
    return [...names].filter((name) => name.length > 2);
  }

  /** Better known programs first; the number of listed files is the best sign there is */
  #sort(indexes) {
    return [...new Set(indexes)].sort((a, b) => (this.apps[b].c ?? 0) - (this.apps[a].c ?? 0) || a - b);
  }

  /** One program per site: Firefox is in the list once for every language */
  #distinct(indexes) {
    const seen = new Set();
    return indexes.filter((index) => {
      const key = this.apps[index].s?.[0] ?? `#${index}`;
      return !seen.has(key) && seen.add(key);
    });
  }

  check(text) {
    const input = read(text);
    if (!input) return null;
    if (input.kind === 'address') return this.address(input.url);
    if (input.kind === 'name') return { ...this.name(input.name), name: input.name };
    return input;
  }

  /**
   * verdict: 'warned' (the project, or somebody it can be read at, warns about it), 'site' (belongs to the listed site), 'source' (the lists download from here), 'anyone' (anyone can publish here),
   * 'related' (not listed, but under the domain of a listed site), 'forward' (leads somewhere else), 'similar' (not listed, but close to a listed program),
   * 'known' (not listed, but a well-known website), 'unlisted'
   */
  address(url) {
    const link = forward(url);
    if (link) return { kind: 'address', verdict: 'forward', host: readable(url.hostname), target: link.target?.href ?? null, next: link.target ? this.address(link.target) : null };

    const host = url.hostname.replace(/\.$/, '');
    const bare = host.replace(/^www\./, '');
    const result = { kind: 'address', host: readable(host), secure: url.protocol === 'https:', apps: [] };
    if (host !== result.host) result.written = host;
    if (url.username || url.password) result.disguise = decoded(url.username);
    if (writtenByAnyone(url)) return { ...result, verdict: 'anyone', place: result.host };

    const shared = this.shared.find(([name]) => bare === name || bare.endsWith(`.${name}`));
    let place = null;
    if (shared) {
      const parts = url.pathname.split('/').filter(Boolean).slice(0, shared[1]);
      if (parts.length === shared[1] && shared[1] > 0) place = tidy([bare, ...parts].join('/'));
      const found = place && this.places.get(place);
      if (found) return this.#listed(result, place, found);
      const similar = place ? this.#famous(this.#similar(parts.slice(-1))) : [];
      return { ...result, verdict: 'anyone', place: place ?? result.host, apps: similar };
    }

    // Behind /~name are the pages of one person
    const [, personal] = url.pathname.match(/^\/(?:~|%7e)([^/]+)/i) ?? [];
    if (personal) {
      const page = `${bare}/~${personal.toLowerCase()}`;
      const found = this.places.get(page);
      return found ? this.#listed(result, page, found) : { ...result, verdict: 'anyone', place: page, apps: this.#famous(this.#similar([personal])) };
    }

    const labels = host.split('.');
    const warned = labels.map((_, i) => labels.slice(i).join('.')).find((rest) => this.warned.has(rest));
    if (warned) {
      const [name, site, source, by] = this.warned.get(warned);
      return { ...result, verdict: 'warned', place: warned, warning: { name, site, source, by } };
    }
    const exact = this.places.get(bare);
    if (exact) return this.#listed(result, bare, exact);
    // Below a listed site is mostly the same owner, but not always: some give every user an address
    for (let i = 1; i < labels.length - 1; i++) {
      const rest = labels.slice(i).join('.');
      const found = this.places.get(rest);
      if (found) return { ...this.#listed(result, rest, found), verdict: 'related', parent: true };
    }
    for (let i = 0; i < labels.length - 1; i++) {
      const rest = labels.slice(i).join('.');
      const found = this.domains.get(rest);
      if (!found) continue;
      const others = this.#similar(labels.slice(0, i).filter((label) => label !== 'www' && !COMMON.has(label)).reverse())
        .filter((index) => !found.includes(index));
      if (others.length) return { ...result, verdict: 'similar', apps: others };
      const apps = this.#sort(found);
      return { ...result, verdict: 'related', place: rest, apps, total: apps.length };
    }

    const inside = this.#inside(labels, result.disguise);
    const [hosting] = host.match(HOSTING) ?? [];
    if (hosting && !inside.length) {
      return { ...result, verdict: 'anyone', place: result.host, apps: this.#famous(this.#similar(this.#labelsOf(`${readable(host.slice(0, -hosting.length))}.com`))) };
    }
    const apps = inside.length ? inside : this.#similar(this.#labelsOf(result.host));
    // Letters of other alphabets, 7-zip.org.example.com or 7-zip.org@example.com are no accident
    const trick = inside.length > 0 || (/[^\0-\x7f]/.test(result.host) && /^[\0-\x7f]*$/.test(latin(result.host)));
    const known = !inside.length && labels.slice(0, -1).map((_, i) => labels.slice(i).join('.')).find((rest) => this.known.has(rest));
    if (known) return { ...result, verdict: 'known', place: known, apps: this.#famous(apps) };
    // Tally, Alloy, Element: many honest sites share a name with a little known program
    return { ...result, verdict: trick && apps.length ? 'similar' : this.#famous(apps.slice(0, 1)).length ? 'similar' : 'unlisted', apps };
  }

  #listed(result, place, found) {
    const sites = found.filter((f) => f.site);
    const all = this.#sort((sites.length ? sites : found).map((f) => f.index));
    // First the programs whose own site it is, then those of the same company
    const own = all.filter((index) => this.apps[index].s?.[0] === place);
    const indexes = [...new Set([...own, ...all])];
    return { ...result, verdict: sites.length ? 'site' : 'source', place, apps: indexes, total: indexes.length };
  }

  /** On an address that many people use, a little known program with the same name is a coincidence: netflix.com */
  #famous(indexes) {
    return indexes.filter((index) => (this.apps[index].c ?? 99) > 10);
  }

  /** The labels somebody chose: not the ending, and not www */
  #labelsOf(host) {
    const labels = host.split('.');
    const end = labels.length > 2 && labels.at(-1).length === 2 && labels.at(-2).length <= 3 ? 2 : 1;
    return labels.slice(0, -end).filter((label) => label !== 'www').reverse();
  }

  /** 7-zip.org.example.com, or 7-zip.org@example.com */
  #inside(labels, disguise) {
    const indexes = [];
    const look = (parts) => {
      for (let from = 0; from < parts.length - 1; from++) {
        for (let to = from + 2; to <= parts.length; to++) {
          const place = parts.slice(from, to).join('.');
          const found = (this.places.get(place) ?? []).map((f) => f.index);
          const own = found.filter((index) => this.apps[index].s?.[0] === place);
          indexes.push(...(own.length ? own : found));
        }
      }
    };
    look(labels.slice(0, -1));
    if (disguise) look(disguise.replace(/^.*\/\//, '').split(/[/:%]/)[0].split('.'));
    return this.#distinct(this.#sort(indexes)).slice(0, 3);
  }

  #similar(labels) {
    for (const label of labels) {
      for (const word of new Set(wordsOf(label))) {
        for (const form of new Set([word, plainer(word)])) {
          // Short names of little known programs are ordinary words: Weather, Time, Chess
          const found = (this.words.get(form) ?? []).filter((index) => form.length > 6 || (this.apps[index].c ?? 9) > 3);
          if (found.length) return this.#distinct(this.#sort(found)).slice(0, 3);
        }
      }
    }
    // cpuid-info.com: a whole word of the address is the name of a listed site
    for (const label of labels) {
      const parts = label.split('-').map(squeeze).filter((part) => part.length > 4 && !COMMON.has(part));
      const found = parts.flatMap((part) => (this.words.get(part) ?? []).filter((index) => (this.apps[index].c ?? 0) > 3 && this.apps[index].s?.[0]?.startsWith(`${part}.`)));
      if (parts.length && found.length && label.includes('-')) return this.#distinct(this.#sort(found)).slice(0, 3);
    }
    // Typing mistakes only for longer names and programs with some history, or everything looks like something
    const close = [];
    for (const label of labels) {
      for (const word of new Set([...wordsOf(label)].map(plainer))) {
        if (word.length < 6) continue;
        for (const [name, indexes] of this.words) {
          if (name.length > 6 && oneApart(word, plainer(name))) close.push(...indexes.filter((index) => (this.apps[index].c ?? 0) > 10));
        }
      }
    }
    return this.#distinct(this.#sort(close)).slice(0, 3);
  }

  /** Mozilla Firefox (en-US) -> firefox, Python 3.14 -> python */
  #short(app) {
    const name = app.n.replace(/\s*\(.*$/, '').replace(/(?:\s+v?\d+(?:\.\d+)*)+$/, '');
    const [first, ...rest] = name.split(/\s+/);
    const maker = squeeze(first);
    const own = rest.length && maker.length > 2 && (squeeze(app.p ?? '').startsWith(maker) || app.s?.some((place) => place.split('.').includes(maker)));
    return squeeze(own ? rest.join('') : name);
  }

  /** Programs whose name fits, best first. exact: the first one has this name, not only a similar one */
  name(text) {
    const wanted = squeeze(text);
    const words = latin(text).split(/[^a-z0-9+#]+/).filter(Boolean);
    if (!wanted) return { kind: 'name', apps: [] };
    const scored = [];
    this.apps.forEach((app, index) => {
      const name = squeeze(app.n);
      const alias = squeeze(app.a ?? '');
      let score = 0;
      if (name === wanted) score = 5;
      else if (alias === wanted) score = 4.5;
      else if (this.#short(app) === wanted) score = 4;
      else if (name.startsWith(wanted)) score = 3;
      else if (wanted.length > 2 && (name.includes(wanted) || alias.startsWith(wanted))) score = 2;
      else if (words.length > 1 && words.every((word) => latin(app.n).includes(word))) score = 2;
      else if (wanted.length > 5 && (oneApart(wanted, name) || oneApart(wanted, alias))) score = 1.5;
      // Without o it was added by hand, because it is well known
      if (score) scored.push([score + (app.o ? 0.01 : 0.9) + Math.min(Math.log10((app.c ?? 0) + 1) / 2, score < 3 ? 1.9 : 0.95) * (score < 4 ? 1 : 0.2), index]);
    });
    scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const good = scored[0]?.[0] > 4 ? scored.filter(([score]) => score >= 2) : scored;
    return { kind: 'name', exact: scored[0]?.[0] > 4, apps: this.#distinct(good.map(([, index]) => index)).slice(0, 8) };
  }

  /** Reads a line of files/xx.txt: the rest of the hash, the program and its version */
  file(hash, lines) {
    const start = `${hash.slice(2, 26)} `;
    return lines.split('\n').filter((line) => line.startsWith(start)).map((line) => {
      const [, index, ...version] = line.split(' ');
      return { index: Number(index), version: version.join(' ') };
    }).filter(({ index }) => this.apps[index]);
  }
}
