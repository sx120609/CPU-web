"""上课实况窗的图片（rawfile/live_*.png）：改 SVG 后运行，用本机的 Chrome 或 Edge 出图。

    python harmony/art/live-view/build.py
"""
import os
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).parent
OUT = HERE.parents[1] / 'entry/src/main/resources/rawfile'
BROWSERS = [r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', r'C:\Program Files\Google\Chrome\Application\chrome.exe']
# name -> (svg, width, height) in output pixels
ART = {
    'live_capsule.png': ('capsule.svg', 108, 108),
    'live_door.png': ('door.svg', 292, 240),
    'live_cup.png': ('cup.svg', 312, 240),
    'live_arrow.png': ('arrow.svg', 120, 72),
    'live_start.png': ('start.svg', 72, 72),
    'live_end.png': ('end.svg', 72, 72),
}


def render(svg: str, width: int, height: int, target: Path) -> None:
    browser = next(path for path in BROWSERS if os.path.exists(path))
    scale = 2
    with tempfile.TemporaryDirectory() as temp:
        page = Path(temp) / 'page.html'
        page.write_text(f'<!doctype html><meta charset=utf8><style>html,body{{margin:0;background:transparent}}'
                        f'svg{{display:block;width:{width * scale}px;height:{height * scale}px}}</style>{svg}', encoding='utf8')
        shot = Path(temp) / 'shot.png'
        subprocess.run([browser, '--headless=new', '--disable-gpu', f'--user-data-dir={temp}/profile', '--hide-scrollbars',
                        '--default-background-color=00000000', f'--window-size={max(width * scale, 600)},{max(height * scale, 400)}',
                        f'--screenshot={shot}', page.as_uri()], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        image = Image.open(shot).convert('RGBA').crop((0, 0, width * scale, height * scale))
    image.resize((width, height), Image.LANCZOS).save(target, optimize=True)
    # Small enough to stay crisp without weighing on the package.
    assert target.stat().st_size < 30_000, f'{target.name} is {target.stat().st_size} bytes'


for name, (source, width, height) in ART.items():
    render((HERE / source).read_text(encoding='utf8'), width, height, OUT / name)
    print(name, (OUT / name).stat().st_size)
