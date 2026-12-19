# 3D Editor

The 3D editor is a separate workspace in TurboWarp Studio. It does not replace the Scratch 2D stage.

## Current foundation

- WebGL 2 renderer with switchable perspective and orthographic projection.
- Orbit camera, scroll-wheel zoom, pan (Shift + drag or middle/right mouse drag), focus selected object, frame all visible objects, and fixed Front / Back / Left / Right / Top / Bottom / 3D camera presets.
- Ground grid and X/Z axis guides, each independently toggleable in the viewport toolbar.
- Cube, sphere, and plane primitives.
- Import Wavefront OBJ models (triangulated polygon faces; generated flat normals) and basic GLB 2.0 models with embedded binary geometry (triangle primitives, float32 positions/normals, uint8/uint16/uint32 indices). Both formats have 10 MB file / 20,000 triangle limits.
- Recursive scene hierarchy with nested groups, multi-selection, scene search, selected-object and group-bounds outlines, rename, duplicate, delete, visibility toggles, and transform locks. Visibility and lock state can be changed for multiple selected rows at once; multiple objects can be aligned or evenly distributed along world X, Y, or Z. Groups can be collapsed, nested, and reparented. Child world transforms compose through every parent group: position, rotation, and scale all inherit. Reparenting preserves world transforms where the resulting transform can be represented as position/rotation/scale. Group visibility and locks apply through the full ancestor chain. Hidden objects are not rendered or selectable in the viewport; locked objects remain selectable but cannot be transformed.
- Position, rotation (degrees), scale, and base-color properties.
- Colored X/Y/Z gizmos with directional arrowheads for axis movement and scaling, XY / XZ / YZ plane handles for two-axis movement, a center handle for uniform scaling, plus selectable rotation rings in Rotate mode. Rotation drag tracks pointer angle around the gizmo center. Global and Local axis spaces are supported.
- Hold Shift while dragging a gizmo to snap movement, rotation, and scale. The three snap increments are configurable in the viewport toolbar; set any increment to 0 to disable snapping for that transform.
- Move / Rotate / Scale modes, with G / R / S keyboard shortcuts while the viewport is focused.
- Scene state saved to the active local project through IndexedDB.
- Undo / Redo history for scene edits, with Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl/Cmd+Y); continuous gizmo drags are grouped into one history step.
- Scene JSON import/export using the `.tw3d.json` extension.

## Controls

| Action | Control |
|---|---|
| Orbit the camera | Drag inside the viewport |
| Zoom | Mouse wheel |
| Pan camera | Shift + drag, middle mouse drag, or right mouse drag |
| Snap transforms | Hold Shift while dragging a gizmo; configure Move / Rotate / Scale increments in the toolbar (0 disables an increment) |
| Select an object | Click it in the viewport or Scene list; Ctrl/Cmd-click multiple rows, Ctrl/Cmd+A to select all, or Ctrl/Cmd+Shift+A to clear selection |
| Add geometry | Cube, Sphere, or Plane in the Scene panel |
| Edit transforms | Properties panel or colored viewport gizmo; move-plane squares constrain movement to XY, XZ, or YZ; center cube in Scale mode scales uniformly |
| Reset transform | Reset transform button in Properties; resets position, rotation, and scale |
| Transform mode | Move (G), Rotate (R), Scale (S) toolbar buttons or keyboard shortcuts while the viewport is focused |
| Axis space | Global / Local toggle; Local follows the selected object's rotation |
| Viewport guides | Toggle Grid and Axes independently in the toolbar |
| Reset transform mode | Escape |
| Undo / redo | Toolbar buttons, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, or Ctrl/Cmd+Y |
| Duplicate / rename / delete | Scene panel buttons; Shift+D duplicates, Delete / Backspace deletes |
| Group selected objects | Ctrl/Cmd+G, or Group selected in the Scene panel |
| Search the scene | Type part of an object or group name in the Scene search field; matching nested items reveal their ancestor path |
| Organize objects | Select one or more objects and choose Group selected; use Parent group in Properties or drag a row onto a group to reparent it |
| Transform a group | Select a group and use Move / Rotate / Scale; all descendants inherit its transform |
| Collapse a group | Arrow beside the group in the Scene panel, or Collapse all / Expand all for the full hierarchy |
| Group visibility / lock | Eye and lock controls beside each group; these states apply to all children |
| Visibility | Eye control beside each object |
| Transform lock | Lock control beside each object or Lock selected action; locked objects remain selectable but cannot be transformed |
| Multi-selection visibility | Hide selected / Show selected actions in the Scene panel |
| Align selected objects | Select at least two rows and use Align X / Y / Z; object origins are aligned in world space |
| Distribute selected objects | Select at least three rows and use Distribute X / Y / Z to space their origins evenly |
| Fixed camera view | Front / Back / Left / Right / Top / Bottom / 3D buttons |
| Projection | Perspective or Orthographic toggle; orthographic keeps parallel edges parallel for precise alignment |
| Focus selected object | Select an object and use Focus (F), or press F with the viewport focused |
| Frame all visible objects | Frame all (Home), or press Home with the viewport focused |
| Reset camera | Reset camera button |
| Save scene to a file | Export scene |
| Load a scene file | Import scene |
| Import a model | Choose an `.obj` or supported `.glb` file with Import scene |

## Scene format

Scene files are JSON with a version field and an array of objects. Each scene entry stores an ID, name, type, optional parent group ID, position, rotation, scale, visibility, lock state, and hex base color. Nested groups compose position, rotation, and scale through the parent chain. Imported OBJ and GLB objects store triangulated vertex positions and normals. GLB import currently supports embedded binary geometry and triangle primitives; external buffers, sparse accessors, morph targets, non-triangle primitives, and material/texture data are not imported.

The workspace validates imported object types and transform vectors. Scene files are limited to 10 MB.

## Planned work

1. Add arrowheads and improved transform feedback.
2. Broader glTF/GLB support and OBJ material support.
3. Textures, material parameters, and lighting controls.
4. Additional camera controls and view navigation.
5. Animation timeline and keyframes.
6. Physics and runtime preview.

## Current limitations

This is an early editor foundation. Move and scale use axis lines with arrowhead handles; Rotate mode displays and picks axis-aligned rings with pointer-angle drag tracking. Local axis space follows object rotation. Perspective and orthographic projections are available; orthographic picking uses parallel rays. Arrowheads and plane-handle drag behavior still need runtime validation. Shift snapping is available for axis transforms. There is no mesh editing, additional external model format support beyond OBJ, OBJ material support, textures, shadows, animation, or physics yet. WebGL 2 support is required. Browser and GPU validation are still pending.
