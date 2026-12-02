# Item icon and slot style

## Item icons

- Paint every item as a self-contained, square, transparent WebP at `img/ui/hud/items/<item-id>.webp`. The art source is 192 × 192 px. Keep the existing item ID list in `js/ui/item-art.js` as the mapping source.
- Use the approved skill icons as the rendering reference. Paint each item as a small 2D gouache game illustration with matte color, visible but restrained brushwork, and a warm dark contour whose thickness can vary with the shape. Use a few broad hand-painted color masses and diffuse upper-left light.
- Make the object's silhouette identify it at 24–32 px. Keep each icon to a few large color planes and only the small details needed to tell similar items apart.
- Keep useful contrast between lit edge, main material, and shadow side. Use material-specific brush marks instead of applying the same facets and reflections to every object. Avoid glossy 3D bevels, airbrushed gradients, mirror highlights, low-poly mosaic planes, uniform sticker outlines, invented ornaments, tiny lettering, floating effects, and details that collapse at inventory size.
- Center the object with transparent breathing room around it. Keep a consistent apparent scale across the set, adjusting for the object's shape rather than filling every icon to the same width.
- For a handheld object shown diagonally, align its long axis to 45° rising from lower left to upper right. The handle or grip starts at the lower end. Keep already aligned items and non-diagonal silhouettes unchanged.

## Inventory slots and rarity glass

- Slot backgrounds use the stained-glass atlas in `rarity-glass.png`, tinted by rarity in `css/style.css`. The separate `slot-leading.png` layer carries the thin border, corner highlights, and lead seams above the tint so the pattern stays visible.
- Keep the stained-glass facets subtle. Their seams should be visible at the backpack's 50 px slot size without competing with the item silhouette.
- Occupied slots use a lighter value than the panel body. Preserve enough contrast for dark outlines, labels, and item details.
- Keep rarity tints distinct and restrained. Common slots use neutral smoked glass, rare slots use deep blue, epic slots use muted violet, and legendary slots use warm gold.
- Empty slots use the same frame and glass structure with a darker smoked tint. They remain visually related to filled slots while staying quieter.
- The 1 px border is part of the slot treatment. Preserve the leadwork layer, rarity tint, and frame when changing slot backgrounds or hover states.

## Adding an item

1. Add the item ID to the explicit four-column list in `js/ui/item-art.js` if it is new.
2. Save its icon as `img/ui/hud/items/<item-id>.webp` with transparent background and the set's consistent framing.
3. Check it in the backpack at 50 px and in compact contexts such as crafting rows and 32 px list icons. Confirm that its silhouette and material remain clear over common and rarity-tinted glass.

## Prompt direction

Describe the desired result as a small, hand-painted 2D RPG item illustration in the approved skill-icon style. Ask for matte gouache color, a few broad imperfect brush shapes, subtle pigment texture, a warm contour with naturally varied weight, and diffuse upper-left light. Give each material its own simple visual treatment. Keep the silhouette readable at 32 px and use only a few identifying details.

Explicitly rule out glossy 3D rendering, airbrushed gradients, mirror highlights, low-poly mosaic facets, repeated beveled planes, uniform sticker outlines, excessive ornament, and detached decorative marks. These cues produce the polished, generic asset-pack appearance the set is designed to avoid.

For atlas generation, specify each cell's item and reading order, leave generous transparent padding, and request no cell borders, labels, background, or cast shadows. For diagonal handheld objects, specify a 45° axis rising from the lower-left grip to the upper-right head or tip.
