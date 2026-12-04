Derived wall-course atlas provenance

Source: wall-panel-atlas-weathered.webp, the existing photorealistic aged ceramic tile scan.

Construction: crop the eight original tile faces from the 2 × 4 source atlas, resize each to 512 × 256 px, and create sixteen deterministic variants using horizontal flips on alternating cells plus small brightness and saturation offsets. Pack them into a 4 × 4 atlas without spacing. The wall generator places them as 600 × 300 mm tiles in a staggered running bond, choosing a stable atlas cell for each tile from a named seeded stream. This is an offline image transform, not a new generated photograph.
