import io
import json
import pathlib
import sys
import tarfile
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "build"))
import build_data as b  # noqa: E402
import pages  # noqa: E402

RULES = b.load_suffixes("// comment\ncom\norg\nio\nuk\nco.uk\n*.ck\n!www.ck\ngithub.io\nли\n")
SHARED = {"github.com": 2, "sourceforge.net": 2, "docs.google.com": 0, "discord.gg": 0}
PLACES = b.Places(RULES, SHARED)
A, B, C = "a" * 64, "b" * 64, "c" * 64


def tarball(files):
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as tar:
        for name, text in files.items():
            info = tarfile.TarInfo("winget-pkgs-master/" + name)
            info.size = len(text.encode())
            tar.addfile(info, io.BytesIO(text.encode()))
    data.seek(0)
    return data


class Build(unittest.TestCase):
    def test_places(self):
        for url, place in {
            "https://www.7-zip.org/a": "7-zip.org",
            "https://doublecmd.sourceforge.io/": "doublecmd|sourceforge.io",
            "https://a.b.example.co.uk/": "a.b|example.co.uk",
            "https://someone.github.io/tool/": "someone.github.io",
            "https://github.com/Owner/Name.git": "github.com/owner/name",
            "https://github.com/Owner": None,
            "https://downloads.sourceforge.net/project/keepass/x.exe": "sourceforge.net/projects/keepass",
            "https://docs.google.com/x": None,
            "https://www.example.org/~name/tool/": "example.org/~name",
            "https://user.www.ck/": "user|www.ck",
            "http://com/": None,
            "ftp://example.com/": None,
            "": None,
        }.items():
            self.assertEqual(PLACES.of(url), place, url)

    def test_official_sites(self):
        found, _ = b.build([], [], PLACES, {"add": [["Zip", "https://zip.org/"], ["Zap", "https://zap.org/"]]}, official=[("ZIP", ["https://zip.app/"]), ("Zap", ["https://www.zap.org/x"]), ("New", ["https://new.org/", "https://github.com/New/New"])])
        self.assertEqual({a["n"]: a["s"] for a in found}, {"Zip": ["zip.org", "zip.app"], "Zap": ["zap.org"], "New": ["new.org", "github.com/new/new"]})
        self.assertEqual({a["n"]: a.get("c") for a in found}, {"Zip": None, "Zap": None, "New": 1})

    def test_yaml_values(self):
        for text, value in {"'it''s'": "it's", '"a \\"b\\""': 'a "b"', "plain # note": "plain", "a#b": "a#b"}.items():
            self.assertEqual(b.plain(text), value)

    def test_reads_manifests(self):
        base = "manifests/z/Zip/Zip/"
        files = {
            base + "9.0/Zip.Zip.locale.en-US.yaml": "PackageIdentifier: Zip.Zip\nPackageVersion: 9.0\nPackageName: Old Zip\nPackageUrl: https://old.example.com\nManifestType: defaultLocale\n",
            base + "10.0/Zip.Zip.locale.en-US.yaml": "\ufeffPackageIdentifier: Zip.Zip\r\nPackageVersion: 10.0\r\nPublisher: Zip Inc.\r\nPublisherUrl: https://www.zip.org/\r\nPackageName: 'Zip'\r\nPackageUrl: https://github.com/zip/zip\r\nMoniker: zippy\r\nManifestType: defaultLocale\r\n",
            base + "10.0/Zip.Zip.locale.de-DE.yaml": "PackageIdentifier: Zip.Zip\nPackageVersion: 10.0\nPackageName: Reissverschluss\nManifestType: locale\n",
            base + "10.0/Zip.Zip.installer.yaml": f"PackageIdentifier: Zip.Zip\nPackageVersion: 10.0\nInstallers:\n- Architecture: x64\n  InstallerUrl: https://dl.zip.org/a.exe\n  InstallerSha256: {A.upper()}\n- InstallerUrl: https://dl.zip.org/b.exe\n  InstallerSha256: {B}\nManifestType: installer\n",
            "README.md": "PackageIdentifier: No.No\n",
        }
        casks = [
            {"token": "zip", "name": ["Zip"], "homepage": "https://www.zip.org/", "url": "https://dl.zip.org/a.dmg", "version": "10.0,5", "sha256": C},
            {"token": "font-x", "name": ["X"], "homepage": "https://x.org"},
            {"token": "gone", "name": ["Gone"], "homepage": "https://gone.org", "disabled": True},
        ]
        asked = []
        apps, hashes = b.build(b.read_winget(tarball(files)), casks, PLACES, {"add": [["More", "https://more.com/"]]},
                               lambda places: asked.append(places) or {"github.com/zip/zip": "https://zip.io"})
        self.assertEqual(asked, [{"github.com/zip/zip", "zip.org", "dl|zip.org", "more.com"}])
        self.assertEqual(apps, [
            {"n": "Zip", "p": "Zip Inc.", "u": "https://github.com/zip/zip", "s": ["github.com/zip/zip", "zip.org", "zip.io"], "d": ["dl|zip.org"], "a": "zippy", "o": "wm", "c": 3},
            {"n": "More", "u": "https://more.com/", "s": ["more.com"]},
        ])
        self.assertEqual(hashes, {A: [(0, "10.0")], B: [(0, "10.0")], C: [(0, "10.0")]})

    def test_same_name_other_program(self):
        apps, _ = b.build([], [{"token": t, "name": ["Dive"], "homepage": f"https://{t}.org", "version": "1"} for t in ("one", "two")], PLACES, {})
        self.assertEqual([app["s"] for app in apps], [["one.org"], ["two.org"]])

    def test_homepages_that_many_share(self):
        apps = [{"n": str(i), "s": [f"github.com/o{i}/x"]} for i in range(3)]
        b.add_homepages(apps, {f"github.com/o{i}/x": "https://chat.example.com/room" for i in range(3)}, PLACES)
        self.assertEqual([app["s"] for app in apps], [[f"github.com/o{i}/x"] for i in range(3)])

    def test_homepage_on_a_big_website(self):
        apps = [{"n": "x", "s": ["github.com/o/x"]}]
        b.add_homepages(apps, {"github.com/o/x": "https://big.com/o/x"}, PLACES, {"big.com"})
        self.assertEqual(apps[0]["s"], ["github.com/o/x"])
        b.add_homepages(apps, {"github.com/o/x": "https://big.com/"}, PLACES, {"big.com"})
        self.assertEqual(apps[0]["s"], ["github.com/o/x", "big.com"])

    def test_corrections_are_complete(self):
        folder = pathlib.Path(b.HERE)
        extra = json.loads((folder / "corrections.json").read_text("utf-8"))
        for name, site in extra["add"]:
            self.assertTrue(name and site.startswith("https://"), name)
        self.assertEqual(len({name for name, _ in extra["add"]}), len(extra["add"]))


class Pages(unittest.TestCase):
    EVIL = {"name": "A <b> & \"c\"", "slug": "a-b-c", "id": "A.A", "site": "https://a.org/", "warnings": [{"name": "A <b> & \"c\"", "site": "https://a.org/", "not": ["a.com"], "proof": "https://a.org/?a=1&b=2"}]}

    def write(self, programs, is_listed=lambda p: True):
        newest = pages.Newest(programs, b.version_key)
        manifests = [{"PackageIdentifier": "A.A", "PackageVersion": v, "urls": [f"https://dl.a.org/{v}/<x>.exe"], "hashes": [sha]} for v, sha in (("9.0", A), ("10.0", B), ("9.5", C))]
        list(newest.watch(manifests))
        with tempfile.TemporaryDirectory() as folder:
            left_out = pages.write(pathlib.Path(folder), programs, "2026-01-02", newest, "2026-01-03", is_listed)
            return left_out, {str(f.relative_to(folder)): f.read_text("utf-8") for f in pathlib.Path(folder).rglob("*") if f.is_file()}

    def test_names_from_outside_stay_text(self):
        _, files = self.write({"x": self.EVIL})
        text = files["program/a-b-c/index.html"]
        self.assertNotIn("<b>", text)
        self.assertNotIn("<x>", text)
        self.assertIn("A &lt;b&gt; &amp; &quot;c&quot;", text)
        self.assertIn('href="https://a.org/?a=1&amp;b=2"', text)

    def test_newest_version(self):
        _, files = self.write({"x": self.EVIL})
        self.assertIn(B, files["program/a-b-c/index.html"])
        self.assertNotIn(A, files["program/a-b-c/index.html"])

    def test_no_page_when_the_lists_name_another_site(self):
        plain = {"name": "Plain", "slug": "plain", "site": "https://plain.org/", "warnings": []}
        left_out, files = self.write({"x": self.EVIL, "Plain": plain}, lambda p: False)
        self.assertEqual(left_out, ["Plain"])
        self.assertNotIn("program/plain/index.html", files)
        self.assertNotIn("program/plain/", files["sitemap.xml"] + files["fake-sites/index.html"])
        self.assertIn("program/a-b-c/index.html", files)

    def test_same_file_names(self):
        self.assertEqual(pages.file_names(["https://a/w32/p.zip", "https://a/w64/p.zip", "https://a/b%20c.exe"]), ["w32/p.zip", "w64/p.zip", "b c.exe"])

    def test_the_real_lists(self):
        programs, checked = pages.load()
        slugs = [p["slug"] for p in programs.values()]
        self.assertEqual(len(slugs), len(set(slugs)))
        shared = json.loads((pages.HERE / "shared-hosts.json").read_text("utf-8"))
        named = [a for p in programs.values() for w in p["warnings"] for a in w["not"]]
        self.assertEqual(len(named), len(set(named)))
        self.assertFalse(set(named) & {b.host_of(p["site"])[0].removeprefix("www.") for p in programs.values()})
        for address in named:
            self.assertRegex(address, r"^[a-z0-9-]+(\.[a-z0-9-]+)+$")
            self.assertFalse(any(address == s or address.endswith("." + s) for s in shared), address)
        for p in programs.values():
            self.assertTrue(all(url.startswith("https://") for url in [p["site"], *(w["proof"] for w in p["warnings"])]))
        self.assertEqual((pages.HERE.parent / "FAKE-SITES.md").read_text("utf-8"), pages.markdown(programs, checked), "run python3 build/pages.py")


if __name__ == "__main__":
    unittest.main()
