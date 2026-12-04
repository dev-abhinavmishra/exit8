# Station reflection probe provenance

- Source: six views rendered locally with Blender 4.3.2 by `tools/assets/generate_station_probe.py`.
- Camera: 90 degree perspective cubemap at eye height, centered in a 4.9 m municipal station corridor.
- Lighting: Cycles CPU, 128 samples per face, adaptive sampling at a 0.01 noise threshold, deterministic seed 17, AgX medium-high contrast, warm recessed fluorescent area lights.
- Materials: procedural plaster, glazed tile, honed terrazzo, mineral-fiber ceiling board, galvanized steel, powder-coated enclosures, smoked glass, and aged red fire-main enamel.
- Runtime order: `px`, `nx`, `py`, `ny`, `pz`, `nz`, matching Babylon's six-face cube texture order.
- Runtime derivative: each 512 × 512 RGB PNG master receives FFmpeg `nlmeans=s=10:p=7:r=15` spatial denoising, then WebP quality 94, method 6. This removes Cycles grain before the probe is sampled by reflective PBR materials.
- Intended use: image-based lighting and reflections only. The probe is not rendered as the visible game background.
- Limit: the Blender scene is an authored approximation of the station kit, not a scan or a measured capture of a real building.
