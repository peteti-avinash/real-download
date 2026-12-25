# Real Download

Check if a download site or an installer is the real one.

**[Open it](https://peteti-avinash.github.io/real-download/)** (free, no account)

![7zip.com is checked. The page says the listed site is 7-zip.org](docs/example.png)

Search for 7-Zip, VLC or KeePass and you can end up on a fake site. Here you can:

- paste a link and see if it is the listed site
- type a name and get the listed site
- drop an installer and see if it is the original file

The file stays on your computer.

## Fake sites

[FAKE-SITES.md](FAKE-SITES.md) lists sites that use the name of Notepad++, PuTTY, Maccy, OrcaSlicer and about 60 other programs, but aren't run by them. Each one links to the warning, nearly always from the project itself. You can block them all in uBlock Origin, AdGuard Home or Pi-hole with this list:

```
https://peteti-avinash.github.io/real-download/fake-sites.txt
```

## How it knows

It looks in the lists behind [winget](https://github.com/microsoft/winget-pkgs) (Windows) and [Homebrew](https://github.com/Homebrew/homebrew-cask) (Mac), about 20,000 programs. They are updated every day.

It is not a virus scanner. "Not in the lists" does not mean a site is bad, and a listed program is not a promise that it is good.

## Something wrong or missing?

Open an issue, or add it to [build/corrections.json](build/corrections.json). Fake sites go in [build/warnings.json](build/warnings.json).

## Run it yourself

```sh
npm install
npm test
```

To build the lists, see [the workflow](.github/workflows/publish.yml). Then run `npm start` and open http://localhost:8080.

## Data and licences

The code is MIT. The lists come from winget-pkgs (MIT), homebrew-cask (BSD 2-Clause) and the [Majestic Million](https://majestic.com/reports/majestic-million) (CC BY 3.0). The full texts are in [LICENSES.md](LICENSES.md).
