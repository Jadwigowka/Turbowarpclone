const fail = (line, message) => {
    const error = new Error(message);
    error.line = line;
    throw error;
};

const pythonOperand = operand => {
    if (operand.type === 'number') return String(operand.value);
    if (operand.type === 'property') return operand.name;
    return operand.name;
};

const pythonCondition = condition => (
    pythonOperand(condition.left) + ' ' + condition.operator + ' ' + pythonOperand(condition.right)
);

const pythonString = value => JSON.stringify(value);

const scratchNodeToPython = (node, depth) => {
    const indent = '    '.repeat(depth);
    const line = value => indent + value;
    switch (node.type) {
    case 'repeat':
        return [line('for _ in range(' + node.count + '):')].concat(
            node.body.flatMap(child => scratchNodeToPython(child, depth + 1))
        );
    case 'repeatUntil':
        return [line('while not (' + pythonCondition(node.condition) + '):')].concat(
            node.body.flatMap(child => scratchNodeToPython(child, depth + 1))
        );
    case 'if': {
        const output = [line('if ' + pythonCondition(node.condition) + ':')];
        output.push(...node.consequent.flatMap(child => scratchNodeToPython(child, depth + 1)));
        if (node.alternate.length) {
            output.push(line('else:'));
            output.push(...node.alternate.flatMap(child => scratchNodeToPython(child, depth + 1)));
        }
        return output;
    }
    case 'move': return [line('move_steps(' + node.value + ')')];
    case 'turn': return [line('turn_degrees(' + node.value + ')')];
    case 'set': return [line('set_' + node.property + '(' + node.value + ')')];
    case 'change': return [line('change_' + node.property + '(' + node.value + ')')];
    case 'goTo': return [line('go_to(' + node.x + ', ' + node.y + ')')];
    case 'setVariable': return [line('set_variable(' + pythonString(node.name) + ', ' + pythonOperand(node.value) + ')')];
    case 'changeVariable': return [line('change_variable(' + pythonString(node.name) + ', ' + pythonOperand(node.value) + ')')];
    case 'say': return [line('say(' + pythonString(node.value) + (node.duration ? ', ' + node.duration : '') + ')')];
    case 'wait': return [line('wait(' + node.value + ')')];
    case 'show': return [line('show()')];
    case 'hide': return [line('hide()')];
    default: fail(node.line || 1, 'Nieobsługiwany typ instrukcji Scratch Text: ' + node.type);
    }
};

const convertScratchTextToPython = (source, parseScratchText) => {
    if (typeof parseScratchText !== 'function') throw new TypeError('Brak parsera Scratch Text.');
    const nodes = parseScratchText(source);
    if (!nodes.length) return '# Pusty skrypt Scratch\n';
    return '# TurboWarp Studio: Python equivalent of Scratch Text\n' +
        nodes.flatMap(node => scratchNodeToPython(node, 0)).join('\n') + '\n';
};

const parsePythonOperand = (source, line) => {
    const value = source.trim();
    if (/^-?\d+(?:\.\d+)?$/.test(value)) return {type: 'number', value: Number(value)};
    if (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(value)) {
        const builtins = {x: 'x', y: 'y', size: 'size', direction: 'direction'};
        return builtins[value] ? {type: 'property', name: builtins[value]} : {type: 'variable', name: value};
    }
    fail(line, 'Obsługiwane są tylko liczby, zmienne i właściwości x/y/size/direction.');
};

const parsePythonCondition = (source, line) => {
    const match = source.match(/^(.+?)\s*(>=|<=|==|!=|>|<)\s*(.+)$/);
    if (!match) fail(line, 'Nieobsługiwany warunek Python.');
    return {
        left: parsePythonOperand(match[1], line),
        operator: match[2],
        right: parsePythonOperand(match[3], line)
    };
};

const scratchOperand = operand => {
    if (operand.type === 'number') return String(operand.value);
    if (operand.type === 'property' && operand.name === 'size') return 'ROZMIAR';
    if (operand.type === 'property' && operand.name === 'direction') return 'KIERUNEK';
    return operand.name;
};
const scratchCondition = condition => (
    scratchOperand(condition.left) + ' ' + condition.operator + ' ' + scratchOperand(condition.right)
);

const pythonCall = (source, line) => {
    let match;
    match = source.match(/^move_steps\((-?\d+(?:\.\d+)?)\)$/);
    if (match) return {type: 'move', value: Number(match[1]), line};
    match = source.match(/^turn_degrees\((-?\d+(?:\.\d+)?)\)$/);
    if (match) return {type: 'turn', value: Number(match[1]), line};
    match = source.match(/^set_(x|y|size|direction)\((-?\d+(?:\.\d+)?)\)$/);
    if (match) return {type: 'set', property: match[1], value: Number(match[2]), line};
    match = source.match(/^change_(x|y|size|direction)\((-?\d+(?:\.\d+)?)\)$/);
    if (match) return {type: 'change', property: match[1], value: Number(match[2]), line};
    match = source.match(/^go_to\((-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\)$/);
    if (match) return {type: 'goTo', x: Number(match[1]), y: Number(match[2]), line};
    match = source.match(/^set_variable\(("(?:\\\\.|[^"\\\\])*"),\s*(.+)\)$/);
    if (match) return {type: 'setVariable', name: JSON.parse(match[1]), value: parsePythonOperand(match[2], line), line};
    match = source.match(/^change_variable\(("(?:\\\\.|[^"\\\\])*"),\s*(.+)\)$/);
    if (match) return {type: 'changeVariable', name: JSON.parse(match[1]), value: parsePythonOperand(match[2], line), line};
    match = source.match(/^say\(("(?:\\\\.|[^"\\\\])*")(?:,\s*(\d+(?:\.\d+)?))?\)$/);
    if (match) return {type: 'say', value: JSON.parse(match[1]), duration: Number(match[2] || 0), line};
    match = source.match(/^wait\((\d+(?:\.\d+)?)\)$/);
    if (match) return {type: 'wait', value: Number(match[1]), line};
    if (source === 'show()') return {type: 'show', line};
    if (source === 'hide()') return {type: 'hide', line};
    fail(line, 'Nieobsługiwana instrukcja Python: ' + source);
};

const scratchNodeToText = (node, depth) => {
    const indent = '    '.repeat(depth);
    const output = [];
    const push = value => output.push(indent + value);
    switch (node.type) {
    case 'repeat':
        push('POWTÓRZ ' + node.count + ' RAZY');
        node.body.forEach(child => output.push(...scratchNodeToText(child, depth + 1)));
        push('KONIEC');
        break;
    case 'repeatUntil':
        push('POWTARZAJ AŻ ' + scratchCondition(node.condition));
        node.body.forEach(child => output.push(...scratchNodeToText(child, depth + 1)));
        push('KONIEC');
        break;
    case 'if':
        push('JEŻELI ' + scratchCondition(node.condition));
        node.consequent.forEach(child => output.push(...scratchNodeToText(child, depth + 1)));
        if (node.alternate.length) {
            push('W PRZECIWNYM RAZIE');
            node.alternate.forEach(child => output.push(...scratchNodeToText(child, depth + 1)));
        }
        push('KONIEC');
        break;
    case 'move': push('PRZESUŃ O ' + node.value + ' KROKÓW'); break;
    case 'turn': push('OBRÓĆ O ' + node.value + ' STOPNI'); break;
    case 'set':
        if (node.property === 'size') push('USTAW ROZMIAR NA ' + node.value);
        else if (node.property === 'direction') push('USTAW KIERUNEK NA ' + node.value);
        else push('USTAW ' + node.property.toUpperCase() + ' NA ' + node.value);
        break;
    case 'change':
        push('ZMIENIAJ ' + (node.property === 'size' ? 'ROZMIAR' : node.property.toUpperCase()) + ' O ' + node.value);
        break;
    case 'goTo': push('IDŹ DO X ' + node.x + ' Y ' + node.y); break;
    case 'setVariable': push('USTAW ZMIENNĄ ' + node.name + ' NA ' + scratchOperand(node.value)); break;
    case 'changeVariable': push('ZMIENIAJ ZMIENNĄ ' + node.name + ' O ' + scratchOperand(node.value)); break;
    case 'say': push('POWIEDZ ' + JSON.stringify(node.value) + (node.duration ? ' PRZEZ ' + node.duration + ' SEKUND' : '')); break;
    case 'wait': push('CZEKAJ ' + node.value + ' SEKUND'); break;
    case 'show': push('POKAŻ'); break;
    case 'hide': push('UKRYJ'); break;
    default: fail(node.line || 1, 'Nieobsługiwany typ instrukcji Python: ' + node.type);
    }
    return output;
};

const convertPythonToScratchText = source => {
    const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
    const parseSequence = (start, indentation) => {
        const nodes = [];
        let index = start;
        while (index < lines.length) {
            const raw = lines[index];
            if (!raw.trim() || /^\s*#/.test(raw)) {
                index += 1;
                continue;
            }
            const leading = raw.match(/^ */)[0].length;
            const line = index + 1;
            if (leading < indentation) break;
            if (leading > indentation) fail(line, 'Nieoczekiwane wcięcie.');
            const statement = raw.trim();
            if (statement === 'else:') break;
            index += 1;
            let match = statement.match(/^for\s+_\s+in\s+range\((\d+)\):$/);
            if (match) {
                const body = parseSequence(index, indentation + 4);
                if (!body.nodes.length) fail(line, 'Pętla musi zawierać instrukcję.');
                nodes.push({type: 'repeat', count: Number(match[1]), body: body.nodes, line});
                index = body.index;
                continue;
            }
            match = statement.match(/^while\s+not\s+\((.+)\):$/);
            if (match) {
                const body = parseSequence(index, indentation + 4);
                if (!body.nodes.length) fail(line, 'Pętla musi zawierać instrukcję.');
                nodes.push({type: 'repeatUntil', condition: parsePythonCondition(match[1], line), body: body.nodes, line});
                index = body.index;
                continue;
            }
            match = statement.match(/^if\s+(.+):$/);
            if (match) {
                const consequent = parseSequence(index, indentation + 4);
                if (!consequent.nodes.length) fail(line, 'Blok if musi zawierać instrukcję.');
                index = consequent.index;
                let alternate = [];
                if (index < lines.length && lines[index].trim() === 'else:' &&
                    (lines[index].match(/^ */)[0].length === indentation)) {
                    const alternative = parseSequence(index + 1, indentation + 4);
                    if (!alternative.nodes.length) fail(line, 'Blok else musi zawierać instrukcję.');
                    alternate = alternative.nodes;
                    index = alternative.index;
                }
                nodes.push({
                    type: 'if',
                    condition: parsePythonCondition(match[1], line),
                    consequent: consequent.nodes,
                    alternate,
                    line
                });
                continue;
            }
            nodes.push(pythonCall(statement, line));
        }
        return {nodes, index};
    };
    const result = parseSequence(0, 0);
    if (result.index < lines.length) {
        const remaining = lines.slice(result.index).findIndex(line => line.trim() && !/^\s*#/.test(line));
        if (remaining !== -1) fail(result.index + remaining + 1, 'Nieobsługiwana struktura wcięć.');
    }
    return result.nodes.length
        ? result.nodes.flatMap(node => scratchNodeToText(node, 0)).join('\n') + '\n'
        : '# Pusty skrypt Scratch\n';
};

module.exports = {
    convertScratchTextToPython,
    convertPythonToScratchText
};
