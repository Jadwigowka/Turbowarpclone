const assert = require('assert');
const {parseScratchText} = require('../src-renderer-webpack/editor/gui/scratch-text-runtime');
const {
    convertScratchTextToPython,
    convertPythonToScratchText
} = require('../src-renderer-webpack/editor/gui/scratch-python-converter');

const source = [
    'USTAW X NA 0',
    'USTAW ZMIENNĄ punkty NA 2',
    'POWTÓRZ 3 RAZY',
    '    PRZESUŃ O 10 KROKÓW',
    '    ZMIENIAJ ZMIENNĄ punkty O 1',
    'KONIEC',
    'JEŻELI punkty >= 5',
    '    POWIEDZ "Gotowe" PRZEZ 2 SEKUNDY',
    'W PRZECIWNYM RAZIE',
    '    UKRYJ',
    'KONIEC'
].join('\n');

const python = convertScratchTextToPython(source, parseScratchText);
assert.ok(python.includes('for _ in range(3):'));
assert.ok(python.includes('if punkty >= 5:'));
assert.ok(python.includes('say("Gotowe", 2)'));

const roundTrip = convertPythonToScratchText(python);
assert.deepStrictEqual(parseScratchText(roundTrip), parseScratchText(source));

const repeatUntil = [
    'USTAW ZMIENNĄ licznik NA 0',
    'POWTARZAJ AŻ licznik >= 4',
    '    ZMIENIAJ ZMIENNĄ licznik O 1',
    'KONIEC'
].join('\n');
assert.deepStrictEqual(
    parseScratchText(convertPythonToScratchText(repeatUntil, parseScratchText))
        .map(node => node.type),
    ['setVariable', 'repeatUntil']
);

assert.throws(
    () => convertPythonToScratchText('import os', parseScratchText),
    /Unknown instruction|Unknown|Unknown instruction/
);
assert.throws(
    () => convertPythonToScratchText('print("not supported")', parseScratchText),
    /Unknown/
);
assert.throws(
    () => convertPythonToScratchText('if x > 0:\n    pass', parseScratchText),
    /Nieobsługiwana instrukcja Python/
);

console.log('Scratch Text/Python converter tests passed.');
