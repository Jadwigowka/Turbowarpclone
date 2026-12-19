import React, {useEffect, useMemo, useRef, useState} from 'react';
import styles from './script-editor.css';
import {createInitialState, parseScratchText, runScratchText} from './scratch-text-runtime';
import {convertScratchTextToPython, convertPythonToScratchText} from './scratch-python-converter';
import {getScratchVM} from './scratch-vm-bridge';
import {loadWorkspaceData, saveWorkspaceData, PROJECT_CHANGE_EVENT} from './project-store';

const Prism = require('prismjs');
require('prismjs/components/prism-clike');
require('prismjs/components/prism-python');

const scratchTextGrammar = {
    string: /"(?:\\.|[^"\\])*"/,
    comment: /#.*/,
    keyword: /KIEDY KLIKNIĘTO ZIELONĄ FLAGĘ|POWTÓRZ|POWTARZAJ|AŻ|RAZY|KONIEC|JEŻELI|W PRZECIWNYM RAZIE|SEKUND(?:Ę|Y)?|NA|DO|KIERUNEK|ROZMIAR|ZMIENNĄ/gi,
    function: /IDŹ|PRZESUŃ|OBRÓĆ|USTAW|ZMIENIAJ|POKAŻ|UKRYJ|POWIEDZ|CZEKAJ/gi,
    number: /\b\d+(?:\.\d+)?\b/g
};

const STORAGE_KEY = 'turbowarp-studio:script-files';

const initialFiles = [
    {
        id: 1,
        name: 'main.py',
        language: 'python',
        content: 'def main():\n    print("Hello from TurboWarp Studio")\n\nif __name__ == "__main__":\n    main()\n'
    },
    {
        id: 2,
        name: 'movement.tw',
        language: 'scratchtext',
        content: 'KIEDY KLIKNIĘTO ZIELONĄ FLAGĘ\nPOWTÓRZ 10 RAZY\n    PRZESUŃ O 10 KROKÓW\n    OBRÓĆ O 15 STOPNI\nKONIEC\n'
    }
];

const languageLabels = {
    python: 'Python',
    scratchtext: 'Scratch Text',
    plaintext: 'Plain Text'
};

const getLanguage = name => {
    const normalized = name.toLowerCase();
    if (normalized.endsWith('.tw')) return 'scratchtext';
    if (normalized.endsWith('.py')) return 'python';
    return 'plaintext';
};

const getFileType = language => language === 'python' ? 'Py' : language === 'scratchtext' ? 'Tw' : 'Txt';

const ScriptEditor = ({projectName, setProjectName}) => {
    const [files, setFiles] = useState(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            const parsed = stored ? JSON.parse(stored) : null;
            return Array.isArray(parsed) && parsed.length > 0 ? parsed : initialFiles;
        } catch (error) {
            return initialFiles;
        }
    });
    const [activeId, setActiveId] = useState(() => files[0] ? files[0].id : 1);
    const [projectHydrated, setProjectHydrated] = useState(false);
    const initialProjectLoad = useRef(true);
    const [dirtyIds, setDirtyIds] = useState([]);
    const [search, setSearch] = useState('');
    const [searchIndex, setSearchIndex] = useState(-1);
    const [runtimeState, setRuntimeState] = useState(createInitialState);
    const [runtimeLogs, setRuntimeLogs] = useState([]);
    const [runtimeStatus, setRuntimeStatus] = useState('idle');
    const [runtimeMode, setRuntimeMode] = useState('preview');
    const [runtimeTargetName, setRuntimeTargetName] = useState('Preview Sprite');
    const [runtimeError, setRuntimeError] = useState(null);
    const fileInput = useRef(null);
    const projectInput = useRef(null);
    const searchInput = useRef(null);
    const editorInput = useRef(null);
    const highlightInput = useRef(null);
    const lineNumberInput = useRef(null);
    const runtimeControl = useRef(null);
    const activeFile = files.find(file => file.id === activeId) || files[0];
    useEffect(() => {
        let cancelled = false;
        const hydrateProject = async () => {
            try {
                const saved = await loadWorkspaceData('script');
                if (cancelled) return;
                if (saved && Array.isArray(saved.files) && saved.files.length) {
                    setFiles(saved.files);
                    setActiveId(saved.files.some(file => file.id === saved.activeId) ? saved.activeId : saved.files[0].id);
                } else if (!initialProjectLoad.current) {
                    setFiles(initialFiles);
                    setActiveId(initialFiles[0].id);
                }
                initialProjectLoad.current = false;
            } catch (error) {
                console.error('Could not load script workspace from project storage:', error);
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
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
        } catch (error) {
            // IndexedDB remains the primary project store.
        }
        saveWorkspaceData('script', {files, activeId}).catch(error => {
            console.error('Could not save script workspace:', error);
        });
    }, [files, activeId, projectHydrated]);


    const markDirty = id => {
        setDirtyIds(current => current.includes(id) ? current : [...current, id]);
    };

    const updateContent = value => {
        setFiles(current => current.map(file =>
            file.id === activeId ? {...file, content: value} : file
        ));
        markDirty(activeId);
    };

    const highlightedCode = useMemo(() => {
        const grammar = activeFile.language === 'python'
            ? Prism.languages.python
            : activeFile.language === 'scratchtext' ? scratchTextGrammar : {};
        return Prism.highlight(activeFile.content, grammar, activeFile.language);
    }, [activeFile.content, activeFile.language]);

    const diagnostics = useMemo(() => {
        const lines = activeFile.content.split('\n');
        const warnings = [];

        lines.forEach((line, index) => {
            const lineNumber = index + 1;
            if (/[ \t]+$/.test(line)) {
                warnings.push({line: lineNumber, message: 'Trailing whitespace', severity: 'warning'});
            }
            if (activeFile.language === 'python' && /^\t+\S/.test(line)) {
                warnings.push({line: lineNumber, message: 'Use spaces instead of tabs for indentation', severity: 'warning'});
            }
        });

        if (activeFile.language === 'scratchtext') {
            try {
                parseScratchText(activeFile.content);
            } catch (error) {
                warnings.push({
                    line: error.line || 1,
                    message: error.message,
                    severity: 'error'
                });
            }
        }

        return warnings.sort((a, b) => a.line - b.line);
    }, [activeFile.content, activeFile.language]);

    const matchingLines = useMemo(() => {
        if (!search.trim()) return [];
        const query = search.toLocaleLowerCase();
        return activeFile.content.split('\n')
            .map((line, index) => ({line, number: index + 1}))
            .filter(item => item.line.toLocaleLowerCase().includes(query));
    }, [activeFile.content, search]);

    const createFile = () => {
        if (files.length >= 200) {
            window.alert('A project can contain up to 200 files.');
            return;
        }
        const id = Math.max(0, ...files.map(file => file.id)) + 1;
        const file = {
            id,
            name: `script-${id}.py`,
            language: 'python',
            content: '# New Python script\n'
        };
        setFiles(current => [...current, file]);
        setActiveId(id);
        markDirty(id);
    };

    const changeLanguage = language => {
        if (language === activeFile.language) return;
        let nextContent = activeFile.content;
        if (activeFile.language === 'scratchtext' && language === 'python') {
            try {
                nextContent = convertScratchTextToPython(activeFile.content, parseScratchText);
            } catch (error) {
                window.alert('Nie można przekonwertować Scratch Text na Python: ' + error.message);
                return;
            }
        } else if (activeFile.language === 'python' && language === 'scratchtext') {
            try {
                nextContent = convertPythonToScratchText(activeFile.content);
            } catch (error) {
                window.alert('Nie można przekonwertować Python na Scratch Text' +
                    (error.line ? ' (linia ' + error.line + ')' : '') + ': ' + error.message);
                return;
            }
        }
        const extension = language === 'python' ? 'py' : language === 'scratchtext' ? 'tw' : 'txt';
        setFiles(current => current.map(file => file.id === activeId
            ? {...file, language, content: nextContent, name: file.name.replace(/\.[^.]+$/, '') + '.' + extension}
            : file
        ));
        markDirty(activeId);
    };

    const convertActiveFile = () => {
        if (!['python', 'scratchtext'].includes(activeFile.language)) return;
        const nextLanguage = activeFile.language === 'scratchtext' ? 'python' : 'scratchtext';
        try {
            const converted = nextLanguage === 'python'
                ? convertScratchTextToPython(activeFile.content, parseScratchText)
                : convertPythonToScratchText(activeFile.content);
            const extension = nextLanguage === 'python' ? 'py' : 'tw';
            setFiles(current => current.map(file => file.id === activeId
                ? {
                    ...file,
                    language: nextLanguage,
                    name: file.name.replace(/\.[^.]+$/, '') + '.' + extension,
                    content: converted
                }
                : file
            ));
            markDirty(activeId);
            setSearch('');
            setSearchIndex(-1);
            setRuntimeError(null);
        } catch (error) {
            window.alert('Konwersja nie powiodła się' + (error.line ? ' (linia ' + error.line + ')' : '') + ': ' + error.message);
        }
    };

    const saveDraft = async () => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
            await saveWorkspaceData('script', {files, activeId});
            setDirtyIds([]);
        } catch (error) {
            window.alert('Nie udało się zapisać projektu: ' + error.message);
        }
    };

    const renameFile = () => {
        const nextName = window.prompt('New file name:', activeFile.name);
        if (!nextName || !nextName.trim()) return;
        const name = nextName.trim();
        if (name.includes('/') || name.includes(String.fromCharCode(92))) {
            window.alert('A file name cannot contain / or ' + String.fromCharCode(92) + '.');
            return;
        }
        if (files.some(file => file.id !== activeId && file.name.toLowerCase() === name.toLowerCase())) {
            window.alert('A file with this name already exists.');
            return;
        }
        const language = getLanguage(name);
        setFiles(current => current.map(file => file.id === activeId
            ? {...file, name, language}
            : file
        ));
        markDirty(activeId);
    };

    const deleteFile = () => {
        if (files.length === 1) {
            window.alert('The project must contain at least one file.');
            return;
        }
        if (!window.confirm(`Delete "${activeFile.name}"?`)) return;
        const remaining = files.filter(file => file.id !== activeId);
        setFiles(remaining);
        setActiveId(remaining[0].id);
        setDirtyIds(current => current.filter(id => id !== activeId));
    };

    const importFile = event => {
        const selected = event.target.files && event.target.files[0];
        if (!selected) return;
        if (files.length >= 200) {
            window.alert('A project can contain up to 200 files.');
            event.target.value = '';
            return;
        }
        if (files.some(file => file.name.toLowerCase() === selected.name.toLowerCase())) {
            window.alert('A file with this name already exists in the project.');
            event.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const id = Math.max(0, ...files.map(file => file.id)) + 1;
            const name = selected.name || `import-${id}.txt`;
            const file = {
                id,
                name,
                language: getLanguage(name),
                content: String(reader.result || '')
            };
            setFiles(current => [...current, file]);
            setActiveId(id);
            markDirty(id);
            event.target.value = '';
        };
        reader.onerror = () => {
            window.alert('The selected file could not be read.');
            event.target.value = '';
        };
        reader.readAsText(selected);
    };

    const exportProject = () => {
        const project = {
            format: 'turbowarp-studio-project',
            version: 1,
            activeFileId: activeId,
            files: files.map(({id, name, language, content}) => ({id, name, language, content}))
        };
        const projectContent = JSON.stringify(project, null, 2);
        if (projectContent.length > 5 * 1024 * 1024) {
            window.alert('Project files are limited to 5 MB. Remove some content before exporting.');
            return;
        }
        const blob = new Blob([projectContent], {type: 'application/json;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'turbowarp-studio-project.twproj';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const loadProjectText = content => {
        try {
            const project = JSON.parse(content);
            if (
                !project ||
                project.format !== 'turbowarp-studio-project' ||
                project.version !== 1 ||
                !Array.isArray(project.files) ||
                project.files.length === 0 ||
                project.files.length > 200
            ) {
                throw new Error('Unsupported or invalid project file.');
            }
            const names = new Set();
            const importedFiles = project.files.map((file, index) => {
                if (
                    !file ||
                    typeof file.name !== 'string' ||
                    typeof file.content !== 'string' ||
                    !file.name.trim() ||
                    file.name.includes('/') ||
                    file.name.includes(String.fromCharCode(92))
                ) {
                    throw new Error('The project contains an invalid file.');
                }
                const name = file.name.trim();
                const normalizedName = name.toLowerCase();
                if (names.has(normalizedName)) {
                    throw new Error('The project contains duplicate file names.');
                }
                names.add(normalizedName);
                return {
                    id: index + 1,
                    name,
                    language: ['python', 'scratchtext', 'plaintext'].includes(file.language)
                        ? file.language
                        : getLanguage(name),
                    content: file.content
                };
            });
            const activeIndex = project.files.findIndex(file => file.id === project.activeFileId);
            const nextActiveId = importedFiles[activeIndex >= 0 ? activeIndex : 0].id;
            setFiles(importedFiles);
            setActiveId(nextActiveId);
            setDirtyIds([]);
            setSearch('');
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(importedFiles));
            } catch (error) {
                // The imported project remains open even if browser storage is full.
            }
            return true;
        } catch (error) {
            window.alert(error.message || 'The project file could not be opened.');
            return false;
        }
    };

    const importProject = event => {
        const selected = event.target.files && event.target.files[0];
        if (!selected) return;
        if (dirtyIds.length && !window.confirm('Discard unsaved changes and open another project?')) {
            event.target.value = '';
            return;
        }
        if (selected.size > 5 * 1024 * 1024) {
            window.alert('Project files are limited to 5 MB.');
            event.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            if (loadProjectText(String(reader.result || ''))) {
                setProjectName(selected.name);
            }
            event.target.value = '';
        };
        reader.onerror = () => {
            window.alert('The project file could not be read.');
            event.target.value = '';
        };
        reader.readAsText(selected);
    };

    const openProject = async () => {
        if (dirtyIds.length && !window.confirm('Discard unsaved changes and open another project?')) return;
        if (!window.EditorPreload || !window.EditorPreload.openScriptProject) {
            projectInput.current.click();
            return;
        }
        try {
            const result = await window.EditorPreload.openScriptProject();
            if (!result) return;
            if (loadProjectText(result.content)) {
                setProjectName(result.name);
            }
        } catch (error) {
            window.alert(error.message || 'The project could not be opened.');
        }
    };

    const saveProjectToDisk = async (saveAs = false) => {
        if (!window.EditorPreload || !window.EditorPreload.saveScriptProject) {
            exportProject();
            return;
        }
        const project = {
            format: 'turbowarp-studio-project',
            version: 1,
            activeFileId: activeId,
            files: files.map(({id, name, language, content}) => ({id, name, language, content}))
        };
        const content = JSON.stringify(project, null, 2);
        if (content.length > 5 * 1024 * 1024) {
            window.alert('Project files are limited to 5 MB. Remove some content before saving.');
            return;
        }
        try {
            const result = await window.EditorPreload.saveScriptProject(projectName, content, saveAs);
            if (result) {
                setProjectName(result.name);
                setDirtyIds([]);
            }
        } catch (error) {
            window.alert(error.message || 'The project could not be saved.');
        }
    };

    const stopScratchText = () => {
        const control = runtimeControl.current;
        if (!control) return;
        control.cancelled = true;
        if (control.cancelWait) control.cancelWait();
        setRuntimeStatus('stopped');
    };

    const runScratchTextFile = async () => {
        if (activeFile.language !== 'scratchtext' || runtimeStatus === 'running') return;
        let program;
        try {
            program = parseScratchText(activeFile.content);
        } catch (error) {
            setRuntimeError({line: error.line || 1, message: error.message});
            setRuntimeStatus('error');
            return;
        }

        let vm = null;
        let target = null;
        if (runtimeMode === 'scratch') {
            vm = getScratchVM();
            if (!vm || !vm.runtime) {
                setRuntimeError({line: 1, message: 'The Scratch VM is not ready. Open a project in the 2D workspace first.'});
                setRuntimeStatus('error');
                return;
            }
            target = vm.editingTarget && !vm.editingTarget.isStage
                ? vm.editingTarget
                : vm.runtime.targets.find(item => !item.isStage);
            if (!target) {
                setRuntimeError({line: 1, message: 'The current Scratch project has no sprite to control.'});
                setRuntimeStatus('error');
                return;
            }
            setRuntimeTargetName(typeof target.getName === 'function' ? target.getName() : 'Sprite');
        } else {
            setRuntimeTargetName('Preview Sprite');
        }

        const control = {cancelled: false, cancelWait: null};
        runtimeControl.current = control;
        setRuntimeState(createInitialState(target));
        setRuntimeLogs([]);
        setRuntimeError(null);
        setRuntimeStatus('running');

        try {
            await runScratchText(program, {
                control,
                target,
                vm,
                onState: setRuntimeState,
                onLog: entry => setRuntimeLogs(current => [...current.slice(-29), entry])
            });
            setRuntimeStatus(control.cancelled ? 'stopped' : 'finished');
        } catch (error) {
            if (error.cancelled) {
                setRuntimeStatus('stopped');
            } else {
                setRuntimeError({line: error.line || 1, message: error.message});
                setRuntimeStatus('error');
            }
        } finally {
            if (runtimeControl.current === control) {
                runtimeControl.current = null;
            }
        }
    };

    useEffect(() => {
        const control = runtimeControl.current;
        if (control) {
            control.cancelled = true;
            if (control.cancelWait) control.cancelWait();
            runtimeControl.current = null;
            setRuntimeStatus('stopped');
        }
    }, [activeId, activeFile.content]);

    useEffect(() => () => {
        const control = runtimeControl.current;
        if (control) {
            control.cancelled = true;
            if (control.cancelWait) control.cancelWait();
            runtimeControl.current = null;
        }
    }, []);

    const exportFile = () => {
        const blob = new Blob([activeFile.content], {type: 'text/plain;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = activeFile.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const jumpToMatch = direction => {
        if (matchingLines.length === 0) return;
        const nextIndex = searchIndex === -1
            ? (direction > 0 ? 0 : matchingLines.length - 1)
            : (searchIndex + direction + matchingLines.length) % matchingLines.length;
        setSearchIndex(nextIndex);
        const lineNumber = matchingLines[nextIndex].number;
        const editor = editorInput.current;
        if (!editor) return;
        const lineStart = activeFile.content.split('\n').slice(0, lineNumber - 1).join('\n').length +
            (lineNumber > 1 ? 1 : 0);
        const lineEnd = activeFile.content.indexOf('\n', lineStart);
        editor.focus();
        editor.setSelectionRange(lineStart, lineEnd === -1 ? activeFile.content.length : lineEnd);
    };

    const onEditorScroll = event => {
        const editor = event.currentTarget;
        if (highlightInput.current) {
            highlightInput.current.scrollTop = editor.scrollTop;
            highlightInput.current.scrollLeft = editor.scrollLeft;
        }
        if (lineNumberInput.current) {
            lineNumberInput.current.scrollTop = editor.scrollTop;
        }
    };

    const onEditorKeyDown = event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            saveProjectToDisk(false);
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
            event.preventDefault();
            searchInput.current.focus();
            searchInput.current.select();
        }
        if (event.key === 'Tab') {
            event.preventDefault();
            const target = event.currentTarget;
            const start = target.selectionStart;
            const end = target.selectionEnd;
            const value = activeFile.content;
            updateContent(value.slice(0, start) + '    ' + value.slice(end));
            requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 4;
            });
        }
    };

    const lineCount = activeFile.content.split('\n').length;
    const visibleLines = Array.from({length: lineCount}, (_, index) => index + 1);
    const isDirty = dirtyIds.includes(activeId);

    return (
        <div className={styles.scriptEditor}>
            <div className={styles.fileSidebar}>
                <div className={styles.panelHeading}>
                    <span>FILES</span>
                    <div className={styles.fileActions}>
                        <button type="button" onClick={() => fileInput.current.click()} title="Import file">↑</button>
                        <button type="button" onClick={createFile} title="New file">+</button>
                    </div>
                </div>
                <input
                    ref={fileInput}
                    className={styles.hiddenInput}
                    type="file"
                    accept=".py,.tw,.txt,.md,.json,.js"
                    onChange={importFile}
                />
                <input
                    ref={projectInput}
                    className={styles.hiddenInput}
                    type="file"
                    accept=".twproj,.json"
                    onChange={importProject}
                />
                <div className={styles.fileList}>
                    {files.map(file => (
                        <button
                            type="button"
                            key={file.id}
                            className={`${styles.fileItem} ${file.id === activeId ? styles.fileItemActive : ''}`}
                            onClick={() => setActiveId(file.id)}
                        >
                            <span className={styles.fileType}>{getFileType(file.language)}</span>
                            <span className={styles.fileName}>{file.name}</span>
                            {dirtyIds.includes(file.id) ? <span className={styles.unsavedDot} /> : null}
                        </button>
                    ))}
                </div>
                <div className={styles.fileSidebarFooter}>{files.length} PROJECT FILES</div>
            </div>

            <div className={styles.editorColumn}>
                <div className={styles.tabs}>
                    {files.map(file => (
                        <button
                            type="button"
                            key={file.id}
                            className={`${styles.tab} ${file.id === activeId ? styles.tabActive : ''}`}
                            onClick={() => setActiveId(file.id)}
                        >
                            <span className={styles.fileType}>{getFileType(file.language)}</span>
                            {file.name}
                            {dirtyIds.includes(file.id) ? <span className={styles.unsavedDot} /> : null}
                        </button>
                    ))}
                    <button type="button" className={styles.newTab} onClick={createFile}>+</button>
                </div>

                <div className={styles.toolbar}>
                    <label className={styles.languageLabel} htmlFor="script-language">LANGUAGE</label>
                    <select
                        id="script-language"
                        value={activeFile.language}
                        onChange={event => changeLanguage(event.target.value)}
                    >
                        <option value="python">Python</option>
                        <option value="scratchtext">Scratch Text</option>
                        <option value="plaintext">Plain Text</option>
                    </select>
                    {['python', 'scratchtext'].includes(activeFile.language) ? (
                        <button
                            type="button"
                            className={styles.toolButton}
                            onClick={convertActiveFile}
                            title="Konwertuj obsługiwany podzbiór instrukcji do drugiego języka"
                        >
                            {activeFile.language === 'scratchtext' ? '→ Python' : '→ Scratch Text'}
                        </button>
                    ) : null}
                    {activeFile.language === 'scratchtext' ? (
                        <>
                            <label className={styles.languageLabel} htmlFor="scratch-runtime-mode">RUN TARGET</label>
                            <select id="scratch-runtime-mode" value={runtimeMode} onChange={event => setRuntimeMode(event.target.value)} disabled={runtimeStatus === 'running'}>
                                <option value="preview">Preview</option>
                                <option value="scratch">Scratch VM</option>
                            </select>
                            <button type="button" className={styles.runButton} onClick={runScratchTextFile} disabled={runtimeStatus === 'running'}>Run</button>
                            <button type="button" className={styles.toolButton} onClick={stopScratchText} disabled={runtimeStatus !== 'running'}>Stop</button>
                        </>
                    ) : null}
                    <button type="button" className={styles.toolButton} onClick={renameFile}>Rename</button>
                    <button type="button" className={styles.toolButton} onClick={deleteFile}>Delete</button>
                    <div className={styles.toolbarSpacer} />
                    <input
                        ref={searchInput}
                        className={styles.search}
                        value={search}
                        onChange={event => {
                            setSearch(event.target.value);
                            setSearchIndex(-1);
                        }}
                        placeholder="Search in file..."
                        aria-label="Search in file"
                    />
                    <span className={styles.matchCount}>
                        {search.trim() ? (matchingLines.length ? `${searchIndex === -1 ? '—' : searchIndex + 1}/${matchingLines.length}` : '0 matches') : ''}
                    </span>
                    <button type="button" className={styles.toolButton} disabled={!matchingLines.length} onClick={() => jumpToMatch(-1)}>↑</button>
                    <button type="button" className={styles.toolButton} disabled={!matchingLines.length} onClick={() => jumpToMatch(1)}>↓</button>
                    <button type="button" className={styles.toolButton} onClick={openProject}>Open project</button>
                    <button type="button" className={styles.toolButton} onClick={() => saveProjectToDisk(false)}>Save</button>
                    <button type="button" className={styles.toolButton} onClick={() => saveProjectToDisk(true)}>Save As</button>
                    <button type="button" className={styles.toolButton} onClick={exportProject}>Export project</button>
                    <button type="button" className={styles.toolButton} onClick={exportFile}>Export file</button>
                    <button type="button" className={styles.saveButton} onClick={saveDraft}>Save draft</button>
                </div>

                <div className={styles.codeArea}>
                    <div ref={lineNumberInput} className={styles.lineNumbers} aria-hidden="true">
                        {visibleLines.map(line => <div key={line}>{line}</div>)}
                    </div>
                    <div className={styles.codePane}>
                        <pre ref={highlightInput} className={styles.codeHighlight} aria-hidden="true">
                            <code dangerouslySetInnerHTML={{__html: highlightedCode + (highlightedCode.endsWith('\n') ? ' ' : '')}} />
                        </pre>
                        <textarea
                            ref={editorInput}
                            className={styles.codeInput}
                            value={activeFile.content}
                            onChange={event => updateContent(event.target.value)}
                            onKeyDown={onEditorKeyDown}
                            onScroll={onEditorScroll}
                            spellCheck={false}
                            autoCapitalize="off"
                            autoComplete="off"
                            aria-label={`Code editor: ${activeFile.name}`}
                        />
                    </div>
                </div>

                {activeFile.language === 'scratchtext' ? (
                    <div className={styles.runtimePanel}>
                        <div className={styles.runtimeConsole}>
                            <div className={styles.runtimeHeading}>
                                <span>OUTPUT</span>
                                <span className={styles.runtimeStatus}>{runtimeStatus.toUpperCase()}</span>
                            </div>
                            <div className={styles.runtimeLogList}>
                                {runtimeError ? (
                                    <div className={styles.runtimeError}>
                                        Line {runtimeError.line}: {runtimeError.message}
                                    </div>
                                ) : null}
                                {runtimeLogs.length === 0 && !runtimeError ? (
                                    <div className={styles.runtimeEmpty}>Run the script to see its output.</div>
                                ) : runtimeLogs.map((entry, index) => (
                                    <div className={styles.runtimeLog} key={index}>
                                        <span>Ln {entry.line}</span>
                                        {entry.message}
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className={styles.stagePreview}>
                            <div className={styles.runtimeHeading}>{runtimeMode === 'scratch' ? 'SCRATCH VM' : 'SPRITE PREVIEW'}</div>
                            <div className={styles.stage}>
                                {runtimeState.speech ? (
                                    <div className={styles.speechBubble}>{runtimeState.speech}</div>
                                ) : null}
                                <div
                                    className={styles.stageSprite}
                                    style={{
                                        left: 'calc(50% + ' + runtimeState.x + 'px)',
                                        top: 'calc(50% - ' + runtimeState.y + 'px)',
                                        transform: 'translate(-50%, -50%) rotate(' + runtimeState.direction + 'deg) scale(' + (runtimeState.size / 100) + ')',
                                        opacity: runtimeState.visible ? 1 : 0
                                    }}
                                >
                                    ▲
                                </div>
                            </div>
                            <div className={styles.stageCoordinates}>
                                {runtimeTargetName} · X: {Math.round(runtimeState.x)} · Y: {Math.round(runtimeState.y)} · Direction: {Math.round(runtimeState.direction)}°
                            </div>
                        </div>
                    </div>
                ) : null}

                <div className={styles.statusBar}>
                    <span>{languageLabels[activeFile.language]}</span>
                    <span>{lineCount} lines</span>
                    {search.trim() ? <span>{matchingLines.length} matching lines</span> : null}
                    <span className={styles.statusSpacer} />
                    <span>{isDirty ? 'Unsaved changes' : 'Draft saved'}</span>
                    <span>{diagnostics.filter(item => item.severity === 'error').length} errors · {diagnostics.filter(item => item.severity !== 'error').length} warnings</span>
                </div>
            </div>

            <aside className={styles.inspector}>
                <div className={styles.panelHeading}>DIAGNOSTICS</div>
                <div className={styles.inspectorBody}>
                    {diagnostics.length === 0 ? (
                        <div className={styles.emptyDiagnostics}>No basic style warnings.</div>
                    ) : diagnostics.map((warning, index) => (
                        <div className={[styles.warning, warning.severity === 'error' ? styles.diagnosticError : ''].join(' ')} key={index}>
                            <span>{warning.severity === 'error' ? '×' : '!'}</span>
                            <div>
                                <strong>{warning.message}</strong>
                                <small>Line {warning.line}</small>
                            </div>
                        </div>
                    ))}
                    <div className={styles.diagnosticNote}>
                        Python is editable but not executed. Scratch Text can run in the preview or control the selected sprite in the Scratch VM.
                    </div>
                    {activeFile.language === 'scratchtext' ? (
                        <section className={styles.variablesSection}>
                            <div className={styles.panelHeading}>LOCAL VARIABLES</div>
                            {Object.keys(runtimeState.variables || {}).length === 0 ? (
                                <div className={styles.emptyDiagnostics}>No variables in this run.</div>
                            ) : (
                                <div className={styles.variableList}>
                                    {Object.entries(runtimeState.variables).map(([name, value]) => (
                                        <div className={styles.variableRow} key={name}>
                                            <span className={styles.variableName}>{name}</span>
                                            <strong className={styles.variableValue}>{value}</strong>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    ) : null}
                </div>
            </aside>
        </div>
    );
};

export default ScriptEditor;
