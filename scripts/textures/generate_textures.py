"""Generate every original surface map used by The Thirteenth Hour.

Deterministic, no network, no third-party imagery. Outputs feed both the
Blender authoring scene and the live Three.js material tuning.
"""

from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender" / "textures"
OUT.mkdir(parents=True, exist_ok=True)


def save_rgb(name: str, arr: np.ndarray) -> None:
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    Image.fromarray(arr, "RGB").save(OUT / name, optimize=True)


def save_gray(name: str, arr: np.ndarray) -> None:
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    Image.fromarray(arr, "L").save(OUT / name, optimize=True)


def smooth_noise(size: int, cells: int, rng: np.random.Generator) -> np.ndarray:
    grid = rng.random((cells, cells), dtype=np.float32)
    im = Image.fromarray((grid * 255).astype(np.uint8), "L").resize((size, size), Image.Resampling.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255.0


def fractal(size: int, seed: int, octaves=((4, 0.55), (9, 0.25), (22, 0.14), (55, 0.06))) -> np.ndarray:
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size), dtype=np.float32)
    for cells, amp in octaves:
        out += smooth_noise(size, cells, rng) * amp
    return out


def normal_map(height: np.ndarray, strength: float = 7.0) -> np.ndarray:
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / length, ny / length, nz / length
    return np.stack([(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255], axis=-1)


def orm_map(ao: np.ndarray, rough: np.ndarray, metal: np.ndarray) -> np.ndarray:
    return np.stack([ao, rough, metal], axis=-1)


def make_mahogany() -> None:
    size = 512
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    n = fractal(size, 101)
    warp = 0.11 * np.sin(2 * math.pi * (x * 1.3 + 0.22 * np.sin(y * 8.0))) + 0.07 * n
    grain = 0.5 + 0.5 * np.sin(2 * math.pi * (y * 13.0 + 2.4 * warp))
    fine = 0.5 + 0.5 * np.sin(2 * math.pi * (y * 57.0 + 6.0 * warp + 0.18 * n))
    pores = np.clip((fractal(size, 102, ((80, 0.6), (150, 0.4))) - 0.53) * 6.0, 0, 1)
    t = np.clip(0.62 * grain + 0.22 * fine + 0.16 * n, 0, 1)
    dark = np.array([24, 10, 8], dtype=np.float32)
    mid = np.array([92, 37, 22], dtype=np.float32)
    warm = np.array([139, 67, 35], dtype=np.float32)
    col = dark[None, None, :] + (mid - dark)[None, None, :] * t[..., None]
    col += (warm - mid)[None, None, :] * (t[..., None] ** 4) * 0.7
    col -= pores[..., None] * np.array([17, 11, 8])[None, None, :]
    save_rgb("mahogany_basecolor.png", col)
    height = grain * 0.72 + fine * 0.2 - pores * 0.45
    save_rgb("mahogany_normal.png", normal_map(height, 5.2))
    rough = 112 + 40 * n + 24 * pores
    ao = 236 - 30 * pores
    save_rgb("mahogany_orm.png", orm_map(ao, rough, np.zeros_like(ao)))
    save_gray("mahogany_height.png", height * 255)


def make_brass() -> None:
    size = 512
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    n = fractal(size, 201)
    blotch = fractal(size, 202, ((6, 0.45), (15, 0.3), (40, 0.25)))
    patina = np.clip((blotch - 0.59) * 5.0, 0, 1)
    hammer = fractal(size, 203, ((35, 0.55), (70, 0.3), (130, 0.15)))
    brush = 0.5 + 0.5 * np.sin(2 * math.pi * (y * 68 + 0.6 * n))
    t = np.clip(0.58 * n + 0.28 * hammer + 0.14 * brush, 0, 1)
    deep = np.array([93, 57, 25], dtype=np.float32)
    gold = np.array([197, 144, 72], dtype=np.float32)
    glint = np.array([243, 202, 130], dtype=np.float32)
    col = deep[None, None, :] + (gold - deep)[None, None, :] * t[..., None]
    col += (glint - gold)[None, None, :] * (t[..., None] ** 5) * 0.8
    col = col * (1 - patina[..., None] * 0.46) + np.array([49, 102, 86], dtype=np.float32)[None, None, :] * (patina[..., None] * 0.46)
    save_rgb("brass_basecolor.png", col)
    height = hammer * 0.7 + n * 0.25 - patina * 0.25 + brush * 0.05
    save_rgb("brass_normal.png", normal_map(height, 4.2))
    rough = np.clip(82 + 50 * patina + 36 * (1 - t), 0, 255)
    ao = 244 - 40 * patina
    save_rgb("brass_orm.png", orm_map(ao, rough, np.full_like(ao, 255)))
    save_gray("brass_height.png", height * 255)


def make_velvet() -> None:
    size = 512
    rng = np.random.default_rng(301)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    folds = 0.5 + 0.5 * np.sin(2 * math.pi * (x * 5.0 + 0.12 * np.sin(y * 6.0)))
    nap = fractal(size, 302, ((45, 0.35), (110, 0.35), (220, 0.3)))
    grain = rng.random((size, size), dtype=np.float32)
    t = np.clip(0.42 * folds + 0.38 * nap + 0.20 * grain, 0, 1)
    deep = np.array([45, 7, 17], dtype=np.float32)
    red = np.array([112, 23, 45], dtype=np.float32)
    rose = np.array([166, 55, 73], dtype=np.float32)
    col = deep[None, None, :] + (red - deep)[None, None, :] * t[..., None]
    col += (rose - red)[None, None, :] * (t[..., None] ** 5) * 0.55
    save_rgb("velvet_basecolor.png", col)
    height = folds * 0.65 + nap * 0.35
    save_rgb("velvet_normal.png", normal_map(height, 3.6))
    rough = 166 + 28 * nap
    ao = 230 - 25 * (1 - folds)
    save_rgb("velvet_orm.png", orm_map(ao, rough, np.zeros_like(ao)))
    save_gray("velvet_height.png", height * 255)


def make_porcelain() -> None:
    size = 256
    n = fractal(size, 401)
    base = np.zeros((size, size, 3), dtype=np.float32)
    base[..., 0] = 242 + 8 * n
    base[..., 1] = 232 + 10 * n
    base[..., 2] = 214 + 14 * n
    save_rgb("porcelain_basecolor.png", base)
    height = fractal(size, 402, ((20, 0.6), (70, 0.4)))
    save_rgb("porcelain_normal.png", normal_map(height, 1.4))
    save_rgb("porcelain_orm.png", orm_map(np.full((size, size), 246.0), 70 + 35 * n, np.zeros((size, size))))


def make_brocade() -> None:
    size = 512
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    n = fractal(size, 501)
    base = np.zeros((size, size, 3), dtype=np.float32)
    base[..., 0] = 11 + 13 * n
    base[..., 1] = 25 + 23 * n
    base[..., 2] = 55 + 42 * n
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")
    draw = ImageDraw.Draw(img)
    rng = random.Random(509)
    for gy in range(0, size, 64):
        for gx in range(0, size, 64):
            cx, cy = gx + 32, gy + 32
            draw.ellipse((cx - 12, cy - 12, cx + 12, cy + 12), outline=(144, 109, 52), width=1)
            draw.ellipse((cx - 4, cy - 4, cx + 4, cy + 4), fill=(175, 137, 70))
            draw.arc((cx - 28, cy - 20, cx + 2, cy + 20), 300, 120, fill=(91, 113, 148), width=1)
            draw.arc((cx + 2, cy - 20, cx + 32, cy + 20), 240, 60, fill=(91, 113, 148), width=1)
    for _ in range(80):
        sx, sy = rng.randrange(size), rng.randrange(size)
        r = rng.choice([1, 1, 2])
        draw.ellipse((sx - r, sy - r, sx + r, sy + r), fill=(222, 191, 124))
    img.save(OUT / "brocade_basecolor.png", optimize=True)


def make_backdrop() -> None:
    size = 1024
    rng = np.random.default_rng(601)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    top = np.array([5, 13, 28], dtype=np.float32)
    mid = np.array([21, 45, 63], dtype=np.float32)
    horizon = np.array([67, 85, 91], dtype=np.float32)
    t = np.clip(y * 1.45, 0, 1)[..., None]
    col = top[None, None, :] * (1 - t) + mid[None, None, :] * t
    lower = np.clip((y - 0.55) * 2.2, 0, 1)[..., None]
    col = col * (1 - lower) + horizon[None, None, :] * lower

    # Milky way glow.
    band_center = 0.14 + x * 0.42
    band = np.exp(-((y - band_center) / 0.12) ** 2)
    cloud = fractal(size, 610, ((5, 0.5), (13, 0.3), (34, 0.2)))
    col += (band * (0.22 + 0.55 * cloud))[..., None] * np.array([64, 86, 112], dtype=np.float32)[None, None, :]
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    # Crescent moon aura.
    mx, my, mr = 772, 176, 55
    for radius, alpha in [(190, 12), (130, 20), (86, 34), (66, 54)]:
        gd.ellipse((mx - radius, my - radius, mx + radius, my + radius), fill=(193, 216, 255, alpha))
    glow = glow.filter(ImageFilter.GaussianBlur(18))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img, "RGBA")
    # Crescent from overlapping discs.
    draw.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=(242, 232, 201, 245))
    draw.ellipse((mx - mr + 27, my - mr - 11, mx + mr + 27, my + mr - 11), fill=(17, 37, 54, 255))

    # Stars.
    r = random.Random(611)
    for _ in range(340):
        sx, sy = r.randrange(size), r.randrange(int(size * 0.72))
        bright = r.random()
        rad = 0.5 + bright * 1.6
        c = r.choice([(245, 232, 201), (190, 215, 255), (255, 216, 158)])
        draw.ellipse((sx - rad, sy - rad, sx + rad, sy + rad), fill=(*c, int(120 + bright * 130)))
        if bright > 0.939:
            draw.line((sx - 5, sy, sx + 5, sy), fill=(*c, 170), width=1)
            draw.line((sx, sy - 5, sx, sy + 5), fill=(*c, 170), width=1)
    # Painted clouds.
    clouds = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cd = ImageDraw.Draw(clouds)
    for _ in range(42):
        cx, cy = r.randrange(size), r.randrange(360, 620)
        w, h = r.randrange(120, 330), r.randrange(18, 62)
        cd.ellipse((cx - w // 2, cy - h // 2, cx + w // 2, cy + h // 2), fill=(82, 104, 122, r.randrange(12, 34)))
    clouds = clouds.filter(ImageFilter.GaussianBlur(16))
    img = Image.alpha_composite(img, clouds)
    draw = ImageDraw.Draw(img, "RGBA")
    # Layered hills.
    def hill(base_y: int, amp: int, color: tuple[int, int, int, int], phase: float) -> None:
        pts = [(0, size)]
        for xx in range(0, size + 1, 8):
            yy = base_y + math.sin(xx * 0.008 + phase) * amp + math.sin(xx * 0.021 + phase * 2.1) * amp * 0.35
            pts.append((xx, int(yy)))
        pts.append((size, size))
        draw.polygon(pts, fill=color)

    hill(706, 34, (27, 51, 61, 255), 0.6)
    hill(762, 28, (16, 35, 44, 255), 2.2)

    # Observatory tower on a hill.
    cx, base_y = 470, 716
    stone = (64, 73, 79, 255)
    stone_dark = (30, 41, 48, 255)
    draw.rectangle((cx - 84, base_y - 108, cx + 84, base_y + 20), fill=stone_dark)
    for yy in range(base_y - 100, base_y + 10, 22):
        draw.line((cx - 80, yy, cx + 80, yy), fill=(45, 57, 64, 200), width=2)
    draw.pieslice((cx - 92, base_y - 230, cx + 92, base_y - 62), 180, 360, fill=(55, 95, 86, 255))
    draw.arc((cx - 92, base_y - 230, cx + 92, base_y - 62), 180, 360, fill=(157, 146, 101, 255), width=3)
    for off in (-54, -18, 22, 58):
        draw.arc((cx + off - 26, base_y - 232, cx + off + 26, base_y - 70), 200, 340, fill=(31, 63, 60, 220), width=2)
    draw.pieslice((cx + 10, base_y - 222, cx + 38, base_y - 170), 270, 90, fill=(7, 14, 27, 255))
    draw.rectangle((cx - 5, base_y - 252, cx + 5, base_y - 226), fill=(170, 128, 66, 255))
    draw.ellipse((cx - 12, base_y - 266, cx + 12, base_y - 244), fill=(190, 143, 72, 255))
    # Illuminated arched window and a little telescope silhouette.
    draw.rounded_rectangle((cx - 24, base_y - 74, cx + 24, base_y - 22), radius=22, fill=(238, 169, 84, 240))
    draw.line((cx, base_y - 74, cx, base_y - 22), fill=(55, 38, 22, 255), width=3)
    draw.line((cx - 24, base_y - 50, cx + 24, base_y - 50), fill=(55, 38, 22, 255), width=3)
    draw.line((cx - 38, base_y - 38, cx - 66, base_y - 116), fill=(213, 170, 99, 255), width=5)
    draw.ellipse((cx - 70, base_y - 121, cx - 60, base_y - 111), fill=(238, 206, 142, 255))
    # Glow around the window.
    wg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(wg).ellipse((cx - 90, base_y - 125, cx + 86, base_y + 30), fill=(255, 162, 77, 50))
    wg = wg.filter(ImageFilter.GaussianBlur(26))
    img = Image.alpha_composite(img, wg)
    draw = ImageDraw.Draw(img, "RGBA")

    # Foreground cypress silhouettes.
    hill(820, 18, (7, 17, 23, 255), 1.4)
    for tx, th, tw in [(95, 240, 36), (151, 170, 28), (860, 220, 34), (930, 285, 40), (987, 170, 28)]:
        draw.ellipse((tx - tw, size - th, tx + tw, size + 60), fill=(5, 14, 19, 255))
    # Painted varnish grain and vignette.
    arr = np.asarray(img.convert("RGB"), dtype=np.float32)
    grain = fractal(size, 620, ((90, 0.5), (220, 0.5)))
    arr += (grain[..., None] - 0.5) * 13.0
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    vig = 1 - 0.38 * np.clip(((xx - 0.5) ** 2 + (yy - 0.5) ** 2) * 2.1, 0, 1)
    arr *= vig[..., None]
    save_rgb("backdrop_observatory.png", arr)


def make_stage_floor() -> None:
    size = 1024
    rng = np.random.default_rng(701)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    n = fractal(size, 702)
    planks = 10
    plank_idx = np.floor(y * planks).astype(int)
    offsets = rng.random(planks).astype(np.float32)
    grain = 0.5 + 0.5 * np.sin(2 * math.pi * (y * 95 + offsets[plank_idx] * 6 + 0.3 * np.sin(x * 10 + n * 2)))
    base = np.array([46, 21, 15], dtype=np.float32)[None, None, :] + np.array([45, 19, 10], dtype=np.float32)[None, None, :] * (0.55 * grain + 0.45 * n)[..., None]
    seam = (np.abs((y * planks) % 1 - 0.0) < 0.022) | (np.abs((y * planks) % 1 - 1.0) < 0.022)
    base[seam] *= 0.32
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    deco = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(deco)
    cx = cy = size // 2
    gold = (205, 157, 82, 230)
    pale = (241, 209, 141, 230)
    d.ellipse((54, 54, size - 54, size - 54), outline=gold, width=5)
    d.ellipse((86, 86, size - 86, size - 86), outline=(120, 92, 48, 210), width=2)
    d.ellipse((132, 132, size - 132, size - 132), outline=gold, width=3)
    for radius in (286, 300, 404):
        d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), outline=(146, 111, 56, 175), width=2)
    # 16-point compass rose.
    for i in range(16):
        angle = i * math.pi / 8
        long = i % 4 == 0
        mid = i % 2 == 0
        tip = 390 if long else (306 if mid else 224)
        waist = 58 if long else 45
        tip_pt = (cx + math.sin(angle) * tip, cy - math.cos(angle) * tip)
        left = (cx + math.sin(angle - math.pi / 2) * waist, cy - math.cos(angle - math.pi / 2) * waist)
        right = (cx + math.sin(angle + math.pi / 2) * waist, cy - math.cos(angle + math.pi / 2) * waist)
        fill = pale if long else (gold if mid else (165, 127, 66, 210))
        d.polygon([tip_pt, left, (cx, cy), right], fill=fill)
        d.line([tip_pt, left], fill=(248, 219, 152, 220), width=1)
    d.ellipse((cx - 78, cy - 78, cx + 78, cy + 78), fill=(62, 28, 18, 255), outline=gold, width=4)
    d.ellipse((cx - 56, cy - 56, cx + 56, cy + 56), outline=pale, width=2)
    # Compass ticks.
    for i in range(64):
        angle = i * math.pi / 32
        r0, r1 = 414, 424 if i % 4 else 434
        d.line((cx + math.sin(angle) * r0, cy - math.cos(angle) * r0, cx + math.sin(angle) * r1, cy - math.cos(angle) * r1), fill=gold, width=2)
    img = Image.alpha_composite(img, deco)
    arr = np.asarray(img.convert("RGB"), dtype=np.float32)
    arr *= (0.9 + 0.1 * fractal(size, 705))[..., None]
    save_rgb("stage_floor_basecolor.png", arr)
    height = (0.35 * grain + 0.2 * n).astype(np.float32)
    save_rgb("stage_floor_normal.png", normal_map(height, 2.6))
    save_rgb("stage_floor_orm.png", orm_map(np.full((size, size), 246.0), 116 + 30 * n, np.zeros((size, size))))


def make_moth_wing() -> None:
    size = 1024
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    # u runs hinge (left) to wingtip (right), v top to bottom.
    grad = np.clip(x * 1.05, 0, 1)
    base_a = np.array([66, 36, 86], dtype=np.float32)
    base_b = np.array([157, 104, 192], dtype=np.float32)
    base_c = np.array([238, 178, 190], dtype=np.float32)
    col = base_a[None, None, :] + (base_b - base_a)[None, None, :] * grad[..., None]
    edge = np.clip((x - 0.45) * 1.9 + (0.2 - np.abs(y - 0.46)) * 0.9, 0, 1)[..., None]
    col = col * (1 - edge * 0.72) + base_c[None, None, :] * (edge * 0.72)
    n = fractal(size, 801, ((9, 0.45), (24, 0.35), (70, 0.2)))
    col += (n[..., None] - 0.5) * 38
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    hinge = (16, int(size * 0.50))
    # Radiating veins.
    for frac, width, alpha in [(0.05, 10, 160), (0.16, 7, 145), (0.27, 8, 160), (0.38, 6, 145), (0.50, 5, 135), (0.62, 5, 130), (0.74, 4, 120), (0.86, 4, 115)]:
        ex, ey = size, int(size * frac)
        mx, my = int(size * 0.45), int(size * (0.50 + (frac - 0.50) * 0.55))
        d.line((hinge[0], hinge[1], mx, my), fill=(63, 34, 70, alpha), width=width)
        d.line((mx, my, ex, ey), fill=(63, 34, 70, alpha), width=max(2, width // 2))
    # Delicate golden veins.
    for frac in [0.11, 0.22, 0.33, 0.44, 0.56, 0.68, 0.80]:
        d.line((hinge[0], hinge[1], size, int(size * frac)), fill=(237, 192, 126, 80), width=2)
    # Eyespots.
    for ex, ey, rr in [(620, 378, 86), (684, 670, 64), (380, 250, 38)]:
        for scale, color in [(1.0, (45, 21, 55, 230)), (0.83, (232, 180, 124, 255)), (0.62, (158, 88, 145, 255)), (0.40, (42, 24, 64, 255)), (0.20, (245, 224, 177, 255))]:
            rad = int(rr * scale)
            d.ellipse((ex - rad, ey - rad, ex + rad, ey + rad), fill=color)
        d.ellipse((ex - rr - 8, ey - rr - 8, ex + rr + 8, ey + rr + 8), outline=(241, 205, 152, 130), width=3)
    # Gold dust and scalloped border.
    rng = random.Random(811)
    for _ in range(360):
        sx, sy = rng.randrange(size), rng.randrange(size)
        rad = rng.choice([1, 1, 2, 2, 3])
        d.ellipse((sx - rad, sy - rad, sx + rad, sy + rad), fill=(247, 217, 151, rng.randrange(110, 230)))
    for i in range(32):
        ex = int((i / 31) * (size - 1))
        d.arc((ex - 34, size - 82, ex + 34, size - 6), 10, 170, fill=(245, 208, 139, 190), width=4)
    img = Image.alpha_composite(img, layer)
    arr = np.asarray(img.convert("RGB"), dtype=np.float32)
    # Fine wing-scale shimmer.
    scale = 0.94 + 0.06 * np.sin((x * 230 + y * 67) * math.pi)
    arr *= scale[..., None]
    save_rgb("moth_wing_basecolor.png", arr)


def make_moon() -> None:
    size = 512
    rng = random.Random(901)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    n = fractal(size, 902)
    col = np.zeros((size, size, 3), dtype=np.float32)
    col[..., 0] = 222 + 26 * n
    col[..., 1] = 205 + 31 * n
    col[..., 2] = 166 + 46 * n
    # Soft blue shaded maria.
    maria = np.clip((fractal(size, 904, ((4, .55), (10, .45))) - 0.54) * 4.2, 0, 1)
    col = col * (1 - maria[..., None] * 0.42) + np.array([116, 143, 161], dtype=np.float32)[None, None, :] * (maria[..., None] * 0.42)
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    d = ImageDraw.Draw(img, "RGBA")
    for _ in range(24):
        cx, cy = rng.randrange(size), rng.randrange(size)
        rr = rng.choice([8, 12, 18, 24, 34, 46])
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=(244, 221, 164, 95), width=2)
        if rr > 20:
            d.ellipse((cx - rr // 2, cy - rr // 2, cx + rr // 2, cy + rr // 2), fill=(154, 141, 121, 70))
    # Golden mineral veins.
    for _ in range(7):
        pts = []
        px, py = rng.randrange(size), rng.randrange(size)
        for _ in range(7):
            pts.append((px, py))
            px += rng.randrange(-55, 56)
            py += rng.randrange(15, 58)
        d.line(pts, fill=(238, 196, 112, 120), width=2)
    img.convert("RGB").save(OUT / "moon_alabaster_basecolor.png", optimize=True)


def make_misc() -> None:
    size = 256
    n = fractal(size, 1001)
    # Dark lacquer for the bench.
    base = np.zeros((size, size, 3), dtype=np.float32)
    base[..., 0] = 13 + 8 * n
    base[..., 1] = 18 + 10 * n
    base[..., 2] = 21 + 12 * n
    save_rgb("lacquer_basecolor.png", base)
    # Warm parchment for the playbill and placards.
    parchment = np.zeros((size, size, 3), dtype=np.float32)
    parchment[..., 0] = 230 + 12 * n
    parchment[..., 1] = 211 + 14 * n
    parchment[..., 2] = 174 + 16 * n
    save_rgb("parchment_basecolor.png", parchment)


def main() -> None:
    make_mahogany()
    make_brass()
    make_velvet()
    make_porcelain()
    make_brocade()
    make_backdrop()
    make_stage_floor()
    make_moth_wing()
    make_moon()
    make_misc()
    for p in sorted(OUT.glob("*.png")):
        print(f"WROTE {p.name} {p.stat().st_size}")


if __name__ == "__main__":
    main()
