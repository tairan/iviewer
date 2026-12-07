#!/usr/bin/env python3
"""Render the iViewer document emblem with macOS's built-in image tools."""
import json
import subprocess
import tempfile
from pathlib import Path

catalog = Path(__file__).resolve().parents[1] / 'macOS/iViewer/Resources/Assets.xcassets'
icons = catalog / 'AppIcon.appiconset'
icons.mkdir(parents=True, exist_ok=True)
info = {'author': 'xcode', 'version': 1}
(catalog / 'Contents.json').write_text(json.dumps({'info': info}, indent=2) + '\n')
art = '''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
  <linearGradient id="tile" x2=".85" y2="1"><stop stop-color="#6466a8"/><stop offset=".5" stop-color="#373a68"/><stop offset="1" stop-color="#20283c"/></linearGradient>
  <linearGradient id="paper" x2=".8" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#d8def6"/></linearGradient>
  <path id="outline" d="M512 94 C732 94 829 86 889 153 C939 211 930 324 930 512 C930 720 938 819 874 880 C814 941 708 930 512 930 C309 930 206 939 147 875 C86 813 94 708 94 512 C94 310 86 205 150 146 C212 86 316 94 512 94Z"/>
</defs>
<use href="#outline" transform="translate(0 12)" fill="#121526" opacity=".22"/>
<use href="#outline" fill="url(#tile)" stroke="#686d95" stroke-width="5"/>
<path d="M342 240 H570 L714 384 V724 Q714 781 656 781 H342 Q290 781 290 728 V294 Q290 240 342 240Z" fill="#1e2442" opacity=".45" transform="translate(0 12)"/>
<path d="M342 240 H570 L714 384 V724 Q714 781 656 781 H342 Q290 781 290 728 V294 Q290 240 342 240Z" fill="url(#paper)"/>
<path d="M570 240 V350 Q570 384 603 384 H714Z" fill="#afb6d7"/>
<path d="M354 611 V459 H392 L446 529 L499 459 H537 V611 H493 V529 L446 589 L398 529 V611Z" fill="#303657"/>
<path d="M582 459 H626 V544 H656 L604 610 L552 544 H582Z" fill="#565ca1"/>
</svg>'''
images = []
with tempfile.TemporaryDirectory() as scratch:
    svg = Path(scratch) / 'icon.svg'
    svg.write_text(art.replace('href="#outline"', 'xlink:href="#outline"').replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" '))
    master = Path(scratch) / 'master.png'
    subprocess.run(['sips', '-s', 'format', 'png', str(svg), '--out', str(master)], check=True, stdout=subprocess.DEVNULL)
    for size in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            name = f'icon_{size}x{size}' + ('@2x' if scale == 2 else '') + '.png'
            subprocess.run(['sips', '-z', str(size*scale), str(size*scale), str(master), '--out', str(icons/name)], check=True, stdout=subprocess.DEVNULL)
            images.append({'filename': name, 'idiom': 'mac', 'size': f'{size}x{size}', 'scale': f'{scale}x'})
(icons / 'Contents.json').write_text(json.dumps({'images': images, 'info': info}, indent=2) + '\n')
