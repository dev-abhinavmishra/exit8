# Painted corridor plaster PBR set

Procedurally generated with `tools/assets/generate_corridor_plaster.py` using
periodic, seeded value-noise fields. The maps repeat seamlessly in both UV
directions and are authored for the corridor's 2.4 m upper-wall panel module.

- `wall-plaster-painted-pbr.webp`: warm painted plaster with roller variation,
  cooler repair areas, mineral streaks, and fine orange-peel grain (1024 px).
- `wall-plaster-painted-response.webp`: linear packed dielectric metal/roughness
  map; red metalness is zero and green roughness is varied around a matte finish
  (512 px).
- `wall-plaster-painted-normal.webp`: tangent-space normal derived from the
  matching periodic relief field (512 px).
- `wall-plaster-painted-height.png`: grayscale relief source retained for
  regeneration and inspection.

The material is used only on painted upper wall panels. The tiled splash zone,
signage, glass, and registered anomaly targets keep their existing materials.
