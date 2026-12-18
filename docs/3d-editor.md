# 3D Editor

The 3D editor is a separate workspace in TurboWarp Studio. It does not replace the Scratch 2D stage.

## Current foundation

- WebGL 2 perspective renderer.
- Orbit camera and scroll-wheel zoom.
- Ground grid and X/Z axis guides.
- Cube, sphere, and plane primitives.
- Scene object list with selection, rename, duplicate, and delete.
- Position, rotation (degrees), scale, and base-color properties.
- Scene state saved to the active local project through IndexedDB.
- Scene JSON import/export using the `.tw3d.json` extension.

## Controls

| Action | Control |
|---|---|
| Orbit the camera | Drag inside the viewport |
| Zoom | Mouse wheel |
| Select an object | Click it in the viewport or Scene list |
| Add geometry | Cube, Sphere, or Plane in the Scene panel |
| Edit transforms | Properties panel |
| Duplicate / delete | Scene panel buttons |
| Reset camera | Reset camera button |
| Save scene to a file | Export scene |
| Load a scene file | Import scene |

## Scene format

Scene files are JSON with a version field and an array of objects. Each object stores an ID, name, primitive type, position, rotation, scale, and hex base color.

The workspace validates imported object types and transform vectors. Scene files are limited to 10 MB.

## Planned work

1. OBJ model import, then glTF/GLB.
2. Picking objects directly in the viewport.
3. Move, rotate, and scale gizmos.
4. Hierarchy and parent-child transforms.
5. Textures, material parameters, and lighting controls.
6. Camera pan and orthographic view.
7. Animation timeline and keyframes.
8. Physics and runtime preview.

## Current limitations

This is an early editor foundation. It has no mesh editing, external model import, textures, shadows, animation, physics, or transform gizmos yet. WebGL 2 support is required. Browser and GPU validation are still pending.
