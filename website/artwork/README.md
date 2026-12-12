# Postrove artwork

[postrove.blend](postrove.blend) contains the modeled folder, clip, stitched tab, paper dividers and packed print textures. The site renders six layers from one orthographic camera. In Blender 5.2, render each named collection separately with the shared camera and lights, retaining the transparent frame. Resize each result to 1336 × 1215 and save it as WebP under `website/media/` using the collection name. Keep the register fixed so the papers can rise independently. The full scene produces the static cover.

Run `node scripts/homepage/posters.mjs` on macOS with the project dependencies and Playwright Chromium installed. It renders both sets at 1080 × 1440, checks the art against the copy and footer, and builds the ZIP downloads from the exported PNGs. Inspect the complete set in `/cards.html` and `/cards.html?lang=en` after updating the shared illustration or text.
