# LEGO SPIKE workspace

The LEGO SPIKE workspace is a Pybricks MicroPython programming environment inspired by the open-source Pybricks Code project.

## Editor and project files

- Multi-file project explorer with create, rename, delete, and switch-file actions.
- Python source editor with Tab indentation.
- Local project persistence in browser storage.
- Import and export individual \`.py\` files.
- Starter templates for motors, DriveBase, ultrasonic sensor, color sensor, and the PrimeHub IMU.
- Hub selection, motor port mapping, and independent left/right motor mounting directions.

## Hub connections and Plug & Play

The workspace implements Pybricks USB and Bluetooth Low Energy connections.

- USB device selection through the system device picker.
- Bluetooth device selection through the system Bluetooth picker.
- Reconnect to previously authorized USB devices and previously paired Bluetooth devices without opening a picker when the platform exposes the relevant device APIs.
- Detect firmware, Pybricks version, Hub model where available, REPL support, Multi-MPY6 support, program memory limits, write limits, and available program slots.
- Receive Hub status events and REPL output.
- Disconnect handling resets the workspace connection state.

### One-click workflow

Use **Plug & Play** to let the workspace:
1. Search for a previously authorized USB Hub.
2. If none is available, search previously paired Bluetooth devices.
3. If neither can be reconnected automatically, open the USB device picker.
4. Read Hub capabilities and verify that standalone Multi-MPY6 upload is supported.
5. Compile the current Python project to MPY ABI 6.
6. Package all top-level project modules as Multi-MPY6.
7. Upload the package to the selected program slot and start it.

The first connection still requires user authorization through the operating system/browser picker. A Hub must already have compatible Pybricks firmware installed. The workspace does not install or flash firmware. Automatic reconnection depends on WebUSB/Web Bluetooth permissions previously granted by the user and API support in the runtime.

## Uploading and running programs

- **Kompiluj .py i wyślij** compiles the source project, packages it as Multi-MPY6, uploads it, and starts the selected slot.
- **Wczytaj MPY** remains available for importing precompiled MPY ABI 6 modules.
- `main.py` is the entry module. If it is absent, the active editor file becomes `main.mpy`.
- Upload checks Hub support, selected slot, maximum package size, and maximum write size.
- The previous program metadata is invalidated before transfer. The new program is marked complete only after all acknowledged chunks are written.
- The REPL workflow (**Uruchom przez REPL**) is separate from standalone compiled-program upload.

## Current limitations

- The compiler currently handles flat, top-level `.py` modules. Nested Python packages and dependency discovery are not implemented.
- The workspace generates Pybricks MicroPython, not the official LEGO SPIKE Python API.
- Firmware installation, firmware recovery, and firmware updates are not implemented.
- The Hub must support the Multi-MPY6 user-program protocol for one-click compiled upload.
- Hardware connection and program execution still require validation on physical SPIKE Prime and SPIKE Essential Hubs. A successful CI/unit test does not prove hardware compatibility.

## Upstream attribution

The USB and Bluetooth transport implementation adapts protocol concepts and code from [Pybricks Code](https://github.com/pybricks/pybricks-code), Copyright (c) 2020–2026 The Pybricks Authors, under the MIT License. See \`licenses/PYBRICKS-CODE-MIT.txt\`.

For API details, see the [Pybricks documentation](https://docs.pybricks.com/en/stable/).
