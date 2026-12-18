const assert = require('assert');
const {
    PybricksUsbTransport,
    PybricksBleTransport,
    parseCapabilities,
    parseUsbMessage,
    parsePybricksEvent,
    uuid16
} = require('../src-renderer-webpack/editor/gui/pybricks-usb');

const makeView = bytes => new DataView(Uint8Array.from(bytes).buffer);
const textView = text => new DataView(new TextEncoder().encode(text).buffer);

assert.strictEqual(uuid16('c5f50003-8280-46da-89f4-6d8051e4aeef'), 3);

const capabilitiesBytes = new Uint8Array(11);
const capabilitiesView = new DataView(capabilitiesBytes.buffer);
capabilitiesView.setUint16(0, 64, true);
capabilitiesView.setUint32(2, 27, true);
capabilitiesView.setUint32(6, 12000, true);
capabilitiesView.setUint8(10, 10);
const capabilities = parseCapabilities(new DataView(capabilitiesBytes.buffer));
assert.strictEqual(capabilities.maxWriteSize, 64);
assert.strictEqual(capabilities.hasRepl, true);
assert.strictEqual(capabilities.supportsMultiMpy6, true);
assert.strictEqual(capabilities.hasPortView, true);
assert.strictEqual(capabilities.hasImuCalibration, true);
assert.strictEqual(capabilities.maxUserProgramSize, 12000);
assert.strictEqual(capabilities.numberOfSlots, 10);

const response = parseUsbMessage(makeView([1, 0, 0, 0, 0]));
assert.deepStrictEqual(response, {type: 'response', statusCode: 0});

const status = parseUsbMessage(makeView([2, 0, 5, 0, 0, 0, 128, 2]));
assert.deepStrictEqual(status, {
    type: 'status',
    flags: 5,
    runningProgramId: 128,
    selectedSlot: 2
});

const stdout = parseUsbMessage(makeView([2, 1, 72, 105, 10]));
assert.strictEqual(stdout.type, 'stdout');
assert.strictEqual(stdout.text, 'Hi\n');

const bleStdout = parsePybricksEvent(makeView([1, 66, 76, 69]));
assert.strictEqual(bleStdout.type, 'stdout');
assert.strictEqual(bleStdout.text, 'BLE');
const bleStatus = parsePybricksEvent(makeView([0, 7, 0, 0, 0, 128, 1]));
assert.deepStrictEqual(bleStatus, {
    type: 'status',
    flags: 7,
    runningProgramId: 128,
    selectedSlot: 1
});

assert.throws(
    () => parseCapabilities(makeView([1, 2, 3])),
    error => error.message.includes('incomplete capabilities')
);
assert.throws(
    () => parseUsbMessage(makeView([1, 0])),
    error => error.message.includes('Malformed')
);

const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const makeMockUsb = () => {
    const queue = [];
    const waiters = [];
    const writes = [];
    const listeners = new Map();

    const pushRead = data => {
        if (waiters.length) waiters.shift()({status: 'ok', data});
        else queue.push(data);
    };

    const device = {
        vendorId: 0x0694,
        productId: 0x0009,
        productName: 'SPIKE Prime',
        opened: false,
        configuration: {
            interfaces: [{
                interfaceNumber: 0,
                alternate: {
                    interfaceClass: 0xff,
                    interfaceSubclass: 0xc5,
                    interfaceProtocol: 0xf5,
                    endpoints: [
                        {direction: 'in', type: 'bulk', endpointNumber: 1, packetSize: 64},
                        {direction: 'out', type: 'bulk', endpointNumber: 2, packetSize: 64}
                    ]
                }
            }]
        },
        async open() {
            this.opened = true;
        },
        async selectConfiguration() {},
        async claimInterface() {},
        async controlTransferIn(setup) {
            if (setup.value === 0x2a00) return {status: 'ok', data: textView('Test SPIKE')};
            if (setup.value === 0x2a26) return {status: 'ok', data: textView('3.6.0')};
            if (setup.value === 0x2a28) return {status: 'ok', data: textView('3.6.0')};
            if (setup.request === 2) return {status: 'ok', data: new DataView(capabilitiesBytes.buffer)};
            throw new Error('Unexpected control request');
        },
        async transferOut(endpoint, data) {
            const bytes = Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
            writes.push(bytes);
            if (bytes[0] === 2) pushRead(makeView([1, 0, 0, 0, 0]));
            return {status: 'ok'};
        },
        async transferIn() {
            if (queue.length) return {status: 'ok', data: queue.shift()};
            return new Promise(resolve => waiters.push(resolve));
        },
        async close() {
            this.opened = false;
            while (waiters.length) waiters.shift()({status: 'stall'});
        }
    };

    let requestDeviceCalls = 0;
    const usb = {
        async getDevices() { return [device]; },
        async requestDevice(options) {
            requestDeviceCalls++;
            assert.strictEqual(options.filters[0].classCode, 0xff);
            return device;
        },
        addEventListener(name, callback) {
            listeners.set(name, callback);
        },
        removeEventListener(name) {
            listeners.delete(name);
        }
    };

    return {usb, device, writes, pushRead, getRequestDeviceCalls: () => requestDeviceCalls};
};

(async () => {
    const mock = makeMockUsb();
    const events = [];
    const transport = new PybricksUsbTransport({
        usb: mock.usb,
        onEvent: event => events.push(event)
    });

    const info = await transport.connect();
    assert.strictEqual(info.name, 'Test SPIKE');
    assert.strictEqual(info.firmwareVersion, '3.6.0');
    assert.strictEqual(info.capabilities.hasRepl, true);
    assert.strictEqual(transport.connected, true);

    await transport.startRepl();
    await transport.startPortView();
    await transport.calibrateImu();
    await transport.writeStdin('print("hello")\r\n');
    const uploadBytes = Uint8Array.from({length: 130}, (_, index) => index & 0xff);
    const usbUploadStart = mock.writes.length;
    await transport.uploadProgram(uploadBytes, 2);
    const usbUploadCommands = mock.writes.slice(usbUploadStart)
        .filter(write => write[0] === 2)
        .map(write => write.slice(1));
    assert.deepStrictEqual(usbUploadCommands[0], [3, 0, 0, 0, 0]);
    assert.strictEqual(usbUploadCommands.length, 6);
    assert.strictEqual(usbUploadCommands[1][0], 4);
    assert.strictEqual(usbUploadCommands[1].length, 64);
    assert.strictEqual(usbUploadCommands[2][0], 4);
    assert.strictEqual(usbUploadCommands[3][0], 4);
    assert.deepStrictEqual(usbUploadCommands[4], [3, 130, 0, 0, 0]);
    assert.deepStrictEqual(usbUploadCommands[5], [1, 2]);
    await transport.stopProgram();

    assert.ok(mock.writes.some(write => write[0] === 1 && write[1] === 1));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 1 && write[2] === 0x80));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 1 && write[2] === 0x81));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 1 && write[2] === 0x82));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 6));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 3 && write[2] === 0));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 4 && write[2] === 0));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 3 && write[2] === 130));
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 1 && write[2] === 2));
    assert.ok(events.some(event => event.type === 'upload-progress' && event.loaded === 130));
    assert.ok(events.some(event => event.type === 'upload-complete' && event.slot === 2));
    await assert.rejects(transport.uploadProgram(uploadBytes, 10), /slot/);
    const writesBeforeOversize = mock.writes.length;
    await assert.rejects(transport.uploadProgram(new Uint8Array(12001), 0), /limit/);
    assert.strictEqual(mock.writes.length, writesBeforeOversize);
    assert.ok(mock.writes.some(write => write[0] === 2 && write[1] === 0));

    mock.pushRead(makeView([2, 1, 79, 75]));
    await wait(10);
    assert.ok(events.some(event => event.type === 'stdout' && event.text === 'OK'));

    await transport.disconnect();
    assert.strictEqual(transport.connected, false);
    assert.ok(events.some(event => event.type === 'disconnected'));

    const reconnectTransport = new PybricksUsbTransport({usb: mock.usb});
    const reconnectInfo = await reconnectTransport.connectKnownDevice();
    assert.strictEqual(reconnectInfo.name, 'Test SPIKE');
    assert.strictEqual(reconnectTransport.connected, true);
    assert.strictEqual(mock.getRequestDeviceCalls(), 1, 'Known USB device reconnect must not open the chooser.');
    await reconnectTransport.disconnect();
    process.stdout.write('Pybricks USB transport tests passed.\n');
    const bleWrites = [];
    const bleEvents = [];
    const controlCharacteristic = {
        listener: null,
        addEventListener(name, callback) { this.listener = callback; },
        removeEventListener() { this.listener = null; },
        async stopNotifications() {},
        async startNotifications() {},
        async writeValueWithResponse(payload) { bleWrites.push(Array.from(payload)); }
    };
    const bleDevice = {
        name: 'Pybricks SPIKE Prime',
        listeners: {},
        addEventListener(name, callback) { this.listeners[name] = callback; },
        removeEventListener(name) { delete this.listeners[name]; },
        gatt: {
            connected: false,
            async connect() {
                this.connected = true;
                return {
                    async getPrimaryService(uuid) {
                        if (uuid === 0x180a) {
                            return {
                                async getCharacteristic(id) {
                                    return {
                                        async readValue() {
                                            if (id === 0x2a50) return makeView([1, 0x97, 0x03, 0x81, 0, 0, 0]);
                                            return textView('3.6.0');
                                        }
                                    };
                                }
                            };
                        }
                        return {
                            async getCharacteristic(id) {
                                if (id === 'c5f50002-8280-46da-89f4-6d8051e4aeef') return controlCharacteristic;
                                if (id === 'c5f50003-8280-46da-89f4-6d8051e4aeef') {
                                    return {async readValue() { return new DataView(capabilitiesBytes.buffer); }};
                                }
                                throw new Error('Unexpected BLE characteristic');
                            }
                        };
                    }
                };
            },
            disconnect() { this.connected = false; }
        }
    };
    const ble = new PybricksBleTransport({
        bluetooth: {
            async getDevices() { return [bleDevice]; },
            async requestDevice(options) {
                assert.ok(options.filters[0].services.includes('c5f50001-8280-46da-89f4-6d8051e4aeef'));
                return bleDevice;
            }
        },
        onEvent: event => bleEvents.push(event)
    });
    const bleInfo = await ble.connect();
    assert.strictEqual(bleInfo.name, 'Pybricks SPIKE Prime');
    assert.strictEqual(bleInfo.hubType, 'PrimeHub');
    assert.strictEqual(bleInfo.capabilities.hasRepl, true);
    await ble.startRepl();
    await ble.startPortView();
    await ble.calibrateImu();
    await ble.writeStdin('print("bluetooth")\r\n');
    const bleUploadStart = bleWrites.length;
    await ble.uploadProgram(Uint8Array.from({length: 130}, (_, index) => index & 0xff), 3);
    const bleUploadCommands = bleWrites.slice(bleUploadStart);
    assert.deepStrictEqual(bleUploadCommands[0], [3, 0, 0, 0, 0]);
    assert.strictEqual(bleUploadCommands.length, 6);
    assert.strictEqual(bleUploadCommands[1][0], 4);
    assert.strictEqual(bleUploadCommands[1].length, 64);
    assert.deepStrictEqual(bleUploadCommands[4], [3, 130, 0, 0, 0]);
    assert.deepStrictEqual(bleUploadCommands[5], [1, 3]);
    await ble.stopProgram();
    assert.ok(bleWrites.some(write => write[0] === 1 && write[1] === 0x80));
    assert.ok(bleWrites.some(write => write[0] === 1 && write[1] === 0x81));
    assert.ok(bleWrites.some(write => write[0] === 1 && write[1] === 0x82));
    assert.ok(bleWrites.some(write => write[0] === 6));
    assert.ok(bleWrites.some(write => write[0] === 3 && write[1] === 0));
    assert.ok(bleWrites.some(write => write[0] === 4 && write[1] === 0));
    assert.ok(bleWrites.some(write => write[0] === 3 && write[1] === 130));
    assert.ok(bleWrites.some(write => write[0] === 1 && write[1] === 3));
    assert.ok(bleEvents.some(event => event.type === 'upload-complete' && event.slot === 3));
    assert.ok(bleWrites.some(write => write[0] === 0));
    controlCharacteristic.listener({
        target: {value: makeView([1, 66, 76, 69])}
    });
    assert.ok(bleEvents.some(event => event.type === 'stdout' && event.text === 'BLE'));
    await ble.disconnect();
    assert.ok(bleEvents.some(event => event.type === 'disconnected'));

    const bleReconnect = new PybricksBleTransport({bluetooth: {
        async getDevices() { return [bleDevice]; },
        async requestDevice() { throw new Error('Chooser must not open for a paired Hub.'); }
    }});
    const bleReconnectInfo = await bleReconnect.connectKnownDevice();
    assert.strictEqual(bleReconnectInfo.name, 'Pybricks SPIKE Prime');
    assert.strictEqual(bleReconnect.connected, true);
    await bleReconnect.disconnect();

    process.stdout.write('Pybricks USB and Bluetooth transport tests passed.\n');
})().catch(error => {
    process.stderr.write((error.stack || String(error)) + '\n');
    process.exitCode = 1;
});
