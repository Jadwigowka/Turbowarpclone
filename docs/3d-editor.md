# 3D Editor

The 3D editor is a separate workspace in TurboWarp Studio. It does not replace the Scratch 2D stage.

## Current foundation

- WebGL 2 renderer with switchable perspective and orthographic projection.
- Orbit camera, scroll-wheel zoom, pan (Shift + drag or middle/right mouse drag), focus selected object, frame all visible objects, and fixed Front / Right / Top / 3D camera presets.
- Ground grid and X/Z axis guides.
- Cube, sphere, and plane primitives.
- Import Wavefront OBJ models (triangulated polygon faces; generated flat normals) and basic GLB 2.0 models with embedded binary geometry (triangle primitives, float32 positions/normals, uint8/uint16/uint32 indices). Both formats have 10 MB file / 20,000 triangle limits.
- Recursive scene hierarchy with nested groups, multi-selection, rename, duplicate, delete, visibility toggles, and transform locks. Groups can be collapsed, nested, and reparented. Child world transforms compose through every parent group: position, rotation, and scale all inherit. Reparenting preserves world transforms where the resulting transform can be represented as position/rotation/scale. Group visibility and locks apply through the full ancestor chain. Hidden objects are not rendered or selectable in the viewport; locked objects remain selectable but cannot be transformed.
- Position, rotation (degrees), scale, and base-color properties.
- Colored X/Y/Z gizmos with visible endpoint handles for moving and scaling, plus selectable rotation rings in Rotate mode. Rotation drag tracks pointer angle around the gizmo center. Global and Local axis spaces are supported.
- Hold Shift while dragging a gizmo to snap movement to 0.25 units, rotation to 15 degrees, or scale to 0.1 increments.
- Move / Rotate / Scale modes, with G / R / S keyboard shortcuts while the viewport is focused.
- Scene state saved to the active local project through IndexedDB.
- Scene JSON import/export using the `.tw3d.json` extension.

## Controls

| Action | Control |
|---|---|
| Orbit the camera | Drag inside the viewport |
| Zoom | Mouse wheel |
| Pan camera | Shift + drag, middle mouse drag, or right mouse drag |
| Snap transforms | Hold Shift while dragging a gizmo |
| Select an object | Click it in the viewport or Scene list; Ctrl/Cmd-click multiple rows to select several objects |
| Add geometry | Cube, Sphere, or Plane in the Scene panel |
| Edit transforms | Properties panel or colored viewport gizmo |
| Transform mode | Move (G), Rotate (R), Scale (S) toolbar buttons or keyboard shortcuts while the viewport is focused |
| Axis space | Global / Local toggle; Local follows the selected object's rotation |
| Reset transform mode | Escape |
| Duplicate / rename / delete | Scene panel buttons |
| Organize objects | Select one or more objects and choose Group selected; use the Group selector in Properties to move it between groups |
| Transform a group | Select a group and use Move / Rotate / Scale; all descendants inherit its transform |
| Collapse a group | Arrow beside the group in the Scene panel |
| Group visibility / lock | Eye and lock controls beside each group; these states apply to all children |
| Visibility | Eye control beside each object |
| Transform lock | Lock control beside each object; locked objects remain selectable but cannot be transformed |
| Fixed camera view | Front / Right / Top / 3D buttons |
| Projection | Perspective or Orthographic toggle; orthographic keeps parallel edges parallel for precise alignment |
| Focus selected object | Select an object and use Focus (F), or press F with the viewport focused |
| Frame all visible objects | Frame all (Home), or press Home with the viewport focused |
| Reset camera | Reset camera button |
| Save scene to a file | Export scene |
| Load a scene file | Import scene |
| Import a model | Choose an `.obj` or supported `.glb` file with Import scene |

## Scene format

Scene files are JSON with a version field and an array of objects. Each scene entry stores an ID, name, type, optional parent group ID, position, rotation, scale, visibility, lock state, and hex base color. Groups inherit position to their children. Rotation and scale inheritance are not implemented. Imported OBJ and GLB objects store triangulated vertex positions and normals. GLB import currently supports embedded binary geometry and triangle primitives; external buffers, sparse accessors, morph targets, non-triangle primitives, and material/texture data are not imported.

The workspace validates imported object types and transform vectors. Scene files are limited to 10 MB.

## Planned work

1. Add arrowheads, true 3D drag-plane handling, and improved transform feedback.
2. Broader glTF/GLB support and OBJ material support.
3. Full parent-child rotation/scale inheritance and nested groups.
4. Textures, material parameters, and lighting controls.
5. Additional camera controls and view navigation.
6. Animation timeline and keyframes.
7. Physics and runtime preview.

## Current limitations

This is an early editor foundation. Move and scale use axis lines with small endpoint handles; Rotate mode displays and picks axis-aligned rings with pointer-angle drag tracking. Local axis space follows object rotation. Perspective and orthographic projections are available; orthographic picking uses parallel rays. Arrowheads and precision drag-plane handles are not implemented. Shift snapping is available for axis transforms. There is no mesh editing, additional external model format support beyond OBJ, OBJ material support, textures, shadows, animation, or physics yet. WebGL 2 support is required. Browser and GPU validation are still pending.
