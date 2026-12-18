const assert = require('assert');
const {
    moduleNameFromFilename,
    validateMpyFile,
    createMultiMpy6,
    createWriteUserProgramMetaCommand,
    createWriteUserRamCommand,
    createStartUserProgramCommand
} = require('../src-renderer-webpack/editor/gui/pybricks-program');

const mpy = (name, extra = []) => ({
    name,
    bytes: Uint8Array.from([0x4d, 6, 0, 0, 31, ...extra])
});

assert.strictEqual(moduleNameFromFilename('main.mpy'), 'main');
assert.strictEqual(moduleNameFromFilename('drive_base.MPY'), 'drive_base');
assert.throws(() => moduleNameFromFilename('../main.mpy'));
assert.throws(() => moduleNameFromFilename('two words.mpy'));
assert.strictEqual(validateMpyFile(mpy('main.mpy')).name, 'main');
assert.throws(() => validateMpyFile({name: 'main.mpy', bytes: [0, 1, 2]}), /MicroPython/);
assert.throws(() => validateMpyFile({name: 'main.mpy', bytes: [0x4d, 5, 0, 0, 31]}), /ABI 6/);

const packaged = createMultiMpy6([
    mpy('drive_base.mpy', [1, 2]),
    mpy('main.mpy', [3, 4, 5])
]);
const view = new DataView(packaged.buffer);
assert.strictEqual(view.getUint32(0, true), 8);
assert.strictEqual(packaged[4], 109);
assert.strictEqual(packaged[5], 97);
assert.strictEqual(packaged[6], 105);
assert.strictEqual(packaged[7], 110);
assert.strictEqual(packaged[8], 0);
assert.deepStrictEqual(Array.from(packaged.slice(9, 17)), [0x4d, 6, 0, 0, 31, 3, 4, 5]);
let offset = 17;
assert.strictEqual(view.getUint32(offset, true), 8);
offset += 4;
assert.strictEqual(String.fromCharCode(...packaged.slice(offset, offset + 11)), 'drive_base\0');
assert.deepStrictEqual(Array.from(packaged.slice(offset + 11)), [0x4d, 6, 0, 0, 31, 1, 2]);

assert.throws(() => createMultiMpy6([mpy('helper.mpy')]), /main.mpy/);
assert.throws(() => createMultiMpy6([mpy('main.mpy'), mpy('main.mpy')]), /Powtarzająca/);
assert.throws(() => createMultiMpy6([]), /od 1 do 200/);

const meta = createWriteUserProgramMetaCommand(0x12345678);
assert.deepStrictEqual(Array.from(meta), [3, 0x78, 0x56, 0x34, 0x12]);
const ram = createWriteUserRamCommand(0x12345678, Uint8Array.from([9, 8, 7]));
assert.deepStrictEqual(Array.from(ram), [4, 0x78, 0x56, 0x34, 0x12, 9, 8, 7]);
assert.deepStrictEqual(Array.from(createStartUserProgramCommand(4)), [1, 4]);
assert.throws(() => createStartUserProgramCommand(128));
assert.throws(() => createWriteUserProgramMetaCommand(-1));
assert.throws(() => createWriteUserRamCommand(-1, [1]));

process.stdout.write('Pybricks Multi-MPY6 packaging tests passed.\n');
