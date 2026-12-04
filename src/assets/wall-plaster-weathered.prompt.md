# Weathered plaster atlas provenance

- Source: Host image generation, generated December 1, 2026.
- Original output: `wall-plaster-weathered-source.png` (1536 × 1024 RGB PNG).
- Runtime derivative: `wall-plaster-weathered.webp` (1536 × 1024, WebP quality 90).
- Intended use: base color for the painted upper-wall fields in the corridor; the separate plaster normal and roughness maps provide material response.
- The image is a generated source, not a photograph or scanned reference.

## Prompt

Photoreal seamless tileable albedo scan for a public transit station corridor wall, matte painted cement plaster in warm off-white/light gray. The material has readable but restrained real-world age: broad cloudy roller-paint variation, a few subtle repaired patches with slightly different sheen/color, scattered fine rub marks and soft gray hand smudges at waist height, faint dusting near the bottom. Clean maintained building, not abandoned, no graffiti, no rust, no dramatic water stains, no panel seams, no mortar, no objects. Flat orthographic surface scan with neutral even illumination, absolutely no cast shadows, no directional gradient, no perspective, no vignette. Varied enough to remain visible when mapped across a 2.4 metre wall bay, but no isolated high-contrast feature. Edges tile seamlessly.

The WebP was derived from the generated PNG with ImageMagick's WebP encoder (`-define webp:method=6 -quality 90`); the PNG is retained as the generated source.
