"""Cubby pelerinleri. Dış yüz 10×16 (arkadan bakınca görünen), isteğe bağlı iç yüz ve elytra kanadı."""

from __future__ import annotations

from .tool import Cape, Palette


def cubby() -> Cape:
    """Cubby pelerini: yeşil zeminde logonun C'si ve yanındaki kare; altta saçak."""
    c = Cape(Palette({"g": "#3ccf73", "d": "#1f8a4c", "w": ("#ffffff", 0), "a": ("#b8f5a0", 0)}), seed=11)
    c.draw(
        [
            "dddddddddd",
            "dggggggggd",
            "dggggggggd",
            "dggwwwwwgd",
            "dgwwgggggd",
            "dgwggggggd",
            "dgwgggaagd",
            "dgwgggaagd",
            "dgwggggggd",
            "dgwwgggggd",
            "dggwwwwwgd",
            "dggggggggd",
            "dggggggggd",
            "dGGGGGGGGd",
            "dGdGdGdGdd",
            "dddddddddd",
        ]
    )
    return c


def ember() -> Cape:
    """Kor: kömür karası zeminden aşağı doğru yükselen alev ve uçuşan kıvılcımlar."""
    c = Cape(
        Palette({"b": "#2a1414", "k": "#120808", "r": "#c9341c", "o": "#ff7a1a", "y": ("#ffd24a", 0.04)}),
        seed=12,
    )
    c.draw(
        [
            "kkkkkkkkkk",
            "kbbbbbbbbk",
            "kbbbybbbbk",
            "kbbbbbbobk",
            "kbobbbbbbk",
            "kbbbbrbbbk",
            "kbbbrobbbk",
            "kbbrobrbbk",
            "kbrobbrobk",
            "krbrorbrrk",
            "korroroork",
            "kooyooyook",
            "koyyoyyook",
            "kyyyyyyyyk",
            "kyyoyyoyyk",
            "kkkkkkkkkk",
        ]
    )
    return c


def aurora() -> Cape:
    """Kutup ışığı: gece mavisinde yeşil, turkuaz ve mor dalgalar, birkaç yıldız."""
    c = Cape(
        Palette(
            {
                "n": "#101a33",
                "t": "#3bc9db",
                "g": "#51cf66",
                "p": "#b197fc",
                "s": ("#dfe8ff", 0),
            }
        ),
        seed=13,
    )
    c.draw(
        [
            "nnnnnnnnnn",
            "nsnnnnnnsn",
            "nnnnnnnnnn",
            "nnnnnnnpnn",
            "nnnnnnppnn",
            "gnnnnnpnnn",
            "ggnnnppnnn",
            "nggnnpnnnn",
            "nnggtpnnnt",
            "nnngttnntt",
            "nnnnttttgn",
            "tnnnnttggn",
            "ttnnnnggnn",
            "nttnsnnnnn",
            "NNttNNNNNN",
            "NNNNNNNNsN",
        ]
    )
    return c


def night() -> Cape:
    """Gece: lacivert gökte hilal ve dağınık yıldızlar."""
    c = Cape(Palette({"b": "#0a1024", "n": "#141c38", "s": ("#c9d6ff", 0), "y": ("#fff4b8", 0)}), seed=21)
    c.draw(['bbbbbbbbbb', 'bnnnnnnnnb', 'bnsnnyynnb', 'bnnnnnyynb', 'bnnnnnnyyb', 'bnnnnnyynb', 'bnsnnyynnb', 'bnnnnnnnnb', 'bnnsnnnnnb', 'bnnnnnnnsb', 'bnnnnsnnnb', 'bsnnnnnnnb', 'bnnnnnnsnb', 'bnnsnnnnnb', 'bNNNNNNNNb', 'bbbbbbbbbb'])
    return c


def gold() -> Cape:
    """Altın: üstte parlak şerit, ortada elmas, altta kızıl bant ve saçak."""
    c = Cape(Palette({"d": "#8a5a12", "g": "#f0c24b", "h": ("#fff4b8", 0), "c": ("#62e6dc", 0), "r": "#b0242c"}), seed=22)
    c.draw(['dddddddddd', 'dhhhhhhhhd', 'dggggggggd', 'dgggccgggd', 'dggccccggd', 'dgccCCccgd', 'dggccccggd', 'dgggccgggd', 'dggggggggd', 'dggggggggd', 'drrrrrrrrd', 'dGGGGGGGGd', 'dggggggggd', 'dgGgGgGgGd', 'dGgGgGgGgd', 'dddddddddd'])
    return c


def snow() -> Cape:
    """Kar: buz beyazı zeminde altı kollu kar tanesi."""
    c = Cape(Palette({"b": "#7cc8ef", "i": "#e8f6ff", "f": ("#4aa3c9", 0)}), seed=23)
    c.draw(['bbbbbbbbbb', 'biiiiiiiib', 'biiiifiiib', 'bifiifiifb', 'biifififib', 'biiifffiib', 'bifffffffb', 'biiifffiib', 'biifififib', 'bifiifiifb', 'biiiifiiib', 'biiiiiiiib', 'bibiiiibib', 'biiiiiiiib', 'bBBBBBBBBb', 'bbbbbbbbbb'])
    return c


def forest() -> Cape:
    """Orman: üç kat çam ağacı, karanlık orman zemini."""
    c = Cape(Palette({"d": "#1c3a22", "t": ("#4a9a56", 0.03), "s": ("#5a3a22", 0)}), seed=24)
    c.draw(['dddddddddd', 'ddtddddtdd', 'dtttddtttd', 'ddtddddtdd', 'dtttddtttd', 'tttttdtttt', 'ddsddddsdd', 'ddddtdddtd', 'dddtttdttt', 'ddddtdddtd', 'ddtttttttt', 'ddddsdddsd', 'dtddddtddd', 'tttdddtttd', 'TTTTTTTTTT', 'dddddddddd'])
    return c


def ocean() -> Cape:
    """Okyanus: köpüklü dalga sıraları, aşağı doğru derinleşen mavi."""
    c = Cape(Palette({"t": "#123c5e", "d": "#1f5f8f", "w": "#3fa0d0", "f": ("#e8f8ff", 0)}), seed=25)
    c.draw(['tttttttttt', 'tddddddddt', 'tdfdddfddt', 'tfwfdfwfdt', 'twwwwwwwwt', 'twwwwwwwwt', 'tdddfdddft', 'tddfwfdfwt', 'twwwwwwwwt', 'tddddddddt', 'tfdddfdddt', 'twfdfwfdft', 'tDDDDDDDDt', 'tDDDDDDDDt', 'tTTTTTTTTt', 'tttttttttt'])
    return c


def cherry() -> Cape:
    """Kiraz çiçeği: üstte çiçekli dal, koyu zeminde süzülen pembe yapraklar, etekte yaprak yığını."""
    c = Cape(Palette({"b": "#24141c", "k": "#3a2430", "r": "#6a3a2a", "p": ("#ffb7d0", 0), "q": ("#ff8fb8", 0)}), seed=26)
    c.draw(['bbbbbbbbbb', 'bpqpkkpqpb', 'brrrrrrrrb', 'bpkqpkpqkb', 'bkpkkkkpkb', 'bkkkpkkkkb', 'bkkkkkqkkb', 'bkpkkkkkkb', 'bkkkkpkkkb', 'bkkqkkkkpb', 'bkkkkkkkkb', 'bkpkkqkkkb', 'bkkkkkkpkb', 'bpkkpkkkkb', 'bqppkpqppb', 'bbbbbbbbbb'])
    return c


def map_() -> Cape:
    """Gezgin haritası: eski parşömen, ağaçlar ve göl, kesik kırmızı yol ve hazine işareti."""
    c = Cape(Palette({"b": "#8a6a3a", "a": "#e8d4a0", "r": ("#b03a2a", 0), "x": ("#b03a2a", 0), "w": ("#6aa8c8", 0.02), "t": ("#5a8a4a", 0)}), seed=27)
    c.draw(['bbbbbbbbbb', 'baattaawwb', 'baraaaaawb', 'baaraaaaab', 'baaaaaaaab', 'baaaaraaab', 'battaaaaab', 'battaaraab', 'baaaaaaaab', 'bwwaaraaab', 'bwwwaaaaab', 'bwwaraaaab', 'baaaaxaxab', 'baaaaaxaab', 'baaaaxaxab', 'bbbbbbbbbb'])
    return c


def circuit() -> Cape:
    """Devre: koyu kart üstünde kızıltaş yolları ve yanan lambalar, taş çerçeve."""
    c = Cape(Palette({"g": "#6a6a6a", "k": "#2a1a1a", "z": ("#ff3a2a", 0), "o": ("#ffd24a", 0)}), seed=28)
    c.draw(['gggggggggg', 'gkkkkkkkkg', 'gkzzzzzkkg', 'gkkkkkzkkg', 'gkozkkzkkg', 'gkkzkkzzog', 'gkkzkkkkkg', 'gkkzzzzzkg', 'gkkkkkkzkg', 'gkozzkkzkg', 'gkkkzkkzkg', 'gkkkzzzzkg', 'gkkkkkkkkg', 'gkkokkkkkg', 'gGGGGGGGGg', 'gggggggggg'])
    return c


def friends() -> Cape:
    """Dostluk: turkuaz zeminde iç içe geçmiş pembe ve sarı iki kalp."""
    c = Cape(Palette({"d": "#1d6b60", "g": "#2f9e8f", "h": ("#ff6b8a", 0), "j": ("#ffd24a", 0)}), seed=29)
    c.draw(['dddddddddd', 'dggggggggd', 'dggggggggd', 'dghghggggd', 'dhhhhhgggd', 'dhhhhhgggd', 'dghhhgjgjd', 'dgghjjjjjd', 'dgggjjjjjd', 'dggggjjjgd', 'dgggggjggd', 'dggggggggd', 'dggggggggd', 'dGGGGGGGGd', 'dGgGgGgGgd', 'dddddddddd'])
    return c


def end() -> Cape:
    """End: boşluk moru zeminde ejderha kanadı zarı, ortada parlayan göz."""
    c = Cape(Palette({"k": "#0e0a16", "p": "#3a1e5a", "l": "#6a3a9a", "e": ("#e0a0ff", 0)}), seed=30)
    c.draw(['kkkkkkkkkk', 'kppppppppk', 'kpppllpppk', 'kpplpplppk', 'kplpppplpk', 'klppllpplk', 'kpplpplppk', 'kplpeeplpk', 'klppeepplk', 'kpplpplppk', 'kplpppplpk', 'klppllpplk', 'kpplpplppk', 'kPlPPPPlPk', 'kPPPPPPPPk', 'kkkkkkkkkk'])
    return c


CAPES = {
    "cubby": cubby,
    "forest": forest,
    "ocean": ocean,
    "night": night,
    "map": map_,
    "cherry": cherry,
    "ember": ember,
    "circuit": circuit,
    "friends": friends,
    "aurora": aurora,
    "gold": gold,
    "end": end,
    "snow": snow,
}
