const normalizePythonFile = file => {
    if (!file || typeof file.name !== 'string' || typeof file.code !== 'string') throw new TypeError('Nieprawidłowy plik Python.');
    const name = file.name.replace(/\.py$/i, '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('Nieobsługiwana nazwa modułu: ' + file.name + '.');
    return {name, fileName: file.name, code: file.code};
};

const compileProject = async (files, activeFileId, compileSource, wasmPath) => {
    if (!Array.isArray(files) || !files.length || files.length > 200) throw new Error('Projekt musi zawierać od 1 do 200 plików Python.');
    if (typeof compileSource !== 'function') throw new TypeError('Brak kompilatora MicroPython.');
    const normalized = files.map(normalizePythonFile);
    const names = new Set();
    for (const file of normalized) {
        if (names.has(file.name)) throw new Error('Powtarzająca się nazwa modułu: ' + file.name + '.');
        names.add(file.name);
    }
    const active = files.find(file => file.id === activeFileId) || files[0];
    const main = normalized.find(file => file.fileName.toLowerCase() === 'main.py') || normalizePythonFile({...active, name: 'main.py'});
    const modules = [main, ...normalized.filter(file => file.fileName !== main.fileName)];
    const compiled = [];
    for (const module of modules) {
        const result = await compileSource(module.fileName, module.code, undefined, wasmPath);
        if (!result || result.status !== 0 || !result.mpy) {
            const details = result && Array.isArray(result.err) ? result.err.join('\n') : '';
            throw new Error('Błąd kompilacji ' + module.fileName + (details ? ':\n' + details : '.'));
        }
        compiled.push({name: module.name === main.name ? 'main.mpy' : module.name + '.mpy', bytes: result.mpy});
    }
    return compiled;
};

module.exports = {compileProject};