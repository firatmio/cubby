"""CONTRIBUTORS.md için yuvarlak profil fotoğrafı: `python scripts/contributor.py <github-adı> "<ne yaptı>"`

GitHub, sayfalarda resmi yuvarlatan stili siler; bu yüzden fotoğraf yuvarlak kesilip repoya konur.
Sayfaya eklenecek satırı yazar. Pillow gerekir.
"""

import io
import re
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 160
OUT = Path(__file__).resolve().parent.parent / ".github/assets/contributors"


def round_picture(data: bytes) -> Image.Image:
    im = Image.open(io.BytesIO(data)).convert("RGB")
    s = min(im.size)
    left, top = (im.width - s) // 2, (im.height - s) // 2
    im = im.crop((left, top, left + s, top + s)).resize((SIZE, SIZE), Image.LANCZOS)
    # Kenar pürüzsüz olsun diye maske büyük çizilip küçültülür.
    mask = Image.new("L", (SIZE * 8, SIZE * 8), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, SIZE * 8 - 1, SIZE * 8 - 1), fill=255)
    im.putalpha(mask.resize((SIZE, SIZE), Image.LANCZOS))
    return im


def main() -> None:
    if len(sys.argv) != 3 or not re.fullmatch(r"[A-Za-z0-9-]{1,39}", sys.argv[1]):
        sys.exit('Kullanım: python scripts/contributor.py <github-adı> "<ne yaptı>"')
    login, what = sys.argv[1:]
    with urllib.request.urlopen(f"https://github.com/{login}.png?size=240", timeout=20) as r:
        picture = round_picture(r.read())
    OUT.mkdir(parents=True, exist_ok=True)
    picture.save(OUT / f"{login}.png", optimize=True)
    print(
        f'<a href="https://github.com/{login}"><img src=".github/assets/contributors/{login}.png" width="56" '
        f'align="middle" alt=""></a> &nbsp; **[{login}](https://github.com/{login})** · {what}'
    )


if __name__ == "__main__":
    main()
