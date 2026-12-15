"""Cut the GPT sprite sheets (4 poses on a flat magenta or green background) into game strips.

Usage: python tools/prepare_gpt_sheets.py SOURCE_DIR OUTPUT_DIR [CUTS_CSV]

SOURCE_DIR is the Downloads/Imagens folder (Goku/novo, Tanjiro/base, ...). CUTS_CSV is the optional
frame-boundary table (arquivo;...;eixo;corte_1;corte_2;corte_3); sheets missing from it are split
at the empty columns nearest each quarter.

Every fighter pose gets one scale per form (from a reference sheet), sits on the shared ground line
(feet at y=280 in a 300 px cell) and is centred on its feet. Poses reaching sideways get a wider
cell (448 or 640); the widths are written to src/game/gptSheetWidths.ts so the loader slices the
strip correctly. Effect sheets are centred (or left-anchored for beams) in a uniform cell.
"""
import csv
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

H, FEET = 300, 280
WIDTHS = (256, 448, 640, 832)

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
ONLY = os.environ.get("ONLY", "")  # só refaz as tiras cujo destino começa assim
CUTS: dict[str, tuple[str, list[int]]] = {}
if len(sys.argv) > 3:
    with open(sys.argv[3], encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh, delimiter=";"):
            CUTS[row["arquivo"]] = (row["eixo"], [int(row[f"corte_{i}"]) for i in (1, 2, 3)])


def keyed(path: Path) -> np.ndarray:
    """RGBA float image with the flat background removed and its colour unmixed from the edges."""
    rgb = np.array(Image.open(path).convert("RGB")).astype(np.float32)
    border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    bg = np.median(border, 0)
    d = np.abs(rgb - bg).max(2)
    a = np.clip((d - 40) / 70, 0, 1)
    safe = np.maximum(a, 1e-3)[..., None]
    col = np.clip(bg + (rgb - bg) / safe, 0, 255)
    col = np.where(a[..., None] > 0, col, 0)
    out = np.dstack([col, a * 255])
    out[a < 0.12] = 0
    return out


def solid(alpha: np.ndarray, axis: int) -> np.ndarray:
    return (alpha > 128).sum(axis)


def split(img: np.ndarray, rel: str) -> list[np.ndarray]:
    axis, cuts = CUTS.get(rel, ("X", []))
    alpha = img[..., 3]
    n = img.shape[1] if axis == "X" else img.shape[0]
    if not cuts:
        prof = solid(alpha, 0 if axis == "X" else 1).astype(float)
        cuts = []
        for i in (1, 2, 3):
            mid = n * i // 4
            w = n // 9
            lo, hi = mid - w, mid + w
            window = prof[lo:hi]
            best = window.min()
            idx = np.nonzero(window <= best)[0]
            # centre of the empty run closest to the quarter mark
            runs = np.split(idx, np.nonzero(np.diff(idx) > 1)[0] + 1)
            run = min(runs, key=lambda r: abs(lo + r.mean() - mid))
            cuts.append(int(lo + run.mean()))
    edges = [0, *cuts, n]
    if axis == "X":
        return [img[:, a:b] for a, b in zip(edges, edges[1:])]
    return [img[a:b] for a, b in zip(edges, edges[1:])]


def bbox(alpha: np.ndarray):
    rows = np.nonzero((alpha > 128).sum(1) >= 2)[0]
    cols = np.nonzero((alpha > 128).sum(0) >= 2)[0]
    if not len(rows):
        return None
    return int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1


def resize(part: np.ndarray, scale: float) -> Image.Image:
    im = Image.fromarray(part.astype(np.uint8), "RGBA")
    return im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.Resampling.LANCZOS)


WIDTH_TABLE: dict[str, int] = {}
REPORT: list[str] = []


def frame_heights(rel: str) -> list[int]:
    out = []
    for seg in split(keyed(SRC / rel), rel):
        b = bbox(seg[..., 3])
        out.append(b[3] - b[1] if b else 0)
    return out


def wanted(dest: str) -> bool:
    return not ONLY or dest.startswith(ONLY)


def fighter(rel: str, dest: str, scale: float) -> None:
    if not wanted(dest):
        return
    segs = split(keyed(SRC / rel), rel)
    boxes = [bbox(s[..., 3]) for s in segs]
    ground = max(b[3] for b in boxes if b)
    placed = []
    need = 256
    for seg, b in zip(segs, boxes):
        if b is None:
            placed.append(None)
            continue
        l, t, r, btm = b
        alpha = seg[..., 3]
        if ground - btm <= 14:
            feet = np.nonzero(alpha[btm - 10:btm, l:r] > 128)[1]
            fx = l + float(np.median(feet)) if len(feet) else (l + r) / 2
        else:
            fx = (l + r) / 2
        part = seg[t:btm, l:r]
        im = resize(part, scale)
        x0 = (l - fx) * scale
        y0 = FEET - (ground - t) * scale
        need = max(need, 2 * max(-x0, x0 + im.width) + 6)
        placed.append((im, x0, y0))
        if y0 < 0:
            REPORT.append(f"  ! {dest}: top clipped by {-y0:.0f}px")
    cw = next((w for w in WIDTHS if w >= need), WIDTHS[-1])
    strip = Image.new("RGBA", (cw * len(segs), H))
    for i, p in enumerate(placed):
        if p is None:
            continue
        im, x0, y0 = p
        strip.alpha_composite(im, (round(i * cw + cw / 2 + x0), round(y0))) if y0 >= 0 else strip.paste(im, (round(i * cw + cw / 2 + x0), round(y0)), im)
    save(strip, dest, cw)


def effect(rel: str, dest: str, scale: float, anchor: str = "center") -> None:
    if not wanted(dest):
        return
    segs = split(keyed(SRC / rel), rel)
    ims = []
    for seg in segs:
        b = bbox(seg[..., 3])
        ims.append(resize(seg[b[1]:b[3], b[0]:b[2]], scale) if b else None)
    cw = max(i.width for i in ims if i) + 8
    ch = max(i.height for i in ims if i) + 8
    strip = Image.new("RGBA", (cw * len(ims), ch))
    for k, im in enumerate(ims):
        if im is None:
            continue
        x = 4 if anchor == "left" else (cw - im.width) // 2
        strip.alpha_composite(im, (k * cw + x, (ch - im.height) // 2))
    save(strip, dest, cw, ch)


def save(strip: Image.Image, dest: str, cw: int, ch: int = H) -> None:
    f = OUT / (dest + ".webp")
    f.parent.mkdir(parents=True, exist_ok=True)
    strip.save(f, quality=94, method=6)
    if cw != 256 or ch != H:
        WIDTH_TABLE["/fighters-v2/" + dest + ".webp"] = cw if ch == H else [cw, ch]
    REPORT.append(f"{dest}: cell {cw}x{ch}")


def form_scale(ref: str, target: float, frame: int | None = None) -> float:
    hs = frame_heights(ref)
    h = hs[frame] if frame is not None else float(np.median(hs))
    return target / h


ANIMS = ["idle", "walk", "run", "air", "m1a", "m1b", "m1c", "special", "charge", "death"]

# --- M1 (3 golpes) dos lutadores que já existem: mesma altura do 1º quadro do soco antigo ---
M1 = [
    ("Goku/novo/normal", "goku/normal", 192),
    ("Goku/novo/ssj", "goku/ssj", 191),
    ("Goku/novo/kaioken", "goku/kaioken", 198),
    ("Naruto/novo/base", "naruto/base", 177),
    ("Naruto/novo/sage", "naruto/sage", 180),
    ("Naruto/novo/kyubi", "naruto/kyubi", 214),
    ("Frieren/novo/sleepy", "frieren/sleepy", 177),
    ("Frieren/novo/awake", "frieren/awake", 179),
    ("Frieren/novo/staff", "frieren/staff", 182),
    ("Jotaro/refeito/base", "jotaro/base", 207),
    ("Jotaro/refeito/quick", "jotaro/quick", 213),
    ("Jotaro/refeito/ultimate", "jotaro/ultimate", 212),
]
SCALES: dict[str, float] = {}
for src, dest, target in M1:
    s = float(np.median([form_scale(f"{src}/{m}.png", target, 0) for m in ("m1a", "m1b", "m1c")]))
    SCALES[dest] = s
    for m in ("m1a", "m1b", "m1c"):
        fighter(f"{src}/{m}.png", f"{dest}/{m}", s)

# Frieren: poses novas (escudo e Zoltraak) e efeitos.
fighter("Frieren/novo/sleepy/shield.png", "frieren/sleepy/shield", SCALES["frieren/sleepy"])
fighter("Frieren/novo/staff/zoltraak.png", "frieren/staff/zoltraak", SCALES["frieren/staff"])
fx = SCALES["frieren/awake"]
effect("Frieren/novo/fx/mana-bolt.png", "frieren/fx/mana-bolt", fx)
effect("Frieren/novo/fx/shield.png", "frieren/fx/shield", fx)
effect("Frieren/novo/fx/shield-break.png", "frieren/fx/shield-break", fx)
effect("Frieren/novo/fx/zoltraak-circle.png", "frieren/fx/zoltraak-circle", fx)
effect("Frieren/novo/fx/zoltraak-beam.png", "frieren/fx/zoltraak-beam", fx, "left")

# Jotaro ultimate refeito (fundo verde): o resto das animações, na altura da pose parada antiga.
# O GPT desenhou andar, corrida, pulo e carga bem maiores que a pose parada: cada uma volta à altura
# do idle (corrida e pulo usam a correção do andar, porque as poses delas são abaixadas).
ju_ref = float(np.median(frame_heights("Jotaro/refeito/ultimate/idle.png")))
ju = 220 / ju_ref
walk_fix = ju_ref / float(np.median(sorted(frame_heights("Jotaro/refeito/ultimate/walk.png"))[-2:]))
charge_fix = ju_ref / float(np.median(sorted(frame_heights("Jotaro/refeito/ultimate/charge.png"))[:2]))
JU_FIX = {"walk": walk_fix, "run": walk_fix, "air": walk_fix, "charge": charge_fix}
REPORT.append(f"jotaro ultimate fixes {JU_FIX}")
for m in ("idle", "walk", "run", "air", "special", "charge", "death"):
    fighter(f"Jotaro/refeito/ultimate/{m}.png", f"jotaro/ultimate/{m}", ju * JU_FIX.get(m, 1))

# --- personagens novos: escala de cada forma pela pose parada (Goku parado = 190) ---
NEW = {
    "tanjiro": {"base": 188, "hinokami": 188, "demon": 190},
    "ichigo": {"shikai": 196, "bankai": 196, "hollow": 196},
}
for char, forms in NEW.items():
    folder = char.capitalize()
    for form, target in forms.items():
        s = form_scale(f"{folder}/{form}/idle.png", target)
        SCALES[f"{char}/{form}"] = s
        for m in ANIMS + ["transform"]:
            p = SRC / folder / form / f"{m}.png"
            if p.exists():
                fighter(f"{folder}/{form}/{m}.png", f"{char}/{form}/{m}", s)
    first = next(iter(forms))
    for p in sorted((SRC / folder / "fx").glob("*.png")):
        effect(f"{folder}/fx/{p.name}", f"{char}/fx/{p.stem}", SCALES[f"{char}/{first}"])

print("\n".join(REPORT))
print(json.dumps({k: round(v, 4) for k, v in SCALES.items()}))
old = json.loads((OUT / "_widths.json").read_text()) if ONLY and (OUT / "_widths.json").exists() else {}
old = {k: v for k, v in old.items() if not k.startswith("/fighters-v2/" + ONLY)}
(OUT / "_widths.json").write_text(json.dumps({**old, **WIDTH_TABLE}, indent=1))
