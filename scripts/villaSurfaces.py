"""Rebuild the villa's tiling PBR maps with Python, NumPy, SciPy and Pillow.

Run python scripts/villaSurfaces.py [wood textile ...]. No source images needed.
Height units are texels. All the rasters have square texels in world space.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

OUT = Path(__file__).resolve().parents[1] / "public/assets/villa-surfaces"
TAU = 2 * np.pi


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def tint(light, warmth):
    return np.stack((light + warmth * .55, light, light - warmth), axis=-1)


class Field:
    """Continuous periodic noise on a unit square, sampled at pixel centers."""

    def __init__(self, seed, width, height):
        self.rng = np.random.default_rng(seed)
        y, x = np.indices((height, width), dtype=np.float32)
        self.u = (x + .5) / width
        self.v = (y + .5) / height

    def noise(self, nx, ny=None, u=None, v=None):
        grid = self.rng.standard_normal((ny or nx, nx), dtype=np.float32)
        x = self.u if u is None else u
        y = self.v if v is None else v
        return map_coordinates(grid, (y * len(grid), x * nx), mode="grid-wrap")

    def grain(self):
        return self.rng.standard_normal(self.u.shape, dtype=np.float32)


def wood():
    # Quarter-sawn, 1.92 x 0.48 m. Split the annual rings at irregular intervals.
    f = Field(32, 2048, 512)
    n = f.noise
    u, v = f.u, f.v
    cut = v + .021 * n(3, 3) + .004 * n(6, 8) + .0013 * n(15, 18)
    core, border = 0, 0
    for x, y, radius, slope in ((.17, .29, .018, -.2), (.69, .71, .026, .15),
                                (.76, .66, .01, -.32), (.48, .93, .012, .28)):
        # Annual rings curve around each branch. Offset its heart from its rim.
        dx = ((u - x + .5) % 1 - .5) * 4 / (1.7 * radius)
        dy = ((v - y + .5) % 1 - .5) / radius - slope * dx
        r = np.hypot(dx, dy * (1 + .06 * dx))
        cut -= .88 * radius * np.tanh(dy) * np.exp(-.031 * dx**2 - .052 * dy**2)
        heart = np.hypot(dx + slope, dy + slope * .6 + .12 * np.sin(6 * dx + dy))
        core += smooth(1.13, .62, r) * (.64 + .12 * np.cos(heart * 16) + .64 * np.exp(-4 * heart))
        border += np.exp(-42 * (r - 1)**2)

    rings = np.r_[0, f.rng.lognormal(0, .32, 83)].cumsum()
    phase = np.interp(cut % 1, rings / rings[-1], np.arange(len(rings))).astype(np.float32)
    phase += .12 * n(4, 36, v=cut) + .042 * n(22, 94, v=cut)
    # A sharp latewood edge and a gradual transition back to pale earlywood.
    t = phase % 1
    late = smooth(.52, .95, t) * smooth(1, .91, t)
    density = np.clip(.82 + .29 * n(3, 63, v=cut) + .13 * n(11, 81, v=cut), .2, 1.5)
    broad = 5.7 * n(3, 11, v=cut) + 4 * n(4, 39, v=cut)
    fibres = n(16, 240, v=cut) + .64 * n(86, 378, v=cut)
    pores = smooth(1.05, 2.4, n(129, 331, v=cut))
    streak = late * density + .4 * core + .96 * border
    tooth = f.grain()
    light = 247 + broad + 4.8 * fibres + 2.3 * tooth - 33 * streak - 24 * pores - 65 * core
    color = tint(light, 3 + 5.5 * streak - .18 * broad + 11 * core)
    relief = .013 * tooth + .046 * fibres - .13 * pores - .105 * streak - .19 * core
    rough = 229 + 5 * fibres + 18 * streak + 19 * pores - .63 * broad
    return color, relief, rough


def textile():
    # 16 cm of plain-weave linen. Alternate which thread is on top, give each
    # yarn its own dye and add a few thick slubs along the length of the yarn.
    f = Field(112, 512, 512)
    n = f.noise
    u = f.u * 64 + .088 * n(47, 3) + .045 * n(38, 18)
    v = f.v * 60 + .09 * n(4, 51) + .04 * n(22, 40)
    warp = np.abs(np.sin(np.pi * u))**.44
    weft = np.abs(np.sin(np.pi * v))**.43
    over = smooth(-.25, .25, np.sin(np.pi*u) * np.sin(np.pi*v))
    top = warp * over + weft * (1 - over)
    bottom = warp * (1 - over) + weft * over
    crown = top * (.55 + .45 * bottom)
    dye_u = n(64, 2) + .58 * n(112, 14)
    dye_v = n(2, 60) + .58 * n(12, 127)
    dye = dye_u * over + dye_v * (1 - over)
    ply = np.sin((u + 2 * v / 3) * TAU * 2 + n(51, 63))
    fibre = f.grain() + .7 * ply + .8 * (over * n(244, 63) + (1 - over) * n(53, 262))
    light = 210 + 39 * crown + 14 * top - 44 * (1 - top) * (1 - bottom)
    light += 6 * dye + 4.8 * fibre + 2.2 * n(7)
    height = .85 * crown + .048 * dye + .04 * fibre
    return tint(light, 1.8 - dye), height, None


def tatami():
    # Horizontal rushes tucked under the binding threads on alternate passes.
    # One repeat covers 36 cm. Short straw fibres pick up a faint gold cast.
    f = Field(523, 768, 768)
    n = f.noise
    row = 128 * f.v + .088 * n(4, 80) + .033 * n(32, 44)
    col = 24 * f.u + .014 * n(20, 19) + .009 * n(21, 94)
    straw = np.abs(np.sin(row * np.pi))**.56
    fold = np.cos(np.pi * col) * np.sign(np.sin(np.pi * row))
    gap = np.exp(-62 * np.sin(np.pi * col)**2)
    joint = ((1 + fold) / 2)**12
    reed = f.rng.standard_normal(128)[np.floor(row).astype(int) % 128]
    color = 6.5 * reed + 4 * n(4, 89) + 3 * n(8, 156)
    fibre = n(32, 512) + .75 * n(137, 455) + .9 * f.grain()
    light = 221 + 30 * straw + color + 3.6 * fibre - 19 * gap - 23 * joint - 4 * fold
    warm = 3 + 2.3 * reed + 2.7 * n(3, 90) + 2 * joint
    relief = .48 * straw - 1.1 * joint - .28 * gap + .035 * fibre + .042 * reed
    return tint(light, warm), relief, None


def metal():
    # 40 x 20 cm brushed satin finish, fine irregular cuts along U.
    f = Field(183, 512, 256)
    n = f.noise
    cut = n(7, 186) + .71 * n(23, 253) + .37 * n(49, 199)
    polish = n(4, 41) + .6 * n(2, 107)
    scratch = smooth(1.65, 2.7, n(6, 241))
    tooth = f.grain()
    light = 244 + 6 * cut + 1.8 * polish + 1.4 * tooth - 18 * scratch
    relief = .062 * cut + .012 * tooth - .106 * scratch
    rough = 228 + 13 * cut - 8 * polish + 28 * scratch
    return tint(light, .3), relief, rough


def plaster():
    # 80 cm of shikkui. Overlapping trowel strokes leave shallow broken ridges
    # and a compressed finish, with scattered pinholes in the lime.
    f = Field(45, 512, 512)
    n = f.noise
    grit = n(213) + .7 * f.grain()
    holes = smooth(1.72, 2.62, n(184) + .29 * grit)
    wash = n(5) + .6 * n(11) + .38 * n(25) + .32 * n(58) + .22 * n(132)
    sweep = n(4, 7) + .3 * n(9, 19) + .088 * n(23, 51)
    edge = np.exp(-44 * (sweep + .07 * grit)**2) * smooth(-.25, 1.3, wash)
    light = 247 + 3.8 * wash + 2.75 * grit - 22 * holes - 3.6 * edge
    height = .26 * wash + .12 * edge - .28 * holes + .042 * grit
    return tint(light, 1.4 + .56 * wash), height, None


def limestone(tile=False):
    # 1.2 m of mineral inclusions, sediment bands and fine cavities.
    f = Field(175 if tile else 171, 1024, 1024)
    n = f.noise
    u, v = f.u, f.v
    grain = f.grain()
    grit = n(429) + .7 * grain
    chips = n(164) + .39 * grit
    if tile:
        # Offset the cuts through the strata for each slab in the 2 x 4 grid.
        i, j = (u * 2).astype(int), (v * 4).astype(int)
        u = u + f.rng.random((4, 2), dtype=np.float32)[j, i]
        v = v + f.rng.random((4, 2), dtype=np.float32)[j, i]
    warp = v + .029 * n(5, 3, u, v) + .006 * n(17, 14, u, v) + .0024 * n(49, 44, u, v)
    warp += .0006 * chips + .0004 * grit
    band = n(4, 11, u, warp) + .52 * n(8, 27, u, warp) + .33 * n(13, 68, u, warp)
    vein = np.exp(-80 * (band - .065 * grit)**2) * smooth(-.2, 1, n(9))
    mottling = n(16) + .84 * n(36) + .57 * n(77) + .47 * chips
    cavities = smooth(1.18, 2.3, .52 * mottling + .33 * band + .56 * chips + .23 * grit)
    calcite = smooth(1.3, 2.35, chips + .43 * grit)
    mineral = 6 * band + 4.6 * mottling - 13 * vein - 35 * cavities + 17 * calcite
    light = 240 + mineral + 5.1 * grit
    warmth = 1 + 1.6 * band + 1.3 * mottling + 1.9 * n(21)
    rough = 233 - 4 * mottling + 17 * cavities + 9 * vein + 6 * chips - 6 * band
    height = .24 * mottling + .12 * band - .36 * cavities - .1 * vein + .08 * grit
    if tile:
        # Honed face, a 3.6 mm joint and shallow bevels along the grout line.
        dx = np.abs(f.u * 2 - np.rint(f.u * 2)) * 600
        dy = np.abs(f.v * 4 - np.rint(f.v * 4)) * 300
        edge = np.minimum(dx, dy) + .12 * chips
        face = smooth(1.2, 2.5, edge)
        bevel = smooth(1.42, 4.3, edge)
        slab = f.rng.uniform(-6, 6, (4, 2))[j, i]
        light = (243 + slab + .77 * mineral + 3 * grit) * face + (156 + 9 * grit) * (1 - face)
        rough = (rough - 7 + slab) * face + 255 * (1 - face)
        height = height * .36 * face + .08 * grit * (1 - face) + 1.24 * bevel
    return tint(light, warmth), height, rough


def normal_map(height):
    # OpenGL tangent space. File rows go down, but V runs up in the renderer.
    x = (np.roll(height, 1, 1) - np.roll(height, -1, 1)) / 2
    y = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
    z = (1 + x*x + y*y)**(-.5)
    return 127.5 * (1 + np.stack((x * z, y * z, z), axis=-1))


def bake(name, material):
    color, height, rough = material()
    normal = normal_map(height)
    # Preserve full chroma resolution on the tangent components. Lossy WebP
    # would blend adjacent yarns together even at high quality.
    normal[..., :2] = 128 + 3 * np.rint((normal[..., :2] - 128) / 3)
    maps = {"color": color, "normal": normal}
    if rough is not None:
        h, w = rough.shape
        maps["roughness"] = rough.reshape(h // 2, 2, w // 2, 2).mean(axis=(1, 3))
    for channel, values in maps.items():
        path = OUT / f"{name}-{channel}.webp"
        pixels = np.clip(values.round(), 0, 255).astype(np.uint8)
        Image.fromarray(pixels).save(path, lossless=channel == "normal", quality=91)
        print(f"{path.name:<22} {path.stat().st_size / 1024:7.1f} KiB")


MATERIALS = {
    "wood": wood,
    "textile": textile,
    "stone": limestone,
    "plaster": plaster,
    "metal": metal,
    "tile": lambda: limestone(tile=True),
    "tatami": tatami,
}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or MATERIALS:
        bake(name, MATERIALS[name])
