// A small copy of the lists, with the traps that the real ones have
export const lists = {
  built: '2026-01-01T00:00:00Z',
  files: 2,
  shared: { 'sites.google.com': 0, 'github.com': 2, 'sourceforge.net': 2, 'github.io': 0 },
  warned: {
    'notepad.plus': ['Notepad++', 'https://notepad-plus-plus.org/', 'https://notepad-plus-plus.org/news/help-to-take-down-parasite-site'],
    'fake-7-zip.example': ['7-Zip', 'https://www.7-zip.org/', 'https://example.org/report', 'Example Security'],
  },
  apps: [
    { n: '7-Zip', p: 'Igor Pavlov', u: 'https://www.7-zip.org/', s: ['7-zip.org'], o: 'wm', c: 40 },
    { n: 'PuTTY', p: 'Simon Tatham', u: 'https://www.chiark.greenend.org.uk/~sgtatham/putty/', s: ['chiark|greenend.org.uk/~sgtatham'], d: ['the|earth.li'], o: 'w', c: 40 },
    { n: 'Double Commander', u: 'https://doublecmd.sourceforge.io/', s: ['doublecmd|sourceforge.io'], d: ['sourceforge.net/projects/doublecmd'], o: 'w', c: 9 },
    { n: 'OBS Studio', p: 'OBS Project', u: 'https://obsproject.com/', s: ['obsproject.com'], d: ['github.com/obsproject/obs-studio'], o: 'wm', c: 40 },
    { n: 'Google Chrome (EXE)', p: 'Google LLC', u: 'https://www.google.com/chrome/', s: ['google.com'], d: ['dl|google.com'], o: 'w', c: 300 },
    { n: 'Mozilla Firefox (en-US)', p: 'Mozilla', u: 'https://www.mozilla.org/firefox/', s: ['mozilla.org'], a: 'firefox', o: 'w', c: 900 },
    { n: 'Mozilla Firefox (de)', p: 'Mozilla', u: 'https://www.mozilla.org/firefox/', s: ['mozilla.org'], a: 'firefox', o: 'w', c: 200 },
    { n: 'Python 3.14', p: 'Python Software Foundation', u: 'https://www.python.org/', s: ['python.org'], o: 'w', c: 60 },
    { n: 'Stackless Python', u: 'https://github.com/stackless-dev/stackless', s: ['github.com/stackless-dev/stackless'], o: 'w', c: 2 },
    { n: 'Weather', u: 'https://github.com/someone/weather', s: ['github.com/someone/weather'], o: 'w', c: 1 },
    { n: 'KeePass', p: 'Dominik Reichl', u: 'https://keepass.info/', s: ['keepass.info'], o: 'wm', c: 50 },
    { n: 'CPUID CPU-Z', p: 'CPUID', u: 'https://www.cpuid.com/', s: ['cpuid.com'], a: 'cpu-z', o: 'w', c: 30 },
    { n: 'Notepad++', p: 'Notepad++ Team', u: 'https://notepad-plus-plus.org/', s: ['notepad-plus-plus.org'], o: 'w', c: 90 },
    { n: 'Claude', p: 'Anthropic, PBC', u: 'https://claude.ai/download', s: ['claude.ai'], o: 'wm', c: 90 },
    { n: 'Obsidian', u: 'https://obsidian.md/', s: ['obsidian.md'], o: 'w', c: 60 },
    { n: 'No Site', d: ['cdn|example.net'], o: 'w', c: 12 },
  ],
};
export const known = ['softonic.com', 'weather.com', 'putty.org'];
