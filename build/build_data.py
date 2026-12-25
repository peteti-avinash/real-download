#!/usr/bin/env python3
"""Builds the data files of the page from public package lists.

    curl -sSL https://codeload.github.com/microsoft/winget-pkgs/tar.gz/refs/heads/master |
        python3 build/build_data.py --cask cask.json --suffixes public_suffix_list.dat --sites majestic.csv --out data

Writes apps.json (names and addresses), known.txt (well-known websites) and files/00.txt to files/ff.txt (SHA-256 of
installers, split by their first two characters).
"""
import argparse
import collections
import json
import os
import pathlib
import re
import sys
import tarfile
import time
from urllib.parse import urlsplit

import homepages
import pages

HERE = pathlib.Path(__file__).parent
FIELD = re.compile(
    r"^[ \t]*(?:-[ \t]+)?(PackageIdentifier|PackageVersion|PackageName|Publisher|PublisherUrl|PackageUrl"
    r"|InstallerUrl|InstallerSha256|Moniker|ManifestType)[ \t]*:[ \t]*(.*?)[ \t]*\r?$",
    re.M,
)
SHA256 = re.compile(r"^[0-9a-f]{64}$")
MAIN_MANIFESTS = {"defaultlocale", "singleton", "merged"}


def plain(value):
    """The text of a one-line YAML value."""
    if value[:1] == "'" and value[-1:] == "'" and len(value) > 1:
        return value[1:-1].replace("''", "'")
    if value[:1] == '"' and value[-1:] == '"' and len(value) > 1:
        return value[1:-1].replace('\\"', '"').replace("\\\\", "\\")
    return re.sub(r"\s+#.*$", "", value)


def version_key(version):
    return [(1, int(part), "") if part.isdigit() else (0, 0, part) for part in re.split(r"[.\-+_ ]", version)]


def read_winget(stream):
    """Yields one dict per manifest file of the winget-pkgs tarball."""
    with tarfile.open(fileobj=stream, mode="r|gz") as tar:
        for member in tar:
            if not member.isfile() or "/manifests/" not in member.name or not member.name.endswith(".yaml"):
                continue
            text = tar.extractfile(member).read().decode("utf-8-sig", "replace")
            fields, urls, hashes = {}, [], []
            for key, value in FIELD.findall(text):
                value = plain(value)
                if key == "InstallerUrl":
                    urls.append(value)
                elif key == "InstallerSha256":
                    hashes.append(value.lower())
                else:
                    fields.setdefault(key, value)
            fields["urls"], fields["hashes"] = urls, hashes
            yield fields


def load_suffixes(text):
    rules = set()
    for line in text.splitlines():
        line = line.strip()
        if line and not line.startswith("//"):
            rules.add(line)
            if not line.isascii():
                rules.add(".".join(label if label.isascii() else label.encode("idna").decode() for label in line.split(".")))
    return rules


def registrable(host, rules):
    """The part of a host name that somebody registered: www.example.co.uk -> example.co.uk"""
    labels = host.split(".")
    for i in range(len(labels)):
        rest = ".".join(labels[i:])
        if "!" + rest in rules:
            return rest
        if rest in rules or "*." + ".".join(labels[i + 1:]) in rules:
            return ".".join(labels[i - 1:]) if i else None
    return ".".join(labels[-2:]) if len(labels) > 1 else None


def host_of(url):
    try:
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            return None, ""
        return parts.hostname.lower().rstrip(".").encode("idna").decode(), parts.path
    except (ValueError, UnicodeError):
        return None, ""


class Places:
    """Turns an address into the smallest place that belongs to one owner.

    That is an address on a shared site (github.com/owner/name), a personal page (example.edu/~name) or a host. A host below
    the registered domain is written as sub|domain: others may have doublecmd|sourceforge.io's neighbours.
    """

    def __init__(self, rules, shared):
        self.rules, self.shared = rules, shared

    def of(self, url):
        host, path = host_of(url)
        if not host:
            return None
        bare = host[4:] if host.startswith("www.") else host
        for shared, depth in self.shared.items():
            if bare == shared or bare.endswith("." + shared):
                parts = [p for p in path.split("/") if p]
                if depth == 0 or len(parts) < depth:
                    return None
                place = re.sub(r"\.git$", "", "/".join([bare, *parts[:depth]]).lower())
                return re.sub(r"^(?:[a-z0-9-]+\.)*sourceforge\.net/projects?/", "sourceforge.net/projects/", place)
        domain = registrable(host, self.rules)
        if not domain:
            return None
        personal = re.match(r"^/(~[^/]+)", path)
        place = bare if bare == domain or not bare.endswith("." + domain) else bare[:-len(domain) - 1] + "|" + domain
        return place + ("/" + personal[1].lower() if personal else "")


def domain_of(place):
    return place.split("|")[-1]


def same(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def merge(apps, hashes):
    """One entry for a program that is in both lists, or twice in one."""
    merged, first, moved = [], {}, []
    for app in apps:
        # Same name and the same place. Without a place there is nothing to tell two programs apart.
        keys = [(same(app["n"]), domain_of(place)) for place in [*app.get("s", []), *app.get("d", [])]]
        found = next((first[k] for k in keys if k in first), None)
        if found is None:
            found = len(merged)
            merged.append(app)
        else:
            old = merged[found]
            for field in ("s", "d"):
                joined = list(dict.fromkeys([*old.get(field, []), *app.get(field, [])]))
                if joined:
                    old[field] = joined
            old["d"] = [d for d in old.get("d", []) if d not in old.get("s", [])][:12]
            old["o"] = "".join(sorted(set(old.get("o", "") + app.get("o", "")), reverse=True))
            for field in ("p", "u", "a"):
                if field in app:
                    old.setdefault(field, app[field])
        for k in keys:
            first.setdefault(k, found)
        moved.append(found)
    files = {}
    for sha, places_ in hashes.items():
        files[sha] = list(dict.fromkeys((moved[index], version) for index, version in places_))
    count = collections.Counter(index for found in files.values() for index, _ in found)
    for index, app in enumerate(merged):
        if count[index]:
            app["c"] = count[index]
    return [{k: v for k, v in app.items() if v} for app in merged], files


def build(manifests, casks, places, extra, homepages=lambda places: {}, known=(), official=()):
    apps, names, hashes = {}, {}, collections.defaultdict(list)
    for m in manifests:
        key = m.get("PackageIdentifier")
        if not key:
            continue
        app = apps.setdefault(key, {"from": collections.Counter(), "hashes": {}, "moniker": None})
        version = m.get("PackageVersion", "")
        app["from"].update(p for p in map(places.of, m["urls"]) if p)
        for sha in m["hashes"]:
            if SHA256.match(sha):
                app["hashes"][sha] = version
        if m.get("ManifestType", "").lower() in MAIN_MANIFESTS and m.get("PackageName"):
            app["moniker"] = m.get("Moniker") or app["moniker"]
            if key not in names or version_key(version) >= names[key][0]:
                names[key] = (version_key(version), m)

    out = []
    for key, app in apps.items():
        if key not in names:
            continue
        m = names[key][1]
        fix = extra.get(key, {})
        if fix.get("skip"):
            continue
        site = fix.get("site") or m.get("PackageUrl") or m.get("PublisherUrl")
        out.append(entry(m["PackageName"], fix.get("publisher") or m.get("Publisher"), site, [m.get("PublisherUrl")], app["from"],
                         app["moniker"], "w", places))
        for sha, version in app["hashes"].items():
            hashes[sha].append((len(out) - 1, version))
    for cask in casks:
        if cask.get("disabled") or not cask.get("homepage") or cask["token"].startswith("font-"):
            continue
        fix = extra.get("cask:" + cask["token"], {})
        if fix.get("skip"):
            continue
        source = places.of(cask["url"]) if cask.get("url") else None
        out.append(entry((cask.get("name") or [cask["token"]])[0], None, fix.get("site") or cask["homepage"], [], {source} - {None},
                         cask["token"], "m", places))
        for sha in {cask.get("sha256"), *(v.get("sha256") for v in (cask.get("variations") or {}).values())}:
            if sha and SHA256.match(sha):
                hashes[sha].append((len(out) - 1, cask["version"].split(",")[0]))
    for name, sites in extra.get("also", {}).items():
        for item in out:
            if item["n"] == name:
                item["s"] = list(dict.fromkeys([*item.get("s", []), *map(places.of, sites)]))
    for name, site in extra.get("add", []):
        out.append(entry(name, None, site, [], [], None, "", places))
    for name, sites in official:
        # The sites that a project names in its own warning count, whatever the lists say
        found = [item for item in out if same(item["n"]) == same(name)]
        if not found:
            # One file at most: whisper.com is no copy of a little known program named Whisper
            found = [{**entry(name, None, sites[0], [], [], None, "", places), "c": 1}]
            out.append(found[0])
        for place in filter(None, map(places.of, sites)):
            if not any(place in item.get("s", []) for item in found):
                found[0].setdefault("s", []).append(place)
    add_homepages(out, homepages({place for app in out for place in [*app.get("s", []), *app.get("d", [])]}), places, known)
    return merge(out, hashes)


def add_homepages(apps, homepages, places, known=()):
    listed = {place for app in apps for place in app.get("s", [])}
    owners = collections.defaultdict(set)
    # A page on somebody else's website (a blog, a shop, a model on Hugging Face) doesn't make the whole website theirs
    def own(repository, url):
        place = places.of(url)
        if not place or place in listed or urlsplit(url).path in ("", "/"):
            return True
        label = same(domain_of(place).split(".")[0])
        names = [same(part) for part in repository.split("/")[1:]]
        return domain_of(place) not in known and any(len(a) > 2 and a in b for name in names for a, b in ((label, name), (name, label)))

    homepages = {repository: url for repository, url in homepages.items() if own(repository, url)}
    for repository, url in homepages.items():
        owners[places.of(url)].add(repository.split("/")[1])
    for app in apps:
        for repository in [*app.get("s", []), *app.get("d", [])]:
            place = places.of(homepages.get(repository, ""))
            # An address that several owners name is a chat, a shop or a company they build on, not their own
            if place and place not in app.get("s", []) and len(owners[place]) < 3:
                app.setdefault("s", []).append(place)
        if "d" in app:
            app["d"] = [place for place in app["d"] if place not in app.get("s", [])]


def entry(name, publisher, site, more, sources, alias, system, places):
    item = {"n": name.strip()}
    if publisher and publisher != name:
        item["p"] = publisher
    if site and host_of(site)[0]:
        item["u"] = site
    places_ = [places.of(u) for u in [site, *more] if u]
    item["s"] = list(dict.fromkeys(p for p in places_ if p))
    item["d"] = [place for place, _ in collections.Counter(sources).most_common() if place not in item["s"]][:12]
    if alias and alias.lower() != name.lower():
        item["a"] = alias
    item["o"] = system
    return {k: v for k, v in item.items() if v}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cask", required=True)
    parser.add_argument("--suffixes", required=True)
    parser.add_argument("--sites", required=True, help="the first lines of https://downloads.majestic.com/majestic_million.csv")
    parser.add_argument("--out", required=True)
    parser.add_argument("--pages", help="where to write the pages of single programs, if not to --out")
    parser.add_argument("--homepages", help="where to keep the websites that GitHub repositories name; asks GitHub when the file is missing (needs GITHUB_TOKEN)")
    parser.add_argument("--min-apps", type=int, default=0, help="fail when fewer programs than this are found")
    parser.add_argument("--min-homepages", type=int, default=0, help="the same for the websites from GitHub")
    args = parser.parse_args()

    rules = load_suffixes(pathlib.Path(args.suffixes).read_text("utf-8"))
    places = Places(rules, json.loads((HERE / "shared-hosts.json").read_text("utf-8")))
    extra = json.loads((HERE / "corrections.json").read_text("utf-8"))
    casks = json.loads(pathlib.Path(args.cask).read_text("utf-8"))

    def ask_github(found):
        if not args.homepages:
            return {}
        file = pathlib.Path(args.homepages)
        if not file.exists():
            file.write_text(json.dumps(homepages.fetch(found, os.environ["GITHUB_TOKEN"])), "utf-8")
        answer = json.loads(file.read_text("utf-8"))
        if len(answer) < args.min_homepages:
            sys.exit(f"GitHub gave only {len(answer)} websites, expected at least {args.min_homepages}")
        return answer

    sites = [row.split(",")[2] for row in pathlib.Path(args.sites).read_text("utf-8").splitlines()[1:]]
    programs, checked = pages.load()
    warned = pages.warned(programs)
    newest = pages.Newest(programs, version_key)
    newest.add_casks(programs, casks)
    official = [(p["name"], pages.official(p)) for p in programs.values() if p["warnings"]]
    apps, hashes = build(newest.watch(read_winget(sys.stdin.buffer)), casks, places, extra, ask_github, set(sites), official)
    if len(apps) < args.min_apps:
        sys.exit(f"Only {len(apps)} programs found, expected at least {args.min_apps}")

    out = pathlib.Path(args.out)
    (out / "files").mkdir(parents=True, exist_ok=True)
    listed = {domain_of(place) for app in apps for place in [*app.get("s", []), *app.get("d", [])]}
    known = [site for site in sites if registrable(site, rules) == site and site not in listed and site not in places.shared]
    (out / "known.txt").write_text("\n".join(known) + "\n", "utf-8")
    shards = collections.defaultdict(list)
    for sha in sorted(hashes):
        # 24 more characters (96 bits) are plenty to tell the files apart
        for index, version in hashes[sha][:3]:
            shards[sha[:2]].append(f"{sha[2:26]} {index} {version}")
    # Both carry the same stamp, since the numbers in files/ are positions in apps.json
    built = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    for n in range(256):
        (out / "files" / f"{n:02x}.txt").write_text("\n".join([built, *shards[f"{n:02x}"]]) + "\n", "utf-8")
    (out / "apps.json").write_text(json.dumps({"built": built, "files": len(hashes), "shared": places.shared, "warned": warned, "apps": apps}, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"{len(apps)} programs, {len(hashes)} files")

    for app in apps:
        for place in [*app.get("s", []), *app.get("d", [])]:
            if domain_of(place) in warned:
                print(f"Look at this: {place} is listed for {app['n']}, but {warned[domain_of(place)][0]} warns about it")
    listed_sites = {place for app in apps for place in app.get("s", [])}
    left_out = pages.write(pathlib.Path(args.pages or args.out), programs, checked, newest, built[:10], lambda p: places.of(p["site"]) in listed_sites)
    if left_out:
        print("No page, because the lists name another site: " + ", ".join(left_out))


if __name__ == "__main__":
    main()
