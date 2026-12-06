# Textures

How the viewer shows the game's own surface detail instead of plain grey. Code: `load_texture_png` in `src-tauri/src/se1.rs`, command `load_block_texture` in `lib.rs`, `src/textureLoader.ts`, `solidMaterial` in `src/blockMeshes.ts`, `src/blockPaint.ts`. Related: [[MWM Model Format]], [[Armor Shapes and Sub-parts]], [[Roadmap and Open Questions]].

## Pipeline
1. **Which texture.** Each mesh part of a model names its `ColorMetalTexture` (`color_texture`). Models carry texture coordinates (`TexCoords0`, see [[MWM Model Format]]), sent after the positions in the model packet.
2. **Decoding.** Textures are `.dds` files, almost all BC7 (1,515 of 1,637 colour textures), the rest DXT5. The `image_dds` crate decodes them (it already decodes block icons). Files are 2048 or 4096 pixels wide, so Rust decodes a smaller **mipmap** (stored smaller copy) no wider than 512 and sends a PNG. That is much less work and memory, and a block on screen is small.
3. **Drawing.** The browser turns the PNG into a three.js texture, loaded once and shared. A model has one material slot per distinct texture (plus one for glass). Until a texture arrives, the block shows its plain paint color.
4. **Paint and metal** (`src/blockPaint.ts`). The rules were read from the game's shader source, `Content\Shaders\Geometry\Materials\PixelUtilsMaterials.hlsli`:
   - `_cm` alpha = how **metal** the spot is.
   - `_add` (`AddMapsTexture`, or a skin's `Extensions` texture) alpha = where **paint** goes. Red is shadowing and green is glow (not drawn).
   - Paint strength = mask, faded out as metal goes from 0.4 to 0.7.
   - Painting keeps only the picture's brightness, adds the paint's value change (`value - 0.45`), then applies hue and saturation. The saturation step is our reading: the game works it out outside the shader.
   - A material with no `_add` map is not painted.
5. **Reflections** (`src/environment.ts`). A dim made-up sky that metal mirrors.
6. **Skins** swap the picture and the paint map by material name (`src/skins.ts`).

## Known limits
- **No normal maps or glossiness** (`_ng`). Roughness is fixed, so gold looks browner and less mirror-like than in game.
- **No shadowing or glow** from the `_add` map.
- **Decals** are still left out (they need special blending).
- **Not yet seen in the desktop window** since the paint change (2026-12-04). Checked in a browser test page fed with Rust-exported models and textures of a 5,377-block blueprint.

## Tests
`decodes_a_block_texture_at_the_requested_size` (size picking, and refusing a path outside the game folder), `textured_models_have_texture_coordinates`, the packet layout test, and the TypeScript slot tests in `modelLoader.test.ts`.
