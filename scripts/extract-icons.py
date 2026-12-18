#!/usr/bin/env python3
"""Extract the icons the generated data refers to from a Homecoming install.

Reads game_data/icons.json (written by `npm run data`) and writes exactly those
icons, and nothing else, into public/:

  public/powers/<icon>.png        power icons, at the game's size
  public/archetype/<icon>.png     archetype icons
  src/data/icon-colors.ts         each power icon's ring color (a powerset's color)
  public/ui/<name>.png            page art (the character creation skyline background, the
                                  power tray's toggle-on streak, the hero star icon)
  public/enhancements/<file>.png  enhancement icon drawn over its frame (and, for
                                  basic IOs, its colored disc), 64x64

Any other PNG in those folders is deleted. Textures are read with Sidekick's
pigg-wrangler (./sidekick/tools/pigg-wrangler). Homecoming layers live/ over
the original issue24/ files, so a texture in live/ wins.

  COH_ASSETS  the install's assets dir (default: the Proton install below)
"""

import json
import math
import os
import re
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "sidekick" / "tools" / "pigg-wrangler"))

from pigg_wrangler import texture as tex  # noqa: E402
from pigg_wrangler.pigg import PiggArchive  # noqa: E402

ASSETS = Path(
    os.environ.get(
        "COH_ASSETS",
        Path.home() / "Games/Homecoming/pfx/drive_c/Games/Homecoming/assets",
    )
)
RINGS = ["issue24", "live"]  # later rings override earlier ones
# Page art from the game's own screens: public/ui/<name>.png <- (texture, where it's found,
# crop box or None). The character creation skyline has the screen's frame drawn in; crop to
# inside it. The power tray's blue streak marks a toggle that's on (the game spins it). The
# character select screen's hero star is the page's icon until a build has an archetype.
UI = {
    "background": ("background_skyline_normal", "/gui/creation/", (24, 44, 1000, 708)),
    "toggle-on": ("tray_ring_endurancemeter", "/gui/hud/tray/", None),
    "hero-star": ("createsymbol_hero", "/gui/creation/characterselect/", None),
}
PUBLIC = ROOT / "public"
FRAME = 64  # enhancement frames are 64x64, drawn as 32x64 left and right halves


def index_textures():
    """Map lowercase texture stem -> {path: (archive, entry path)}, live winning."""
    found = {}
    for ring in RINGS:
        for pigg in sorted((ASSETS / ring).glob("*.pigg")):
            if "sound" in pigg.name.lower():
                continue
            archive = PiggArchive(pigg)
            for path in archive.list_paths():
                if not path.lower().endswith(".texture"):
                    continue
                stem = path.rsplit("/", 1)[-1][: -len(".texture")].lower()
                found.setdefault(stem, {})[path.lower()] = (archive, path)
    return found


def pick(candidates, prefer):
    """Choose among same-named textures: prefer a path containing `prefer`."""
    for key in sorted(candidates):
        if prefer in key:
            return candidates[key]
    return candidates[sorted(candidates)[0]]


def decode(archive, path):
    """Texture -> (rows of RGBA bytes, width, height), cropped to its real size."""
    data = archive.extract(path)
    rgba, width, _, _ = tex.decode_dds_to_rgba(tex.texture_to_dds(data))
    info = tex.parse_texture(data)
    w, h = info.width, info.height
    return [bytearray(rgba[y * width * 4 : y * width * 4 + w * 4]) for y in range(h)], w, h


def write_png(path, rows, w, h):
    raw = b"".join(b"\0" + bytes(row) for row in rows)

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def draw(canvas, image, ox, oy):
    """Alpha-blend `image` onto `canvas` at (ox, oy)."""
    rows, w, h = image
    for y in range(h):
        src, dst = rows[y], canvas[oy + y]
        for x in range(w):
            i, j = x * 4, (ox + x) * 4
            a = src[i + 3]
            if a == 0:
                continue
            da = dst[j + 3]
            out_a = a + da * (255 - a) // 255
            for k in range(3):
                dst[j + k] = (src[i + k] * a + dst[j + k] * da * (255 - a) // 255) // max(out_a, 1)
            dst[j + 3] = out_a


def ring_color(image):
    """Average color of a power icon's ring, as "#rrggbb".

    Every power in a set is drawn on the same colored disc, so its ring is the set's
    color (Spines pink-brown, Speed yellow, Sonic grey)."""
    rows, w, h = image
    cx, cy, radius = (w - 1) / 2, (h - 1) / 2, min(w, h) / 2
    total, count = [0, 0, 0], 0
    for y in range(h):
        for x in range(w):
            pixel = rows[y][x * 4 : x * 4 + 4]
            if pixel[3] > 200 and 0.62 <= math.hypot(x - cx, y - cy) / radius <= 0.86:
                for k in range(3):
                    total[k] += pixel[k]
                count += 1
    return "#%02x%02x%02x" % tuple(value // max(count, 1) for value in total)


def sync_dir(folder, wanted):
    """Remove any PNG in `folder` that isn't in `wanted`."""
    folder.mkdir(parents=True, exist_ok=True)
    for file in folder.glob("*.png"):
        if file.name not in wanted:
            file.unlink()


def write_icon_colors(colors):
    """src/data/icon-colors.ts: each power icon's ring color, used to color powersets."""
    lines = [f'  "{icon}": "{color}",' for icon, color in sorted(colors.items())]
    (ROOT / "src" / "data" / "icon-colors.ts").write_text(
        "// Generated by scripts/extract-icons.py: the ring color of each power icon.\n"
        "export const iconColors: Record<string, string> = {\n" + "\n".join(lines) + "\n};\n"
    )


def main():
    manifest = json.loads((ROOT / "game_data" / "icons.json").read_text())
    print(f"Indexing textures in {ASSETS}...", flush=True)
    textures = index_textures()
    missing = []

    def texture(stem, prefer):
        if stem not in textures:
            missing.append(stem)
            return None
        return decode(*pick(textures[stem], prefer))

    for kind, prefer in (("powers", "/icons/powers/"), ("archetypes", "archetype")):
        folder = PUBLIC / ("archetype" if kind == "archetypes" else kind)
        wanted = {f"{stem}.png" for stem in manifest[kind]}
        sync_dir(folder, wanted)
        colors = {}
        for stem in manifest[kind]:
            image = texture(stem, prefer)
            if image:
                write_png(folder / f"{stem}.png", *image)
                colors[f"{stem}.png"] = ring_color(image)
        print(f"{kind}: {len(wanted)}", flush=True)
        if kind == "powers":
            write_icon_colors(colors)

    folder = PUBLIC / "ui"
    sync_dir(folder, {f"{name}.png" for name in UI})
    for name, (stem, prefer, box) in UI.items():
        image = texture(stem, prefer)
        if image:
            rows, w, h = image
            if box:
                left, top, right, bottom = box
                rows, w, h = [row[left * 4 : right * 4] for row in rows[top:bottom]], right - left, bottom - top
            write_png(folder / f"{name}.png", rows, w, h)
    print(f"ui: {len(UI)}", flush=True)

    folder = PUBLIC / "enhancements"
    sync_dir(folder, set(manifest["enhancements"]))
    frames = {}
    for file, parts in manifest["enhancements"].items():
        frame = parts["frame"]
        if frame not in frames:
            frames[frame] = (texture(f"{frame}_l", "/enhancements/"), texture(f"{frame}_r", "/enhancements/"))
        icon = texture(parts["icon"], "/enhancements/")
        left, right = frames[frame]
        if not (icon and left and right):
            continue
        canvas = [bytearray(FRAME * 4) for _ in range(FRAME)]
        draw(canvas, left, 0, 0)
        draw(canvas, right, FRAME // 2, 0)
        # Basic IO art is grey; the game draws it over a disc colored by type.
        if parts.get("pog"):
            pog = texture(parts["pog"], "/enhancements/")
            if pog:
                draw(canvas, pog, (FRAME - pog[1]) // 2, (FRAME - pog[2]) // 2)
        draw(canvas, icon, (FRAME - icon[1]) // 2, (FRAME - icon[2]) // 2)
        write_png(folder / file, canvas, FRAME, FRAME)
    print(f"enhancements: {len(manifest['enhancements'])}", flush=True)

    if missing:
        print(f"Missing textures ({len(set(missing))}): {sorted(set(missing))}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
