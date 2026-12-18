const assert = require('assert');
const {
    parseScratchText,
    runScratchText
} = require('../src-renderer-webpack/editor/gui/scratch-text-runtime');

const sample = [
    'KIEDY KLIKNIĘTO ZIELONĄ FLAGĘ',
    'POWTÓRZ 10 RAZY',
    '    PRZESUŃ O 10 KROKÓW',
    '    OBRÓĆ O 15 STOPNI',
    'KONIEC'
].join('\n');

const parsed = parseScratchText(sample);
assert.strictEqual(parsed.length, 1);
assert.strictEqual(parsed[0].type, 'repeat');
assert.strictEqual(parsed[0].count, 10);
assert.strictEqual(parsed[0].body.length, 2);

const invalidPrograms = [
    ['KONIEC', 1],
    ['POWTÓRZ 2 RAZY\nPRZESUŃ O 5 KROKÓW', 1],
    ['JEŻELI X > 0\nPOKAŻ', 1],
    ['NIEZNANA KOMENDA', 1],
    ['POWTÓRZ 1001 RAZY\nKONIEC', 1],
    ['KIEDY KLAWISZ SPACJA', 1],
    ['CZEKAJ 31 SEKUND', 1],
    ['USTAW ZMIENNĄ X NA 1', 1],
    ['POWTARZAJ AŻ X >= 10', 1],
    ['CZEKAJ AŻ x === 2', 1],
    ['POWIEDZ "nieznane \\q"', 1]
];

for (const [source, line] of invalidPrograms) {
    assert.throws(
        () => parseScratchText(source),
        error => error.line === line
    );
}

(async () => {
    const movement = parseScratchText([
        'USTAW X NA 0',
        'USTAW Y NA 0',
        'USTAW KIERUNEK NA 0',
        'POWTÓRZ 3 RAZY',
        '    PRZESUŃ O 10 KROKÓW',
        'KONIEC'
    ].join('\n'));
    const result = await runScratchText(movement);
    assert.ok(Math.abs(result.state.x) < 0.000001);
    assert.ok(Math.abs(result.state.y - 30) < 0.000001);

    const position = parseScratchText('IDŹ DO X 40 Y -25\nUSTAW KIERUNEK NA 450\nZMIENIAJ X O 10');
    const positionResult = await runScratchText(position);
    assert.strictEqual(positionResult.state.x, 50);
    assert.strictEqual(positionResult.state.y, -25);
    assert.strictEqual(positionResult.state.direction, 90);

    const nested = parseScratchText([
        'USTAW X NA 0',
        'POWTÓRZ 2 RAZY',
        '    ZMIENIAJ X O 1',
        '    JEŻELI X >= 1',
        '        POWIEDZ "nested"',
        '    KONIEC',
        'KONIEC'
    ].join('\n'));
    const nestedResult = await runScratchText(nested);
    assert.strictEqual(nestedResult.state.x, 2);
    assert.strictEqual(nestedResult.state.speech, 'nested');

    const cardinalDirections = [
        [0, 0, 10],
        [90, 10, 0],
        [180, 0, -10],
        [270, -10, 0]
    ];
    for (const [direction, expectedX, expectedY] of cardinalDirections) {
        const directional = await runScratchText(parseScratchText(
            'USTAW KIERUNEK NA ' + direction + '\nPRZESUŃ O 10 KROKÓW'
        ));
        assert.ok(Math.abs(directional.state.x - expectedX) < 0.000001);
        assert.ok(Math.abs(directional.state.y - expectedY) < 0.000001);
    }

    const variablesProgram = parseScratchText([
        'USTAW ZMIENNĄ punkty NA 2',
        'ZMIENIAJ ZMIENNĄ punkty O 3',
        'JEŻELI punkty >= 5',
        '    POWIEDZ "Wynik: {punkty}"',
        'W PRZECIWNYM RAZIE',
        '    POWIEDZ "Za mało"',
        'KONIEC'
    ].join('\n'));
    const variablesResult = await runScratchText(variablesProgram);
    assert.strictEqual(variablesResult.state.variables.punkty, 5);
    assert.strictEqual(variablesResult.state.speech, 'Wynik: 5');

    const variableReferences = await runScratchText(parseScratchText([
        'USTAW ZMIENNĄ pierwsza NA 4',
        'USTAW ZMIENNĄ druga NA pierwsza',
        'ZMIENIAJ ZMIENNĄ druga O pierwsza',
        'JEŻELI druga > pierwsza',
        '    POWIEDZ "Dwie wartości"',
        'KONIEC'
    ].join('\n')));
    assert.strictEqual(variableReferences.state.variables.druga, 8);
    assert.strictEqual(variableReferences.state.speech, 'Dwie wartości');

    const propertyReference = await runScratchText(parseScratchText([
        'USTAW X NA 25',
        'USTAW ZMIENNĄ zapisanaPozycja NA X',
        'JEŻELI zapisanaPozycja == X',
        '    POKAŻ',
        'KONIEC'
    ].join('\n')));
    assert.strictEqual(propertyReference.state.variables.zapisanaPozycja, 25);
    assert.strictEqual(propertyReference.state.visible, true);

    const unicodeVariable = await runScratchText(parseScratchText(
        'USTAW ZMIENNĄ żółwie NA 4\nPOWIEDZ "Liczba: {żółwie}"'
    ));
    assert.strictEqual(unicodeVariable.state.variables['żółwie'], 4);
    assert.strictEqual(unicodeVariable.state.speech, 'Liczba: 4');

    const missingVariable = await runScratchText(parseScratchText('JEŻELI nieznana == 0\nPOKAŻ\nKONIEC'));
    assert.strictEqual(missingVariable.state.visible, true);
    assert.strictEqual(missingVariable.state.variables.nieznana, undefined);

    const tooManyVariables = Array.from(
        {length: 101},
        (_, index) => 'USTAW ZMIENNĄ var' + index + ' NA ' + index
    ).join('\n');
    await assert.rejects(
        runScratchText(parseScratchText(tooManyVariables)),
        error => error.message.includes('100 local variables')
    );

    const repeatUntil = parseScratchText([
        'USTAW ZMIENNĄ licznik NA 0',
        'POWTARZAJ AŻ licznik >= 5',
        '    ZMIENIAJ ZMIENNĄ licznik O 1',
        'KONIEC'
    ].join('\n'));
    const repeatUntilResult = await runScratchText(repeatUntil);
    assert.strictEqual(repeatUntilResult.state.variables.licznik, 5);

    const immediateWait = await runScratchText(parseScratchText('USTAW X NA 10\nCZEKAJ AŻ X >= 10'));
    assert.strictEqual(immediateWait.state.x, 10);

    const waitingControl = {cancelled: false, cancelWait: null};
    const waiting = runScratchText(parseScratchText('CZEKAJ AŻ X > 100'), {control: waitingControl});
    await new Promise(resolve => setTimeout(resolve, 10));
    waitingControl.cancelled = true;
    if (waitingControl.cancelWait) waitingControl.cancelWait();
    await assert.rejects(waiting, error => error.cancelled === true);

    const conditional = parseScratchText([
        'USTAW X NA 12',
        'JEŻELI X > 10',
        '    POWIEDZ "OK"',
        'W PRZECIWNYM RAZIE',
        '    POWIEDZ "BŁĄD"',
        'KONIEC'
    ].join('\n'));
    const logs = [];
    const conditionalResult = await runScratchText(conditional, {
        onLog: entry => logs.push(entry.message)
    });
    assert.strictEqual(conditionalResult.state.speech, 'OK');
    assert.deepStrictEqual(logs, ['OK']);

    const projectVariables = {};
    const projectTarget = {
        x: 0,
        y: 0,
        direction: 90,
        size: 100,
        visible: true,
        lookupVariableById(id) {
            return projectVariables[id];
        },
        lookupOrCreateVariable(id, name) {
            const existing = Object.values(projectVariables).find(variable => variable.name === name);
            if (existing) return existing;
            projectVariables[id] = {id, name, type: '', value: 0, isCloud: false};
            return projectVariables[id];
        },
        lookupVariableByNameAndType(name, type) {
            return Object.values(projectVariables).find(variable => variable.name === name && variable.type === type);
        },
        setXY(x, y) {
            this.x = x;
            this.y = y;
        },
        setDirection(direction) {
            this.direction = direction;
        },
        setSize(size) {
            this.size = size;
        },
        setVisible(visible) {
            this.visible = visible;
        }
    };
    await runScratchText(parseScratchText([
        'USTAW ZMIENNĄ wspolnyWynik NA 7',
        'ZMIENIAJ ZMIENNĄ wspolnyWynik O 5'
    ].join('\n')), {target: projectTarget});
    assert.strictEqual(Object.values(projectVariables).length, 1);
    assert.strictEqual(Object.values(projectVariables)[0].value, 12);

    const sharedVariable = Object.values(projectVariables)[0];
    sharedVariable.value = '21';
    const readExistingVariable = await runScratchText(parseScratchText(
        'USTAW ZMIENNĄ odczyt NA wspolnyWynik'
    ), {target: projectTarget});
    assert.strictEqual(readExistingVariable.state.variables.odczyt, 21);

    sharedVariable.value = 0;
    const liveVariableStates = [];
    const waitForExternalVariable = runScratchText(parseScratchText(
        'CZEKAJ AŻ wspolnyWynik >= 3'
    ), {
        target: projectTarget,
        onState: state => liveVariableStates.push(state)
    });
    setTimeout(() => {
        sharedVariable.value = 3;
    }, 10);
    const externalVariableResult = await waitForExternalVariable;
    assert.strictEqual(externalVariableResult.state.variables.wspolnyWynik, 3);
    assert.strictEqual(liveVariableStates[liveVariableStates.length - 1].variables.wspolnyWynik, 3);

    const externalPositionTarget = {...projectTarget, x: 0};
    const waitForExternalPosition = runScratchText(parseScratchText('CZEKAJ AŻ X >= 15'), {
        target: externalPositionTarget
    });
    setTimeout(() => {
        externalPositionTarget.x = 15;
    }, 10);
    const externalPositionResult = await waitForExternalPosition;
    assert.strictEqual(externalPositionResult.state.x, 15);

    const cloudTarget = {
        ...projectTarget,
        lookupOrCreateVariable: () => ({name: 'cloudScore', value: 0, isCloud: true})
    };
    await assert.rejects(
        runScratchText(parseScratchText('USTAW ZMIENNĄ cloudScore NA 1'), {target: cloudTarget}),
        error => error.message.includes('cloud variables')
    );

    const target = {
        x: 5,
        y: 7,
        direction: 90,
        size: 100,
        visible: true,
        setXY(x, y) {
            this.x = x;
            this.y = y;
        },
        setDirection(direction) {
            this.direction = direction;
        },
        setSize(size) {
            this.size = size;
        },
        setVisible(visible) {
            this.visible = visible;
        }
    };
    const vmEvents = [];
    const vm = {
        runtime: {
            emit: (...args) => vmEvents.push(args)
        }
    };
    await runScratchText(parseScratchText([
        'USTAW X NA 35',
        'USTAW Y NA -15',
        'USTAW ROZMIAR NA 125',
        'POWIEDZ "Hello from Scratch Text"',
        'UKRYJ'
    ].join('\n')), {target, vm});
    assert.strictEqual(target.x, 35);
    assert.strictEqual(target.y, -15);
    assert.strictEqual(target.size, 125);
    assert.strictEqual(target.visible, false);
    assert.ok(vmEvents.some(event => event[0] === 'SAY' && event[3] === 'Hello from Scratch Text'));

    const escapedSpeech = await runScratchText(parseScratchText(
        'POWIEDZ "Powiedział: \\"tak\\" # dosłownie" # komentarz'
    ));
    assert.strictEqual(escapedSpeech.state.speech, 'Powiedział: "tak" # dosłownie');

    const escapedBackslash = await runScratchText(parseScratchText('POWIEDZ "C:\\\\folder"'));
    assert.strictEqual(escapedBackslash.state.speech, 'C:\\folder');

    const escapedNewline = await runScratchText(parseScratchText('POWIEDZ "linia 1\\nlinia 2"'));
    assert.strictEqual(escapedNewline.state.speech, 'linia 1\nlinia 2');

    const hashInText = parseScratchText('POWIEDZ "tekst # nie jest komentarzem" # komentarz');
    const hashResult = await runScratchText(hashInText);
    assert.strictEqual(hashResult.state.speech, 'tekst # nie jest komentarzem');

    const stoppedControl = {cancelled: true, cancelWait: null};
    await assert.rejects(
        runScratchText(parseScratchText('POKAŻ'), {control: stoppedControl}),
        error => error.cancelled === true
    );

    process.stdout.write('Scratch Text runtime tests passed.\n');
})().catch(error => {
    process.stderr.write(error.stack + '\n');
    process.exitCode = 1;
});
