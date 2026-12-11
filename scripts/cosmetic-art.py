"""
Cubby skin ve pelerinlerini çizer: `scripts/cosmetics/` altındaki ızgaralardan PNG üretir.

    python scripts/cosmetic-art.py           # hepsini çiz, gözden geçirme sayfasını yaz
    python scripts/cosmetic-art.py --check   # yalnız denetle
    python scripts/cosmetic-art.py knight    # yalnız adı verilenler

Çıktı `web/public/skins/<ad>.png`, `web/public/capes/<ad>.png`; gözden geçirme sayfası
`scripts/out/cosmetic-sheet.png` (depoya girmez).
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cosmetics.capes import CAPES  # noqa: E402
from cosmetics.skins import SKINS  # noqa: E402
from cosmetics.tool import ROOT, check_skin, sheet  # noqa: E402


def main(args: list[str]) -> int:
    only = {a for a in args if not a.startswith("--")}
    check_only = "--check" in args
    skins, capes, errs = [], [], []
    for name, (draw, slim) in SKINS.items():
        path = ROOT / "skins" / f"{name}.png"
        if not check_only and (not only or name in only):
            draw().save(name)
            print("çizildi", path.name)
        if path.exists():
            skins.append((name, path, slim))
            errs += check_skin(path, slim)
    for name, draw in CAPES.items():
        path = ROOT / "capes" / f"{name}.png"
        if not check_only and (not only or name in only):
            draw().save(name)
            print("çizildi", path.name)
        if path.exists():
            capes.append((name, path))
    for e in errs:
        print("HATA", e)
    if not check_only:
        out = Path(__file__).resolve().parent / "out" / "cosmetic-sheet.png"
        sheet(skins, capes, out)
        print("sayfa", out)
    return 1 if errs else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
