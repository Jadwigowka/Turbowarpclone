import React, {useEffect, useMemo, useRef, useState} from 'react';
import styles from './spike-workspace.css';
import spikeTemplates from './spike-templates';

const {createTemplate, ports, templates} = spikeTemplates;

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

const readSavedWorkspace = () => {
    try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (!saved) return null;
        const parsed = JSON.parse(saved);
        if (!parsed || typeof parsed.code !== 'string') return null;
        return parsed;
    } catch (error) {
        return null;
    }
};

const SpikeWorkspace = () => {
    const saved = useMemo(readSavedWorkspace, []);
    const [settings, setSettings] = useState(
        normalizeSettings(saved && saved.settings ? saved.settings : initialSettings)
    );
    const [selectedTemplate, setSelectedTemplate] = useState(
        saved && templates.some(template => template.id === saved.selectedTemplate)
            ? saved.selectedTemplate
            : 'motors'
    );
    const [code, setCode] = useState(
        saved ? saved.code : createTemplate('motors', initialSettings)
    );
    const [message, setMessage] = useState('Kod zapisuje się lokalnie automatycznie.');
    const [savedStatus, setSavedStatus] = useState(true);
    const editorRef = useRef(null);

    useEffect(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
                settings,
                selectedTemplate,
                code
            }));
            setSavedStatus(true);
        } catch (error) {
            setSavedStatus(false);
            setMessage('Nie można zapisać projektu w pamięci przeglądarki.');
        }
    }, [settings, selectedTemplate, code]);

    const updateSetting = (key, value) => {
        setSettings(current => ({...current, [key]: value}));
    };

    const loadTemplate = () => {
        if (selectedTemplate === 'motors' || selectedTemplate === 'drivebase') {
            if (settings.leftPort === settings.rightPort) {
                setMessage('Wybierz dwa różne porty dla silników.');
                return;
            }
        }
        try {
            setCode(createTemplate(selectedTemplate, settings));
            setMessage('Wczytano przykład: ' + templates.find(item => item.id === selectedTemplate).name + '.');
        } catch (error) {
            setMessage(error.message);
        }
    };

    const copyCode = async () => {
        try {
            if (!navigator.clipboard || !navigator.clipboard.writeText) {
                throw new Error('Clipboard API unavailable');
            }
            await navigator.clipboard.writeText(code);
            setMessage('Kod skopiowany do schowka.');
        } catch (error) {
            setMessage('Schowek jest niedostępny. Użyj eksportu pliku .py.');
        }
    };

    const exportCode = () => {
        const blob = new Blob([code], {type: 'text/x-python;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'spike-program.py';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setMessage('Przygotowano plik spike-program.py.');
    };

    const handleEditorKeyDown = event => {
        if (event.key === 'Tab') {
            event.preventDefault();
            const editor = editorRef.current;
            if (!editor) return;
            const start = editor.selectionStart;
            const end = editor.selectionEnd;
            const nextCode = code.slice(0, start) + '    ' + code.slice(end);
            setCode(nextCode);
            requestAnimationFrame(() => {
                editor.focus();
                editor.setSelectionRange(start + 4, start + 4);
            });
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            setMessage('Kod jest zapisany lokalnie.');
        }
    };

    const duplicateMotorPorts = settings.leftPort === settings.rightPort &&
        (selectedTemplate === 'motors' || selectedTemplate === 'drivebase');

    return (
        <div className={styles.spikeWorkspace}>
            <header className={styles.header}>
                <div>
                    <div className={styles.eyebrow}>ROBOTICS WORKSPACE</div>
                    <h1>LEGO SPIKE</h1>
                    <p>Edytor programów Pybricks MicroPython</p>
                </div>
                <div className={styles.runtimeBadge}>PYBRICKS MICRO PYTHON</div>
            </header>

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
            </section>

            <div className={styles.main}>
                <aside className={styles.templates}>
                    <div className={styles.panelTitle}>PRZYKŁADY</div>
                    {templates.map(template => (
                        <button
                            key={template.id}
                            type="button"
                            className={\`\${styles.templateButton} \${selectedTemplate === template.id ? styles.templateActive : ''}\`}
                            onClick={() => setSelectedTemplate(template.id)}
                        >
                            <strong>{template.name}</strong>
                            <span>{template.description}</span>
                        </button>
                    ))}
                    <div className={styles.templateHint}>
                        Wybór przykładu, a następnie „Generuj kod” zastępuje zawartość edytora.
                    </div>
                </aside>

                <section className={styles.editorPanel}>
                    <div className={styles.editorToolbar}>
                        <span>spike-program.py</span>
                        <div>
                            <button type="button" onClick={loadTemplate}>Generuj kod</button>
                            <button type="button" onClick={copyCode}>Kopiuj</button>
                            <button type="button" onClick={exportCode}>Eksportuj .py</button>
                        </div>
                    </div>
                    {duplicateMotorPorts ? (
                        <div className={styles.warning}>Wybierz dwa różne porty dla silników.</div>
                    ) : null}
                    <textarea
                        ref={editorRef}
                        className={styles.codeEditor}
                        value={code}
                        onChange={event => setCode(event.target.value)}
                        onKeyDown={handleEditorKeyDown}
                        spellCheck={false}
                        aria-label="Edytor kodu Pybricks"
                    />
                    <footer className={styles.editorFooter}>
                        <span>{code.split('\n').length} linii</span>
                        <span>{code.length} znaków</span>
                        <span>{savedStatus ? 'Zapis lokalny aktywny' : 'Brak zapisu lokalnego'}</span>
                    </footer>
                </section>

                <aside className={styles.connectionPanel}>
                    <div className={styles.panelTitle}>HUB STATUS</div>
                    <div className={styles.connectionState}>
                        <span />
                        Niepołączony
                    </div>
                    <p>Edytor działa offline. Bezpośrednie łączenie, wysyłanie i uruchamianie programów na Hubie nie jest jeszcze zaimplementowane.</p>
                    <div className={styles.connectionDivider} />
                    <strong>Porty Huba</strong>
                    <div className={styles.portGrid}>
                        {ports.map(port => (
                            <span key={port} className={styles.portCell}>{port}</span>
                        ))}
                    </div>
                    <div className={styles.connectionNote}>
                        Wybrana konfiguracja portów jest używana podczas generowania przykładów.
                    </div>
                </aside>
            </div>

            <div className={styles.statusBar}>
                <span>{message}</span>
                <span className={styles.statusSpacer} />
                <span>PYBRICKS</span>
                <span>LOCAL WORKSPACE</span>
            </div>
        </div>
    );
};

export default SpikeWorkspace;
