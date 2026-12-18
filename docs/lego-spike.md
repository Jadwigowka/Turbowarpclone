# LEGO SPIKE workspace

The LEGO SPIKE workspace currently provides an offline Pybricks MicroPython editor. It is separate from the Scratch Text interpreter and does not execute Python code inside TurboWarp.

## Supported setup

- Hub selection: SPIKE Prime (`PrimeHub`) or SPIKE Essential (`EssentialHub`).
- Motor ports: A–F.
- Separate mounting direction for the left and right motors.
- Sensor port selection.
- Starter templates for motors, DriveBase, ultrasonic sensor, color sensor, and hub IMU (PrimeHub only).
- Local draft persistence in browser storage.
- Copy to clipboard and export to a `.py` file.

Choose the hub and port configuration, select a template, and press **Generuj kod**. The generated source can be edited directly. Export the program and transfer it to the Hub using the Pybricks tools.

## Example

```python
from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor
from pybricks.parameters import Port, Direction
from pybricks.tools import wait

hub = PrimeHub()
left_motor = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right_motor = Motor(Port.B, Direction.CLOCKWISE)

left_motor.run(500)
right_motor.run(500)
wait(1000)
left_motor.stop()
right_motor.stop()
```

## Current limitations

- The workspace does not connect to a Hub.
- USB/Bluetooth discovery, program transfer, execution, and live sensor telemetry are not implemented.
- There is no Pybricks runtime embedded in the desktop app.
- The current workspace generates Pybricks code only. The official LEGO SPIKE Python API is a separate runtime and is not interchangeable with Pybricks.
- Generated examples are starting points; wheel diameter, axle track, motor direction, and sensor configuration must match the physical robot.

For API details, use the [Pybricks documentation](https://docs.pybricks.com/en/stable/).
