#!/usr/bin/env python3
"""brand-passport-migrate.py: one-time switch of the site's source to the "Passport" brand standard (29 Nov 2026).

Faheem chose the "Passport" standard (claude/BRAND-STANDARD-Passport-v1-29-Nov-2026.md). This rewrites the old
house-look values in the site's source files:
  - colours: Cream, Sand, Clay, Gold, Ink, Soft, Mute and the two ink tints become Salt, Khor Water, Liwa Dusk,
    Al Quaa Night, Night Soft, Night Mute and Line (hex and rgba forms);
  - fonts: Cormorant Garamond -> 'SB Display' (Archivo width 125, capitals), Jost -> Archivo, Space Mono ->
    'SB Label' (Archivo width 112, capitals), Amiri -> Noto Kufi Arabic, IBM Plex Sans Arabic -> Noto Sans Arabic;
    italic Cormorant (quotes) becomes plain Archivo text, since the standard has no italics;
  - corners: every border radius that is not a percentage becomes 0 (square buttons, chips, cards and photos).
The faces themselves are declared in assets/sahra-system.css. Garment colours (colourHex) are product specs and
are never touched. Run once from the site folder; it is idempotent (a second run changes nothing).
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'node_modules', '.git', '_backup', '_drafts', 'uploads', 'admin', 'fonts', '.vercel', 'print-files'}
SKIP_FILES = {'palette-guard.js', 'contrast-guard.js', 'contrast-audit.js', 'contrast-probe.js', 'brand-passport-migrate.py', 'sahra-system.css'}
EXT = ('.js', '.css', '.html', '.json', '.svg')

HEX = {'FAF6EF': 'E9ECE6', 'F3DDB8': 'CFDAD5', '7E4114': '3B2F5C', '8F6212': '3B2F5C', '2A2016': '111A1F',
       '4A4136': '444F52', '6B6256': '5A6568', 'E5E1D9': 'BFC6C0', 'F2EDE6': 'CFDAD5'}
RGB = {(250, 246, 239): (233, 236, 230), (243, 221, 184): (207, 218, 213), (126, 65, 20): (59, 47, 92),
       (143, 98, 18): (59, 47, 92), (42, 32, 22): (17, 26, 31), (74, 65, 54): (68, 79, 82), (107, 98, 86): (90, 101, 104)}

# unquoted on purpose: valid CSS, and safe inside single- or double-quoted JS strings and style attributes
DISPLAY = "SB Display,SB Display Fallback,system-ui,sans-serif"
TEXT = "Archivo,SB Fallback,system-ui,sans-serif"
LABEL = "SB Label,SB Fallback,system-ui,sans-serif"
CAPS_D = ';text-transform:uppercase;letter-spacing:.04em'
CAPS_L = ';text-transform:uppercase;letter-spacing:.16em'

# a font-family list (quoted or bare names, var(...) wrappers), ending before ; } " ` ' (when not part of a name) or !important
FAM = r"(?<![0-9A-Za-z.%)])(?:var\(--[a-z-]+,\s*)?(?:'[^']*'|\"[^\"]*\"|[A-Za-z][A-Za-z0-9 -]*)(?:\s*,\s*(?:'[^']*'|\"[^\"]*\"|[A-Za-z][A-Za-z0-9 -]*))*\)?"


def fonts(s):
    # 1. shorthand with Cormorant: italic -> text; otherwise display + capitals
    def short(m):
        pre, fam, imp = m.group(1), m.group(2), m.group(3) or ''
        if 'italic' in pre:
            return pre.replace('italic ', '').replace('italic', '') + TEXT + imp
        return pre + DISPLAY + imp + CAPS_D
    s = re.sub(r"(font:\s*[^;{}\"'`]*?)(" + FAM + r")(\s*!important)?(?=\s*[;}\"`]|\s*$)",
               lambda m: short(m) if re.search(r"Cormorant", m.group(2)) else m.group(0), s, flags=re.M)
    # 2. font-family with Cormorant -> display + capitals
    s = re.sub(r"(font-family:\s*)(" + FAM + r")(\s*!important)?(?=\s*[;}\"`]|\s*$)",
               lambda m: m.group(1) + DISPLAY + (m.group(3) or '') + CAPS_D if 'Cormorant' in m.group(2) else m.group(0), s, flags=re.M)
    # 3. Space Mono in a declaration -> label + capitals
    s = re.sub(r"(font(?:-family)?:\s*[^;{}\"`]*?)(" + FAM + r")(\s*!important)?(?=\s*[;}\"`]|\s*$)",
               lambda m: m.group(1) + LABEL + (m.group(3) or '') + CAPS_L if 'Space Mono' in m.group(2) else m.group(0), s, flags=re.M)
    # 4. Jost stacks in declarations -> text stack
    s = re.sub(r"(font(?:-family)?:\s*[^;{}\"`]*?)(" + FAM + r")(\s*!important)?(?=\s*[;}\"`]|\s*$)",
               lambda m: m.group(1) + TEXT + (m.group(3) or '') if re.search(r"\bJost\b", m.group(2)) and 'SB ' not in m.group(2) and 'Archivo' not in m.group(2) else m.group(0), s, flags=re.M)
    # 5. remaining names (custom properties, canvas font strings, Arabic stacks); existing quotes are kept
    s = s.replace('Cormorant Garamond', 'SB Display').replace('Space Mono', 'SB Label').replace('IBM Plex Sans Arabic', 'Noto Sans Arabic')
    s = re.sub(r"\bAmiri\b", "Noto Kufi Arabic", s); s = re.sub(r"\bJost\b", "Archivo", s)
    s = re.sub(r"(SB Display'?(?:,\s*'?SB Display Fallback'?)?),\s*(?:Georgia,\s*)?serif", r"\1,system-ui,sans-serif", s)
    s = re.sub(r"(SB Label'?(?:,\s*'?SB Fallback'?)?),\s*(?:ui-monospace,\s*)?(?:Menlo,\s*)?monospace", r"\1,system-ui,sans-serif", s)
    return s


def colours(s):
    for a, b in HEX.items():
        s = re.sub(r'#' + a + r'(?![0-9A-Fa-f])', '#' + b, s, flags=re.I)
    def rgb(m):
        k = tuple(int(x) for x in m.group(2, 3, 4))
        if k not in RGB: return m.group(0)
        n = RGB[k]; return f"{m.group(1)}({n[0]},{n[1]},{n[2]}"
    return re.sub(r'(rgba?)\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})', rgb, s)


def corners(s):
    def r(m):
        v = m.group(2)
        if '%' in v or 'var(' in v or 'calc(' in v: return m.group(0)
        if not re.search(r'\d', v): return m.group(0)
        return m.group(1) + '0'
    s = re.sub(r"((?<![\w-])(?:border(?:-(?:top|bottom)-(?:left|right))?-radius)\s*:\s*)([^;}\"'`!]+?)(?=\s*(?:!important)?\s*[;}\"'`])", r, s)
    s = re.sub(r'(--sb-radius\s*:\s*)999px', r'\g<1>0', s)
    return s


def run(dry=False):
    changed = []
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
        for f in files:
            if not f.endswith(EXT) or f in SKIP_FILES: continue
            p = os.path.join(d, f); rel = os.path.relpath(p, ROOT)
            if rel.startswith('content/products/') or rel.startswith('assets/passport/'):
                if not rel.startswith('content/products/'): continue
            try: s = open(p, encoding='utf-8').read()
            except Exception: continue
            if rel.startswith('content/products/'):
                # only the page theme and accent, never colourHex
                n = re.sub(r'("(?:theme2?|accent)"\s*:\s*")#([0-9A-Fa-f]{6})"', lambda m: m.group(1) + '#' + HEX.get(m.group(2).upper(), m.group(2)) + '"', s)
            else:
                n = corners(colours(fonts(s)))
            if n != s:
                changed.append(rel)
                if not dry: open(p, 'w', encoding='utf-8').write(n)
    print(f'{len(changed)} file(s) {"would change" if dry else "changed"}')
    for c in changed[:400]: print('  ' + c)


if __name__ == '__main__':
    run('--dry' in sys.argv)
