"""Export the app's four-tile SVG mark to install icons. Requires Pillow."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET

from PIL import Image, ImageDraw


def main():
    assets = Path(__file__).resolve().parent.parent / 'assets'
    root = ET.parse(assets / 'icon.svg').getroot()
    ns = {'svg': 'http://www.w3.org/2000/svg'}
    background = root.find('svg:rect', ns).attrib['fill']
    group = root.find('svg:g', ns)
    rotation = float(re.search(r'rotate\(([-\d.]+)', group.attrib['transform'])[1])
    scale = 4
    mark = Image.new('RGBA', (512 * scale, 512 * scale))
    draw = ImageDraw.Draw(mark)
    for rect in group:
        x, y, width, height, radius = (float(rect.attrib[key]) * scale for key in ['x', 'y', 'width', 'height', 'rx'])
        draw.rounded_rectangle((x, y, x + width, y + height), radius=radius, fill=rect.attrib['fill'])
    mark = mark.rotate(-rotation, resample=Image.Resampling.BICUBIC)
    # A full opaque plate keeps the maskable icon safe for any launcher shape.
    plate = Image.new('RGB', mark.size, background)
    plate.paste(mark, mask=mark.getchannel('A'))
    for name, size in [('icon-192.png', 192), ('icon-512.png', 512), ('icon-maskable-512.png', 512), ('apple-touch-icon.png', 180)]:
        plate.resize((size, size), Image.Resampling.LANCZOS).save(assets / name)
        print(f'{name}: {size} × {size}')


if __name__ == '__main__':
    main()
