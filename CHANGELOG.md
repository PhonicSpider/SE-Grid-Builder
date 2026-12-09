# Changelog

Newest version first. One line per change, starting with Added, Adjusted or Fixed.

## ChangeLog V1.1.0
- Added backup conveyor lines: every other way items could travel is drawn thin and faded, so you can see where you have more than one line of access
- Added a "Show backup lines" box to turn them off

## ChangeLog V1.0.5
- Adjusted block rotation to match the game: hold Ctrl, then A/D turns, W/S tips and Q/E rolls the block
- Adjusted the tool row: Import moved to the right edge, and the turn, tip and roll buttons were removed
- Added a Clear button left of Import, in place of the one beside Export
- Fixed Clear not being undoable: Ctrl+Z now brings the ship back

## ChangeLog V1.0.4
- Fixed paint covering the whole block: it now goes only where the game's paint map says, so battered and other worn skins look like they do in game
- Fixed metal skins such as Golden being tinted by paint, and added reflections so they look metallic
- Fixed Sloped Corner Base armor blocks being drawn turned the wrong way
- Fixed rounded inverted corner armor blocks being drawn turned the wrong way

## ChangeLog V1.0.3
- Added conveyor lines for ammo, hydrogen, ice, oxygen, components and ore that follow each block's real conveyor ports
- Added a shaped marker on every block a line reaches, with sorter arrows showing which way items move
- Added a red warning ring on blocks that need something and have no supply connected
- Added an Inspect tool (key 4) that shows only the lines reaching the block you click
- Added a "Small conveyors carry everything" switch for mods; with it off, ammo and component lines are dashed past a small port
- Added an endless floor grid that follows the camera and fades out with distance
- Added armor skins to the 3D view, so skinned blocks (imported or placed) show the skin's textures
- Fixed block textures coming out too dark because the browser dimmed them by their alpha channel

## ChangeLog V1.0.2
- Adjusted the block list to follow the order of the game's own block menu, in every category
- Added groups to blocks, so a block and its shapes (slopes, corners) share one tile like in the game
- Added a tooltip beside the cursor listing the blocks in a group as you hover over it
- Added a toolbar at the bottom of the viewport showing the selectable blocks when a group is chosen
- Added a first-launch tutorial that highlights each part of the app, with a "?" button to show it again
- Adjusted the "Include armor shapes and variants" option to "Include blocks the game hides from its menu"
- Added the new logo to the application, the installer and the README

## ChangeLog V1.0.1
- Fixed placement of multi-cell blocks on the grid so they sit on the face of the block the cursor is aimed at
- Added an updater and update check at the start of the loading process
