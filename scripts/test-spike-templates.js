const assert = require('assert');
const {createTemplate, ports, templates} = require('../src-renderer-webpack/editor/gui/spike-templates');

const settings = {
    hubType: 'PrimeHub',
    leftPort: 'A',
    rightPort: 'B',
    sensorPort: 'C'
};

assert.deepStrictEqual(ports, ['A', 'B', 'C', 'D', 'E', 'F']);
assert.strictEqual(templates.length, 5);

for (const template of templates) {
    const code = createTemplate(template.id, settings);
    assert.ok(code.includes('from pybricks.hubs import PrimeHub'));
    assert.ok(code.includes('hub = PrimeHub()'));
    assert.ok(code.length > 50);
}

const motors = createTemplate('motors', settings);
assert.ok(motors.includes('Motor(Port.A, Direction.COUNTERCLOCKWISE)'));
assert.ok(motors.includes('Motor(Port.B, Direction.CLOCKWISE)'));
assert.ok(motors.includes('left_motor.run(500)'));
assert.ok(motors.includes('right_motor.run(500)'));

const driveBase = createTemplate('drivebase', {
    ...settings,
    hubType: 'EssentialHub',
    leftPort: 'D',
    rightPort: 'F'
});
assert.ok(driveBase.includes('from pybricks.hubs import EssentialHub'));
assert.ok(driveBase.includes('Motor(Port.D'));
assert.ok(driveBase.includes('Motor(Port.F'));
assert.ok(driveBase.includes('DriveBase('));

const ultrasonic = createTemplate('ultrasonic', {...settings, sensorPort: 'E'});
assert.ok(ultrasonic.includes('UltrasonicSensor(Port.E)'));
assert.ok(ultrasonic.includes('distance_sensor.distance()'));

const color = createTemplate('color', {...settings, sensorPort: 'F'});
assert.ok(color.includes('ColorSensor(Port.F)'));
assert.ok(color.includes('color_sensor.reflection()'));

const gyro = createTemplate('gyro', settings);
assert.ok(gyro.includes('hub.imu.reset_heading(0)'));
assert.ok(gyro.includes('hub.imu.heading()'));

assert.throws(
    () => createTemplate('unknown', settings),
    error => error.message.includes('Unknown Pybricks template')
);

process.stdout.write('Pybricks template tests passed.\n');
