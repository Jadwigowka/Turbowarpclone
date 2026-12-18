import React, {useEffect, useMemo, useRef, useState} from 'react';
import styles from './spike-workspace.css';
import spikeTemplates from './spike-templates';
import pybricksUsb from './pybricks-usb';
import pybricksProgram from './pybricks-program';
import pybricksCompiler from './pybricks-compiler';
import {loadWorkspaceData, saveWorkspaceData, PROJECT_CHANGE_EVENT} from './project-store';
import {compile as compileMpyV6} from '@pybricks/mpy-cross-v6';
import mpyCrossWasm from '@pybricks/mpy-cross-v6/build/mpy-cross-v6.wasm';

const Prism = require('prismjs');
require('prismjs/components/prism-clike');
require('prismjs/components/prism-python');

const {createTemplate, ports, templates} = spikeTemplates;
const {PybricksUsbTransport, PybricksBleTransport} = pybricksUsb;
const {createMultiMpy6} = pybricksProgram;
const {compileProject} = pybricksCompiler;

const STORAGE_KEY = 'turbowarp-studio:spike-workspace';
const initialSettings = {
    hubType: 'PrimeHub',
    leftPort: 'A',
    rightPort: 'B',
    sensorPort: 'C',
    leftDirection: 'COUNTERCLOCKWISE',
    rightDirection: 'CLOCKWISE'
};

const normalizeSettings = candidate => ({
    hubType: ['PrimeHub', 'EssentialHub'].includes(candidate.hubType) ? candidate.hubType : initialSettings.hubType,
    leftPort: ports.includes(candidate.leftPort) ? candidate.leftPort : initialSettings.leftPort,
    rightPort: ports.includes(candidate.rightPort) ? candidate.rightPort : initialSettings.rightPort,
    sensorPort: ports.includes(candidate.sensorPort) ? candidate.sensorPort : initialSettings.sensorPort,
    leftDirection: ['CLOCKWISE', 'COUNTERCLOCKWISE'].includes(candidate.leftDirection)
        ? candidate.leftDirection
        : initialSettings.leftDirection,
    rightDirection: ['CLOCKWISE', 'COUNTERCLOCKWISE'].includes(candidate.rightDirection)
        ? candidate.rightDirection
        : initialSettings.rightDirection
});

const defaultFiles = () => [{
    id: 'main',
    name: 'main.py',
    code: createTemplate('motors', initialSettings)
}];

const readSavedWorkspace = () => {
    try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (!saved) return null;
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.files) && parsed.files.length &&
            parsed.files.every(file => file && typeof file.id === 'string' &&
                typeof file.name === 'string' && typeof file.code === 'string')) {
            return parsed;
        }
        if (typeof parsed.code === 'string') {
            return {
                files: [{id: 'main', name: 'main.py', code: parsed.code}],
                activeFileId: 'main',
                settings: parsed.settings,
                selectedTemplate: parsed.selectedTemplate
            };
        }
        return null;
    } catch (error) {
        return null;
    }
};

const appendOutput = (setOutput, value) => {
    setOutput(current => (current + String(value)).slice(-30000));
};

const SpikeWorkspace = () => {
    const saved = useMemo(readSavedWorkspace, []);
    const [settings, setSettings] = useState(normalizeSettings(saved && saved.settings ? saved.settings : initialSettings));
    const [selectedTemplate, setSelectedTemplate] = useState(
        saved && templates.some(template => template.id === saved.selectedTemplate)
            ? saved.selectedTemplate
            : 'motors'
    );
    const [files, setFiles] = useState(saved && saved.files ? saved.files : defaultFiles());
    const [projectHydrated, setProjectHydrated] = useState(false);
    const initialProjectLoad = useRef(true);
    const [activeFileId, setActiveFileId] = useState(
        saved && saved.files && saved.files.some(file => file.id === saved.activeFileId)
            ? saved.activeFileId
            : saved && saved.files && saved.files.length
                ? saved.files[0].id
                : 'main'
    );
    const [message, setMessage] = useState('Projekt zapisuje się lokalnie automatycznie.');
    const [savedStatus, setSavedStatus] = useState(true);
    const [connectionState, setConnectionState] = useState('disconnected');
    const [deviceInfo, setDeviceInfo] = useState(null);
    const [hubStatus, setHubStatus] = useState(null);
    const [output, setOutput] = useState('Pybricks Console\nGotowy. Połącz Hub przez USB, aby uruchomić REPL.\n');
    const [terminalInput, setTerminalInput] = useState('');
    const [terminalVisible, setTerminalVisible] = useState(true);
    const [showConfiguration, setShowConfiguration] = useState(false);
    const [isRunning, setIsRunning] = useState(false);
    const [compiledFiles, setCompiledFiles] = useState([]);
    const [uploadSlot, setUploadSlot] = useState(0);
    const [uploadProgress, setUploadProgress] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [compiling, setCompiling] = useState(false);
    const editorRef = useRef(null);
    const highlightRef = useRef(null);
    const lineNumberRef = useRef(null);
    const fileInputRef = useRef(null);
    const projectInputRef = useRef(null);
    const mpyInputRef = useRef(null);
    const transportRef = useRef(null);

    const activeFile = files.find(file => file.id === activeFileId) || files[0];
    const code = activeFile ? activeFile.code : '';

    const highlightedCode = useMemo(
        () => Prism.highlight(code, Prism.languages.python, 'python'),
        [code]
    );
    const visibleLines = useMemo(
        () => Array.from({length: code.split('\n').length}, (_, index) => index + 1),
        [code]
    );

    useEffect(() => {
        let cancelled = false;
        const hydrateProject = async () => {
            try {
                const workspace = await loadWorkspaceData('spike');
                if (cancelled) return;
                if (workspace && Array.isArray(workspace.files) && workspace.files.length) {
                    setSettings(normalizeSettings(workspace.settings || initialSettings));
                    setSelectedTemplate(templates.some(template => template.id === workspace.selectedTemplate)
                        ? workspace.selectedTemplate
                        : 'motors');
                    setFiles(workspace.files);
                    setActiveFileId(workspace.files.some(file => file.id === workspace.activeFileId)
                        ? workspace.activeFileId
                        : workspace.files[0].id);
                } else if (!initialProjectLoad.current) {
                    setSettings(initialSettings);
                    setSelectedTemplate('motors');
                    setFiles(defaultFiles());
                    setActiveFileId('main');
                }
                initialProjectLoad.current = false;
            } catch (error) {
                setSavedStatus(false);
                setMessage('Nie można wczytać projektu: ' + error.message);
            } finally {
                if (!cancelled) setProjectHydrated(true);
            }
        };
        hydrateProject();
        const handleProjectChange = () => {
            setProjectHydrated(false);
            hydrateProject();
        };
        window.addEventListener(PROJECT_CHANGE_EVENT, handleProjectChange);
        return () => {
            cancelled = true;
            window.removeEventListener(PROJECT_CHANGE_EVENT, handleProjectChange);
        };
    }, []);

    useEffect(() => {
        if (!projectHydrated) return;
        const snapshot = {settings, selectedTemplate, files, activeFileId};
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
        } catch (error) {
            // IndexedDB is the primary project store.
        }
        saveWorkspaceData('spike', snapshot).then(() => {
            setSavedStatus(true);
        }).catch(error => {
            setSavedStatus(false);
            setMessage('Nie można zapisać projektu: ' + error.message);
        });
    }, [settings, selectedTemplate, files, activeFileId, projectHydrated]);

    useEffect(() => () => {
        if (transportRef.current) transportRef.current.disconnect().catch(() => {});
    }, []);

    const updateSetting = (key, value) => {
        setSettings(current => ({...current, [key]: value}));
    };

    const updateSourceFiles = updater => {
        setFiles(updater);
        setCompiledFiles([]);
        setUploadProgress(null);
    };

    const updateCode = value => {
        updateSourceFiles(current => current.map(file =>
            file.id === activeFileId ? {...file, code: value} : file
        ));
    };

    const loadTemplate = () => {
        if ((selectedTemplate === 'motors' || selectedTemplate === 'drivebase') &&
            settings.leftPort === settings.rightPort) {
            setMessage('Wybierz dwa różne porty dla silników.');
            return;
        }
        try {
            updateCode(createTemplate(selectedTemplate, settings));
            setMessage('Wczytano przykład: ' + templates.find(item => item.id === selectedTemplate).name + '.');
        } catch (error) {
            setMessage(error.message);
        }
    };

    const createFile = () => {
        const proposed = window.prompt('Nazwa nowego pliku:', 'program.py');
        if (!proposed) return;
        const name = proposed.trim();
        if (files.length >= 200) {
            setMessage('Projekt może zawierać maksymalnie 200 plików.');
            return;
        }
        if (!/^[\w.-]+\.py$/i.test(name)) {
            setMessage('Nazwa musi być poprawną nazwą pliku zakończoną .py.');
            return;
        }
        if (files.some(file => file.name.toLowerCase() === name.toLowerCase())) {
            setMessage('Plik o takiej nazwie już istnieje.');
            return;
        }
        const id = 'file-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        updateSourceFiles(current => [...current, {id, name, code: ''}]);
        setActiveFileId(id);
        setMessage('Utworzono ' + name + '.');
    };

    const renameFile = file => {
        const proposed = window.prompt('Nowa nazwa pliku:', file.name);
        if (!proposed) return;
        const name = proposed.trim();
        if (!/^[\w.-]+\.py$/i.test(name)) {
            setMessage('Nazwa musi być poprawną nazwą pliku zakończoną .py.');
            return;
        }
        if (files.some(item => item.id !== file.id && item.name.toLowerCase() === name.toLowerCase())) {
            setMessage('Plik o takiej nazwie już istnieje.');
            return;
        }
        updateSourceFiles(current => current.map(item => item.id === file.id ? {...item, name} : item));
    };

    const deleteFile = file => {
        if (files.length === 1) {
            setMessage('Projekt musi zawierać co najmniej jeden plik.');
            return;
        }
        if (!window.confirm('Usunąć plik ' + file.name + '?')) return;
        const next = files.filter(item => item.id !== file.id);
        updateSourceFiles(next);
        if (activeFileId === file.id) setActiveFileId(next[0].id);
    };

    const exportFile = () => {
        if (!activeFile) return;
        const blob = new Blob([code], {type: 'text/x-python;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = activeFile.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setMessage('Wyeksportowano ' + activeFile.name + '.');
    };

    const exportProject = () => {
        const project = {
            format: 'pybricks-studio-project',
            version: 1,
            activeFileId,
            settings,
            selectedTemplate,
            files
        };
        const content = JSON.stringify(project, null, 2);
        if (content.length > 5 * 1024 * 1024) {
            setMessage('Projekt przekracza limit 5 MB.');
            return;
        }
        const blob = new Blob([content], {type: 'application/json;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'pybricks-project.pyproj';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setMessage('Wyeksportowano cały projekt.');
    };

    const importProject = event => {
        const selected = event.target.files && event.target.files[0];
        if (!selected) return;
        if (selected.size > 5 * 1024 * 1024) {
            setMessage('Projekt przekracza limit 5 MB.');
            event.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const project = JSON.parse(String(reader.result || ''));
                if (!project || project.format !== 'pybricks-studio-project' ||
                    project.version !== 1 || !Array.isArray(project.files) ||
                    project.files.length < 1 || project.files.length > 200) {
                    throw new Error('Nieprawidłowy format projektu.');
                }
                const names = new Set();
                const imported = project.files.map((file, index) => {
                    if (!file || typeof file.name !== 'string' ||
                        typeof file.code !== 'string' || !/^[\w.-]+\.py$/i.test(file.name)) {
                        throw new Error('Projekt zawiera nieprawidłowy plik.');
                    }
                    const name = file.name.trim();
                    const normalized = name.toLowerCase();
                    if (names.has(normalized)) throw new Error('Projekt zawiera powtarzające się nazwy plików.');
                    names.add(normalized);
                    return {id: 'import-' + (index + 1), name, code: file.code};
                });
                const nextActive = imported[project.files.findIndex(file => file.id === project.activeFileId)] ||
                    imported[0];
                updateSourceFiles(imported);
                setActiveFileId(nextActive.id);
                setSettings(normalizeSettings(project.settings || initialSettings));
                setSelectedTemplate(templates.some(template => template.id === project.selectedTemplate)
                    ? project.selectedTemplate
                    : 'motors');
                setMessage('Zaimportowano projekt (' + imported.length + ' plików).');
            } catch (error) {
                setMessage(error.message || 'Nie udało się otworzyć projektu.');
            }
        };
        reader.onerror = () => setMessage('Nie udało się odczytać projektu.');
        reader.readAsText(selected);
        event.target.value = '';
    };

    const importFile = event => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        if (files.length >= 200) {
            setMessage('Projekt może zawierać maksymalnie 200 plików.');
            event.target.value = '';
            return;
        }
        if (!file.name.toLowerCase().endsWith('.py')) {
            setMessage('Można importować pliki .py.');
            event.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const baseName = file.name.replace(/\.py$/i, '');
            let name = file.name;
            let suffix = 1;
            while (files.some(item => item.name.toLowerCase() === name.toLowerCase())) {
                name = baseName + '-imported-' + suffix + '.py';
                suffix += 1;
            }
            const id = 'file-' + Date.now().toString(36);
            updateSourceFiles(current => [...current, {id, name, code: String(reader.result || '')}]);
            setActiveFileId(id);
            setMessage('Zaimportowano ' + name + '.');
        };
        reader.onerror = () => setMessage('Nie udało się odczytać pliku.');
        reader.readAsText(file);
        event.target.value = '';
    };

    const importMpyFiles = async event => {
        const selected = Array.from(event.target.files || []);
        if (!selected.length) return;
        if (selected.length > 200) {
            setMessage('Można wczytać maksymalnie 200 plików MPY.');
            event.target.value = '';
            return;
        }
        if (selected.reduce((total, file) => total + file.size, 0) > 5 * 1024 * 1024) {
            setMessage('Łączny rozmiar plików MPY nie może przekraczać 5 MB.');
            event.target.value = '';
            return;
        }
        try {
            const imported = await Promise.all(selected.map(async file => ({
                name: file.name,
                bytes: new Uint8Array(await file.arrayBuffer())
            })));
            createMultiMpy6(imported);
            setCompiledFiles(imported);
            setMessage('Wczytano ' + imported.length + ' plików MPY ABI 6. Wymagany jest main.mpy.');
        } catch (error) {
            setCompiledFiles([]);
            setMessage(error.message || 'Nie udało się wczytać plików MPY.');
        }
        event.target.value = '';
    };

    const copyCode = async () => {
        try {
            if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard API unavailable');
            await navigator.clipboard.writeText(code);
            setMessage('Kod skopiowany do schowka.');
        } catch (error) {
            setMessage('Schowek jest niedostępny. Użyj eksportu pliku .py.');
        }
    };

    const connectHub = async (mode, rememberedOnly = false) => {
        if (connectionState === 'connecting' || connectionState === 'connected') return;
        setConnectionState('connecting');
        setMessage(mode === 'bluetooth' ? 'Otwieranie selektora Bluetooth...' : 'Otwieranie selektora urządzeń USB...');
        const Transport = mode === 'bluetooth' ? PybricksBleTransport : PybricksUsbTransport;
        const transport = new Transport({
            onEvent: event => {
                if (event.type === 'stdout') appendOutput(setOutput, event.text);
                if (event.type === 'upload-progress') setUploadProgress(event);
                if (event.type === 'upload-complete') {
                    setUploadProgress({loaded: event.size, total: event.size});
                    setIsRunning(true);
                    setMessage('Wysłano i uruchomiono program w slocie ' + event.slot + '.');
                }
                if (event.type === 'status') {
                    setHubStatus(event);
                    setIsRunning(Boolean(event.flags & (1 << 6)));
                }
                if (event.type === 'repl-started') appendOutput(setOutput, '\n[REPL uruchomiony]\n');
                if (event.type === 'disconnected') {
                    setConnectionState('disconnected');
                    setDeviceInfo(null);
                    setHubStatus(null);
                    setIsRunning(false);
                    setUploading(false);
                    setUploadProgress(null);
                    appendOutput(setOutput, '\n[Hub odłączony]\n');
                }
                if (event.type === 'error') appendOutput(setOutput, '\n[HUB] ' + event.error + '\n');
            }
        });
        transportRef.current = transport;
        try {
            const info = rememberedOnly && typeof transport.connectKnownDevice === 'function'
                ? await transport.connectKnownDevice()
                : await transport.connect();
            setDeviceInfo(info);
            setSettings(current => ({
                ...current,
                hubType: info.hubType || (info.productId === 0x000d ? 'EssentialHub' : 'PrimeHub')
            }));
            setConnectionState('connected');
            setMessage('Połączono z ' + (info.name || info.productName) + '.');
            appendOutput(setOutput, '\n[Połączono] ' + (info.name || info.productName) +
                ' | firmware ' + info.firmwareVersion + ' | Pybricks ' + info.softwareVersion + '\n');
            return transport;
        } catch (error) {
            setConnectionState('disconnected');
            setMessage(error.message || 'Nie udało się połączyć z Hubem.');
            appendOutput(setOutput, '\n[Błąd połączenia] ' + (error.message || error) + '\n');
            transportRef.current = null;
            return null;
        }
    };

    const plugAndPlay = async () => {
        if (connectionState === 'connecting' || compiling || uploading) return;
        setMessage('Wyszukiwanie wcześniej połączonego Huba...');
        let connectedTransport = connectionState === 'connected' ? transportRef.current : null;
        if (!connectedTransport) connectedTransport = await connectHub('usb', true);
        if (!connectedTransport) connectedTransport = await connectHub('bluetooth', true);
        if (!connectedTransport) {
            setMessage('Wybierz Hub USB w oknie systemowym.');
            connectedTransport = await connectHub('usb');
        }
        if (!connectedTransport) return;
        if (!connectedTransport.lastInfo?.capabilities?.supportsMultiMpy6) {
            setMessage('Hub jest połączony, ale jego firmware nie obsługuje programów Multi-MPY6.');
            return;
        }
        await compileAndUploadProgram(connectedTransport);
    };

    const disconnectHub = async () => {
        if (!transportRef.current) return;
        setConnectionState('disconnecting');
        try {
            await transportRef.current.disconnect();
        } catch (error) {
            setMessage('Błąd rozłączania: ' + error.message);
        }
        transportRef.current = null;
        setConnectionState('disconnected');
        setDeviceInfo(null);
        setHubStatus(null);
    };

    const startRepl = async () => {
        if (!transportRef.current || connectionState !== 'connected') {
            setMessage('Najpierw połącz Hub.');
            return;
        }
        try {
            await transportRef.current.startRepl();
            setIsRunning(true);
            setMessage('Uruchomiono REPL na Hubie.');
            appendOutput(setOutput, '\n[Żądanie uruchomienia REPL wysłane]\n');
        } catch (error) {
            setMessage(error.message);
            appendOutput(setOutput, '\n[Błąd REPL] ' + error.message + '\n');
        }
    };

    const runProgram = async () => {
        if (!transportRef.current || connectionState !== 'connected') {
            setMessage('Najpierw połącz Hub przez USB.');
            return;
        }
        try {
            await transportRef.current.startRepl();
            setIsRunning(true);
            await new Promise(resolve => setTimeout(resolve, 350));
            await transportRef.current.writeStdin('exec(' + JSON.stringify(code) + ')\r\n');
            setMessage('Wysłano ' + (activeFile ? activeFile.name : 'program') + ' do REPL.');
            appendOutput(setOutput, '\n[Wysłano program: ' + (activeFile ? activeFile.name : 'main.py') + ']\n');
        } catch (error) {
            setMessage(error.message);
            appendOutput(setOutput, '\n[Błąd uruchamiania] ' + error.message + '\n');
        }
    };

    const compileAndUploadProgram = async (connectedTransport = null) => {
        const transport = connectedTransport || transportRef.current;
        if (!transport || !transport.connected) { setMessage('Najpierw połącz Hub.'); return; }
        if (compiling || uploading) return;
        setCompiling(true);
        setMessage('Kompilowanie projektu do MPY ABI 6...');
        appendOutput(setOutput, '\n[Kompilacja MPY ABI 6 rozpoczęta]\n');
        try {
            const result = await compileProject(files, activeFileId, compileMpyV6, mpyCrossWasm);
            const packageBytes = createMultiMpy6(result);
            setCompiledFiles(result);
            setCompiling(false);
            setUploading(true);
            setUploadProgress({loaded:0,total:packageBytes.byteLength});
            setMessage('Kompilacja zakończona. Wysyłanie programu...');
            await transport.uploadProgram(packageBytes, Number(uploadSlot));
        } catch (error) { setMessage(error.message || 'Błąd kompilacji lub wysyłania.'); appendOutput(setOutput, '\n[Błąd] '+(error.message || error)+'\n'); }
        finally { setCompiling(false); setUploading(false); }
    };
    const uploadCompiledProgram = async () => {
        if (!transportRef.current || connectionState !== 'connected') {
            setMessage('Najpierw połącz Hub.');
            return;
        }
        if (!compiledFiles.length) {
            setMessage('Wczytaj skompilowane pliki .mpy.');
            return;
        }
        try {
            const packageBytes = createMultiMpy6(compiledFiles);
            setUploading(true);
            setUploadProgress({loaded: 0, total: packageBytes.byteLength});
            setMessage('Wysyłanie programu do Huba...');
            appendOutput(setOutput, '\n[Pakiet Multi-MPY6: ' + packageBytes.byteLength + ' B]\n');
            await transportRef.current.uploadProgram(packageBytes, Number(uploadSlot));
        } catch (error) {
            setMessage(error.message || 'Nie udało się wysłać programu.');
            appendOutput(setOutput, '\n[Błąd wysyłania programu] ' + (error.message || error) + '\n');
        } finally {
            setUploading(false);
        }
    };

    const startPortView = async () => {
        if (!transportRef.current || connectionState !== 'connected') return;
        try {
            await transportRef.current.startPortView();
            setIsRunning(true);
            setMessage('Uruchomiono wbudowany Port View.');
            appendOutput(setOutput, '\n[Uruchomiono Port View na Hubie]\n');
        } catch (error) {
            setMessage(error.message);
            appendOutput(setOutput, '\n[Błąd Port View] ' + error.message + '\n');
        }
    };

    const calibrateImu = async () => {
        if (!transportRef.current || connectionState !== 'connected') return;
        try {
            await transportRef.current.calibrateImu();
            setIsRunning(true);
            setMessage('Uruchomiono kalibrację IMU.');
            appendOutput(setOutput, '\n[Uruchomiono kalibrację IMU]\n');
        } catch (error) {
            setMessage(error.message);
            appendOutput(setOutput, '\n[Błąd kalibracji IMU] ' + error.message + '\n');
        }
    };

    const stopProgram = async () => {
        if (!transportRef.current || connectionState !== 'connected') return;
        try {
            await transportRef.current.stopProgram();
            setIsRunning(false);
            setMessage('Wysłano polecenie zatrzymania programu.');
            appendOutput(setOutput, '\n[Wysłano STOP]\n');
        } catch (error) {
            setMessage(error.message);
            appendOutput(setOutput, '\n[Błąd STOP] ' + error.message + '\n');
        }
    };

    const sendTerminalInput = async event => {
        event.preventDefault();
        if (!terminalInput.trim()) return;
        const input = terminalInput;
        setTerminalInput('');
        appendOutput(setOutput, '>>> ' + input + '\n');
        try {
            if (!transportRef.current || connectionState !== 'connected') throw new Error('Terminal wymaga połączonego Huba.');
            await transportRef.current.writeStdin(input + '\r\n');
        } catch (error) {
            appendOutput(setOutput, '[Błąd] ' + error.message + '\n');
            setMessage(error.message);
        }
    };

    const handleEditorScroll = event => {
        const editor = event.currentTarget;
        if (highlightRef.current) {
            highlightRef.current.scrollTop = editor.scrollTop;
            highlightRef.current.scrollLeft = editor.scrollLeft;
        }
        if (lineNumberRef.current) lineNumberRef.current.scrollTop = editor.scrollTop;
    };

    const handleEditorKeyDown = event => {
        if (event.key === 'Tab') {
            event.preventDefault();
            const editor = editorRef.current;
            if (!editor) return;
            const start = editor.selectionStart;
            const end = editor.selectionEnd;
            updateCode(code.slice(0, start) + '    ' + code.slice(end));
            requestAnimationFrame(() => {
                editor.focus();
                editor.setSelectionRange(start + 4, start + 4);
            });
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            setMessage('Projekt zapisany lokalnie.');
        }
    };

    const duplicateMotorPorts = settings.leftPort === settings.rightPort &&
        (selectedTemplate === 'motors' || selectedTemplate === 'drivebase');

    return (
        <div className={styles.spikeWorkspace}>
            <header className={styles.header}>
                <div className={styles.brand}>
                    <div className={styles.eyebrow}>PYBRICKS DEVELOPMENT ENVIRONMENT</div>
                    <h1>LEGO SPIKE</h1>
                    <p>Programowanie hubów LEGO przez Pybricks MicroPython</p>
                </div>
                <div className={styles.headerActions}>
                    <span className={connectionState === 'connected' ? styles.connectedBadge : styles.disconnectedBadge}>
                        <span/>
                        {connectionState === 'connected' ? 'HUB CONNECTED' : connectionState === 'connecting' ? 'CONNECTING' : connectionState === 'disconnecting' ? 'DISCONNECTING' : 'NO HUB'}
                    </span>
                    {connectionState === 'connected' ? (
                        <button type="button" className={styles.connectButton} onClick={disconnectHub}>Rozłącz</button>
                    ) : (
                        <>
                            <button type="button" className={styles.connectButton} onClick={() => connectHub('usb')} disabled={connectionState === 'connecting'}>
                                {connectionState === 'connecting' ? 'Łączenie...' : 'Połącz USB'}
                            </button>
                            <button type="button" className={styles.connectButton} onClick={() => connectHub('bluetooth')} disabled={connectionState === 'connecting'}>
                                Bluetooth
                            </button>
                        </>
                    )}
                </div>
            </header>

            <section className={styles.toolbar}>
                <div className={styles.toolbarGroup}>
                    <button type="button" onClick={createFile}>+ Plik</button>
                    <button type="button" onClick={() => fileInputRef.current && fileInputRef.current.click()}>Importuj .py</button>
                    <button type="button" onClick={exportFile}>Eksportuj .py</button>
                    <button type="button" onClick={() => projectInputRef.current && projectInputRef.current.click()}>Otwórz projekt</button>
                    <button type="button" onClick={exportProject}>Eksportuj projekt</button>
                    <input ref={fileInputRef} className={styles.hiddenInput} type="file" accept=".py,text/x-python" onChange={importFile}/>
                    <input ref={projectInputRef} className={styles.hiddenInput} type="file" accept=".pyproj,.json,application/json" onChange={importProject}/>
                </div>
                <div className={styles.toolbarGroup}>
                    <button type="button" onClick={() => setShowConfiguration(value => !value)}>Konfiguracja</button>
                    <button type="button" onClick={copyCode}>Kopiuj kod</button>
                    <button type="button" onClick={() => setTerminalVisible(value => !value)}>{terminalVisible ? 'Ukryj terminal' : 'Pokaż terminal'}</button>
                </div>
                <div className={styles.toolbarGroup}>
                    <button type="button" className={styles.runButton} onClick={runProgram} disabled={connectionState !== 'connected' || uploading || compiling}>Uruchom przez REPL</button>
                    <button type="button" className={styles.plugPlayButton} onClick={plugAndPlay} disabled={connectionState === 'connecting' || connectionState === 'disconnecting' || uploading || compiling}>{connectionState === 'connecting' ? 'Wykrywanie Huba...' : compiling ? 'Kompilowanie...' : uploading ? 'Wysyłanie...' : 'Plug & Play'}</button>
                    <button type="button" className={styles.runButton} onClick={compileAndUploadProgram} disabled={connectionState !== 'connected' || !deviceInfo || !deviceInfo.capabilities.supportsMultiMpy6 || !deviceInfo.capabilities.numberOfSlots || uploading || compiling}>{compiling ? 'Kompilowanie...' : 'Kompiluj .py i wyślij'}</button>
                    <input ref={mpyInputRef} className={styles.hiddenInput} type="file" accept=".mpy,application/octet-stream" multiple onChange={importMpyFiles}/>
                    <button type="button" onClick={() => mpyInputRef.current && mpyInputRef.current.click()}>Wczytaj MPY</button>
                    <span className={styles.mpyFileStatus}>{compiledFiles.length ? compiledFiles.length + ' plików MPY6' : 'Brak skompilowanych plików'}</span>
                    <select className={styles.slotSelect} value={uploadSlot} onChange={event => setUploadSlot(Number(event.target.value))} disabled={!deviceInfo || uploading}>
                        {Array.from({length: deviceInfo ? deviceInfo.capabilities.numberOfSlots : 0}, (_, index) => (
                            <option key={index} value={index}>Slot {index}</option>
                        ))}
                    </select>
                    <button type="button" className={styles.runButton} onClick={uploadCompiledProgram} disabled={connectionState !== 'connected' || !compiledFiles.length || !deviceInfo || !deviceInfo.capabilities.supportsMultiMpy6 || !deviceInfo.capabilities.numberOfSlots || uploading}>
                        {uploading ? 'Wysyłanie...' : 'Wyślij MPY i uruchom'}
                    </button>
                    <button type="button" className={styles.stopButton} onClick={stopProgram} disabled={connectionState !== 'connected' || uploading}>STOP</button>
                </div>
            </section>

            {showConfiguration ? (
                <section className={styles.configuration}>
                    <label className={styles.setting}>
                        <span>Hub</span>
                        <select value={settings.hubType} onChange={event => updateSetting('hubType', event.target.value)}>
                            <option value="PrimeHub">SPIKE Prime</option>
                            <option value="EssentialHub">SPIKE Essential</option>
                        </select>
                    </label>
                    <label className={styles.setting}>
                        <span>Silnik lewy</span>
                        <select value={settings.leftPort} onChange={event => updateSetting('leftPort', event.target.value)}>
                            {ports.map(port => <option key={port} value={port}>Port {port}</option>)}
                        </select>
                    </label>
                    <label className={styles.setting}>
                        <span>Silnik prawy</span>
                        <select value={settings.rightPort} onChange={event => updateSetting('rightPort', event.target.value)}>
                            {ports.map(port => <option key={port} value={port}>Port {port}</option>)}
                        </select>
                    </label>
                    <label className={styles.setting}>
                        <span>Kierunek lewego silnika</span>
                        <select value={settings.leftDirection} onChange={event => updateSetting('leftDirection', event.target.value)}>
                            <option value="COUNTERCLOCKWISE">Przeciwnie do wskazówek</option>
                            <option value="CLOCKWISE">Zgodnie ze wskazówkami</option>
                        </select>
                    </label>
                    <label className={styles.setting}>
                        <span>Kierunek prawego silnika</span>
                        <select value={settings.rightDirection} onChange={event => updateSetting('rightDirection', event.target.value)}>
                            <option value="CLOCKWISE">Zgodnie ze wskazówkami</option>
                            <option value="COUNTERCLOCKWISE">Przeciwnie do wskazówek</option>
                        </select>
                    </label>
                    <label className={styles.setting}>
                        <span>Czujnik</span>
                        <select value={settings.sensorPort} onChange={event => updateSetting('sensorPort', event.target.value)}>
                            {ports.map(port => <option key={port} value={port}>Port {port}</option>)}
                        </select>
                    </label>
                    <div className={styles.templateControls}>
                        <select value={selectedTemplate} onChange={event => setSelectedTemplate(event.target.value)}>
                            {templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
                        </select>
                        <button type="button" onClick={loadTemplate}>Wstaw przykład</button>
                    </div>
                </section>
            ) : null}

            <div className={styles.workArea}>
                <aside className={styles.explorer}>
                    <div className={styles.panelHeading}>
                        <span>EXPLORER</span>
                        <button type="button" title="Nowy plik" onClick={createFile}>+</button>
                    </div>
                    <div className={styles.projectRoot}>▾ SPIKE PROJECT</div>
                    {files.map(file => (
                        <div key={file.id} className={[styles.fileRow, activeFileId === file.id ? styles.fileActive : ''].join(' ')}>
                            <button type="button" className={styles.fileSelect} onClick={() => setActiveFileId(file.id)}>
                                <span className={styles.pythonIcon}>PY</span>
                                {file.name}
                            </button>
                            <div className={styles.fileActions}>
                                <button type="button" title="Zmień nazwę" onClick={() => renameFile(file)}>✎</button>
                                <button type="button" title="Usuń plik" onClick={() => deleteFile(file)}>×</button>
                            </div>
                        </div>
                    ))}
                    <div className={styles.explorerBottom}>
                        <div className={styles.panelHeading}><span>HUB</span></div>
                        {deviceInfo ? (
                            <>
                                <strong>{deviceInfo.name || deviceInfo.productName}</strong>
                                <span>Firmware {deviceInfo.firmwareVersion}</span>
                                <span>Pybricks {deviceInfo.softwareVersion}</span>
                                <span>{deviceInfo.capabilities.numberOfSlots} slots · max {deviceInfo.capabilities.maxUserProgramSize} B</span>
                            </>
                        ) : <span className={styles.muted}>Hub nie jest połączony.</span>}
                    </div>
                </aside>

                <section className={styles.editorPanel}>
                    <div className={styles.tabs}>
                        {files.map(file => (
                            <button key={file.id} type="button" className={[styles.tab, activeFileId === file.id ? styles.tabActive : ''].join(' ')} onClick={() => setActiveFileId(file.id)}>
                                <span className={styles.pythonIcon}>PY</span>
                                {file.name}
                            </button>
                        ))}
                    </div>
                    <div className={styles.editorToolbar}>
                        <span>{activeFile ? activeFile.name : 'main.py'}</span>
                        <span>Python · UTF-8 · 4 spaces</span>
                    </div>
                    {duplicateMotorPorts ? <div className={styles.warning}>Wybierz dwa różne porty dla silników.</div> : null}
                    <div className={styles.codeArea}>
                        <div ref={lineNumberRef} className={styles.lineNumbers} aria-hidden="true">
                            {visibleLines.map(line => <div key={line}>{line}</div>)}
                        </div>
                        <div className={styles.codePane}>
                            <pre ref={highlightRef} className={styles.codeHighlight} aria-hidden="true">
                                <code dangerouslySetInnerHTML={{__html: highlightedCode + (highlightedCode.endsWith('\n') ? ' ' : '')}} />
                            </pre>
                            <textarea
                                ref={editorRef}
                                className={styles.codeInput}
                                value={code}
                                onChange={event => updateCode(event.target.value)}
                                onKeyDown={handleEditorKeyDown}
                                onScroll={handleEditorScroll}
                                spellCheck={false}
                                aria-label="Edytor kodu Pybricks"
                                autoCapitalize="off"
                                autoComplete="off"
                                autoCorrect="off"
                            />
                        </div>
                    </div>
                    {terminalVisible ? (
                        <section className={styles.terminal}>
                            <div className={styles.terminalHeader}>
                                <span>TERMINAL / REPL</span>
                                <div>
                                    <button type="button" onClick={startRepl} disabled={connectionState !== 'connected' || uploading}>Start REPL</button>
                                    <button type="button" onClick={startPortView} disabled={connectionState !== 'connected' || uploading || !deviceInfo || !deviceInfo.capabilities.hasPortView}>Port View</button>
                                    <button type="button" onClick={calibrateImu} disabled={connectionState !== 'connected' || uploading || !deviceInfo || !deviceInfo.capabilities.hasImuCalibration}>Kalibracja IMU</button>
                                    <button type="button" onClick={() => setOutput('Pybricks Console\n')}>Wyczyść</button>
                                </div>
                            </div>
                            <pre className={styles.terminalOutput}>{output}</pre>
                            <form className={styles.terminalForm} onSubmit={sendTerminalInput}>
                                <span>&gt;</span>
                                <input
                                    value={terminalInput}
                                    onChange={event => setTerminalInput(event.target.value)}
                                    placeholder={connectionState === 'connected' ? 'Wpisz polecenie MicroPython...' : 'Połącz Hub, aby używać terminala'}
                                    disabled={connectionState !== 'connected' || uploading}
                                    aria-label="Polecenie terminala"
                                />
                                <button type="submit" disabled={connectionState !== 'connected' || uploading || !terminalInput.trim()}>Wyślij</button>
                            </form>
                        </section>
                    ) : null}
                </section>
            </div>

            {uploadProgress ? (
                <div className={styles.uploadProgress} role="status" aria-label="Postęp wysyłania programu">
                    <div style={{width: (uploadProgress.total ? Math.min(100, uploadProgress.loaded / uploadProgress.total * 100) : 0) + '%'}} />
                    <span>{uploadProgress.total ? Math.round(uploadProgress.loaded / uploadProgress.total * 100) : 0}% · {uploadProgress.loaded}/{uploadProgress.total} B</span>
                </div>
            ) : null}
            <footer className={styles.statusBar}>
                <span>{message}</span>
                <span className={styles.statusSpacer}/>
                {hubStatus ? <span>HUB FLAGS: 0x{hubStatus.flags.toString(16).toUpperCase()}</span> : null}
                <span>{savedStatus ? 'SAVED' : 'SAVE ERROR'}</span>
                <span>{code.split('\n').length} LINES</span>
                <span>{isRunning ? 'PROGRAM ACTIVE' : 'PYBRICKS'}</span>
            </footer>
        </div>
    );
};

export default SpikeWorkspace;
