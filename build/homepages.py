"""Asks GitHub which website the owners of each repository name for it.

Many programs are listed with their GitHub page only, although they have a website of their own (caddyserver.com, restic.net).
"""
import json
import re
import time
import urllib.error
import urllib.request

REPOSITORY = re.compile(r"^github\.com/([a-z0-9-]+)/([a-z0-9._-]+)$")
SIZE = 100


def ask(query, token):
    request = urllib.request.Request("https://api.github.com/graphql", data=json.dumps({"query": query}).encode(),
                                     headers={"Authorization": f"Bearer {token}", "User-Agent": "real-download"})
    for wait in (5, 20, 60, None):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                # A deleted repository gives an error for its own field only, so "data" is still there
                return json.load(response).get("data") or {}
        except (urllib.error.URLError, TimeoutError) as error:
            if wait is None:
                raise
            print(f"GitHub: {error}, trying again in {wait} s")
            time.sleep(wait)


def fetch(places, token):
    """{place: homepage} for the places that are GitHub repositories with a homepage"""
    found = {}
    repositories = sorted({p for p in places if REPOSITORY.match(p)})
    for start in range(0, len(repositories), SIZE):
        part = repositories[start:start + SIZE]
        fields = []
        for number, place in enumerate(part):
            owner, name = REPOSITORY.match(place).groups()
            fields.append(f'r{number}: repository(owner: {json.dumps(owner)}, name: {json.dumps(name)}) {{ homepageUrl }}')
        answer = ask("{" + "\n".join(fields) + "}", token)
        for number, place in enumerate(part):
            url = ((answer.get(f"r{number}") or {}).get("homepageUrl") or "").strip()
            if url:
                found[place] = url if "://" in url else "https://" + url
    return found
