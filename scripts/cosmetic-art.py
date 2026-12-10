"""
Cubby'nin taslak skin ve pelerinleri: özgün, düz piksel çizimler (Minecraft'ın 64×64 skin ve 64×32
pelerin düzeninde). Çıktı `web/public/skins/` ve `web/public/capes/`. Asıl çizim gelince aynı adla
dosyayı değiştirmek yeter; bu betiği yeniden çalıştırmak onların üzerine yazar.

    python scripts/cosmetic-art.py
"""

import random
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "web" / "public"


def hexc(h: str, a: int = 255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def shade(c, f: float):
    return tuple(max(0, min(255, round(v * f))) for v in c[:3]) + (c[3],)


class Skin:
    def __init__(self, seed: int, slim: bool):
        self.img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        self.px = self.img.load()
        self.rnd = random.Random(seed)
        self.slim = slim

    def rect(self, x, y, w, h, c, noise=0.06):
        for i in range(x, x + w):
            for j in range(y, y + h):
                f = 1 + self.rnd.uniform(-noise, noise) if noise else 1
                self.px[i, j] = shade(c, f)

    def dot(self, x, y, c):
        self.px[x, y] = c

    def box(self, ox, oy, w, h, d, side, front=None, top=None, back=None, noise=0.06):
        """Bir kutunun altı yüzü (Minecraft'ın UV düzeni). `side` hepsi; diğerleri üstüne yazar."""
        top = top or shade(side, 1.08)
        self.rect(ox + d, oy, w, d, top, noise)  # üst
        self.rect(ox + d + w, oy, w, d, shade(side, 0.8), noise)  # alt
        self.rect(ox, oy + d, d, h, shade(side, 0.92), noise)  # sağ
        self.rect(ox + d, oy + d, w, h, front or side, noise)  # ön
        self.rect(ox + d + w, oy + d, d, h, shade(side, 0.92), noise)  # sol
        self.rect(ox + 2 * d + w, oy + d, w, h, back or shade(side, 0.88), noise)  # arka
        return (ox + d, oy + d)  # ön yüzün sol üstü

    def arms(self, color, cuff=None, hand=None, overlay=None):
        w = 3 if self.slim else 4
        for ox, oy in ((40, 16), (32, 48)):
            fx, fy = self.box(ox, oy, w, 12, 4, color)
            if hand:
                # El: kolun son 3 satırı, dört yanı.
                self.rect(ox, oy + 4 + 9, 2 * w + 8, 3, hand)
                self.rect(ox + 4 + w, oy, w, 4, hand)  # alt (avuç)
            if cuff:
                self.rect(ox, oy + 4 + 8, 2 * w + 8, 1, cuff, 0)
        if overlay:
            for ox, oy in ((40, 32), (48, 48)):
                overlay(ox, oy, w)

    def legs(self, pants, shoes):
        for ox, oy in ((0, 16), (16, 48)):
            self.box(ox, oy, 4, 12, 4, pants)
            self.rect(ox, oy + 4 + 9, 16, 3, shoes)
            self.rect(ox + 8, oy, 4, 4, shade(shoes, 0.8))

    def face(self, skin, eye, mouth=None, brow=None):
        fx, fy = 8, 8
        self.rect(fx, fy, 8, 8, skin, 0.03)
        for x in (1, 5):
            self.dot(fx + x, fy + 4, (255, 255, 255, 255))
            self.dot(fx + x + 1, fy + 4, eye)
        if brow:
            for x in (1, 2, 5, 6):
                self.dot(fx + x, fy + 3, brow)
        if mouth:
            self.rect(fx + 3, fy + 6, 2, 1, mouth, 0)

    def head(self, skin, hair, eye, mouth=None, fringe=2, sides=4):
        self.box(0, 0, 8, 8, 8, skin, back=hair, top=hair)
        self.face(skin, eye, mouth, brow=shade(hair, 0.8))
        self.rect(8, 8, 8, fringe, hair)  # alın
        for ox in (0, 16):  # yanlar
            self.rect(ox, 8, 8, sides, hair)
        self.rect(24, 8, 8, 8, hair)  # ense

    def save(self, name: str):
        out = ROOT / "skins" / f"{name}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        self.img.save(out)
        print("ok", out.relative_to(ROOT.parent.parent))


def sprout():
    """Filiz: Cubby yeşili kapüşonlu, başında küçük bir filiz."""
    s = Skin(1, slim=False)
    green, dark = hexc("#3ccf73"), hexc("#1f8a4c")
    s.head(hexc("#e0ac7e"), hexc("#5a3a22"), hexc("#2b4c7e"), mouth=hexc("#a8654a"))
    fx, fy = s.box(16, 16, 8, 12, 4, green)
    s.rect(fx + 3, fy, 2, 5, hexc("#f2f2f2"), 0)  # ip
    s.rect(fx + 1, fy + 7, 6, 3, dark)  # cep
    s.rect(fx, fy + 11, 8, 1, dark, 0)  # bel
    s.arms(green, cuff=dark, hand=hexc("#e0ac7e"))
    s.legs(hexc("#2e3440"), hexc("#f2f2f2"))
    # Kapüşon (şapka katmanı): yanlar ve arka, yüz açık.
    for x, y, w, h in ((32, 8, 8, 8), (48, 8, 8, 8), (56, 8, 8, 8), (40, 0, 8, 8)):
        s.rect(x, y, w, h, green)
    s.rect(40, 8, 8, 1, green)
    s.rect(40, 8, 1, 8, green)
    s.rect(47, 8, 1, 8, green)
    # Filiz: tepede iki yaprak.
    for x, y in ((43, 3), (44, 3), (44, 2), (45, 1), (46, 1), (42, 2), (41, 1)):
        s.dot(x, y, hexc("#8ef0a8"))
    s.dot(44, 4, hexc("#1f8a4c"))
    s.save("sprout")


def wanderer():
    """Gezgin: deri ceket, kırmızı atkı, uzun koyu saç (ince kollu)."""
    s = Skin(2, slim=True)
    coat, scarf = hexc("#8a5a34"), hexc("#c9343b")
    hair = hexc("#2a1d17")
    s.head(hexc("#c98f63"), hair, hexc("#3c7a3c"), mouth=hexc("#9a5040"), fringe=2, sides=7)
    fx, fy = s.box(16, 16, 8, 12, 4, coat, back=hair)
    s.rect(fx, fy, 8, 2, scarf)
    s.rect(fx + 5, fy + 2, 2, 4, scarf)
    s.rect(fx + 3, fy + 2, 2, 10, hexc("#e8dcc2"))  # gömlek
    s.rect(fx, fy + 9, 8, 1, hexc("#3b2618"), 0)  # kemer
    s.dot(fx + 4, fy + 9, hexc("#d4ad55"))
    s.arms(coat, cuff=hexc("#5e3c22"), hand=hexc("#c98f63"))
    s.legs(hexc("#c8b08a"), hexc("#4a3020"))
    s.save("wanderer")


def delver():
    """Derin madenci: sarı kask ve lamba, koyu tulum, turuncu gömlek."""
    s = Skin(3, slim=False)
    s.head(hexc("#d9a37a"), hexc("#6b4a2e"), hexc("#3b3b3b"), mouth=hexc("#9a5a40"))
    # Kask (şapka katmanı).
    helmet = hexc("#f0c24b")
    for x, y, w, h in ((40, 0, 8, 8), (32, 8, 8, 3), (48, 8, 8, 3), (56, 8, 8, 3), (40, 8, 8, 2)):
        s.rect(x, y, w, h, helmet)
    s.rect(43, 8, 2, 2, hexc("#fff4b8"), 0)  # lamba
    s.rect(40, 10, 8, 1, shade(helmet, 0.7), 0)  # siper
    shirt, overall = hexc("#e8742c"), hexc("#3b4a5c")
    fx, fy = s.box(16, 16, 8, 12, 4, overall)
    s.rect(fx, fy, 8, 4, shirt)
    s.rect(fx + 1, fy, 1, 5, overall, 0)
    s.rect(fx + 6, fy, 1, 5, overall, 0)  # askılar
    s.rect(fx + 2, fy + 5, 4, 3, shade(overall, 0.8))  # cep
    s.arms(shirt, cuff=shade(shirt, 0.75), hand=hexc("#7a5a3a"))  # eldiven
    s.legs(overall, hexc("#2a2a2a"))
    s.save("delver")


def frost():
    """Ayaz: buz mavisi parka, beyaz kürk yaka, açık saç, göğüste kar tanesi (ince kollu)."""
    s = Skin(4, slim=True)
    parka, fur = hexc("#7cc8ef"), hexc("#f6fbff")
    s.head(hexc("#f0c8a8"), hexc("#e8e2d0"), hexc("#3a8fd0"), mouth=hexc("#c07a70"), sides=6)
    fx, fy = s.box(16, 16, 8, 12, 4, parka)
    s.rect(fx, fy, 8, 2, fur)
    s.rect(fx + 3, fy + 2, 2, 10, shade(parka, 0.85))  # fermuar
    for x, y in ((2, 6), (1, 5), (3, 5), (1, 7), (3, 7), (2, 4), (2, 8), (0, 6), (4, 6)):
        s.dot(fx + x + 1 if x < 4 else fx + x + 1, fy + y, fur)
    s.arms(parka, cuff=fur, hand=hexc("#d8ecf8"))
    s.legs(hexc("#3a5a7a"), fur)
    # Kürk başlık (şapka katmanı): kenar.
    for x, y, w, h in ((40, 0, 8, 8), (32, 8, 8, 2), (48, 8, 8, 2), (56, 8, 8, 8)):
        s.rect(x, y, w, h, fur, 0.04)
    s.rect(40, 8, 8, 1, fur, 0.04)
    s.save("frost")


class Cape:
    """64×32: pelerinin dış yüzü (1,1)'den 10×16, iç yüzü (12,1). Elytra (22,0)'dan aynı dokuyu kullanır."""

    def __init__(self, seed: int):
        self.img = Image.new("RGBA", (64, 32), (0, 0, 0, 0))
        self.px = self.img.load()
        self.rnd = random.Random(seed)

    def rect(self, x, y, w, h, c, noise=0.05):
        for i in range(x, x + w):
            for j in range(y, y + h):
                self.px[i, j] = shade(c, 1 + self.rnd.uniform(-noise, noise)) if noise else c

    def base(self, outer, inner, edge):
        self.rect(0, 0, 22, 17, edge)  # kenarlar ve üst/alt
        self.rect(1, 1, 10, 16, outer)
        self.rect(12, 1, 10, 16, inner)
        # Elytra: dış yüzün rengi.
        self.rect(22, 0, 24, 22, outer)
        self.rect(22, 0, 24, 1, edge)

    def draw(self, pts, c, x0=1, y0=1):
        for x, y in pts:
            self.px[x0 + x, y0 + y] = c

    def save(self, name: str):
        out = ROOT / "capes" / f"{name}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        self.img.save(out)
        print("ok", out.relative_to(ROOT.parent.parent))


def cape_cubby():
    c = Cape(11)
    green = hexc("#3ccf73")
    c.base(green, shade(green, 0.6), hexc("#1f8a4c"))
    # "C" amblemi.
    logo = [(3, 4), (4, 4), (5, 4), (6, 4), (2, 5), (2, 6), (2, 7), (2, 8), (2, 9), (3, 10), (4, 10), (5, 10), (6, 10), (3, 5), (3, 9), (7, 5), (7, 9)]
    c.draw(logo, hexc("#ffffff"))
    c.rect(1, 15, 10, 2, hexc("#1f8a4c"), 0.03)
    c.save("cubby")


def cape_night():
    c = Cape(12)
    navy = hexc("#1b2440")
    c.base(navy, shade(navy, 0.7), hexc("#0e1426"))
    rnd = random.Random(5)
    for _ in range(9):
        c.draw([(rnd.randrange(10), rnd.randrange(14))], hexc("#c9d6ff"))
    c.draw([(6, 2), (7, 2), (5, 3), (5, 4), (6, 5), (7, 5)], hexc("#fff4b8"))  # hilal
    c.save("night")


def cape_gold():
    c = Cape(13)
    gold = hexc("#f0c24b")
    c.base(gold, hexc("#b07a1c"), hexc("#6e4a0c"))
    for y in range(16):
        c.rect(1, 1 + y, 10, 1, shade(gold, 1.12 - y * 0.02), 0.03)
    c.draw([(4, 6), (5, 5), (6, 6), (5, 7), (5, 6)], hexc("#62e6dc"))  # elmas
    c.rect(1, 1, 10, 1, hexc("#fff4b8"), 0)
    c.rect(1, 16, 10, 1, hexc("#6e4a0c"), 0)
    c.save("gold")


def cape_snow():
    c = Cape(14)
    ice = hexc("#e8f6ff")
    c.base(ice, hexc("#a5d8f2"), hexc("#7cc8ef"))
    flake = [(5, 3), (5, 4), (5, 5), (5, 6), (5, 7), (5, 8), (5, 9), (2, 6), (3, 6), (4, 6), (6, 6), (7, 6), (8, 6), (3, 4), (4, 5), (7, 4), (6, 5), (3, 8), (4, 7), (7, 8), (6, 7)]
    c.draw(flake, hexc("#4aa3c9"))
    c.rect(1, 15, 10, 2, hexc("#7cc8ef"), 0.03)
    c.save("snow")


if __name__ == "__main__":
    sprout()
    wanderer()
    delver()
    frost()
    cape_cubby()
    cape_night()
    cape_gold()
    cape_snow()
