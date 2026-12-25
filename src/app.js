import { Checker } from './check.js';
import { hashFile } from './sha256.js';

const $ = (id) => document.getElementById(id);
const result = $('result');
let ready;
let turn = 0;

/** Text goes in as text, never as HTML: names and addresses come from outside */
function make(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}
const card = (look, title, ...children) => make('div', { className: `card ${look}` }, make('h2', { textContent: title }), ...children);
const p = (...children) => make('p', {}, ...children);
const bold = (text) => make('strong', { textContent: text });
const small = (text) => make('small', { textContent: text });
const bare = (url) => { const { hostname, pathname } = new URL(url); return hostname.replace(/^www\./, '') + (/^(?:github|gitlab|codeberg|sourceforge)\./.test(hostname.replace(/^www\./, '')) ? pathname.replace(/\/$/, '') : ''); };
/** Google Chrome (EXE), Mozilla Firefox (en-US): the kind of installer doesn't matter here */
const title = (app) => app.n.replace(/\s*\((?:EXE|MSI|MSIX|x64|x86|arm64|64-bit|32-bit|[a-z]{2,3}(?:-[A-Z]{2})?)\)$/i, '');
const siteOf = (app) => app.u ? bare(app.u) : app.s?.[0] ?? null;
const link = (app, text = `Open ${siteOf(app)}`) => app.u && make('a', { className: 'go', href: app.u, rel: 'noopener noreferrer', textContent: text });

async function get(path) {
  const response = await fetch(path, { cache: 'no-cache' }); // asks whether there is a newer one
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}

function load() {
  ready ??= Promise.all([get('data/apps.json').then((r) => r.json()), get('data/known.txt').then((r) => r.text())]).then(([data, known]) => {
    const day = new Date(data.built).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
    $('numbers').textContent = `The copy used here has ${data.apps.length.toLocaleString('en')} programs and ${data.files.toLocaleString('en')} installers, and is from ${day}.`;
    return { checker: new Checker(data, known.split('\n')), built: data.built };
  }).catch((error) => { ready = undefined; throw error; });
  return ready;
}

const names = (apps, total = apps.length) => {
  const shown = apps.slice(0, 3).map(title);
  return total > shown.length ? `${shown.join(', ')} and ${total - shown.length} more` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0];
};

const list = (apps) => make('ul', {}, ...apps.map((app) => make('li', {}, bold(app.n), app.p && app.p !== app.n ? ` by ${app.p}` : '',
  make('span', {}, app.u ? make('a', { href: app.u, rel: 'noopener noreferrer', textContent: siteOf(app) }) : siteOf(app) ?? (app.d ? `downloaded from ${app.d[0]}` : 'no website listed')))));

function address(r, apps) {
  const [first] = apps;
  const spelled = r.written ? p(`This address uses special letters. Its real spelling is ${r.written}.`) : null;
  const disguise = r.disguise ? p('The part before the @ is only for show. The link leads to ', bold(r.host), '.') : null;
  switch (r.verdict) {
    case 'warned': {
      const { name, site, source, by } = r.warning;
      const read = make('a', { href: source, rel: 'noopener noreferrer', textContent: by ? 'Read the report' : 'Read it at the source' });
      return card('warn', `Don't download from ${r.place}`,
        by ? p(`${by} reported fake downloads of `, bold(name), ' on this address. ', read, '.') : p('The people behind ', bold(name), ' warn that this address is not theirs. ', read, '.'), disguise, spelled,
        p('The official site is ', bold(bare(site)), '.'), link({ u: site }));
    }
    case 'forward':
      return card('', 'This link leads somewhere else',
        p(r.target ? 'It forwards to another address, which is checked below.' : `${r.host} only forwards people, and the link doesn't show where to. Open it only if you trust who sent it, then check the address you end up on.`));
    case 'site':
      return card('good', `${r.place} is the listed site`, p('It is listed as the website of ', bold(names(apps, r.total)), '.'), disguise, spelled,
        r.secure ? null : p('The link starts with http://, so others on the network could change the download. Use https:// instead.'));
    case 'source':
      return card('good', `The lists download from ${r.place} too`, p('That is where they get ', bold(names(apps, r.total)), '.'), disguise, spelled);
    case 'anyone':
      return card(first ? 'warn' : '', 'Anyone can publish on this address',
        p(`The address alone says nothing about who made the page at ${r.place}.`), spelled,
        first ? p('If you want ', bold(first.n), ', its listed site is ', bold(siteOf(first) ?? 'not known'), '.') : null, first ? link(first) : null);
    case 'related':
      return card('', `${r.host} itself isn't in the lists`, p(r.parent ? `But ${r.place} is, as the website of ` : 'But they have others under the same domain: ', bold(names(apps, r.total)), '.'), disguise, spelled,
        p('Most owners keep all addresses under their domain to themselves, but some give one to every user. If you are not sure, start from the listed site.'), r.parent ? link(first) : null);
    case 'similar':
      return card('warn', `This isn't the listed site of ${title(first)}`, p('The listed site is ', bold(siteOf(first) ?? 'not known'), '. You checked ', bold(r.host), '.'), disguise, spelled, link(first),
        apps.length > 1 ? p(`Similar names: ${apps.slice(1).map((app) => `${app.n} (${siteOf(app) ?? app.d?.[0] ?? 'no site listed'})`).join(', ')}.`) : null,
        small('It may still be an honest site with a similar name. It just isn\'t where the lists say this program comes from.'));
    case 'known':
      return card('', 'Not in the lists', p(`Many sites link to ${r.place}, but the lists have no program from there. That says nothing about whether a download on it is good or bad.`), disguise, spelled,
        first ? p('If you came for ', bold(title(first)), ', its listed site is ', bold(siteOf(first) ?? 'not known'), '.') : null);
    default:
      return card('', 'Not in the lists', p('The lists have no program from ', bold(r.host), '. That says nothing about whether it is good or bad.'), disguise, spelled,
        first ? p('If you came for ', bold(title(first)), ', its listed site is ', bold(siteOf(first) ?? 'not known'), '.') : p('Type the name of the program above to see its listed site.'),
        first ? link(first) : null);
  }
}

function render(r, checker) {
  const apps = (r.apps ?? []).map((index) => checker.apps[index]);
  if (r.kind === 'address') return [address(r, apps), ...(r.next ? render(r.next, checker) : [])];
  if (!apps.length) return [card('', `No program named “${r.name}” in the lists`, p('Check the spelling, or paste the link instead.'))];
  if (!r.exact) return [card('', `No program is called exactly “${r.name}”`, p('These come closest:'), list(apps))];
  const [first, ...others] = apps;
  // "python" finds Python 3.14 and Python 2, which have the same site
  const name = /\d/.test(r.name) ? title(first) : title(first).replace(/(?:\s+v?\d+(?:\.\d+)*)+$/, '');
  return [card('', `${name}${siteOf(first) ? `: ${siteOf(first)}` : ''}`, first.p ? p(`Published by ${first.p}`) : null, link(first), others.length ? list(others) : null)];
}

async function file({ checker, built }, hash, name, again = false) {
  const lines = await get(`data/files/${hash.slice(0, 2)}.txt`).then((r) => r.text());
  if (!lines.startsWith(built)) {
    // The lists were updated while this page was open, and the numbers of the programs with them
    if (again) throw new Error('The lists are being updated');
    ready = undefined;
    return file(await load(), hash, name, true);
  }
  const found = checker.file(hash, lines);
  const print = small(`SHA-256: ${hash}`);
  if (!found.length) {
    return card('', name ? `${name} isn't in the lists` : 'This fingerprint isn\'t in the lists',
      p('That is common and no bad sign by itself: brand new versions, small starter files that download the rest, and many versions for other systems are missing.'),
      p('Check the address you got it from instead: paste it above. In most browsers it is shown in the list of downloads.'), print);
  }
  const app = checker.apps[found[0].index];
  const { version } = found[0];
  // Python 3.14 3.14.9 -> Python 3.14.9
  const program = title(app).replace(/\s+(\d+(?:\.\d+)*)$/, (all, digits) => version.startsWith(digits) ? '' : all);
  return card('good', `This is ${program} ${version}`,
    p('The file is identical to the one in the lists', app.s ? ', whose listed site is ' : '', app.s ? bold(siteOf(app)) : '', '. Nobody has changed it on the way.'), print);
}

async function run(work) {
  const mine = ++turn;
  const slow = setTimeout(() => mine === turn && result.replaceChildren(card('', 'Loading the lists …')), 250);
  try {
    const cards = await work((node) => mine === turn && (clearTimeout(slow), result.replaceChildren(node)));
    if (mine === turn) result.replaceChildren(...cards);
  } catch (error) {
    console.error(error);
    if (mine === turn) result.replaceChildren(card('', 'That didn\'t work', p('The lists or the file could not be read. Check your connection and try again.')));
  } finally {
    clearTimeout(slow);
  }
}

function check(text) {
  if (!text.trim()) return $('text').focus();
  $('text').value = text;
  history.replaceState(null, '', `#check=${encodeURIComponent(text.trim())}`);
  return run(async () => {
    const lists = await load();
    const { checker } = lists;
    const r = checker.check(text);
    return r.kind === 'hash' ? [await file(lists, r.hash)] : render(r, checker);
  });
}

function checkFile(chosen) {
  return run(async (show) => {
    const bar = make('progress', { max: 1, value: 0, ariaLabel: 'Reading the file' });
    show(card('', `Reading ${chosen.name}`, bar));
    const [lists, hash] = await Promise.all([load(), hashFile(chosen, (part) => { bar.value = part; })]);
    return [await file(lists, hash, chosen.name)];
  });
}

$('form').addEventListener('submit', (event) => { event.preventDefault(); check($('text').value); });
$('examples').addEventListener('click', (event) => event.target.dataset.try && check(event.target.dataset.try));
$('file').addEventListener('change', (event) => { if (event.target.files[0]) checkFile(event.target.files[0]); event.target.value = ''; });
$('text').addEventListener('focus', () => load().catch(() => {}), { once: true });

let inside = 0;
const files = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
addEventListener('dragenter', (event) => { if (files(event)) { inside++; document.body.classList.add('dragging'); } });
addEventListener('dragleave', (event) => { if (files(event) && --inside <= 0) document.body.classList.remove('dragging'); });
addEventListener('dragover', (event) => event.preventDefault());
addEventListener('drop', (event) => {
  event.preventDefault();
  inside = 0;
  document.body.classList.remove('dragging');
  const [dropped] = event.dataTransfer.files;
  if (dropped) checkFile(dropped);
  else if (event.dataTransfer.getData('text')) check(event.dataTransfer.getData('text'));
});

const fromLink = () => { const text = new URLSearchParams(location.hash.slice(1)).get('check'); if (text) check(text); };
addEventListener('hashchange', fromLink);
fromLink();
