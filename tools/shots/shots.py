"""Repeatable screenshots of Frontier Realms.

Serves the repo on a local port, opens the game's test mode in headless Chrome and saves
every fixed camera (painted look on and off) plus the unit gallery, at phone and desktop size,
to tools/shots/out/<label>/. Also measures frame times while panning and writes perf.json.

    tools\\shots\\.venv\\Scripts\\python tools\\shots\\shots.py baseline
    tools\\shots\\.venv\\Scripts\\python tools\\shots\\shots.py m1 --compare baseline

Setup (once):  py -3 -m venv tools\\shots\\.venv
               tools\\shots\\.venv\\Scripts\\python -m pip install -r tools\\shots\\requirements.txt
It drives the Chrome already installed on this machine, so no browser download is needed.
"""
import argparse
import functools
import hashlib
import http.server
import json
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(__file__).resolve().parent / 'out'
SEED = 'nile'
GAME = f'games/frontier/index.html?seed={SEED}&size=medium&opp=3&autostart=1'

# Software WebGL (SwiftShader) gives the same pixels on every run
SHOT_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--hide-scrollbars']

VIEWPORTS = {
    'phone': dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True),
    'desktop': dict(viewport={'width': 1280, 'height': 800}, device_scale_factor=1),
}
LOOKS = {'painted': 'on', 'plain': 'off'}
CAMS = [
    ('game', 'cam=game&reveal=1'),
    ('close', 'cam=close&reveal=1'),
    ('top', 'cam=top&reveal=1'),
    ('fog', 'cam=game'),                                # normal exploration: unexplored tiles under clouds
    ('units-game', 'cam=game&reveal=1&units=1'),        # one of every unit type for every civ
    ('units-close', 'cam=close&reveal=1&units=1'),
]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def serve():
    httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f'http://127.0.0.1:{httpd.server_address[1]}/'


def watch_errors(page, errors, name):
    page.on('console', lambda m: m.type == 'error' and errors.append(f'{name}: {m.text}'))
    page.on('pageerror', lambda e: errors.append(f'{name}: {e}'))


def open_game(ctx, base, query, errors, name):
    page = ctx.new_page()
    watch_errors(page, errors, name)
    page.goto(f'{base}{GAME}&{query}')
    page.wait_for_function('window.FR_TEST && window.FR_TEST.ready', timeout=60000)
    page.evaluate('FR_TEST.ready')
    page.evaluate('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))')
    return page


def capture(pw, base, dest, errors):
    browser = pw.chromium.launch(channel='chrome', headless=True, args=SHOT_ARGS)
    shots = []
    for vname, vopts in VIEWPORTS.items():
        for look, val in LOOKS.items():
            ctx = browser.new_context(**vopts)
            ctx.add_init_script(f"localStorage.setItem('frontier-painterly', '{val}')")
            for cam, query in CAMS:
                name = f'{vname}-{look}-{cam}'
                page = open_game(ctx, base, query, errors, name)
                path = dest / f'{name}.png'
                page.screenshot(path=str(path), animations='disabled')
                shots.append(path)
                page.close()
                print('  shot', name)
            ctx.close()
        ctx = browser.new_context(**vopts)
        page = ctx.new_page()
        name = f'{vname}-gallery'
        watch_errors(page, errors, name)
        part = 'game' if vname == 'phone' else 'all'   # the close-size grid is too tall for a phone-width page
        page.goto(f'{base}games/frontier/gallery.html?part={part}')
        page.wait_for_function('window.GALLERY_READY === true', timeout=120000)
        path = dest / f'{name}.png'
        page.screenshot(path=str(path), full_page=True, animations='disabled')
        shots.append(path)
        print('  shot', name)
        ctx.close()
    browser.close()
    return shots


def perf(pw, base, errors):
    """Frame times while panning, on a 1080x2400 phone screen (360x800 at 3x) with 4x CPU throttle,
    plus the same unthrottled on desktop. Uses Chrome's default GPU choice; the renderer is recorded."""
    browser = pw.chromium.launch(channel='chrome', headless=True, args=['--hide-scrollbars'])
    result = {}
    setups = {
        'phone-4x-throttle': (dict(viewport={'width': 360, 'height': 800}, device_scale_factor=3, is_mobile=True, has_touch=True), 4),
        'desktop': (VIEWPORTS['desktop'], 1),
    }
    for sname, (vopts, throttle) in setups.items():
        for look, val in LOOKS.items():
            ctx = browser.new_context(**vopts)
            ctx.add_init_script(f"localStorage.setItem('frontier-painterly', '{val}')")
            page = open_game(ctx, base, 'cam=game&reveal=1&units=1', errors, f'perf-{sname}-{look}')
            cdp = ctx.new_cdp_session(page)
            cdp.send('Emulation.setCPUThrottlingRate', {'rate': throttle})
            r = page.evaluate('FR_TEST.bench(60)')
            r['gpu'] = page.evaluate("""(() => { const gl = document.createElement('canvas').getContext('webgl');
                const d = gl && gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()""")
            result[f'{sname}-{look}'] = r
            print(f'  perf {sname}-{look}: avg {r["avgMs"]} ms, p95 {r["p95Ms"]} ms, calls {r["calls"]}, tris {r["tris"]}, static {r["staticMs"]} ms')
            ctx.close()
    browser.close()
    return result


def compare(dest, other):
    """Mean absolute pixel difference (0-255) per image against another label; writes diff images."""
    from PIL import Image, ImageChops, ImageStat
    rows = []
    for p in sorted(dest.glob('*.png')):
        q = other / p.name
        if not q.exists():
            rows.append((p.name, None))
            continue
        a, b = Image.open(p).convert('RGB'), Image.open(q).convert('RGB')
        if a.size != b.size:
            rows.append((p.name, 'size differs'))
            continue
        d = ImageChops.difference(a, b)
        mean = sum(ImageStat.Stat(d).mean) / 3
        peak = max(hi for lo, hi in d.getextrema())
        if peak > 1:   # 1-level differences are Chrome blending the see-through HUD bars: treat as identical
            (dest / 'diff').mkdir(exist_ok=True)
            d.point(lambda v: min(255, v * 4)).save(dest / 'diff' / p.name)
        rows.append((p.name, f'mean {mean:.3f}, max {peak}' + ('  (same)' if peak <= 1 else '')))
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('label', help='folder name under tools/shots/out/')
    ap.add_argument('--compare', metavar='LABEL', help='compare against an earlier label')
    ap.add_argument('--no-perf', action='store_true', help='skip the frame-time measurements')
    a = ap.parse_args()
    dest = OUT / a.label
    dest.mkdir(parents=True, exist_ok=True)
    for old in dest.glob('*.png'):
        old.unlink()
    httpd, base = serve()
    errors = []
    try:
        with sync_playwright() as pw:
            print('Capturing screenshots...')
            shots = capture(pw, base, dest, errors)
            if not a.no_perf:
                print('Measuring frame times...')
                (dest / 'perf.json').write_text(json.dumps(perf(pw, base, errors), indent=2))
    finally:
        httpd.shutdown()
    manifest = {p.name: hashlib.sha256(p.read_bytes()).hexdigest()[:16] for p in shots}
    (dest / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    (dest / 'errors.txt').write_text('\n'.join(errors))
    print(f'{len(shots)} screenshots in {dest}')
    print(f'Console errors: {len(errors)}')
    for e in errors[:20]:
        print('  ', e)
    if a.compare:
        print(f'Pixel difference against {a.compare} (0-255 per channel; max <= 1 counts as the same):')
        for name, v in compare(dest, OUT / a.compare):
            print(f'  {name}: {"missing" if v is None else v}')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
