// Reads what somebody typed or pasted.

const HOST = /^(?=.{4,253}$)([\p{L}\p{N}_](?:[\p{L}\p{N}_-]*[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]+|[\p{L}]{2,})$/u;

/** Undoes the ways people write an address so that it can't be clicked: hxxps://example[.]com */
export function refang(text) {
  return text.trim()
    .replace(/^[<"'“‘(]+|[>"'”’),;]+$/g, '')
    .replace(/^h(?:xx|\*\*)p(s?)/i, 'http$1')
    .replace(/\[(\.|dot)\]|\((?:\.|dot)\)|\{\.\}/gi, '.')
    .replace(/\[(:|:\/\/)\]/g, '$1');
}

/** { kind: 'address', url } | { kind: 'hash', hash } | { kind: 'name', name } | null */
export function read(text) {
  const clean = refang(text);
  if (!clean) return null;
  if (/^[0-9a-f]{64}$/i.test(clean)) return { kind: 'hash', hash: clean.toLowerCase() };
  if (!/\s/.test(clean)) {
    const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(clean);
    const rest = clean.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    const host = rest.split(/[/?#\\]/)[0].split('@').pop().replace(/:\d+$/, '').replace(/\.$/, '');
    if (scheme || HOST.test(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      try {
        const url = new URL(scheme ? clean : `https://${clean}`);
        if (/^https?:$/.test(url.protocol) && url.hostname) return { kind: 'address', url };
      } catch { /* not an address after all */ }
    }
  }
  return { kind: 'name', name: text.trim() };
}

// Links that lead somewhere else, with the parameter that says where to
const FORWARD = [
  [/^(?:www\.)?google\.[a-z.]+$/, /^\/(?:url|aclk)$/, ['url', 'q', 'adurl']],
  [/(?:^|\.)(?:googleadservices|doubleclick)\.(?:com|net)$/, /./, ['adurl', 'url']],
  [/^(?:www\.)?bing\.com$/, /^\/(?:aclick|aclk|ck\/)/, ['url']],
  [/^(?:www\.)?duckduckgo\.com$/, /^\/(?:l\/?|y\.js)$/, ['uddg', 'u3']],
  [/^lm?\.(?:facebook|instagram)\.com$/, /./, ['u']],
  [/^(?:www\.)?youtube\.com$/, /^\/redirect$/, ['q']],
  [/(?:^|\.)safelinks\.protection\.outlook\.com$/, /./, ['url']],
  [/^(?:bit\.ly|t\.co|tinyurl\.com|goo\.gl|is\.gd|v\.gd|rb\.gy|cutt\.ly|ow\.ly|lnkd\.in|shorturl\.at|t\.ly|s\.id|adf\.ly|rebrand\.ly)$/, /./, []],
];

/** null, or { target } where target is the address behind the link when it can be read from it */
export function forward(url) {
  for (const [host, path, parameters] of FORWARD) {
    if (!host.test(url.hostname) || !path.test(url.pathname)) continue;
    for (const name of parameters) {
      const value = url.searchParams.get(name);
      if (value && /^https?:\/\//i.test(value)) {
        try { return { target: new URL(value) }; } catch { /* unreadable */ }
      }
    }
    return { target: null };
  }
  return null;
}

// Pages that anyone can fill, on addresses that otherwise belong to a company
const ANYONE = [
  ['claude.ai', /^\/(?:public|share|artifacts?|code\/artifact)(?:\/|$)/],
  ['chatgpt.com', /^\/(?:share|s|canvas|g|gpts)(?:\/|$)/],
  ['notion.so', /./], ['figma.com', /^\/(?:site|proto|community|make)(?:\/|$)/], ['canva.com', /^\/design(?:\/|$)/],
  ['huggingface.co', /^\/spaces(?:\/|$)/], ['steamcommunity.com', /./], ['gemini.google.com', /^\/share/], ['spotify.com', /^\/(?:playlist|show|episode)/],
  ['dropbox.com', /^\/(?:s|scl|sh|t)\//], ['zoom.us', /^\/(?:rec|clips|docs)\//],
  ['pan.baidu.com', /^\/(?:s|share)\b/], ['disk.yandex.com', /^\/[di]\//], ['disk.yandex.ru', /^\/[di]\//], ['drive.proton.me', /^\/urls\//],
  ['cloud.mail.ru', /^\/public\//], ['github.com', /^\/[^/]+\/[^/]+\/(?:files|issues|pull|discussions|wiki|assets)(?:\/|$)/], ['github.com', /^\/user-attachments\//],
  ['hub.docker.com', /./], ['publish.obsidian.md', /./], ['express.adobe.com', /./], ['huggingface.co', /^\/[^/]+\/[^/]/], ['ollama.com', /^\/(?!library\/|download)[^/]+\/[^/]/],
  ['docs.rs', /./], ['crates.io', /./], ['pypi.org', /./], ['npmjs.com', /./], ['discord.com', /^\/(?:invite|channels|servers)\//], ['replit.com', /^\/@/], ['google.com', /^\/(?:search|amp|maps|forms)(?:\/|$)/],
  ['bing.com', /^\/search/], ['snapcraft.io', /^\/(?!store$|about|docs)./], ['flathub.org', /^\/apps\//], ['obsidian.md', /^\/plugins/], ['slack.com', /^\/(?:archives|files)\//], ['answers.microsoft.com', /./], ['wetransfer.com', /./], ['trello.com', /^\/[bc]\//], ['miro.com', /^\/app\/board/],
];
// Services that give every customer an address of their own: example.slack.com
const CUSTOMERS = /\.(?:slack\.com|zendesk\.com|freshdesk\.com|atlassian\.net|box\.com|itch\.io|tumblr\.com|carrd\.co|substack\.com|deviantart\.com|bandcamp\.com|gumroad\.com|zohosites\.com|okta\.com|salesforce\.com|sharepoint\.com|webex\.com|discourse\.group|gitbook\.io|readme\.io|statuspage\.io)$/;

export function writtenByAnyone(url) {
  const host = url.hostname.replace(/^www\./, '');
  return CUSTOMERS.test(host) || ANYONE.some(([name, path]) => (host === name || host.endsWith(`.${name}`)) && path.test(url.pathname));
}

// Letters that look like a Latin one
const ALIKE = { а: 'a', ɑ: 'a', α: 'a', ь: 'b', с: 'c', ϲ: 'c', ԁ: 'd', е: 'e', ҽ: 'e', ԍ: 'g', ɡ: 'g', һ: 'h', і: 'i', ı: 'i', ι: 'i', ј: 'j', κ: 'k', к: 'k', ӏ: 'l', м: 'm', п: 'n', ո: 'n', о: 'o', ο: 'o', σ: 'o', օ: 'o', р: 'p', ρ: 'p', ԛ: 'q', г: 'r', ѕ: 's', т: 't', τ: 't', υ: 'u', ս: 'u', ν: 'v', ѵ: 'v', ԝ: 'w', ш: 'w', х: 'x', χ: 'x', у: 'y', γ: 'y', ᴢ: 'z', ø: 'o', đ: 'd', ł: 'l' };

export const latin = (text) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\0-\x7f]/gu, (c) => ALIKE[c] ?? c);

/** Turns the xn-- form of one label back into letters (RFC 3492) */
export function unicode(label) {
  if (!label.startsWith('xn--')) return label;
  const input = label.slice(4);
  const cut = input.lastIndexOf('-');
  const out = cut > 0 ? [...input.slice(0, cut)] : [];
  let n = 128, i = 0, bias = 72;
  for (let at = cut > 0 ? cut + 1 : 0; at < input.length;) {
    const start = i;
    for (let w = 1, k = 36; ; k += 36) {
      const code = input.charCodeAt(at++);
      const digit = code >= 97 && code <= 122 ? code - 97 : code >= 48 && code <= 57 ? code - 22 : NaN;
      if (Number.isNaN(digit)) return label;
      i += digit * w;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (digit < t) break;
      w *= 36 - t;
    }
    const size = out.length + 1;
    let delta = start === 0 ? Math.floor((i - start) / 700) : (i - start) >> 1;
    delta += Math.floor(delta / size);
    let k = 0;
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / size);
    i %= size;
    if (n > 0x10ffff) return label;
    out.splice(i++, 0, String.fromCodePoint(n));
  }
  return out.join('');
}

export const readable = (host) => host.split('.').map(unicode).join('.');
