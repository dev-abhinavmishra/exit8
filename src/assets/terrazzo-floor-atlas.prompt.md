Derived floor atlas provenance

Source: terrazzo-atlas.webp, the existing photorealistic terrazzo material scan.

Construction: resize the source scan to 512 × 512 px for each module; generate sixteen variants by rotating in 90-degree increments, horizontally flipping alternating variants, and applying small deterministic brightness and saturation offsets; pack the variants into a 4 × 4 atlas without gaps. The runtime lays a deterministic 4 × 55 floor grid and selects one atlas cell per stone module. This is an offline image transform, not a new generated photograph. Physical metal-divider response and bump grooves are aligned to the 4 × 4 atlas cells.
