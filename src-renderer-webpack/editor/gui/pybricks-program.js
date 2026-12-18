// Pybricks Multi-MPY6 packaging and user-program upload commands.
// Protocol format follows the MIT-licensed Pybricks Code implementation.

const MPY_MAGIC = 0x4d;
const MPY_ABI_VERSION = 6;
const COMMAND_START_USER_PROGRAM = 0x01;
const COMMAND_WRITE_USER_PROGRAM_META = 0x03;
const COMMAND_WRITE_USER_RAM = 0x04;

const asBytes = value => {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (Array.isArray(value)) return Uint8Array.from(value);
    if (ArrayBuffer.isView(value)) {
        return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    }
    throw new TypeError('MPY data must be an ArrayBuffer or Uint8Array.');
};

const moduleNameFromFilename = filename => {
    if (typeof filename !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*\.mpy$/i.test(filename)) {
        throw new Error('Nazwa modułu musi być poprawną nazwą Python zakończoną .mpy.');
    }
    return filename.replace(/\.mpy$/i, '');
};

const validateMpyFile = file => {
    if (!file || typeof file.name !== 'string') {
        throw new Error('Nieprawidłowy plik MPY.');
    }
    const name = moduleNameFromFilename(file.name);
    const bytes = asBytes(file.bytes || file.data);
    if (bytes.byteLength < 5 || bytes[0] !== MPY_MAGIC) {
        throw new Error(file.name + ': to nie wygląda na plik MicroPython .mpy.');
    }
    if (bytes[1] !== MPY_ABI_VERSION) {
        throw new Error(file.name + ': wymagany jest MPY ABI 6, wykryto ABI ' + bytes[1] + '.');
    }
    return {name, bytes};
};

const createMultiMpy6 = files => {
    if (!Array.isArray(files) || files.length < 1 || files.length > 200) {
        throw new Error('Wybierz od 1 do 200 plików MPY.');
    }

    const modules = files.map(validateMpyFile);
    const names = new Set();
    for (const module of modules) {
        if (names.has(module.name)) {
            throw new Error('Powtarzająca się nazwa modułu: ' + module.name + '.');
        }
        names.add(module.name);
    }

    const mainIndex = modules.findIndex(module => module.name === 'main');
    if (mainIndex < 0) {
        throw new Error('Brakuje main.mpy. Wybierz skompilowany plik główny programu.');
    }
    if (mainIndex > 0) {
        modules.unshift(modules.splice(mainIndex, 1)[0]);
    }

    let totalSize = 0;
    for (const module of modules) {
        totalSize += 4 + module.name.length + 1 + module.bytes.byteLength;
    }
    if (!Number.isSafeInteger(totalSize) || totalSize > 0xffffffff) {
        throw new Error('Pakiet MPY jest zbyt duży.');
    }

    const result = new Uint8Array(totalSize);
    const view = new DataView(result.buffer);
    let offset = 0;
    for (const module of modules) {
        view.setUint32(offset, module.bytes.byteLength, true);
        offset += 4;
        for (let i = 0; i < module.name.length; i++) {
            result[offset++] = module.name.charCodeAt(i);
        }
        result[offset++] = 0;
        result.set(module.bytes, offset);
        offset += module.bytes.byteLength;
    }

    return result;
};

const createWriteUserProgramMetaCommand = size => {
    if (!Number.isInteger(size) || size < 0 || size > 0xffffffff) {
        throw new RangeError('Nieprawidłowy rozmiar programu.');
    }
    const command = new Uint8Array(5);
    const view = new DataView(command.buffer);
    view.setUint8(0, COMMAND_WRITE_USER_PROGRAM_META);
    view.setUint32(1, size, true);
    return command;
};

const createWriteUserRamCommand = (offset, payload) => {
    const bytes = asBytes(payload);
    if (!Number.isInteger(offset) || offset < 0 || offset > 0xffffffff - bytes.byteLength) {
        throw new RangeError('Nieprawidłowy offset pamięci Huba.');
    }
    const command = new Uint8Array(5 + bytes.byteLength);
    const view = new DataView(command.buffer);
    view.setUint8(0, COMMAND_WRITE_USER_RAM);
    view.setUint32(1, offset, true);
    command.set(bytes, 5);
    return command;
};

const createStartUserProgramCommand = slot => {
    if (!Number.isInteger(slot) || slot < 0 || slot > 127) {
        throw new RangeError('Numer slotu musi mieścić się w zakresie 0–127.');
    }
    return Uint8Array.from([COMMAND_START_USER_PROGRAM, slot]);
};

module.exports = {
    MPY_ABI_VERSION,
    moduleNameFromFilename,
    validateMpyFile,
    createMultiMpy6,
    createWriteUserProgramMetaCommand,
    createWriteUserRamCommand,
    createStartUserProgramCommand
};
