"""Writes one page per program of warnings.json and pages.json, the list of fake sites and the sitemap."""
import datetime
import json
import pathlib
import re
from html import escape
from urllib.parse import quote, unquote, urlsplit

HERE = pathlib.Path(__file__).parent
HOME = "https://peteti-avinash.github.io/real-download/"
REPOSITORY = "https://github.com/peteti-avinash/real-download"


def slug_of(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def short(url):
    """What people know a site by: 7-zip.org, github.com/owner/name"""
    parts = urlsplit(url)
    host = parts.hostname.removeprefix("www.")
    return host + parts.path.rstrip("/") if host == "github.com" or "/~" in parts.path else host


def day(text):
    date = datetime.date.fromisoformat(text)
    return f"{date.day} {date:%B %Y}"


def join(words):
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def load():
    """The programs that get a page, by name, and the day the warnings were last looked up."""
    warnings = json.loads((HERE / "warnings.json").read_text("utf-8"))
    programs = {}
    for item in warnings["warnings"]:
        program = programs.setdefault(item["name"], {"slug": slug_of(item["name"]), "warnings": [], **item})
        program["warnings"].append(item)
    for item in json.loads((HERE / "pages.json").read_text("utf-8")):
        programs[item["name"]] = {"warnings": [], **item}
    return programs, warnings["checked"]


def official(program):
    """All sites of a program: the one on its page, others it names, and the repository where it warns"""
    repositories = [re.match(r"https://github\.com/[^/]+/[^/#]+", w["proof"]) for w in program["warnings"]]
    return list(dict.fromkeys([program["site"], *program.get("more", []), *(r[0] for r in repositories if r)]))


def warned(programs):
    """For the checker: address -> name, official site, source, who said it if not the project"""
    return {
        address: [w["name"], w["site"], w["proof"], *([w["by"]] if "by" in w else [])]
        for p in programs.values() for w in p["warnings"] for address in w["not"]
    }


class Newest:
    """Keeps the installers of the newest version of some programs while the lists are read."""

    def __init__(self, programs, version_key):
        self.wanted = {p["id"] for p in programs.values() if "id" in p}
        self.version_key = version_key
        self.found = {}

    def watch(self, manifests):
        for m in manifests:
            key = m.get("PackageIdentifier")
            if key in self.wanted and m["urls"] and len(m["urls"]) == len(m["hashes"]):
                version = m.get("PackageVersion", "")
                if key not in self.found or self.version_key(version) > self.version_key(self.found[key][0]):
                    self.found[key] = (version, dict(zip(m["hashes"], m["urls"])))
            yield m

    def add_casks(self, programs, casks):
        by_token = {cask["token"]: cask for cask in casks}
        for p in programs.values():
            cask = by_token.get(p.get("cask"))
            if cask and re.fullmatch(r"[0-9a-f]{64}", cask.get("sha256") or ""):
                self.found["cask:" + p["cask"]] = (cask["version"].split(",")[0], {cask["sha256"]: cask["url"]})

    def of(self, program):
        return self.found.get(program.get("id") or "cask:" + program.get("cask", ""))


def page(path, title, description, body):
    up = "../" * path.count("/")
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)}</title>
  <meta name="description" content="{escape(description)}">
  <link rel="canonical" href="{HOME}{path}">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
  <meta name="referrer" content="no-referrer">
  <meta property="og:title" content="{escape(title)}">
  <meta property="og:description" content="{escape(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="{HOME}{path}">
  <link rel="icon" href="{up}docs/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="{up}src/style.css">
</head>
<body>
  <main>
    <p class="up"><a href="{up or './'}">Check a link or a file</a></p>
{body}
  </main>
</body>
</html>
"""


def warning_text(w):
    addresses = join([f"<strong>{escape(a)}</strong>" for a in w["not"]])
    if "by" in w:
        return f'{escape(w["by"])} reported fake downloads on {addresses}. <a href="{escape(w["proof"])}">Read the report</a>.'
    return f'The people behind {escape(w["name"])} warn that {addresses} {"is" if len(w["not"]) == 1 else "are"} not theirs. <a href="{escape(w["proof"])}">Read it at the source</a>.'


def file_names(urls):
    """The last part of each address, with the folder where two are the same"""
    names = [unquote(urlsplit(url).path).strip("/").split("/") for url in urls]
    last = [name[-1] for name in names]
    return ["/".join(name[-2:]) if last.count(name[-1]) > 1 else name[-1] or "file" for name in names]


def program_page(p, newest, checked, listed):
    name, site = escape(p["name"]), short(p["site"])
    body = [f"    <h1>What is the official site of {name}?</h1>",
            f'    <p class="lead">It is <strong>{escape(site)}</strong>.</p>',
            f'    <p><a class="go" href="{escape(p["site"])}" rel="noopener noreferrer">Open {escape(site)}</a></p>']
    if "more" in p:
        body.append(f'    <p>Also theirs: {join([escape(short(url)) for url in p["more"]])}.</p>')
    if p["warnings"]:
        body.append('    <div class="card warn"><h2>Not the official site</h2>' + "".join(f"<p>{warning_text(w)}</p>" for w in p["warnings"]) + f"<small>Looked up on {day(checked)}.</small></div>")
    elif "says" in p:
        body.append(f'    <div class="card warn"><h2>Beware of copies</h2><p>The people behind {name} warn about other sites that use its name. <a href="{escape(p["says"])}">Read it at the source</a>.</p></div>')
    if newest:
        version, files = newest
        source = "winget, the list behind Microsoft's package manager" if "id" in p else "Homebrew, the package manager for Mac"
        rows = "".join(f"<li>{escape(file)}<code>{sha}</code></li>" for sha, file in list(zip(files, file_names(files.values())))[:8])
        hosts = join(list(dict.fromkeys(escape(urlsplit(url).hostname) for url in files.values()))[:3])
        body.append(f"""    <h2>Is your file the original?</h2>
    <p>The newest version in {source}, is <strong>{escape(version)}</strong>. It is downloaded from {hosts}. These are the fingerprints (SHA-256) of its files:</p>
    <ul class="files">{rows}</ul>
    <p>You don't have to compare them yourself: <a href="../../#check={quote(p['name'])}">open the checker</a> and drop your file there. It knows older versions too, and the file stays on your computer.</p>""")
    own_words = "says" in p or any("by" not in w for w in p["warnings"])
    body.append(f"""    <h2>How this page knows</h2>
    <p>{'The site is the one the project names itself.' if own_words else 'The site comes from the same list, which people review.'}{f" The list was read on {day(listed)}." if newest else ""}
      This page isn't made by the people behind {name}. <a href="{REPOSITORY}/issues">Tell me</a> if something is wrong, or see <a href="../../fake-sites/">all fake sites</a>.</p>""")
    fakes = [a for w in p["warnings"] for a in w["not"]]
    title = f"Official site of {p['name']}: {site}" + (f" (not {fakes[0]})" if fakes else "")
    about = f"The official site of {p['name']} is {site}." + (f" {join(fakes[:4])} {'is' if len(fakes) == 1 else 'are'} not." if fakes else "") + " Check your link or your file before you install it."
    return page(f"program/{p['slug']}/", title, about, "\n".join(body))


def table(programs):
    return sorted((p for p in programs.values() if p["warnings"]), key=lambda p: p["name"].lower())


def fake_sites_page(programs, checked):
    with_warning = table(programs)
    count = sum(len(w["not"]) for p in with_warning for w in p["warnings"])
    rows = "".join(
        f'<tr><td><a href="../program/{p["slug"]}/">{escape(p["name"])}</a></td><td>{"<br>".join(escape(a) for w in p["warnings"] for a in w["not"])}</td><td>{escape(short(p["site"]))}</td>'
        f'<td>{" ".join(f"""<a href="{escape(w["proof"])}">{escape(w.get("by", "the project"))}</a>""" for w in p["warnings"])}</td></tr>\n'
        for p in with_warning)
    more = " ".join(f'<a href="../program/{p["slug"]}/">{escape(p["name"])}</a>' for p in sorted(programs.values(), key=lambda p: p["name"].lower()) if not p["warnings"])
    return page("fake-sites/", "List of fake download sites, with the source of each warning",
                f"{count} addresses that look like the site of a program but aren't, such as {with_warning[0]['warnings'][0]['not'][0]}. Each one links to the warning.",
                f"""    <h1>Fake download sites</h1>
    <p class="lead">{count} addresses that look like the site of a program, but aren't.</p>
    <p>Nearly all of these warnings come from the people who make the program. Each one links to its source. Some of the sites spread malware, others show ads or old versions, and a few say themselves that they are unofficial. What they offer can change any day.
      All sources were last looked up on {day(checked)}.</p>
    <div class="wide"><table><thead><tr><th>Program</th><th>Not its site</th><th>Official site</th><th>Who says so</th></tr></thead><tbody>
{rows}</tbody></table></div>
    <h2>Block them</h2>
    <p>Add this address to the filter lists of uBlock Origin, AdGuard Home or Pi-hole: <code>{HOME}fake-sites.txt</code></p>
    <h2>Is one missing?</h2>
    <p><a href="{REPOSITORY}/issues">Open an issue</a> with a link to where the project says so. The list is also <a href="{REPOSITORY}/blob/main/FAKE-SITES.md">on GitHub</a>.</p>
    <h2>Official sites of other programs</h2>
    <p class="more">{more}</p>""")


def markdown(programs, checked):
    """FAKE-SITES.md, for people who read the list on GitHub"""
    rows = "\n".join(
        f"| {p['name']} | {'<br>'.join(f'`{a}`' for w in p['warnings'] for a in w['not'])} | [{short(p['site'])}]({p['site']}) | {' '.join(f'[{w.get('by', 'the project')}]({w['proof']})' for w in p['warnings'])} |"
        for p in table(programs))
    return f"""# Fake download sites

These addresses look like the site of a program, but aren't. Each one links to the warning, nearly always by the people who make the program. Some spread malware, others show ads or old versions, and a few say themselves that they are unofficial. Last looked up on {day(checked)}.

To block them, add `{HOME}fake-sites.txt` to uBlock Origin, AdGuard Home or Pi-hole.

One is missing? Add it to [build/warnings.json](build/warnings.json) with a link to where the project says so, or open an issue. This file is written by `python3 build/pages.py`.

| Program | Not its site | Official site | Who says so |
| --- | --- | --- | --- |
{rows}
"""


def blocklist(programs, checked):
    addresses = sorted(a for p in programs.values() for w in p["warnings"] for a in w["not"])
    return "\n".join(["# Title: Fake download sites", f"# Homepage: {HOME}fake-sites/", f"# Last looked up: {checked}", *addresses, ""])


def write(out, programs, checked, newest, listed, is_listed):
    """Returns the names of the programs whose site the lists don't have (any more); they get no page."""
    left_out = [p["name"] for p in programs.values() if not p["warnings"] and "says" not in p and not is_listed(p)]
    programs = {name: p for name, p in programs.items() if name not in left_out}
    files = {f"program/{p['slug']}/index.html": program_page(p, newest.of(p), checked, listed) for p in programs.values()}
    files["fake-sites/index.html"] = fake_sites_page(programs, checked)
    files["fake-sites.txt"] = blocklist(programs, checked)
    pages = ["", *sorted(name.removesuffix("index.html") for name in files if name.endswith("index.html"))]
    files["sitemap.xml"] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(f"  <url><loc>{HOME}{path}</loc></url>\n" for path in pages) + "</urlset>\n"
    for name, text in files.items():
        (out / name).parent.mkdir(parents=True, exist_ok=True)
        (out / name).write_text(text, "utf-8")
    return left_out


if __name__ == "__main__":
    (HERE.parent / "FAKE-SITES.md").write_text(markdown(*load()), "utf-8")
