const MAX_REPEAT = 1000;
const MAX_STEPS = 10000;
const MAX_WAIT_MS = 30000;
const MAX_VARIABLES = 100;
const RESERVED_VARIABLES = ['x', 'y', 'rozmiar', 'kierunek'];
let nextProjectVariableId = 0;

const fail = (line, message) => {
    const error = new Error(message);
    error.line = line;
    throw error;
};

const parseOperand = source => {
    const value = source.trim();
    if (/^-?\d+(?:\.\d+)?$/.test(value)) {
        return {type: 'number', value: Number(value)};
    }
    const name = value.toLocaleLowerCase();
    const builtins = {
        x: 'x',
        y: 'y',
        rozmiar: 'size',
        kierunek: 'direction'
    };
    return {
        type: builtins[name] ? 'property' : 'variable',
        name: builtins[name] || value
    };
};

const parseCondition = (source, line) => {
    const match = source.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*(>=|<=|==|!=|>|<)\s*(-?\d+(?:\.\d+)?|[\p{L}_][\p{L}\p{N}_]*)$/iu);
    if (!match) {
        fail(line, 'Condition must compare a sprite property or variable with a number or another variable.');
    }
    return {
        left: parseOperand(match[1]),
        operator: match[2],
        right: parseOperand(match[3])
    };
};

const decodeString = (value, line) => {
    let output = '';
    for (let index = 0; index < value.length; index += 1) {
        if (value[index] !== '\\') {
            output += value[index];
            continue;
        }
        index += 1;
        const escaped = value[index];
        const replacements = {
            '"': '"',
            '\\': '\\',
            n: '\n',
            r: '\r',
            t: '\t'
        };
        if (!Object.prototype.hasOwnProperty.call(replacements, escaped)) {
            fail(line, 'Supported string escapes are \\", \\\\, \\n, \\r, and \\t.');
        }
        output += replacements[escaped];
    }
    return output;
};

const parseCommand = (source, line) => {
    let match;

    match = source.match(/^PRZESUŃ\s+O\s+(-?\d+(?:\.\d+)?)\s+KROK(?:ÓW|I)$/i);
    if (match) return {type: 'move', value: Number(match[1]), line};

    match = source.match(/^OBRÓĆ\s+O\s+(-?\d+(?:\.\d+)?)\s+STOPNI(?:E|A)?$/i);
    if (match) return {type: 'turn', value: Number(match[1]), line};

    match = source.match(/^USTAW\s+X\s+NA\s+(-?\d+(?:\.\d+)?)$/i);
    if (match) return {type: 'set', property: 'x', value: Number(match[1]), line};

    match = source.match(/^USTAW\s+Y\s+NA\s+(-?\d+(?:\.\d+)?)$/i);
    if (match) return {type: 'set', property: 'y', value: Number(match[1]), line};

    match = source.match(/^USTAW\s+ROZMIAR\s+NA\s+(\d+(?:\.\d+)?)\s*%?$/i);
    if (match) return {type: 'set', property: 'size', value: Number(match[1]), line};

    match = source.match(/^USTAW\s+ZMIENNĄ\s+([\p{L}_][\p{L}\p{N}_]*)\s+NA\s+(-?\d+(?:\.\d+)?|[\p{L}_][\p{L}\p{N}_]*)$/iu);
    if (match) {
        if (match[1].length > 32 || RESERVED_VARIABLES.includes(match[1].toLocaleLowerCase())) {
            fail(line, 'Variable names must be at most 32 characters and cannot use built-in property names.');
        }
        return {type: 'setVariable', name: match[1], value: parseOperand(match[2]), line};
    }

    match = source.match(/^ZMIENIAJ\s+ZMIENNĄ\s+([\p{L}_][\p{L}\p{N}_]*)\s+O\s+(-?\d+(?:\.\d+)?|[\p{L}_][\p{L}\p{N}_]*)$/iu);
    if (match) {
        if (match[1].length > 32 || RESERVED_VARIABLES.includes(match[1].toLocaleLowerCase())) {
            fail(line, 'Variable names must be at most 32 characters and cannot use built-in property names.');
        }
        return {type: 'changeVariable', name: match[1], value: parseOperand(match[2]), line};
    }

    match = source.match(/^USTAW\s+KIERUNEK\s+NA\s+(-?\d+(?:\.\d+)?)$/i);
    if (match) return {type: 'set', property: 'direction', value: Number(match[1]), line};

    match = source.match(/^ZMIENIAJ\s+(X|Y|KIERUNEK|ROZMIAR)\s+O\s+(-?\d+(?:\.\d+)?)\s*%?$/i);
    if (match) {
        const property = match[1].toLowerCase() === 'kierunek' ? 'direction' : match[1].toLowerCase() === 'rozmiar' ? 'size' : match[1].toLowerCase();
        return {type: 'change', property, value: Number(match[2]), line};
    }

    match = source.match(/^IDŹ\s+DO\s+X\s+(-?\d+(?:\.\d+)?)\s+Y\s+(-?\d+(?:\.\d+)?)$/i);
    if (match) return {type: 'goTo', x: Number(match[1]), y: Number(match[2]), line};

    match = source.match(/^POWIEDZ\s+"((?:\\.|[^"\\])*)"(?:\s+PRZEZ\s+(\d+(?:\.\d+)?)\s+SEKUND(?:Ę|Y)?)?$/i);
    if (match) {
        const duration = match[2] === undefined ? 0 : Number(match[2]);
        if (duration > MAX_WAIT_MS / 1000) fail(line, 'Speech duration cannot exceed 30 seconds.');
        return {type: 'say', value: decodeString(match[1], line), duration, line};
    }

    match = source.match(/^CZEKAJ\s+AŻ\s+(.+)$/i);
    if (match) return {type: 'waitUntil', condition: parseCondition(match[1], line), line};

    match = source.match(/^CZEKAJ\s+(\d+(?:\.\d+)?)\s+SEKUND(?:Ę|Y)?$/i);
    if (match) {
        const duration = Number(match[1]);
        if (duration > MAX_WAIT_MS / 1000) fail(line, 'Wait duration cannot exceed 30 seconds.');
        return {type: 'wait', value: duration, line};
    }

    if (/^POKAŻ$/i.test(source)) return {type: 'show', line};
    if (/^UKRYJ$/i.test(source)) return {type: 'hide', line};

    fail(line, 'Unknown instruction: ' + source);
};

const stripComment = line => {
    let inString = false;
    for (let index = 0; index < line.length; index += 1) {
        if (line[index] === '\\' && inString) {
            index += 1;
            continue;
        }
        if (line[index] === '"') inString = !inString;
        if (line[index] === '#' && !inString) return line.slice(0, index);
    }
    return line;
};

const parseScratchText = source => {
    const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
    const parseSequence = (startIndex, nested) => {
        const nodes = [];
        let index = startIndex;

        while (index < lines.length) {
            const raw = lines[index];
            const line = index + 1;
            const instruction = stripComment(raw).trim();
            index += 1;

            if (!instruction) continue;
            if (/^KIEDY KLIKNIĘTO ZIELONĄ FLAGĘ$/i.test(instruction)) continue;
            if (/^KIEDY KLAWISZ\s+.+$/i.test(instruction)) {
                fail(line, 'Keyboard event scripts are not supported in this preview runtime yet.');
            }

            if (/^KONIEC$/i.test(instruction)) {
                if (!nested) fail(line, 'KONIEC has no matching block.');
                return {nodes, index, terminator: 'end'};
            }

            if (/^W PRZECIWNYM RAZIE$/i.test(instruction)) {
                if (!nested) fail(line, 'W PRZECIWNYM RAZIE must be inside JEŻELI.');
                return {nodes, index, terminator: 'else'};
            }

            let match = instruction.match(/^POWTARZAJ\s+AŻ\s+(.+)$/i);
            if (match) {
                const condition = parseCondition(match[1], line);
                const body = parseSequence(index, true);
                if (body.terminator !== 'end') fail(line, 'POWTARZAJ AŻ block is missing KONIEC.');
                nodes.push({type: 'repeatUntil', condition, body: body.nodes, line});
                index = body.index;
                continue;
            }

            match = instruction.match(/^POWTÓRZ\s+(\d+)\s+RAZY$/i);
            if (match) {
                const count = Number(match[1]);
                if (count > MAX_REPEAT) fail(line, 'A loop cannot repeat more than ' + MAX_REPEAT + ' times.');
                const body = parseSequence(index, true);
                if (body.terminator !== 'end') fail(line, 'POWTÓRZ block is missing KONIEC.');
                nodes.push({type: 'repeat', count, body: body.nodes, line});
                index = body.index;
                continue;
            }

            match = instruction.match(/^JEŻELI\s+(.+)$/i);
            if (match) {
                const condition = parseCondition(match[1], line);
                const consequent = parseSequence(index, true);
                let alternate = [];
                index = consequent.index;
                if (consequent.terminator === 'else') {
                    const alternative = parseSequence(index, true);
                    if (alternative.terminator !== 'end') fail(line, 'JEŻELI block is missing KONIEC.');
                    alternate = alternative.nodes;
                    index = alternative.index;
                } else if (consequent.terminator !== 'end') {
                    fail(line, 'JEŻELI block is missing KONIEC.');
                }
                nodes.push({type: 'if', condition, consequent: consequent.nodes, alternate, line});
                continue;
            }

            nodes.push(parseCommand(instruction, line));
        }

        return {nodes, index, terminator: null};
    };

    const result = parseSequence(0, false);
    return result.nodes;
};

const createInitialState = target => ({
    x: target ? target.x : 0,
    y: target ? target.y : 0,
    direction: target ? target.direction : 90,
    size: target ? target.size : 100,
    visible: target ? target.visible : true,
    speech: '',
    variables: Object.create(null)
});

const syncProjectVariable = (target, name, value, line) => {
    if (!target) return;
    if (typeof target.lookupOrCreateVariable !== 'function') {
        fail(line, 'The selected Scratch target cannot create project variables.');
    }
    let id;
    do {
        nextProjectVariableId += 1;
        id = 'scratchtext_' + Date.now().toString(36) + '_' + nextProjectVariableId;
    } while (typeof target.lookupVariableById === 'function' && target.lookupVariableById(id));
    const variable = target.lookupOrCreateVariable(id, name);
    if (!variable) fail(line, 'Could not create or find Scratch variable "' + name + '".');
    if (variable.isCloud) fail(line, 'Scratch Text does not write to cloud variables.');
    variable.value = value;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const toNumericValue = value => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
};

const resolveOperand = (operand, state) => {
    if (operand.type === 'number') return operand.value;
    if (operand.type === 'property') return state[operand.name];
    return Object.prototype.hasOwnProperty.call(state.variables, operand.name)
        ? state.variables[operand.name]
        : 0;
};

const evaluateCondition = (condition, state, resolve = operand => resolveOperand(operand, state)) => {
    const left = resolve(condition.left);
    const right = resolve(condition.right);
    switch (condition.operator) {
    case '>': return left > right;
    case '<': return left < right;
    case '>=': return left >= right;
    case '<=': return left <= right;
    case '==': return left === right;
    case '!=': return left !== right;
    default: return false;
    }
};

const runScratchText = async (program, options = {}) => {
    const control = options.control || {cancelled: false, cancelWait: null};
    const state = createInitialState(options.target);
    let steps = 0;
    let lastSpeech;

    const publishState = () => {
        if (options.onState) {
            options.onState({...state, variables: {...state.variables}});
        }
    };
    const emitState = () => {
        if (options.target) {
            options.target.setXY(state.x, state.y, true);
            options.target.setDirection(state.direction);
            options.target.setSize(state.size);
            options.target.setVisible(state.visible);
            if (options.vm && state.speech !== lastSpeech) {
                options.vm.runtime.emit('SAY', options.target, 'say', state.speech);
                lastSpeech = state.speech;
            }
        }
        publishState();
    };
    const log = (message, line) => {
        if (options.onLog) options.onLog({message, line});
    };
    const refreshTargetProperty = property => {
        if (!options.target) return;
        const value = Number(options.target[property]);
        if (Number.isFinite(value) && state[property] !== value) {
            state[property] = value;
            publishState();
        }
    };
    const resolveCurrentOperand = operand => {
        if (options.target && operand.type === 'variable' &&
            typeof options.target.lookupVariableByNameAndType === 'function') {
            const variable = options.target.lookupVariableByNameAndType(operand.name, '');
            if (variable && state.variables[operand.name] !== variable.value) {
                state.variables[operand.name] = variable.value;
                publishState();
            }
        } else if (options.target && operand.type === 'property') {
            refreshTargetProperty(operand.name);
        }
        return resolveOperand(operand, state);
    };
    const evaluateCurrentCondition = condition => {
        refreshTargetProperty('x');
        refreshTargetProperty('y');
        refreshTargetProperty('direction');
        refreshTargetProperty('size');
        return evaluateCondition(condition, state, resolveCurrentOperand);
    };
    const checkRunning = line => {
        if (control.cancelled) {
            const error = new Error('Execution stopped.');
            error.cancelled = true;
            error.line = line;
            throw error;
        }
        steps += 1;
        if (steps > MAX_STEPS) fail(line, 'Execution limit reached (' + MAX_STEPS + ' instructions).');
    };
    const wait = milliseconds => new Promise(resolve => {
        const duration = Math.min(MAX_WAIT_MS, Math.max(0, milliseconds));
        const timer = setTimeout(() => {
            control.cancelWait = null;
            resolve();
        }, duration);
        control.cancelWait = () => {
            clearTimeout(timer);
            control.cancelWait = null;
            resolve();
        };
    });

    const execute = async nodes => {
        for (const node of nodes) {
            checkRunning(node.line);
            switch (node.type) {
            case 'repeat':
                for (let index = 0; index < node.count; index += 1) {
                    checkRunning(node.line);
                    await execute(node.body);
                }
                break;
            case 'if':
                await execute(evaluateCurrentCondition(node.condition) ? node.consequent : node.alternate);
                break;
            case 'repeatUntil':
                while (!evaluateCurrentCondition(node.condition)) {
                    checkRunning(node.line);
                    await execute(node.body);
                }
                break;
            case 'move': {
                const radians = state.direction * Math.PI / 180;
                state.x = clamp(state.x + Math.sin(radians) * node.value, -220, 220);
                state.y = clamp(state.y + Math.cos(radians) * node.value, -140, 140);
                emitState();
                log('Moved ' + node.value + ' steps.', node.line);
                break;
            }
            case 'turn':
                state.direction = ((state.direction + node.value) % 360 + 360) % 360;
                emitState();
                log('Turned ' + node.value + ' degrees.', node.line);
                break;
            case 'set':
                if (node.property === 'size') {
                    state.size = clamp(node.value, 10, 300);
                } else if (node.property === 'direction') {
                    state.direction = ((node.value % 360) + 360) % 360;
                } else {
                    state[node.property] = clamp(node.value, node.property === 'x' ? -220 : -140, node.property === 'x' ? 220 : 140);
                }
                emitState();
                break;
            case 'change':
                if (node.property === 'size') {
                    state.size = clamp(state.size + node.value, 10, 300);
                } else if (node.property === 'direction') {
                    state.direction = ((state.direction + node.value) % 360 + 360) % 360;
                } else {
                    const limit = node.property === 'x' ? 220 : 140;
                    state[node.property] = clamp(state[node.property] + node.value, -limit, limit);
                }
                emitState();
                break;
            case 'setVariable':
                if (!Object.prototype.hasOwnProperty.call(state.variables, node.name) && Object.keys(state.variables).length >= MAX_VARIABLES) {
                    fail(node.line, 'A script can use up to ' + MAX_VARIABLES + ' local variables.');
                }
                state.variables[node.name] = toNumericValue(resolveCurrentOperand(node.value));
                syncProjectVariable(options.target, node.name, state.variables[node.name], node.line);
                emitState();
                log(node.name + ' = ' + node.value, node.line);
                break;
            case 'changeVariable':
                if (!Object.prototype.hasOwnProperty.call(state.variables, node.name) && Object.keys(state.variables).length >= MAX_VARIABLES) {
                    fail(node.line, 'A script can use up to ' + MAX_VARIABLES + ' local variables.');
                }
                state.variables[node.name] = toNumericValue(state.variables[node.name]) + toNumericValue(resolveCurrentOperand(node.value));
                syncProjectVariable(options.target, node.name, state.variables[node.name], node.line);
                emitState();
                log(node.name + ' = ' + state.variables[node.name], node.line);
                break;
            case 'goTo':
                state.x = clamp(node.x, -220, 220);
                state.y = clamp(node.y, -140, 140);
                emitState();
                log('Moved to X ' + state.x + ', Y ' + state.y + '.', node.line);
                break;
            case 'show':
                state.visible = true;
                emitState();
                break;
            case 'hide':
                state.visible = false;
                emitState();
                break;
            case 'say':
                state.speech = node.value.replace(/\{([\p{L}_][\p{L}\p{N}_]*)\}/gu, (placeholder, name) =>
                    String(resolveCurrentOperand({type: 'variable', name}))
                );
                emitState();
                log(state.speech, node.line);
                if (node.duration > 0) {
                    await wait(node.duration * 1000);
                    state.speech = '';
                    emitState();
                }
                break;
            case 'waitUntil': {
                const startedAt = Date.now();
                while (!evaluateCurrentCondition(node.condition)) {
                    checkRunning(node.line);
                    const remaining = MAX_WAIT_MS - (Date.now() - startedAt);
                    if (remaining <= 0) fail(node.line, 'Wait until condition timed out after 30 seconds.');
                    await wait(Math.min(50, remaining));
                }
                break;
            }
            case 'wait':
                await wait(node.value * 1000);
                break;
            default:
                fail(node.line, 'Unsupported instruction: ' + node.type);
            }
        }
    };

    try {
        emitState();
        await execute(program);
        return {state, steps, cancelled: control.cancelled};
    } finally {
        if (control.cancelled && options.vm && options.target) {
            options.vm.runtime.emit('SAY', options.target, 'say', '');
        }
    }
};

module.exports = {
    createInitialState,
    parseScratchText,
    runScratchText
};
