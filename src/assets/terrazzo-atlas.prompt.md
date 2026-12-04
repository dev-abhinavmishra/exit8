# Terrazzo atlas provenance

- Source: Host image generation, generated November 30, 2026.
- Original output: `terrazzo-atlas.png` (1254 × 1254 RGB PNG).
- Runtime derivative: `terrazzo-atlas.webp` (1254 × 1254, WebP quality 91).
- Intended use: seamless tiled floor base color; the authored normal map supplies aggregate relief and brass inlay edges.
- The image is a generated source, not a photograph or scanned reference.

## Prompt

Create a seamless tileable base-color atlas for a high-end Japanese subway concourse terrazzo floor. Top-down perfectly orthographic square 1024x1024 image of one warm light-gray terrazzo floor slab, medium fine white and charcoal marble chips embedded irregularly throughout, subtle cream mineral variation, honed polished stone surface. Add a single narrow dull-brass expansion inlay exactly along the top edge and left edge only; leave the bottom and right edges as plain terrazzo so the inlays meet continuously when the image tiles. Brass lines should be straight and narrow, about 0.8 percent of image width, muted aged bronze, no glow. Uniform neutral diffuse lighting, no directional highlights, no cast shadow, no perspective, no bevel, no vignette, no wear stains, no dirt, no text, no objects. All four image edges must wrap seamlessly with matching terrazzo color and aggregate. Photographic scanned material look, not a 3D render or illustration.

The WebP was derived from the PNG with ImageMagick's WebP encoder (`-define webp:method=6 -quality 91`); the PNG is retained as the generated source.
