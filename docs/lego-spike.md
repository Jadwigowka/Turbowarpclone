# LEGO SPIKE workspace

The LEGO SPIKE workspace is a Pybricks MicroPython programming environment inspired by the open-source Pybricks Code project.

## Editor and project files

- Multi-file project explorer with create, rename, delete, and switch-file actions.
- Python source editor with Tab indentation.
- Local project persistence in browser storage.
- Import and export individual \`.py\` files.
- Starter templates for motors, DriveBase, ultrasonic sensor, color sensor, and the PrimeHub IMU.
- Hub selection, motor port mapping, and independent left/right motor mounting directions.

## Hub connections

The workspace implements the Pybricks USB and Bluetooth Low Energy protocols.

- USB discovery for LEGO SPIKE Prime and SPIKE Essential Pybricks hubs.
- Bluetooth discovery using the Pybricks GATT service.
- Firmware and Pybricks profile version detection.
- Hub capability detection, including REPL support and program memory limits.
- Status notifications and REPL stdout output.
- Start the built-in REPL, send MicroPython input, and stop the running program.
- Launch the Hub's built-in Port View and IMU calibration tools when the firmware advertises support.
- USB device selection and Bluetooth selection use native Electron dialogs.

The hub must already have compatible Pybricks firmware installed. The workspace does not install or flash firmware.

## Uploading a compiled program

- Use **Wczytaj MPY** to select one or more `.mpy` files compiled for MPY ABI 6.
- Include `main.mpy` as the entry point. Additional files are packaged as importable modules using their filename without the `.mpy` extension.
- Choose a Hub program slot and select **Wyślij MPY i uruchom**.
- The workspace creates the Pybricks Multi-MPY6 container, checks the Hub's advertised capabilities and memory limit, invalidates the previous program metadata, transfers the payload in acknowledged chunks, finalizes the new program metadata, and starts the selected slot.
- Upload progress is shown in the workspace. A failed transfer leaves the program metadata invalidated rather than marking a partial upload as a complete program.

The workspace includes the official `@pybricks/mpy-cross-v6` WebAssembly compiler. Use **Kompiluj .py i wyślij** to compile the project files, package them as Multi-MPY6, and upload the program to the selected Hub slot. If the project has no `main.py`, the active file becomes `main.mpy`. Precompiled MPY ABI 6 import remains available.

## Running code

Connect over USB or Bluetooth, start the REPL, and use **Uruchom program** to send the active file as a Python \`exec(...)\` command. The terminal can also send individual MicroPython commands and displays output received from the Hub.

This runs source through the interactive REPL. It is not the same as compiling and installing a standalone \`.mpy\` user program.

## Current limitations

- No MPY cross-compiler is bundled, so standalone \`.mpy\` compilation and program-slot upload are not implemented.
- Multi-file imports are stored in the local project but are not yet transferred to the Hub as a complete package.
- There is no live sensor dashboard, motor control panel, or port monitor yet.
- Firmware installation, recovery mode, and firmware updates are not implemented.
- The official LEGO SPIKE Python runtime is separate from Pybricks and is not supported by this workspace.
- Hardware connection and execution have not yet been verified against a physical Hub in this development environment.

## Upstream attribution

The USB and Bluetooth transport implementation adapts protocol concepts and code from [Pybricks Code](https://github.com/pybricks/pybricks-code), Copyright (c) 2020–2026 The Pybricks Authors, under the MIT License. See \`licenses/PYBRICKS-CODE-MIT.txt\`.

For API details, see the [Pybricks documentation](https://docs.pybricks.com/en/stable/).
