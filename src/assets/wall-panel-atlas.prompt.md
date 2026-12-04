# Wall panel atlas provenance

- Source: Host image generation, generated November 30, 2026.
- Original output: `wall-panel-atlas.png` (1254 × 1254 RGB PNG).
- Runtime derivative: `wall-panel-atlas.webp` (1254 × 1254, WebP quality 91).
- Intended use: tiled wall base-color texture; a separate authored normal map supplies grout relief.
- The image is a generated source, not a photograph or scanned reference.

## Prompt

Create a seamless, tileable 2D base-color texture atlas for a photoreal Japanese underground station corridor wall. Orthographic straight-on surface view, square 1024x1024. The image shows eight small rectangular warm off-white glazed ceramic wall tiles in a precise 2-column by 4-row grid. Thin, fine, light warm-gray grout joints, consistent tile proportions, slight real-world variation in ivory glaze between tiles, very fine ceramic orange-peel surface, restrained tiny wear and faint cleaning streaks, subtly darker grout. Neutral diffuse studio illumination only, no cast shadows, no specular highlights, no baked lighting, no perspective, no depth, no vignetting, no text, no signage, no objects. The image edges must wrap perfectly on all four sides without a seam. Real materials-reference photo, not a render or illustration.

The WebP was derived from the PNG with ImageMagick's WebP encoder (`-define webp:method=6 -quality 91`); the PNG is retained as the generated source.
