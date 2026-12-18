# TurboWarp Desktop

TurboWarp as a desktop app.

If you're looking for downloads, head to: https://desktop.turbowarp.org/

Licensed under the GPLv3.0. See LICENSE for more information.

Parts of this repository are based on [LLK/scratch-desktop](https://github.com/LLK/scratch-desktop).

## Website

The website source code is in the `docs` folder.

## Quick start

If you are working from a source checkout, install the prerequisites once:

- Node.js 24 or newer
- Git (for the upstream GitHub dependencies)

Then run:

```bash
npm start
```

The launcher prepares the development environment automatically when needed:
- installs locked npm dependencies if they are missing or the lockfile has changed;
- downloads and prepares the library, packager, extension, and documentation assets if needed;
- compiles the renderer when its source is newer than the compiled output;
- starts the Electron application.

To prepare everything without opening the app, run `npm run setup`.

For an already packaged Windows, macOS, or Linux release, no Node.js or npm setup is needed: install and launch the application normally.

## Local asset library

The Assets workspace can import images, audio, video, text, and other files. Files are stored in the application's local IndexedDB database, can be searched and previewed where the browser supports the format, and can be downloaded again. The current per-file import limit is 25 MB. This library is local to the current application profile and is not synchronized between devices.

## Project files

The workbench now has a shared local project record. Use the top bar to create a project, rename it, import a `.twstudio.json` project, or export the active project. Script Editor and LEGO SPIKE source/settings are saved into the active project in IndexedDB and restored when switching projects. Existing local Script and SPIKE drafts are retained during the first migration into the project store.

**Current scope:** Scratch 2D's native project data and the Assets library are not yet embedded in the exported project file. The Assets library remains a separate local collection. Project files are local to the current application profile unless exported manually. Do not treat this as cloud sync or collaboration.

## 3D editor

The first 3D editor foundation is now in development. It uses a native WebGL 2 renderer and currently provides:
- Perspective viewport, orbit camera, zoom, Front / Right / Top / 3D camera presets, ground grid, and XYZ axes.
- Cube, sphere, and plane primitives.
- Wavefront OBJ import with polygon triangulation and generated flat normals (10 MB file and 20,000 triangle limits).
- Scene object list, viewport picking, rename, duplicate, and delete.
- Position, rotation, and scale controls, including colored X/Y/Z gizmos, rotation rings, Global / Local axis spaces, and Move / Rotate / Scale modes.
- Local project persistence and `.tw3d.json` scene import/export.

This is an early editor, not a complete 3D suite. glTF/GLB import, OBJ material support, mesh editing, hierarchy, textures, advanced materials, shadows, animation, and physics are still planned. Browser and GPU validation are pending. The Scratch stage remains 2D; the 3D editor is a separate workspace.

## Development

We use submodules, so clone using:

```bash
git clone --recursive https://github.com/TurboWarp/desktop turbowarp-desktop
```

or run this after cloning:

```bash
git submodule init
git submodule update
```

The recommended `npm start` launcher performs dependency installation, asset preparation, and renderer compilation when required. If you prefer to manage each step manually, use `npm ci`, `npm run fetch`, and `npm run webpack:compile` as described below.

Due to the security requirements mandated by custom extensions existing, our desktop app is significantly more complicated than Scratch's.

 - **src-main** is what runs in Electron's main process. There is no build step; this code is included as-is. `src-main/entrypoint.js` is the entry point to the entire app.
 - **src-renderer-webpack** runs in an Electron renderer process to make the editor work. This is built by webpack as **dist-renderer-webpack**.
 - **src-renderer** also runs in an Electron renderer process, but without webpack. This is used for things like the privacy policy window.
 - **src-preload** runs as preload scripts in an Electron renderer process. They export glue functions to allow renderer and main to talk to each other in a somewhat controlled manner.
 - **dist-library-files**, **dist-extensions**, and **dist-docs** contain additional static resources managed by `npm run fetch`

To build the webpack portions in src-renderer-webpack for development builds, run this:

```bash
npm run webpack:compile
```

You can also run this instead for source file changes to immediately trigger rebuilds:

```bash
npm run webpack:watch
```

Once you have everything compiled and fetched, you are ready to package it up for Electron. For development, start a development Electron instance with:

```bash
npm run electron:start
```

In Linux, The app icon won't work in the development version, but it will work in the packaged version.

We've found that development can work pretty well if you open two terminals side-by-side and run `npm run webpack:watch` in one and `npm run electron:start` in the other. You can refresh the windows with ctrl+R or cmd+R for renderer file changes to apply, and manually restart the app for main file changes to apply.

## Linux sandbox helper error

On some Linux distributions, Electron will crash with the message `The SUID sandbox helper binary was found, but is not configured correctly. Rather than run without sandboxing I'm aborting now. You need to make sure that /home/.../turbowarp-desktop/node_modules/electron/dist/chrome-sandbox is owned by root and has mode 4755.`. Notably we have seen this happen on Debian 10 and earlier and Ubuntu 24.04 and later.

For development, you can run these commands to enable unprivileged user namespaces until you reboot:

```bash
# Enable unprivileged user namespaces.
sudo sysctl -w kernel.unprivileged_userns_clone=1

# Stop AppArmor from preventing unprivileged user namespace creation by default.
# If your distribution does not use AppArmor then you can ignore the error.
sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
```

There are ways to make this permanent, but we don't think you should be making permanent kernel configuration changes just to develop this app. This error won't happen in the final .deb package, Flathub, or Snap Store releases.

## Final production-ready builds

The development version of the app will be larger and slower than the final release builds.

Build an optimized version of the webpack portions with:

```bash
npm run webpack:prod
```

Then to package up the final Electron binaries, use either our build script `release-automation/build.mjs` (see [release-automation/README.md](release-automation/README.md)) or the [electron-builder CLI](https://www.electron.build/cli). Either way the final builds are saved in the `dist` folder. Here are some examples using the electron-builder CLI directly:

```bash
# You can also do manual builds with electron-builder's CLI, for example:
# Windows installer
npx electron-builder --windows nsis --x64
# macOS DMG
npx electron-builder --mac dmg --universal
# Linux Debian
npx electron-builder --linux deb
```

You can typically only package for a certain operating system while on that operating system.

## Code signing policy

TurboWarp Desktop uses a free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

 * Approvers:
   * [GarboMuffin](https://github.com/GarboMuffin)
 * Privacy policy: https://desktop.turbowarp.org/privacy.html

## Advanced customizations

TurboWarp Desktop lets you configure custom JS and CSS without rebuilding the app.

Find TurboWarp Desktop's data path by using the list below or by clicking "?" in the top right corner, then "Desktop Settings", then "Open User Data", then opening the highlighted folder, or refer to this list:

 - Windows (except Microsoft Store): `%APPDATA%/turbowarp-desktop`
 - Microsoft Store: Open `%LOCALAPPDATA%/Packages`, find the folder with the word `TurboWarpDesktop` in it, then open `LocalCache/Roaming/turbowarp-desktop`
 - macOS (except Mac App Store): `~/Library/Application Support/turbowarp-desktop`
 - Mac App Store: `~/Library/Containers/org.turbowarp.desktop/Data/Library/Application Support/turbowarp-desktop` (note that the `org.turbowarp.desktop` part may appear as `TurboWarp` in Finder)
 - Linux (except Flatpak and Snap): `~/.config/turbowarp-desktop`
 - Linux (Flatpak): `~/.var/app/org.turbowarp.TurboWarp/config/turbowarp-desktop`
 - Linux (Snap): `~/snap/turbowarp-desktop/current/.config/turbowarp-desktop`

Create the file `userscript.js` in this folder to configure custom JS. Create the file `userstyle.css` in this folder to configure custom CSS. Completely restart TurboWarp Desktop (including all windows) to apply.

## Uninstall

See https://desktop.turbowarp.org/uninstall
