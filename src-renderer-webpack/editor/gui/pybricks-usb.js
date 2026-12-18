// SPDX-License-Identifier: MIT
// Pybricks USB protocol integration adapted from pybricks/pybricks-code.
// Copyright (c) 2020-2026 The Pybricks Authors.
// https://github.com/pybricks/pybricks-code
// See licenses/PYBRICKS-CODE-MIT.txt for license information.

const USB_CLASS = 0xff;
const USB_SUBCLASS = 0xc5;
const USB_PROTOCOL = 0xf5;

const USB_REQUEST_GATT = 0x01;
const USB_REQUEST_PYBRICKS = 0x02;

const USB_IN_RESPONSE = 0x01;
const USB_IN_EVENT = 0x02;
const USB_OUT_SUBSCRIBE = 0x01;
const USB_OUT_COMMAND = 0x02;

const UUID_DEVICE_NAME = 0x2a00;
const UUID_FIRMWARE_REVISION = 0x2a26;
const UUID_SOFTWARE_REVISION = 0x2a28;
const UUID_HUB_CAPABILITIES = 0x0003;

const COMMAND_STOP_USER_PROGRAM = 0x00;
const COMMAND_START_USER_PROGRAM = 0x01;
const COMMAND_START_REPL = 0x02;
const COMMAND_WRITE_STDIN = 0x06;
const BUILTIN_REPL = 0x80;
const BUILTIN_PORT_VIEW = 0x81;
const BUILTIN_IMU_CALIBRATION = 0x82;
const EVENT_STATUS_REPORT = 0x00;
const EVENT_WRITE_STDOUT = 0x01;

const decoder = new TextDecoder('utf-8');
const {
    createWriteUserProgramMetaCommand,
    createWriteUserRamCommand,
    createStartUserProgramCommand
} = require('./pybricks-program');

const uploadProgramToHub = async (transport, programBytes, slot) => {
    if (!transport.connected || !transport.lastInfo) {
        throw new Error('Najpierw połącz Hub.');
    }
    const info = transport.lastInfo;
    const capabilities = info.capabilities;
    if (!capabilities.supportsMultiMpy6) {
        throw new Error('Ten Hub nie obsługuje programów Multi-MPY6.');
    }
    if (!Number.isInteger(slot) || slot < 0 || slot >= capabilities.numberOfSlots || slot > 127) {
        throw new Error('Wybrany slot programu nie istnieje na tym Hubie.');
    }
    const bytes = programBytes instanceof Uint8Array
        ? programBytes
        : new Uint8Array(programBytes);
    if (!bytes.byteLength) throw new Error('Pakiet MPY jest pusty.');
    if (bytes.byteLength > capabilities.maxUserProgramSize) {
        throw new Error(
            'Program ma ' + bytes.byteLength + ' B, a limit Huba wynosi ' +
            capabilities.maxUserProgramSize + ' B.'
        );
    }
    const chunkSize = capabilities.maxWriteSize - 5;
    if (!Number.isInteger(chunkSize) || chunkSize < 1) {
        throw new Error('Hub zgłosił nieprawidłowy maksymalny rozmiar zapisu.');
    }

    transport.onEvent({type: 'upload-progress', loaded: 0, total: bytes.byteLength});
    await transport.sendCommand(createWriteUserProgramMetaCommand(0));
    for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
        const chunk = bytes.slice(offset, Math.min(offset + chunkSize, bytes.byteLength));
        await transport.sendCommand(createWriteUserRamCommand(offset, chunk));
        transport.onEvent({
            type: 'upload-progress',
            loaded: offset + chunk.byteLength,
            total: bytes.byteLength
        });
    }
    await transport.sendCommand(createWriteUserProgramMetaCommand(bytes.byteLength));
    await transport.sendCommand(createStartUserProgramCommand(slot));
    transport.onEvent({type: 'upload-complete', size: bytes.byteLength, slot});
};

const toError = value => value instanceof Error ? value : new Error(String(value));

const decodeText = data => {
    if (!data) return '';
    return decoder.decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)).replace(/\0+$/, '');
};

const parseCapabilities = data => {
    if (!data || data.byteLength < 11) {
        throw new Error('Hub returned an incomplete capabilities response.');
    }
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const flags = view.getUint32(2, true);
    return {
        maxWriteSize: view.getUint16(0, true),
        flags,
        maxUserProgramSize: view.getUint32(6, true),
        numberOfSlots: view.getUint8(10),
        hasRepl: Boolean(flags & 1),
        supportsMultiMpy6: Boolean(flags & (1 << 1)),
        hasPortView: Boolean(flags & (1 << 3)),
        hasImuCalibration: Boolean(flags & (1 << 4))
    };
};

const parsePybricksEvent = data => {
    if (!data || data.byteLength < 1) return null;
    const eventType = data.getUint8(0);
    if (eventType === EVENT_STATUS_REPORT && data.byteLength >= 5) {
        return {
            type: 'status',
            flags: data.getUint32(1, true),
            runningProgramId: data.byteLength > 5 ? data.getUint8(5) : 0,
            selectedSlot: data.byteLength > 6 ? data.getUint8(6) : 0
        };
    }
    if (eventType === EVENT_WRITE_STDOUT) {
        const bytes = new Uint8Array(data.buffer, data.byteOffset + 1, data.byteLength - 1);
        return {type: 'stdout', text: decoder.decode(bytes)};
    }
    return {
        type: 'event',
        eventType,
        data: new Uint8Array(data.buffer, data.byteOffset + 1, data.byteLength - 1)
    };
};

const parseUsbMessage = data => {
    if (!data || data.byteLength < 1) return null;
    const type = data.getUint8(0);
    if (type === USB_IN_RESPONSE) {
        if (data.byteLength < 5) throw new Error('Malformed Pybricks USB response.');
        return {type: 'response', statusCode: data.getUint32(1, true)};
    }
    if (type === USB_IN_EVENT) {
        if (data.byteLength < 2) return null;
        return parsePybricksEvent(new DataView(
            data.buffer,
            data.byteOffset + 1,
            data.byteLength - 1
        ));
    }
    return {type: 'unknown', messageType: type};
};

class PybricksUsbTransport {
    constructor(options = {}) {
        this.usb = options.usb || (typeof navigator !== 'undefined' ? navigator.usb : null);
        this.onEvent = options.onEvent || (() => {});
        this.device = null;
        this.interfaceNumber = null;
        this.inEndpoint = null;
        this.outEndpoint = null;
        this.connected = false;
        this.stopping = false;
        this.readerTask = null;
        this.pendingResponse = null;
        this.commandQueue = Promise.resolve();
        this.disconnectListener = null;
    }

    async readCharacteristic(request, value, length = 20) {
        const result = await this.device.controlTransferIn({
            requestType: 'class',
            recipient: 'interface',
            request,
            value,
            index: 0
        }, length);
        if (!result || result.status !== 'ok' || !result.data) {
            throw new Error('Could not read hub information (USB control transfer failed).');
        }
        return result.data;
    }

    async connectKnownDevice() {
        if (!this.usb || typeof this.usb.getDevices !== 'function') {
            throw new Error('Automatyczne wykrywanie USB nie jest dostępne. Użyj przycisku Połącz USB.');
        }
        const devices = await this.usb.getDevices();
        const candidates = devices.filter(device => device.vendorId === 0x0397);
        if (!candidates.length) throw new Error('Nie znaleziono wcześniej autoryzowanego Huba USB.');
        let lastError = null;
        for (const device of candidates) {
            try {
                return await this.connect(device);
            } catch (error) {
                lastError = error;
            }
        }
        throw toError(lastError || 'Nie udało się połączyć z zapisanym Hubem USB.');
    }

    async connect(knownDevice = null) {
        if (!this.usb || (!knownDevice && typeof this.usb.requestDevice !== 'function')) {
            throw new Error('WebUSB is unavailable in this application environment.');
        }
        if (this.connected || this.device) {
            throw new Error('A hub is already connected.');
        }

        let device;
        try {
            device = knownDevice || await this.usb.requestDevice({
                filters: [{
                    classCode: USB_CLASS,
                    subclassCode: USB_SUBCLASS,
                    protocolCode: USB_PROTOCOL
                }]
            });
            await device.open();
            if (!device.configuration) {
                await device.selectConfiguration(1);
            }

            const iface = device.configuration.interfaces.find(item =>
                item.alternate.interfaceClass === USB_CLASS &&
                item.alternate.interfaceSubclass === USB_SUBCLASS &&
                item.alternate.interfaceProtocol === USB_PROTOCOL
            );
            if (!iface) throw new Error('The selected USB device does not expose a Pybricks interface.');

            const inEndpoint = iface.alternate.endpoints.find(endpoint =>
                endpoint.direction === 'in' && endpoint.type === 'bulk'
            );
            const outEndpoint = iface.alternate.endpoints.find(endpoint =>
                endpoint.direction === 'out' && endpoint.type === 'bulk'
            );
            if (!inEndpoint || !outEndpoint) {
                throw new Error('The Pybricks USB interface is missing a bulk endpoint.');
            }

            await device.claimInterface(iface.interfaceNumber);
            this.device = device;
            this.interfaceNumber = iface.interfaceNumber;
            this.inEndpoint = inEndpoint;
            this.outEndpoint = outEndpoint;

            const [deviceNameData, firmwareData, softwareData, capabilitiesData] = await Promise.all([
                this.readCharacteristic(USB_REQUEST_GATT, UUID_DEVICE_NAME),
                this.readCharacteristic(USB_REQUEST_GATT, UUID_FIRMWARE_REVISION),
                this.readCharacteristic(USB_REQUEST_GATT, UUID_SOFTWARE_REVISION),
                this.readCharacteristic(USB_REQUEST_PYBRICKS, UUID_HUB_CAPABILITIES, 20)
            ]);

            const info = {
                name: decodeText(deviceNameData),
                firmwareVersion: decodeText(firmwareData),
                softwareVersion: decodeText(softwareData),
                vendorId: device.vendorId,
                productId: device.productId,
                productName: device.productName || 'Pybricks Hub',
                hubType: device.productId === 0x000d ? 'EssentialHub' : 'PrimeHub',
                capabilities: parseCapabilities(capabilitiesData)
            };

            this.lastInfo = info;
            this.connected = true;
            this.stopping = false;
            this.readerTask = this.readLoop();
            this.disconnectListener = event => {
                if (event.device === device) {
                    this.handlePhysicalDisconnect();
                }
            };
            this.usb.addEventListener('disconnect', this.disconnectListener);

            const subscribe = new Uint8Array([USB_OUT_SUBSCRIBE, 1]);
            const subscribed = await device.transferOut(outEndpoint.endpointNumber, subscribe);
            if (!subscribed || subscribed.status !== 'ok') {
                throw new Error('Could not subscribe to hub status events.');
            }

            this.onEvent({type: 'connected', info});
            return info;
        } catch (error) {
            this.connected = false;
            this.stopping = true;
            if (this.usb && this.disconnectListener) {
                this.usb.removeEventListener('disconnect', this.disconnectListener);
            }
            if (device && device.opened && this.interfaceNumber !== null) {
                try {
                    await device.releaseInterface(this.interfaceNumber);
                } catch (releaseError) {
                    // The device may already have released its interface.
                }
            }
            if (device) {
                try {
                    if (device.opened) await device.close();
                } catch (closeError) {
                    // Preserve the original connection error.
                }
            }
            this.device = null;
            this.interfaceNumber = null;
            this.inEndpoint = null;
            this.outEndpoint = null;
            this.disconnectListener = null;
            this.lastInfo = null;
            throw toError(error);
        }
    }

    async readLoop() {
        while (this.connected && !this.stopping && this.device && this.inEndpoint) {
            try {
                const result = await this.device.transferIn(
                    this.inEndpoint.endpointNumber,
                    this.inEndpoint.packetSize
                );
                if (!this.connected || this.stopping) break;
                if (!result || result.status !== 'ok' || !result.data) continue;
                const message = parseUsbMessage(result.data);
                if (!message) continue;
                if (message.type === 'response') {
                    const pending = this.pendingResponse;
                    if (pending) {
                        this.pendingResponse = null;
                        pending.resolve(message.statusCode);
                    }
                } else {
                    this.onEvent(message);
                }
            } catch (error) {
                if (this.connected && !this.stopping) {
                    this.onEvent({type: 'error', error: toError(error).message});
                    this.handlePhysicalDisconnect();
                }
                break;
            }
        }
    }

    sendCommand(commandBytes) {
        const run = () => this.sendCommandNow(commandBytes);
        const result = this.commandQueue.then(run, run);
        this.commandQueue = result.catch(() => {});
        return result;
    }

    async sendCommandNow(commandBytes) {
        if (!this.connected || !this.device || !this.outEndpoint) {
            throw new Error('No Pybricks hub is connected.');
        }
        if (this.pendingResponse) {
            throw new Error('Another Pybricks command is still waiting for a response.');
        }

        const payload = new Uint8Array(commandBytes.length + 1);
        payload[0] = USB_OUT_COMMAND;
        payload.set(commandBytes, 1);

        const responsePromise = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                if (this.pendingResponse && this.pendingResponse.timeout === timeout) {
                    this.pendingResponse = null;
                    reject(new Error('Timed out waiting for a response from the Hub.'));
                }
            }, 2000);
            this.pendingResponse = {
                timeout,
                resolve: statusCode => {
                    clearTimeout(timeout);
                    if (statusCode !== 0) reject(new Error('Hub rejected the command (status ' + statusCode + ').'));
                    else resolve();
                },
                reject: error => {
                    clearTimeout(timeout);
                    reject(error);
                }
            };
        });
        responsePromise.catch(() => {});

        try {
            const result = await this.device.transferOut(this.outEndpoint.endpointNumber, payload);
            if (!result || result.status !== 'ok') {
                const pending = this.pendingResponse;
                this.pendingResponse = null;
                if (pending) pending.reject(new Error('USB command transfer failed.'));
                throw new Error('USB command transfer failed.');
            }
        } catch (error) {
            const pending = this.pendingResponse;
            this.pendingResponse = null;
            if (pending) pending.reject(toError(error));
            throw error;
        }
        return responsePromise;
    }

    async uploadProgram(programBytes, slot = 0) {
        return uploadProgramToHub(this, programBytes, slot);
    }

    async startRepl() {
        if (!this.connected) throw new Error('Connect a Hub first.');
        const info = await this.getInfo();
        if (!info.capabilities.hasRepl) {
            throw new Error('This Pybricks firmware does not advertise REPL support.');
        }
        await this.sendCommand([COMMAND_START_USER_PROGRAM, BUILTIN_REPL]);
        this.onEvent({type: 'repl-started'});
    }

    async startPortView() {
        if (!this.connected || !this.lastInfo) throw new Error('Connect a Hub first.');
        if (!this.lastInfo.capabilities.hasPortView) throw new Error('This Hub firmware does not support Port View.');
        await this.sendCommand([COMMAND_START_USER_PROGRAM, BUILTIN_PORT_VIEW]);
        this.onEvent({type: 'builtin-started', program: 'Port View'});
    }

    async calibrateImu() {
        if (!this.connected || !this.lastInfo) throw new Error('Connect a Hub first.');
        if (!this.lastInfo.capabilities.hasImuCalibration) throw new Error('This Hub firmware does not support IMU calibration.');
        await this.sendCommand([COMMAND_START_USER_PROGRAM, BUILTIN_IMU_CALIBRATION]);
        this.onEvent({type: 'builtin-started', program: 'IMU calibration'});
    }

    async writeStdin(text) {
        if (!this.connected) throw new Error('Connect a Hub first.');
        const bytes = new TextEncoder().encode(text);
        const maxPayload = Math.max(1, (this.lastInfo?.capabilities.maxWriteSize || 20) - 1);
        for (let offset = 0; offset < bytes.length; offset += maxPayload) {
            await this.sendCommand([
                COMMAND_WRITE_STDIN,
                ...bytes.slice(offset, offset + maxPayload)
            ]);
        }
    }

    async stopProgram() {
        if (!this.connected) throw new Error('Connect a Hub first.');
        await this.sendCommand([COMMAND_STOP_USER_PROGRAM]);
    }

    getInfo() {
        return Promise.resolve(this.lastInfo || null);
    }

    async disconnect() {
        if (!this.device) return;
        const device = this.device;
        this.stopping = true;
        this.connected = false;
        if (this.usb && this.disconnectListener) {
            this.usb.removeEventListener('disconnect', this.disconnectListener);
        }
        if (this.pendingResponse) {
            this.pendingResponse.reject(new Error('Hub disconnected.'));
            this.pendingResponse = null;
        }
        try {
            if (device.opened && this.interfaceNumber !== null) {
                try {
                    await device.releaseInterface(this.interfaceNumber);
                } catch (releaseError) {
                    // Closing the device below also releases claimed interfaces.
                }
            }
            if (device.opened) await device.close();
        } finally {
            this.reset();
            this.onEvent({type: 'disconnected'});
        }
    }

    handlePhysicalDisconnect() {
        this.connected = false;
        this.stopping = true;
        if (this.usb && this.disconnectListener) {
            this.usb.removeEventListener('disconnect', this.disconnectListener);
        }
        if (this.pendingResponse) {
            this.pendingResponse.reject(new Error('Hub disconnected.'));
            this.pendingResponse = null;
        }
        this.reset();
        this.onEvent({type: 'disconnected'});
    }

    reset() {
        this.device = null;
        this.interfaceNumber = null;
        this.inEndpoint = null;
        this.outEndpoint = null;
        this.disconnectListener = null;
        this.lastInfo = null;
    }
}


const PYBRICKS_SERVICE_UUID = 'c5f50001-8280-46da-89f4-6d8051e4aeef';
const PYBRICKS_CONTROL_UUID = 'c5f50002-8280-46da-89f4-6d8051e4aeef';
const PYBRICKS_CAPABILITIES_UUID = 'c5f50003-8280-46da-89f4-6d8051e4aeef';
const DEVICE_INFORMATION_UUID = 0x180a;
const FIRMWARE_REVISION_UUID = 0x2a26;
const SOFTWARE_REVISION_UUID = 0x2a28;
const PNP_ID_UUID = 0x2a50;

class PybricksBleTransport {
    constructor(options = {}) {
        this.bluetooth = options.bluetooth || (typeof navigator !== 'undefined' ? navigator.bluetooth : null);
        this.onEvent = options.onEvent || (() => {});
        this.device = null;
        this.server = null;
        this.controlCharacteristic = null;
        this.connected = false;
        this.commandQueue = Promise.resolve();
        this.disconnectListener = null;
        this.valueListener = null;
        this.lastInfo = null;
    }

    async connectKnownDevice() {
        if (!this.bluetooth || typeof this.bluetooth.getDevices !== 'function') {
            throw new Error('Automatyczne wykrywanie Bluetooth nie jest dostępne. Użyj przycisku Bluetooth.');
        }
        const devices = await this.bluetooth.getDevices();
        if (!devices.length) throw new Error('Nie znaleziono wcześniej sparowanego Huba Bluetooth.');
        let lastError = null;
        for (const device of devices) {
            try {
                return await this.connect(device);
            } catch (error) {
                lastError = error;
            }
        }
        throw toError(lastError || 'Nie udało się połączyć ze sparowanym Hubem Bluetooth.');
    }

    async connect(knownDevice = null) {
        if (!this.bluetooth || (!knownDevice && typeof this.bluetooth.requestDevice !== 'function')) {
            throw new Error('Web Bluetooth is unavailable in this application environment.');
        }
        if (this.connected || this.device) throw new Error('A hub is already connected.');

        let device;
        try {
            device = knownDevice || await this.bluetooth.requestDevice({
                filters: [{services: [PYBRICKS_SERVICE_UUID]}],
                optionalServices: [PYBRICKS_SERVICE_UUID, DEVICE_INFORMATION_UUID]
            });
            if (!device.gatt) throw new Error('The selected Bluetooth device does not support GATT.');

            this.device = device;
            this.disconnectListener = () => this.handlePhysicalDisconnect();
            device.addEventListener('gattserverdisconnected', this.disconnectListener);

            const server = await device.gatt.connect();
            this.server = server;
            const infoService = await server.getPrimaryService(DEVICE_INFORMATION_UUID);
            const firmwareCharacteristic = await infoService.getCharacteristic(FIRMWARE_REVISION_UUID);
            const softwareCharacteristic = await infoService.getCharacteristic(SOFTWARE_REVISION_UUID);
            const firmwareVersion = decodeText(await firmwareCharacteristic.readValue());
            const softwareVersion = decodeText(await softwareCharacteristic.readValue());
            let hubType = null;
            try {
                const pnpCharacteristic = await infoService.getCharacteristic(PNP_ID_UUID);
                const pnp = await pnpCharacteristic.readValue();
                const vendorIdSource = pnp.getUint8(0);
                const vendorId = pnp.getUint16(1, true);
                const productId = pnp.getUint16(3, true);
                const productVersion = pnp.getUint16(5, true);
                if (vendorIdSource === 1 && vendorId === 0x0397) {
                    if (productId === 0x81 && productVersion === 0) hubType = 'PrimeHub';
                    if (productId === 0x83 && productVersion === 0) hubType = 'EssentialHub';
                }
            } catch (error) {
                // Older Pybricks firmware may not expose the PnP ID characteristic.
            }

            const pybricksService = await server.getPrimaryService(PYBRICKS_SERVICE_UUID);
            const controlCharacteristic = await pybricksService.getCharacteristic(PYBRICKS_CONTROL_UUID);
            const capabilitiesCharacteristic = await pybricksService.getCharacteristic(PYBRICKS_CAPABILITIES_UUID);
            const capabilities = parseCapabilities(await capabilitiesCharacteristic.readValue());

            this.controlCharacteristic = controlCharacteristic;
            this.valueListener = event => {
                const value = event.target && event.target.value;
                if (!value) return;
                try {
                    const parsed = parsePybricksEvent(value);
                    if (parsed) this.onEvent(parsed);
                } catch (error) {
                    this.onEvent({type: 'error', error: toError(error).message});
                }
            };
            controlCharacteristic.addEventListener('characteristicvaluechanged', this.valueListener);
            await controlCharacteristic.stopNotifications().catch(() => {});
            await controlCharacteristic.startNotifications();

            const info = {
                name: device.name || 'Pybricks Hub',
                productName: device.name || 'Pybricks Hub',
                firmwareVersion,
                softwareVersion,
                productId: null,
                vendorId: null,
                hubType,
                capabilities
            };
            this.lastInfo = info;
            this.connected = true;
            this.onEvent({type: 'connected', info});
            return info;
        } catch (error) {
            if (this.controlCharacteristic && this.valueListener) {
                this.controlCharacteristic.removeEventListener('characteristicvaluechanged', this.valueListener);
            }
            if (device && this.disconnectListener) {
                device.removeEventListener('gattserverdisconnected', this.disconnectListener);
            }
            if (device && device.gatt && device.gatt.connected) {
                try {
                    device.gatt.disconnect();
                } catch (disconnectError) {
                    // Preserve the original connection error.
                }
            }
            this.reset();
            throw toError(error);
        }
    }

    sendCommand(commandBytes) {
        const run = () => this.sendCommandNow(commandBytes);
        const result = this.commandQueue.then(run, run);
        this.commandQueue = result.catch(() => {});
        return result;
    }

    async sendCommandNow(commandBytes) {
        if (!this.connected || !this.controlCharacteristic) {
            throw new Error('No Pybricks hub is connected.');
        }
        const payload = Uint8Array.from(commandBytes);
        await this.controlCharacteristic.writeValueWithResponse(payload);
    }

    async uploadProgram(programBytes, slot = 0) {
        return uploadProgramToHub(this, programBytes, slot);
    }

    async startRepl() {
        if (!this.connected || !this.lastInfo) throw new Error('Connect a Hub first.');
        if (!this.lastInfo.capabilities.hasRepl) {
            throw new Error('This Pybricks firmware does not advertise REPL support.');
        }
        await this.sendCommand([COMMAND_START_USER_PROGRAM, BUILTIN_REPL]);
        this.onEvent({type: 'repl-started'});
    }

    async startPortView() {
        if (!this.connected || !this.lastInfo) throw new Error('Connect a Hub first.');
        if (!this.lastInfo.capabilities.hasPortView) throw new Error('This Hub firmware does not support Port View.');
        await this.sendCommand([COMMAND_START_USER_PROGRAM, BUILTIN_PORT_VIEW]);
        this.onEvent({type: 'builtin-started', program: 'Port View'});
    }

    async calibrateImu() {
        if (!this.connected || !this.lastInfo) throw new Error('Connect a Hub first.');
        if (!this.lastInfo.capabilities.hasImuCalibration) throw new Error('This Hub firmware does not support IMU calibration.');
        await this.sendCommand([COMMAND_START_USER_PROGRAM, BUILTIN_IMU_CALIBRATION]);
        this.onEvent({type: 'builtin-started', program: 'IMU calibration'});
    }

    async writeStdin(text) {
        if (!this.connected || !this.lastInfo) throw new Error('Connect a Hub first.');
        const bytes = new TextEncoder().encode(text);
        const maxPayload = Math.max(1, this.lastInfo.capabilities.maxWriteSize - 1);
        for (let offset = 0; offset < bytes.length; offset += maxPayload) {
            await this.sendCommand([
                COMMAND_WRITE_STDIN,
                ...bytes.slice(offset, offset + maxPayload)
            ]);
        }
    }

    async stopProgram() {
        if (!this.connected) throw new Error('Connect a Hub first.');
        await this.sendCommand([COMMAND_STOP_USER_PROGRAM]);
    }

    async disconnect() {
        const device = this.device;
        if (!device) return;
        this.connected = false;
        if (this.controlCharacteristic && this.valueListener) {
            this.controlCharacteristic.removeEventListener('characteristicvaluechanged', this.valueListener);
            await this.controlCharacteristic.stopNotifications().catch(() => {});
        }
        if (this.disconnectListener) {
            device.removeEventListener('gattserverdisconnected', this.disconnectListener);
        }
        if (device.gatt && device.gatt.connected) device.gatt.disconnect();
        this.reset();
        this.onEvent({type: 'disconnected'});
    }

    handlePhysicalDisconnect() {
        this.connected = false;
        this.reset();
        this.onEvent({type: 'disconnected'});
    }

    reset() {
        this.device = null;
        this.server = null;
        this.controlCharacteristic = null;
        this.disconnectListener = null;
        this.valueListener = null;
        this.lastInfo = null;
    }
}

module.exports = {
    PybricksUsbTransport,
    PybricksBleTransport,
    parseCapabilities,
    parsePybricksEvent,
    parseUsbMessage,
    uuid16: uuid => parseInt(uuid.slice(4, 8), 16)
};
