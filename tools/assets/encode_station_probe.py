"""Denoise Blender cubemap masters and encode runtime WebP faces."""

import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image


ASSETS = Path(__file__).resolve().parents[2] / "src" / "assets"
FFMPEG = shutil.which("ffmpeg")
if not FFMPEG:
    raise SystemExit("ffmpeg is required for the station-probe spatial denoise pass")

for source in sorted(ASSETS.glob("station-probe-*.png")):
    target = source.with_suffix(".webp")
    with tempfile.TemporaryDirectory(prefix="station-probe-denoise-") as tmp:
        filtered = Path(tmp) / source.name
        subprocess.run(
            [
                FFMPEG,
                "-v",
                "error",
                "-y",
                "-i",
                str(source),
                "-vf",
                "nlmeans=s=10:p=7:r=15",
                "-frames:v",
                "1",
                str(filtered),
            ],
            check=True,
        )
        with Image.open(filtered) as image:
            image.convert("RGB").save(target, "WEBP", quality=94, method=6)
    print(f"{source.name} -> {target.name} ({target.stat().st_size:,} bytes)")
