#!/usr/bin/env python3
"""Looks up every warning in warnings.json again: does the source still name the address, and is it from the project?

Run it by hand now and then: python3 build/check_warnings.py (needs the gh command, signed in)
"""
import datetime
import html
import json
import pathlib
import re
import subprocess
import sys
import urllib.request

TEAM = {"OWNER", "MEMBER", "COLLABORATOR"}


def gh(path, *more):
    return subprocess.run(["gh", "api", path, *more], capture_output=True, text=True, check=True).stdout


def plain(text):
    """example[.]com, example (dot) com and example<sub>•</sub>com are all example.com"""
    text = re.sub(r"<[^>]+>", "", html.unescape(text)).replace("•", ".").lower()
    return re.sub(r"\s*[\[(]\.[\])]\s*|[\s-]*[\[(]?\bdot\b[\])]?(?:\(\))?[\s-]*|\(\)dot\(\)| \. ", ".", text)


def read(proof):
    """The text of a source, and whether somebody from the project wrote in it."""
    readme = re.fullmatch(r"https://github\.com/([^/]+/[^/#]+)#readme", proof)
    if readme:
        return gh(f"repos/{readme[1]}/readme", "-H", "Accept: application/vnd.github.raw"), True
    issue = re.fullmatch(r"https://github\.com/([^/]+/[^/]+)/issues/(\d+)", proof)
    if issue:
        first = json.loads(gh(f"repos/{issue[1]}/issues/{issue[2]}"))
        answers = json.loads(gh(f"repos/{issue[1]}/issues/{issue[2]}/comments?per_page=100"))
        text = "\n".join([first["title"], first["body"] or "", *(a["body"] for a in answers)])
        return text, any(a["author_association"] in TEAM for a in [first, *answers])
    request = urllib.request.Request(proof, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(request, timeout=30).read().decode("utf-8", "replace"), True


def main():
    file = pathlib.Path(__file__).parent / "warnings.json"
    content = file.read_text("utf-8")
    bad = 0
    for warning in json.loads(content)["warnings"]:
        try:
            text, team = read(warning["proof"])
        except Exception as error:
            text, team = "", True
            print(f"{warning['name']}: {error}")
        missing = [] if warning.get("says", "\0").lower() in text.lower() else [d for d in warning["not"] if d not in plain(text)]
        if missing or not team:
            bad += 1
            print(f"{warning['name']}: {', '.join(missing) or 'nobody from the project wrote there'} ({warning['proof']})")
    if bad:
        sys.exit(f"{bad} to look at")
    file.write_text(re.sub(r'"checked": "[^"]*"', f'"checked": "{datetime.date.today()}"', content, count=1), "utf-8")


if __name__ == "__main__":
    main()
