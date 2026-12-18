import React, {useMemo, useState} from 'react';
import styles from './script-editor.css';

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
    scratchtext: 'Scratch Text'
};

const ScriptEditor = () => {
    const [files, setFiles] = useState(() => {
        try {
            const stored = localStorage.getItem('turbowarp-studio:script-files');
            return stored ? JSON.parse(stored) : initialFiles;
        } catch (error) {
            return initialFiles;
        }
    });
    const [activeId, setActiveId] = useState(1);
    const [search, setSearch] = useState('');
    const [saved, setSaved] = useState(true);
    const activeFile = files.find(file => file.id === activeId) || files[0];

    const updateContent = value => {
        setFiles(current => current.map(file =>
            file.id === activeId ? {...file, content: value} : file
        ));
        setSaved(false);
    };

    const diagnostics = useMemo(() => {
        const lines = activeFile.content.split('\n');
        const warnings = [];
        lines.forEach((line, index) => {
            if (/[ \t]+$/.test(line)) {
                warnings.push({line: index + 1, message: 'Trailing whitespace'});
            }
        });
        return warnings;
    }, [activeFile.content]);

    const createFile = () => {
        const id = Math.max(0, ...files.map(file => file.id)) + 1;
        const file = {
            id,
            name: `script-${id}.py`,
            language: 'python',
            content: '# New Python script\n'
        };
        setFiles(current => [...current, file]);
        setActiveId(id);
        setSaved(false);
    };

    const changeLanguage = language => {
        const extension = language === 'python' ? 'py' : 'tw';
        setFiles(current => current.map(file => file.id === activeId
            ? {...file, language, name: file.name.slice(0, file.name.lastIndexOf('.')) + `.${extension}`}
            : file
        ));
        setSaved(false);
    };

    const saveDraft = () => {
        try {
            localStorage.setItem('turbowarp-studio:script-files', JSON.stringify(files));
            setSaved(true);
        } catch (error) {
            setSaved(false);
        }
    };

    const onEditorKeyDown = event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            saveDraft();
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
    const matchingLines = search.trim()
        ? activeFile.content.split('\n').filter(line => line.toLowerCase().includes(search.toLowerCase())).length
        : null;

    return (
        <div className={styles.scriptEditor}>
            <div className={styles.fileSidebar}>
                <div className={styles.panelHeading}>
                    <span>FILES</span>
                    <button type="button" onClick={createFile} title="New file">+</button>
                </div>
                <div className={styles.fileList}>
                    {files.map(file => (
                        <button
                            type="button"
                            key={file.id}
                            className={`${styles.fileItem} ${file.id === activeId ? styles.fileItemActive : ''}`}
                            onClick={() => setActiveId(file.id)}
                        >
                            <span className={styles.fileType}>{file.language === 'python' ? 'Py' : 'Tw'}</span>
                            <span>{file.name}</span>
                            {file.id === activeId && !saved ? <span className={styles.unsavedDot} /> : null}
                        </button>
                    ))}
                </div>
                <div className={styles.fileSidebarFooter}>PROJECT FILES</div>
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
                            <span className={styles.fileType}>{file.language === 'python' ? 'Py' : 'Tw'}</span>
                            {file.name}
                            {file.id === activeId && !saved ? <span className={styles.unsavedDot} /> : null}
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
                    </select>
                    <div className={styles.toolbarSpacer} />
                    <input
                        className={styles.search}
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Search in file..."
                        aria-label="Search in file"
                    />
                    <button type="button" className={styles.saveButton} onClick={saveDraft}>Save draft</button>
                </div>

                <div className={styles.codeArea}>
                    <div className={styles.lineNumbers} aria-hidden="true">
                        {visibleLines.map(line => <div key={line}>{line}</div>)}
                    </div>
                    <textarea
                        className={styles.codeInput}
                        value={activeFile.content}
                        onChange={event => updateContent(event.target.value)}
                        onKeyDown={onEditorKeyDown}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoComplete="off"
                        aria-label={`Code editor: ${activeFile.name}`}
                    />
                </div>

                <div className={styles.statusBar}>
                    <span>{languageLabels[activeFile.language]}</span>
                    <span>{lineCount} lines</span>
                    {matchingLines !== null ? <span>{matchingLines} matching lines</span> : null}
                    <span className={styles.statusSpacer} />
                    <span>{saved ? 'Draft saved' : 'Unsaved changes'}</span>
                    <span>{diagnostics.length} warnings</span>
                </div>
            </div>

            <aside className={styles.inspector}>
                <div className={styles.panelHeading}>DIAGNOSTICS</div>
                <div className={styles.inspectorBody}>
                    {diagnostics.length === 0 ? (
                        <div className={styles.emptyDiagnostics}>No basic style warnings.</div>
                    ) : diagnostics.map((warning, index) => (
                        <div className={styles.warning} key={index}>
                            <span>!</span>
                            <div>
                                <strong>{warning.message}</strong>
                                <small>Line {warning.line}</small>
                            </div>
                        </div>
                    ))}
                    <div className={styles.diagnosticNote}>
                        This first editor version checks basic formatting only. Language parsing, autocomplete and debugging will be added separately.
                    </div>
                </div>
            </aside>
        </div>
    );
};

export default ScriptEditor;
