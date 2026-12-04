# Galvanized steel atlas provenance

- Source: Host image generation, generated December 1, 2026.
- Original output: `galvanized-steel-atlas-original.png` (1254 × 1254 RGB PNG).
- Seam-fixed source: `galvanized-steel-atlas.png` (1254 × 1254 RGB PNG), wrapped Gaussian blur sigma 3 px applied with ImageMagick to make both edges tile smoothly.
- Runtime derivative: `galvanized-steel-atlas.webp` (1254 × 1254, WebP quality 91).
- Intended use: base color for brushed/galvanized architectural steel. Existing packed material response texture continues to provide roughness and metallic variation.
- The image is a generated source, not a photograph or scanned reference.

## Prompt

Create a photorealistic seamless square base-color texture for galvanized sheet steel used in a public transit station: cool neutral silver-gray zinc coating, very fine subtle horizontal brushed grain with sparse tiny zinc spangle, mild unevenness from manufacturing and years of careful cleaning, a few extremely faint finger smudges. Uniform neutral diffuse studio light; no directional reflection, no cast shadow, no perspective, no panels, no seams, no screws, no text, no objects, no borders. Exact orthographic material scan, tileable on all four edges. Keep contrast low and physically plausible for HVAC ducting, rail brackets, and powder-coated service metal. 1024x1024 texture.

The WebP was derived from the seam-fixed PNG with ImageMagick's WebP encoder (`-define webp:method=6 -quality 91`); the generated original is retained separately.
