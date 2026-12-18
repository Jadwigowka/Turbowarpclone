const ports = ['A', 'B', 'C', 'D', 'E', 'F'];

const templates = [
    {id: 'motors', name: 'Silniki', description: 'Sterowanie dwoma silnikami'},
    {id: 'drivebase', name: 'Drive Base', description: 'Jazda i skręcanie robota'},
    {id: 'ultrasonic', name: 'Czujnik odległości', description: 'Reakcja na przeszkody'},
    {id: 'color', name: 'Czujnik koloru', description: 'Odczyt koloru i odbicia światła'},
    {id: 'gyro', name: 'Żyroskop', description: 'Odczyt kąta obrotu Huba'}
];

const createTemplate = (id, settings) => {
    const {hubType, leftPort, rightPort, sensorPort, leftDirection, rightDirection} = settings;
    if (!['PrimeHub', 'EssentialHub'].includes(hubType)) throw new Error('Unsupported Pybricks hub type.');
    if (!ports.includes(leftPort) || !ports.includes(rightPort) || !ports.includes(sensorPort)) {
        throw new Error('Ports must be selected from A to F.');
    }
    if (!['CLOCKWISE', 'COUNTERCLOCKWISE'].includes(leftDirection) ||
        !['CLOCKWISE', 'COUNTERCLOCKWISE'].includes(rightDirection)) {
        throw new Error('Invalid motor direction.');
    }
    const hubImport = 'from pybricks.hubs import ' + hubType;
    const hubInit = 'hub = ' + hubType + '()';

    if (id === 'motors') {
        return [
            hubImport,
            'from pybricks.pupdevices import Motor',
            'from pybricks.parameters import Port, Direction',
            'from pybricks.tools import wait',
            '',
            hubInit,
            'left_motor = Motor(Port.' + leftPort + ', Direction.' + leftDirection + ')',
            'right_motor = Motor(Port.' + rightPort + ', Direction.' + rightDirection + ')',
            '',
            'left_motor.run(500)',
            'right_motor.run(500)',
            'wait(1000)',
            'left_motor.stop()',
            'right_motor.stop()'
        ].join('\n');
    }

    if (id === 'drivebase') {
        return [
            hubImport,
            'from pybricks.pupdevices import Motor',
            'from pybricks.robotics import DriveBase',
            'from pybricks.parameters import Port, Direction',
            '',
            hubInit,
            'left_motor = Motor(Port.' + leftPort + ', Direction.' + leftDirection + ')',
            'right_motor = Motor(Port.' + rightPort + ', Direction.' + rightDirection + ')',
            'robot = DriveBase(left_motor, right_motor, wheel_diameter=56, axle_track=112)',
            '',
            'robot.straight(300)',
            'robot.turn(90)',
            'robot.stop()'
        ].join('\n');
    }

    if (id === 'ultrasonic') {
        return [
            hubImport,
            'from pybricks.pupdevices import UltrasonicSensor',
            'from pybricks.parameters import Port',
            'from pybricks.tools import wait',
            '',
            hubInit,
            'distance_sensor = UltrasonicSensor(Port.' + sensorPort + ')',
            '',
            'while True:',
            '    distance = distance_sensor.distance()',
            '    if distance < 150:',
            '        print("STOP")',
            '    else:',
            '        print(distance)',
            '    wait(50)'
        ].join('\n');
    }

    if (id === 'color') {
        return [
            hubImport,
            'from pybricks.pupdevices import ColorSensor',
            'from pybricks.parameters import Port',
            'from pybricks.tools import wait',
            '',
            hubInit,
            'color_sensor = ColorSensor(Port.' + sensorPort + ')',
            '',
            'while True:',
            '    detected_color = color_sensor.color()',
            '    reflection = color_sensor.reflection()',
            '    print(detected_color, reflection)',
            '    wait(100)'
        ].join('\n');
    }

    if (id === 'gyro') {
        if (hubType !== 'PrimeHub') throw new Error('The gyro template requires a SPIKE Prime hub.');
        return [
            hubImport,
            'from pybricks.tools import wait',
            '',
            hubInit,
            'hub.imu.reset_heading(0)',
            '',
            'while True:',
            '    heading = hub.imu.heading()',
            '    print(heading)',
            '    wait(50)'
        ].join('\n');
    }

    throw new Error('Unknown Pybricks template: ' + id);
};

module.exports = {
    createTemplate,
    ports,
    templates
};
