"""Generate a seamless painted-plaster PBR set with periodic value noise.

Run from the repository root with python3 tools/assets/generate_corridor_plaster.py.
The multiple integer lattice frequencies wrap exactly at the UV boundary.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src" / "assets"
SIZE = 1024


def noise(frequency_u: int, frequency_v: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    lattice = rng.random((frequency_v, frequency_u), dtype=np.float32)
    x = np.arange(SIZE, dtype=np.float32) * (frequency_u / SIZE)
    y = np.arange(SIZE, dtype=np.float32) * (frequency_v / SIZE)
    x0, y0 = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    fx, fy = x - x0, y - y0
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)
    a = lattice[y0[:, None] % frequency_v, x0[None, :] % frequency_u]
    b = lattice[y0[:, None] % frequency_v, (x0[None, :] + 1) % frequency_u]
    c = lattice[(y0[:, None] + 1) % frequency_v, x0[None, :] % frequency_u]
    d = lattice[(y0[:, None] + 1) % frequency_v, (x0[None, :] + 1) % frequency_u]
    top = a * (1 - fx[None, :]) + b * fx[None, :]
    bottom = c * (1 - fx[None, :]) + d * fx[None, :]
    return top * (1 - fy[:, None]) + bottom * fy[:, None]


def save_rgb(name: str, data: np.ndarray, quality: int = 94, size: int = SIZE) -> None:
    image = Image.fromarray(np.clip(data, 0, 255).astype(np.uint8), "RGB")
    if image.size != (size, size):
        image = image.resize((size, size), Image.Resampling.LANCZOS)
    image.save(OUTPUT / name, format="WEBP", quality=quality, method=6)


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    # Maintained station paint is nearly uniform at room scale. Keep broad
    # skim-coat variation subordinate to the real 2.4 m panel seams, then
    # carry material identity in the roller nap and fine mineral grain.
    broad = noise(4, 4, 51) - 0.5
    mid = noise(15, 13, 52) - 0.5
    grain = noise(97, 89, 53) - 0.5
    roller = noise(31, 137, 54) - 0.5
    stipple = noise(211, 193, 56) - 0.5
    repair = noise(9, 7, 57)
    stain_field = noise(31, 23, 55)
    drip_field = noise(43, 3, 58)
    drip_breakup = noise(43, 17, 59)

    # Warm mineral-white paint with rare repair patches and occasional,
    # broken cleaning marks. Most of the surface variation is sub-centimeter
    # so the wall reads as coated plaster, not cloudy stone or faux mottling.
    repair_mask = np.clip((repair - 0.70) * 1.35, 0.0, 0.35)
    drip = np.clip((drip_field - 0.68) * 12.0, 0.0, 3.2)
    drip *= np.clip((drip_breakup - 0.36) * 2.0, 0.0, 1.0)
    stain = np.clip((stain_field - 0.72) * 26.0, 0.0, 7.0) + drip
    variation = broad * 8.0 + mid * 10.0 + grain * 12.0 + roller * 8.0 + stipple * 5.0
    albedo = np.empty((SIZE, SIZE, 3), dtype=np.float32)
    repair_tone = (repair_mask - 0.12) * 12.0
    albedo[:, :, 0] = 202.0 + variation + repair_tone - stain
    albedo[:, :, 1] = 198.0 + variation + repair_tone - stain * 0.94
    albedo[:, :, 2] = 190.0 + variation + repair_tone - stain * 0.82

    # Low-frequency roughness drift is tiny; fine paint grain supplies the
    # soft, broad highlight breakup under grazing fluorescent light.
    roughness = np.clip(236.0 + broad * 8.0 + mid * 12.0 + grain * 16.0 + roller * 10.0 + repair_mask * 10.0, 218, 250)
    height = 128.0 + mid * 4.0 + grain * 8.0 + roller * 8.0 + stipple * 5.0 - stain * 0.12

    # Form a tangent-space normal from the periodic height field. Central
    # wrapped differences keep both axes continuous at the UV seam.
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 2.0
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 2.0
    nx, ny = -dx / 255.0, -dy / 255.0
    nz = np.sqrt(np.maximum(1.0 - nx * nx - ny * ny, 0.0))
    normal = np.stack(((nx * 0.5 + 0.5) * 255.0,
                       (ny * 0.5 + 0.5) * 255.0,
                       (nz * 0.5 + 0.5) * 255.0), axis=-1)

    save_rgb("wall-plaster-painted-pbr.webp", albedo)
    # Babylon PBR packed metallic/roughness convention: R=metalness, G=roughness.
    packed = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    packed[:, :, 1] = roughness
    save_rgb("wall-plaster-painted-response.webp", packed, quality=100, size=512)
    save_rgb("wall-plaster-painted-normal.webp", normal, quality=100, size=512)

    # Keep source maps easy to inspect and regenerate; only the WebP maps ship.
    Image.fromarray(np.clip(height, 0, 255).astype(np.uint8), "L").save(
        OUTPUT / "wall-plaster-painted-height.png", optimize=True
    )
    print(f"Wrote seamless 1024px plaster PBR maps to {OUTPUT}")


if __name__ == "__main__":
    main()
