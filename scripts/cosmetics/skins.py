"""Cubby skinleri. Her işlev bir skin çizer; ızgara dili için `tool.py`'nin başına bak."""

from __future__ import annotations

from .tool import Palette, Skin


def flip(rows: list[str]) -> list[str]:
    """Izgarayı yatay aynalar (sağ yan çizimi sol yana)."""
    return [r[::-1] for r in rows]


def fill(ch: str, w: int, h: int) -> list[str]:
    return [ch * w] * h


# Ortak yüz parçaları: göz beyazı ve ağız keskin (gürültüsüz) olsun.
EYES = {"w": ("#f4f4f4", 0.0)}


def sprout() -> Skin:
    """Filiz: Cubby yeşili kapüşonlu; kapüşonun tepesinde iki yapraklı bir filiz."""
    pal = Palette(
        {
            **EYES,
            "s": "#e8b48a",
            "h": "#6b4428",
            "e": ("#2f6b3a", 0),
            "m": ("#b0645a", 0),
            "b": ("#f0a08e", 0),
            "g": "#3ccf73",
            "d": "#1f8a4c",
            "l": ("#9af5b4", 0.02),
            "c": "#f2f2f2",
            "p": "#2e3440",
            "o": "#f2f2f2",
            "r": "#8a939c",
        }
    )
    s = Skin(pal, slim=False, seed=1)
    s.part(
        "head",
        front=[
            "hhhhhhhh",
            "hhhhhhhh",
            "hhshhhsh",
            "ssssssss",
            "swessews",
            "sbssssbs",
            "sssmmsss",
            "ssssssss",
        ],
        back=fill("h", 8, 8),
        top=fill("h", 8, 8),
        outer={
            "front": [
                "gggldggg",
                "gg....gg",
                "g......g",
                "g......g",
                "g......g",
                "g......g",
                "g......g",
                "........",
            ],
            "back": ["gggggggg"] * 6 + ["GGGGGGGG", "GGGGGGGG"],
            "right": ["gggggggg"] * 6 + ["GGGGGGGg", "......Gg"],
            "left": ["gggggggg"] * 6 + ["gGGGGGGG", "gG......"],
            "top": [
                "gggggggg",
                "gggggggg",
                "gggglggg",
                "gggldlgg",
                "ggggdggg",
                "ggggdggg",
                "gggggggg",
                "gggggggg",
            ],
        },
    )
    s.part(
        "body",
        front=[
            "ggdggdgg",
            "ggcggcgg",
            "ggcggcgg",
            "gggggggg",
            "gggggggg",
            "gggggggg",
            "gggggggg",
            "gddddddg",
            "gdggggdg",
            "gdggggdg",
            "dddddddd",
            "pppppppp",
        ],
        back=[
            "gGGGGGGg",
            "gGGGGGGg",
            "ggGGGGgg",
            "gggGGggg",
            "gggggggg",
            "gggggggg",
            "gggggggg",
            "gggggggg",
            "gggggggg",
            "gggggggg",
            "dddddddd",
            "pppppppp",
        ],
    )
    s.part("arm", front=["gggg"] * 9 + ["dddd", "ssss", "ssss"])
    s.part("leg", front=["pppp"] * 9 + ["PPPP", "oooo", "rrrr"])
    return s


def knight() -> Skin:
    """Şövalye: tam zırh, yarıklı miğfer ve kırmızı sorguç, altın armalı kırmızı göğüslük."""
    pal = Palette(
        {
            "a": "#b8c2cc",
            "i": "#e6edf2",
            "k": "#59636e",
            "v": ("#15181c", 0),
            "e": ("#8fe3ff", 0),
            "r": "#b8333b",
            "y": ("#e0b84a", 0.02),
            "c": ("#8a939c", 0.06),
        }
    )
    s = Skin(pal, slim=False, seed=2)
    s.part(
        "head",
        front=[
            "iiiaaaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "kvvvvvvk",
            "kvevvevk",
            "iaaayaaA",
            "iaaakaka",
            "kkaaaakk",
        ],
        back=[
            "iaaaaaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "kaaaaaak",
            "kkkkkkkk",
        ],
        top=["iaarRaaA"] * 8,
        outer={
            "top": ["...rR..."] * 8,
            "front": ["...rR..."] + ["........"] * 7,
            "back": ["...Rr...", "...Rr...", "...Rr...", "....r...", "........", "........", "........", "........"],
        },
    )
    s.part(
        "body",
        front=[
            "kayyyyak",
            "iarrrraA",
            "iaryyraA",
            "iayrryaA",
            "iaryyraA",
            "iarrrraA",
            "iarrrraA",
            "kkyyyykk",
            "ccrrrrcc",
            "ccrrrrcc",
            "ccrRRrcc",
            "ccRRRRcc",
        ],
        back=[
            "kaaaaaak",
            "iaaaaaaA",
            "iaaiiaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "iaaaaaaA",
            "kkyyyykk",
            "cccccccc",
            "cccccccc",
            "cccccccc",
            "CCCCCCCC",
        ],
    )
    s.part(
        "arm",
        front=["iiaA", "iaaA", "kkkk", "cccc", "cccc", "iaaA", "iaaA", "iaaA", "kkkk", "aaaa", "aaaA", "kkkk"],
        outer={
            "front": ["iiaA", "iaaA", "kyyk"] + ["...."] * 9,
            "back": ["aaAA", "aaAA", "kyyk"] + ["...."] * 9,
            "right": ["iiaA", "iaaA", "kyyk"] + ["...."] * 9,
            "left": ["aaAA", "aaAA", "kyyk"] + ["...."] * 9,
            "top": ["iiaA"] * 4,
        },
    )
    s.part("leg", front=["cccc", "cccc", "iaaA", "iaaA", "kiak", "iaaA", "iaaA", "iaaA", "iaaA", "kkkk", "aaaa", "kkkk"])
    return s


def axolotl() -> Skin:
    """Aksolot kostümü: pembe kapüşonda aksolot gözleri ve iki yanda solungaç saçakları (ince kollu)."""
    pal = Palette(
        {
            **EYES,
            "p": "#f3a6c8",
            "q": "#ffd6e8",
            "g": "#e0567f",
            "x": ("#2a1a2a", 0),
            "s": "#f2c9a4",
            "e": ("#3a2a4a", 0),
            "m": ("#c0607a", 0),
            "b": ("#ff9cba", 0),
        }
    )
    gills = [
        "pppppppp",
        "pppppgpp",
        "ppppgGgp",
        "pppppggG",
        "ppppgGgp",
        "pppppggp",
        "pppppppg",
        "pppppppp",
    ]
    s = Skin(pal, slim=True, seed=3)
    s.part(
        "head",
        front=[
            "qqqqqqqq",
            "qqqqqqqq",
            "qssssssq",
            "ssssssss",
            "swessews",
            "sbssssbs",
            "sssmmsss",
            "ssssssss",
        ],
        back=fill("q", 8, 8),
        top=fill("q", 8, 8),
        outer={
            "front": [
                "pppppppp",
                "pxwpPxwp",
                "p......p",
                "p......p",
                "g......g",
                "........",
                "........",
                "........",
            ],
            "back": ["pppppppp"] * 4 + ["pPppppPp", "pppppppp", "pppppppp", "PPPPPPPP"],
            "right": gills,
            "left": flip(gills),
            "top": ["pppppppp", "ppqppppp", "pppppqpp", "pppppppp", "pqpppppp", "ppppqppp", "pppppppp", "pppppppp"],
        },
    )
    s.part(
        "body",
        front=[
            "ppppPppp",
            "ppqqqqpp",
            "pqqqqqqp",
            "pqqqqqqp",
            "pqqqqqqp",
            "pqqqqqqp",
            "pqqqqqqp",
            "pqqqqqqp",
            "ppqqqqpp",
            "pppqqppp",
            "pppppppp",
            "pppppppp",
        ],
        back=[
            "pppppppp",
            "pPppppPp",
            "pppppppp",
            "pppPPppp",
            "ppPggPpp",
            "pppggppp",
            "pppggppp",
            "pppGGppp",
            "ppppgppp",
            "pppppppp",
            "pPppppPp",
            "pppppppp",
        ],
    )
    s.part("arm", front=["ppp"] * 9 + ["PPP", "qqq", "qqq"])
    s.part("leg", front=["pppp"] * 9 + ["PPPP", "qqqq", "qqqq"])
    return s


def explorer() -> Skin:
    """Kâşif: geniş kenarlı şapka, haki gömlek, çapraz deri askılı harita çantası, kıvrık kollar."""
    pal = Palette(
        {
            **EYES,
            "s": "#c98f63",
            "h": "#3a2516",
            "e": ("#3c5a7a", 0),
            "m": ("#8a4a3a", 0),
            "t": "#7a5634",
            "n": "#2a1a10",
            "k": "#c8b07a",
            "l": "#7a4a24",
            "y": ("#d8b04a", 0),
            "p": "#5a4a3a",
            "o": "#3b2618",
        }
    )
    s = Skin(pal, slim=False, seed=4)
    s.part(
        "head",
        front=[
            "hhhhhhhh",
            "hhhhhhhh",
            "hhshhssh",
            "ssssssss",
            "swessews",
            "ssssssss",
            "sssmmsss",
            "sSSSSSSs",
        ],
        back=fill("h", 8, 8),
        top=fill("h", 8, 8),
        outer={
            "front": ["tttttttt", "nnnnnnnn", "TTTTTTTT"] + ["........"] * 5,
            "back": ["tttttttt", "nnnnnnnn", "TTTTTTTT"] + ["........"] * 5,
            "right": ["tttttttt", "nnnnnnnn", "TTTTTTTT"] + ["........"] * 5,
            "left": ["tttttttt", "nnnnnnnn", "TTTTTTTT"] + ["........"] * 5,
            "top": ["tttttttt", "tttttttt", "ttTTTTtt", "tttttttt", "tttttttt", "ttTTTTtt", "tttttttt", "tttttttt"],
        },
    )
    s.part(
        "body",
        front=[
            "kkKssKkk",
            "lkkKKkkk",
            "klkkkkkk",
            "kklkKKkk",
            "kkklkKkk",
            "kkkklkkk",
            "kkkkklkk",
            "kkkkkklk",
            "nnnnynnl",
            "ppppppLL",
            "ppppppLL",
            "ppppppLL",
        ],
        back=[
            "kkkkkkKl",
            "kkkkkklk",
            "kkkkklkk",
            "kkkklkkk",
            "kkklkkkk",
            "kklkkkkk",
            "klkkkkkk",
            "lkkkkkkk",
            "nnnnnnnn",
            "LLpppppp",
            "LLpppppp",
            "pppppppp",
        ],
    )
    s.part("arm", front=["kkkk"] * 5 + ["KKKK"] + ["ssss"] * 6)
    s.part("leg", front=["pppp"] * 8 + ["oooo", "oooo", "oooo", "OOOO"])
    return s


def wanderer() -> Skin:
    """Gezgin: uzun kahverengi palto, turkuaz atkı, kemer; korucu havası (ince kollu)."""
    pal = Palette({**EYES, "s": "#d29a6c", "h": "#4a2e1e", "e": ("#3c7a5a", 0), "m": ("#9a5a48", 0), "c": "#7a5236", "k": "#2f8f83", "t": "#e6dcc4", "b": "#3a2618", "y": ("#d4ad55", 0), "p": "#4a4a3e", "o": "#3a2a1e"})
    s = Skin(pal, slim=True, seed=5)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "hssshhsh", "ssssssss", "swessews", "ssssssss", "sssmmsss", "ssssssss"], back=fill("h", 8, 8), top=fill("h", 8, 8))
    s.part("body", front=["kkkkkkkk", "kKkkkkKk", "cctkktcc", "cctkKtcc", "cCttttcc", "cCttttCc", "bbbbybbb", "cCppppCc", "cCppppCc", "cCppppCc", "CCppppCC", "CCppppCC"],
           back=["kkkkkkkk", "kkkkkkkk", "cccccccc", "cccccccc", "cCcccccc", "cccccccc", "bbbbbbbb", "cccccccc", "cCcccCcc", "cccccccc", "CCCCCCCC", "CCCCCCCC"])
    s.part("arm", front=["ccc"] * 9 + ["CCC", "sss", "sss"])
    s.part("leg", front=["pppp"] * 7 + ["oooo", "oooo", "oooo", "oooo", "OOOO"])
    return s


def delver() -> Skin:
    """Derin madenci: lambalı sarı kask, gür sakal, turuncu gömlek üstünde askılı tulum, deri eldiven."""
    pal = Palette({**EYES, "s": "#d9a37a", "h": "#6b4a2e", "e": ("#2e2e2e", 0), "m": ("#8a4a3a", 0), "y": "#f0c24b", "l": ("#fff6c8", 0), "r": "#e8742c", "u": "#3b4a5c", "b": "#3a2618", "g": "#7a5a3a", "o": "#2a2a2a"})
    hat = ["yyyyyyyy", "yyyyyyyy", "YYYYYYYY"] + ["........"] * 5
    s = Skin(pal, slim=False, seed=6)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "ssssssss", "swessews", "ssssssss", "shhhhhhs", "hhhmmhhh", "hhhhhhhh"], back=fill("h", 8, 8), top=fill("h", 8, 8),
           outer={"front": ["yyylLyyy", "yyyyyyyy", "YYYYYYYY"] + ["........"] * 5, "back": hat, "right": hat, "left": hat, "top": ["yyyYYyyy"] * 8})
    s.part("body", front=["rurrrrur", "rurrrrur", "ruuuuuur", "ruuUUuur", "ruuUUuur", "ruuuuuur", "bbbybbbb", "uuuuuuuu", "uuuuuuuu", "uUuuuuUu", "uuuuuuuu", "UUUUUUUU"],
           back=["rurrrrur", "rurrrrur", "rruuuurr", "ruuuuuur", "ruuuuuur", "ruuuuuur", "bbbbbbbb", "uuuuuuuu", "uuuuuuuu", "uuuuuuuu", "uuuuuuuu", "UUUUUUUU"])
    s.part("arm", front=["rrrr"] * 6 + ["RRRR"] + ["gggg"] * 5)
    s.part("leg", front=["uuuu"] * 8 + ["oooo"] * 3 + ["OOOO"])
    return s


def frost() -> Skin:
    """Ayaz: ponponlu örgü bere, kırmızı atkı, kürk kenarlı buz mavisi parka, eldivenler (ince kollu)."""
    pal = Palette({**EYES, "s": "#f0c8a8", "h": "#c9a27a", "e": ("#3a8fd0", 0), "m": ("#c07a70", 0), "c": ("#f4a8a0", 0), "b": "#3a6fb0", "f": ("#f6fbff", 0.02), "a": "#7cc8ef", "k": "#d9443a", "n": "#d9443a", "p": "#3a5a7a", "o": "#e8eef4"})
    beanie = ["bbbbbbbb", "BbBbBbBb", "ffffffff"] + ["........"] * 5
    s = Skin(pal, slim=True, seed=7)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "hsshhssh", "ssssssss", "swessews", "scsssscs", "sssmmsss", "ssssssss"], back=fill("h", 8, 8), top=fill("h", 8, 8),
           outer={"front": beanie, "back": beanie, "right": beanie, "left": beanie, "top": ["bbbbbbbb", "bbbbbbbb", "bbbffbbb", "bbffffbb", "bbffffbb", "bbbffbbb", "bbbbbbbb", "bbbbbbbb"]})
    s.part("body", front=["kkkkkkkk", "kkkKkkkk", "akkafaaa", "akkafaaa", "aKkafaaa", "aaaafaaa", "aaaafaaa", "aaaafaaa", "AaaafaaA", "aaaafaaa", "ffffffff", "ffffffff"],
           back=["kkkkkkkk", "kkkkkkkk"] + ["aaaaaaaa"] * 8 + ["ffffffff"] * 2)
    s.part("arm", front=["aaa"] * 8 + ["fff", "nnn", "nnn", "nnn"])
    s.part("leg", front=["pppp"] * 8 + ["ffff", "oooo", "oooo", "OOOO"])
    return s


def host() -> Skin:
    """Ev sahibi: yuvarlak gözlük, krem örgü kazak, Cubby yeşili şerit, boynunda anahtarlı kordon."""
    pal = Palette({**EYES, "s": "#c68c5f", "h": "#2b1d14", "e": ("#2b2b2b", 0), "g": ("#1a1a1a", 0), "m": ("#8a4a3a", 0), "j": "#e9dcc0", "v": "#3ccf73", "l": ("#2f9e5a", 0), "y": ("#d8b04a", 0), "p": "#3b5378", "o": "#5a3a24"})
    s = Skin(pal, slim=False, seed=8)
    s.part("head", front=["hhhhhhhh", "hhhhhhhs", "sggssggs", "gweggewg", "ssssssss", "ssssssss", "sssmmsss", "sSSSSSSs"], back=fill("h", 8, 8), top=fill("h", 8, 8))
    s.part("body", front=["jjlssljj", "jjjlljjj", "jjjlljjj", "jjjjyjjj", "jjjjyjjj", "vvvvvvvv", "jJjJjJjJ", "jjjjjjjj", "jJjJjJjJ", "jjjjjjjj", "JJJJJJJJ", "pppppppp"],
           back=["jjjjjjjj"] * 5 + ["vvvvvvvv"] + ["jJjJjJjJ", "jjjjjjjj"] * 2 + ["JJJJJJJJ", "pppppppp"])
    s.part("arm", front=["jjjj", "jjjj", "jjjj", "jjjj", "vvvv", "jjjj", "jjjj", "jjjj", "JJJJ", "ssss", "ssss", "ssss"])
    s.part("leg", front=["pppp"] * 9 + ["PPPP", "oooo", "OOOO"])
    return s


def gardener() -> Skin:
    """Bahçıvan: kurdeleli hasır şapka, uzun örgülü saç, cebinde çiçek olan yeşil tulum (ince kollu)."""
    pal = Palette({**EYES, "s": "#e2b08a", "h": "#8a4a24", "e": ("#4a6a2a", 0), "m": ("#b0645a", 0), "c": ("#f2a08e", 0), "t": "#e8c878", "r": "#c9534a", "u": "#5a8a4a", "i": "#f2ead8", "f": ("#f4d24a", 0), "g": "#7a9a5a", "o": "#6a4a2a"})
    hat = ["tttttttt", "rrrrrrrr", "TTTTTTTT"] + ["........"] * 5
    s = Skin(pal, slim=True, seed=9)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "hssssssh", "hwessewh", "hcssssch", "hssmmssh", "hssssssh", "hssssssh"], back=fill("h", 8, 8), top=fill("h", 8, 8),
           outer={"front": hat, "back": hat, "right": hat, "left": hat, "top": ["tTtttTtt", "tttTtttT"] * 4})
    s.part("body", front=["iiiiiiii", "iuiiiiui", "iuiiiiui", "uuuuuuuu", "uuufuuuu", "uufFfuuu", "uuufuuuu", "uuuuuuuu", "uuuuuuuu", "uUuuuuUu", "uuuuuuuu", "UUUUUUUU"],
           back=["iiihhiii", "iuihhiui", "iuihhiui", "uuuhhuuu", "uuuhuuuu", "uuuuuuuu"] + ["uuuuuuuu"] * 5 + ["UUUUUUUU"])
    s.part("arm", front=["iii"] * 8 + ["ggg"] * 4)
    s.part("leg", front=["uuuu"] * 8 + ["UUUU", "oooo", "oooo", "OOOO"])
    return s


def builder() -> Skin:
    """Usta: turuncu baret, kısa sakal, ekose gömlek üstünde reflektörlü yelek, alet kemeri."""
    pal = Palette({**EYES, "s": "#b98058", "h": "#3a2a1e", "e": ("#2b2b2b", 0), "m": ("#7a3e30", 0), "y": "#f2a33a", "v": "#d8e040", "q": ("#d8d8d8", 0), "x": "#3b5d8a", "b": "#6a4424", "t": ("#9aa4ae", 0), "p": "#4a4a52", "o": "#6a4a2a"})
    hat = ["yyyyyyyy", "yyyyyyyy", "YYYYYYYY"] + ["........"] * 5
    s = Skin(pal, slim=False, seed=10)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "ssssssss", "swessews", "ssssssss", "ssssssss", "shhmmhhs", "shhhhhhs"], back=fill("h", 8, 8), top=fill("h", 8, 8),
           outer={"front": hat, "back": hat, "right": hat, "left": hat, "top": ["yyyYYyyy"] * 8})
    s.part("body", front=["xxxsSxxx", "vvxXxXvv", "vvXxXxvv", "qqxXxXqq", "vvXxXxvv", "vvxXxXvv", "qqXxXxqq", "vvxXxXvv", "bbbbbbbb", "tbbtbbtb", "pppppppp", "pppppppp"],
           back=["xxxxxxxx", "vvvvvvvv", "vvvvvvvv", "qqqqqqqq", "vvvvvvvv", "vvvvvvvv", "qqqqqqqq", "vvvvvvvv", "bbbbbbbb", "bbbbbbbb", "pppppppp", "pppppppp"])
    s.part("arm", front=["vvvv", "xXxX", "XxXx", "xXxX", "XXXX"] + ["ssss"] * 7)
    s.part("leg", front=["pppp"] * 8 + ["oooo"] * 3 + ["OOOO"])
    return s


def tinker() -> Skin:
    """Kızıltaş ustası: alnında gözlük, kızıl saç, kızıltaş devresi işli önlük, bakır kemer (ince kollu)."""
    pal = Palette({**EYES, "s": "#f0c0a0", "h": "#c4572e", "e": ("#3a5a3a", 0), "m": ("#b0645a", 0), "g": "#4a3a2e", "l": ("#7fe0ff", 0), "c": "#c8743a", "d": "#2e2e36", "r": "#8a2a24", "z": ("#ff4a3a", 0), "p": "#3a3a44", "o": "#4a3020"})
    strap = ["........", "gggggggg"] + ["........"] * 6
    s = Skin(pal, slim=True, seed=11)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "hshhhhsh", "ssssssss", "swessews", "ssssssss", "sssmmsss", "ssssssss"], back=fill("h", 8, 8), top=fill("h", 8, 8),
           outer={"front": ["........", "glLgglLg", "cggccggc"] + ["........"] * 5, "back": strap, "right": strap, "left": strap})
    s.part("body", front=["ddrrrrdd", "drrzrrrd", "drrzzzrd", "drrrrzrd", "drzzrzrd", "drzrrzrd", "drzzzzrd", "drrrrrrd", "cccccccc", "prrrrrrp", "prrrrrrp", "pRRRRRRp"],
           back=["dcddddcd", "ddcddcdd", "dddccddd"] + ["dddddddd"] * 5 + ["cccccccc"] + ["pppppppp"] * 3)
    s.part("arm", front=["ddd"] * 7 + ["ccc", "sss", "sss", "sss", "sss"])
    s.part("leg", front=["pppp"] * 8 + ["oooo"] * 3 + ["OOOO"])
    return s


def cubbot() -> Skin:
    """Cubby robotu: beyaz gövde, ekran yüzde yeşil gözler ve gülümseme, göğüste ışıklı panel, yanlarda yeşil cıvatalar."""
    pal = Palette({"a": "#e8ecef", "k": "#3a4048", "g": "#3ccf73", "n": ("#12201a", 0), "e": ("#7dffb0", 0), "y": ("#ffd24a", 0), "j": "#9aa4ae"})
    bolt = ["........", "........", "....gg..", "...gggg.", "...gggg.", "....gg..", "........", "........"]
    s = Skin(pal, slim=False, seed=12)
    s.part("head", front=["aaaaaaaa", "annnnnna", "anennena", "anennena", "annnnnna", "anneenna", "aaaaaaaa", "kggggggk"],
           back=["aaaaaaaa", "ajjjjjja", "ajkkkkja", "ajkyykja", "ajkkkkja", "ajjjjjja", "aaaaaaaa", "kggggggk"], top=fill("a", 8, 8),
           outer={"right": bolt, "left": flip(bolt)})
    s.part("body", front=["kaaaaaak", "aaggggaa", "agnnnnga", "agnyenga", "agnnnnga", "aaggggaa", "aaaaaaaa", "aaaaaaaa", "kkkkkkkk", "agggggga", "aaaaaaaa", "kkkkkkkk"],
           back=["kaaaaaak", "aajjjjaa", "ajkkkkja", "ajkjjkja", "ajkkkkja", "aajjjjaa", "aaaaaaaa", "aaaaaaaa", "kkkkkkkk", "agggggga", "aaaaaaaa", "kkkkkkkk"])
    s.part("arm", front=["aaaa", "aaaa", "gggg", "aaaa", "aaaa", "jjjj", "aaaa", "aaaa", "aaaa", "kkkk", "gggg", "gggg"])
    s.part("leg", front=["aaaa", "aaaa", "aaaa", "jjjj", "aaaa", "aaaa", "aaaa", "aaaa", "kkkk", "gggg", "kkkk", "kkkk"])
    return s


def mage() -> Skin:
    """Büyücü: yıldız işli lacivert kukuletalı cübbe, altın şerit, uzun beyaz sakal (ince kollu)."""
    pal = Palette({**EYES, "s": "#e6b894", "h": "#e8e8ec", "e": ("#6a4ac0", 0), "m": ("#9a5a5a", 0), "r": "#2a3a8a", "t": ("#e0c060", 0.02), "x": ("#fff4b0", 0), "q": "#5a3aa0", "b": "#6a4a2a", "o": "#3a2a4a"})
    side = ["rrrrrrrr", "rrrrrrrr", "rrrrrrxr", "rrrrrrrr", "rrxrrrrr", "rrrrrrrr", "rrrrrrrr", "RRRRRRRR"]
    s = Skin(pal, slim=True, seed=13)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "hssssssh", "hwessewh", "hssssssh", "hhhhhhhh", "hhhmmhhh", "hhhhhhhh"], back=fill("h", 8, 8), top=fill("h", 8, 8),
           outer={"front": ["rrrxrrrr", "rttttttr", "rt....tr", "r......r", "r......r", "r......r", "r......r", "r......r"],
                  "back": ["rrrrrrrr", "rrrrxrrr", "rrrrrrrr", "rxrrrrrr", "rrrrrrrr", "rrrrrrxr", "rrrrrrrr", "RRRRRRRR"],
                  "right": side, "left": flip(side), "top": ["rrrrrrrr", "rrrxrrrr", "rrrrrrrr", "rrrrrrxr", "rrrrrrrr", "rxrrrrrr", "rrrrrrrr", "rrrrrrrr"]})
    s.part("body", front=["rthhhhtr", "rthhhhtr", "rrthhtrr", "rrrttrrr", "rxrttrrr", "bbbtbbbb", "rrrttrxr", "rrrttrrr", "rrxttrrr", "rrrttrrr", "rrrttrrr", "tttttttt"],
           back=["rrrrrrrr", "rrrrrxrr", "rrrrrrrr", "rxrrrrrr", "rrrrrrrr", "bbbbbbbb", "rrrrrrxr", "rrrrrrrr", "rrxrrrrr", "rrrrrrrr", "rrrrrxrr", "tttttttt"])
    s.part("arm", front=["rrr", "rrr", "rxr", "rrr", "rrr", "rrr", "rrr", "qqq", "ttt", "sss", "sss", "sss"])
    s.part("leg", front=["rrrr", "rrrr", "rxrr", "rrrr", "rrrr", "rrrx", "rrrr", "rrrr", "tttt", "oooo", "oooo", "OOOO"])
    return s


def shadow() -> Skin:
    """Gölge: kömür grisi kukuletalı pelerin, yüz örtüsü, çapraz kayışlı deri yelek, bileklikler (ince kollu)."""
    pal = Palette({**EYES, "s": "#c89a74", "h": "#1a1a1a", "e": ("#8fb8c8", 0), "k": "#2a2d33", "l": "#4a3628", "b": "#2a1e16", "y": ("#b0b8c0", 0), "m": "#1e2024", "p": "#33363c", "o": "#1e1a18"})
    side = ["kkkkkkkk"] * 6 + ["KKKKKKKk", "KKKK..Kk"]
    s = Skin(pal, slim=True, seed=14)
    s.part("head", front=["hhhhhhhh", "hhhhhhhh", "hhsssshh", "swessews", "mmmmmmmm", "mmmmmmmm", "mmmmmmmm", "mMmmmmMm"], back=fill("h", 8, 8), top=fill("h", 8, 8),
           outer={"front": ["kkkkkkkk", "kkKKKKkk", "kK....Kk", "k......k", "k......k", "k......k", "k......k", "........"],
                  "back": ["kkkkkkkk"] * 6 + ["KKKKKKKK", "KKKKKKKK"], "right": side, "left": flip(side), "top": fill("k", 8, 8)})
    s.part("body", front=["kkmmmmkk", "klllllbk", "kllllblk", "klllbllk", "kllblllk", "klbllllk", "kblllllk", "bbbbybbb", "kllllllk", "kllllllk", "kKllllKk", "kKKKKKKk"],
           back=["kkkkkkkk", "kbkkkkkk", "kkbkkkkk", "kkkbkkkk", "kkkkbkkk", "kkkkkbkk", "kkkkkkbk", "bbbbbbbb", "kkkkkkkk", "kkkkkkkk", "KKKKKKKK", "KKKKKKKK"])
    s.part("arm", front=["kkk"] * 5 + ["lll", "lll", "bbb", "lll", "lll", "mmm", "mmm"])
    s.part("leg", front=["pppp"] * 8 + ["oooo"] * 3 + ["OOOO"])
    return s


def nether() -> Skin:
    """Nether yolcusu: lav çatlaklı kara taş zırh, altın kenarlar, miğfer yarığında kor gözler."""
    pal = Palette({"k": "#2a2628", "j": "#1a1618", "v": ("#ff7a1a", 0), "y": ("#ffd24a", 0), "g": "#d4a83a", "e": ("#ffb040", 0)})
    pad = ["gkkg", "kkkk", "gggg"] + ["...."] * 9
    s = Skin(pal, slim=False, seed=15)
    s.part("head", front=["kgkkkkgk", "kkkkkkkk", "kkvkkkkk", "jjjjjjjj", "jjejjejj", "kkkkkkkk", "kkkvkkkk", "kkkyvkkk"],
           back=["kkkkkkkk", "kkvkkkkk", "kkvvkkkk", "kkkvkkkk", "kkkkkkvk", "kkkkkvvk", "kkkkkkkk", "jjjjjjjj"], top=["kkkkkkkk", "kkkvkkkk", "kkvvkkkk", "kkkkkkkk", "kkkkkvkk", "kkkkvvkk", "kkkkkkkk", "kkkkkkkk"])
    s.part("body", front=["gkkkkkkg", "kkkvkkkk", "kkvvkkkk", "kkkvykkk", "kkkkvkkk", "kgkkvvgk", "kkkkkvkk", "gggggggg", "kkkkkkkk", "kvkkkkkk", "kvykkkkk", "jjjjjjjj"],
           back=["gkkkkkkg", "kkkkkkkk", "kkkkvkkk", "kkkvvkkk", "kkkkvkkk", "kkkkkkkk", "kvkkkkkk", "gggggggg", "kkkkkkkk", "kkkkkkvk", "kkkkkkkk", "jjjjjjjj"])
    s.part("arm", front=["gkkg", "kkkk", "kkvk", "kvkk", "kkkk", "gggg", "kkkk", "kkvk", "kkvk", "kkkk", "jjjj", "jjjj"],
           outer={"front": pad, "back": pad, "right": pad, "left": pad, "top": ["gkkg"] * 4})
    s.part("leg", front=["kkkk", "kkkk", "kvkk", "kvvk", "kkkk", "gggg", "kkkk", "kkvk", "kkkk", "kkkk", "jjjj", "jjjj"])
    return s


def dragon() -> Skin:
    """Ejderha avcısı: mor-siyah pullu zırh, sırtta katlanmış kanat deseni, göğüste ejderha gözü, omuz plakaları."""
    pal = Palette({"k": "#1e1626", "n": "#2e2240", "u": "#5a2a8a", "l": "#8a4ac0", "e": ("#e080ff", 0), "x": ("#f0d8ff", 0), "j": "#120c18"})
    pad = ["luul", "uuuu", "kkkk"] + ["...."] * 9
    s = Skin(pal, slim=False, seed=16)
    s.part("head", front=["kunnnnuk", "unlnnlnu", "nnnnnnnn", "jjjjjjjj", "jejjjjej", "nnnnnnnn", "nunnnnun", "kkuuuukk"],
           back=["kunnnnuk", "nlnlnlnn", "nnlnlnln", "nlnlnlnn", "nnlnlnln", "nlnlnlnn", "nnnnnnnn", "kkkkkkkk"], top=["nnnuunnn"] * 8,
           outer={"top": ["...uu..."] * 8, "back": ["...uu..."] * 3 + ["........"] * 5})
    s.part("body", front=["kunnnnuk", "nnnxxnnn", "nnxeexnn", "nnnxxnnn", "nlnnnnln", "nnlnnlnn", "nlnnnnln", "uuuuuuuu", "nlnlnlnl", "lnlnlnln", "nlnlnlnl", "kkkkkkkk"],
           back=["kunnnnuk", "nnuuuunn", "nuulluun", "nulnnlun", "uulnnluu", "ulnnnnlu", "lnnnnnnl", "uuuuuuuu", "nlnlnlnl", "lnlnlnln", "nlnlnlnl", "kkkkkkkk"])
    s.part("arm", front=["uuuu", "nlnl", "lnln", "nlnl", "lnln", "uuuu", "nnnn", "nlnl", "nnnn", "kkkk", "jjjj", "jjjj"],
           outer={"front": pad, "back": pad, "right": pad, "left": pad, "top": ["luul"] * 4})
    s.part("leg", front=["nnnn", "nlnl", "lnln", "nlnl", "nnnn", "uuuu", "nnnn", "nlnl", "nnnn", "nnnn", "kkkk", "jjjj"])
    return s


SKINS = {
    "sprout": (sprout, False),
    "gardener": (gardener, True),
    "host": (host, False),
    "wanderer": (wanderer, True),
    "builder": (builder, False),
    "frost": (frost, True),
    "cubbot": (cubbot, False),
    "explorer": (explorer, False),
    "delver": (delver, False),
    "tinker": (tinker, True),
    "axolotl": (axolotl, True),
    "shadow": (shadow, True),
    "knight": (knight, False),
    "mage": (mage, True),
    "nether": (nether, False),
    "dragon": (dragon, False),
}
