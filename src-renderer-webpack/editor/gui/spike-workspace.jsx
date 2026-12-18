import React, {useEffect, useMemo, useRef, useState} from 'react';
import styles from './spike-workspace.css';

const STORAGE_KEY = 'turbowarp-studio:spike-workspace';
const ports = ['A', 'B', 'C', 'D', 'E', 'F'];

const templates = [
    {id: 'motors', name: 'Silniki', description: 'Sterowanie dwoma silnikami'},
    {id: 'drivebase', name: 'Drive Base', description: 'Jazda i skręcanie robota'},
    {id: 'ultrasonic', name: 'Czujnik odległości', description: 'Reakcja na przeszkody'},
    {id: 'color', name: 'Czujnik koloru', description: 'Odczyt koloru i odbicia światła'},
    {id: 'gyro', name: 'Żyroskop', description: 'Odczyt kąta obrotu Huba'}
];

const createTemplate = (id, settings) => {
    const {hubType, leftPort, rightPort, sensorPort} = settings;
    const hubImport = 'from pybricks.hubs import ' + hubType;
    const hubInit = 'hub = ' + hubType + '()';

    if (id === 'motors') {
        return [
            hubImport,
            'from pybricks.pupdevices import Motor',
            'from pybricks.parameters import Port, Direction',
            'from pybricks.tools import wait',
            '',
            hubInit,
            'left_motor = Motor(Port.' + leftPort + ', Direction.COUNTERCLOCKWISE)',
            'right_motor = Motor(Port.' + rightPort + ', Direction.CLOCKWISE)',
            '',
            'left_motor.run_time(500, 1000)',
            'right_motor.run_time(500, 1000)',
            'left_motor.stop()',
            'right_motor.stop()',
            'wait(200)'
        ].join('\n');
    }

    if (id === 'drivebase') {
        return [
            hubImport,
            'from pybricks.pupdevices import Motor',
            'from pybricks.robotics import DriveBase',
            'from pybricks.parameters import Port, Direction',
            '',
            hubInit,
            'left_motor = Motor(Port.' + leftPort + ', Direction.COUNTERCLOCKWISE)',
            'right_motor = Motor(Port.' + rightPort + ', Direction.CLOCKWISE)',
            'robot = DriveBase(left_motor, right_motor, wheel_diameter=56, axle_track=112)',
            '',
            'robot.straight(300)',
            'robot.turn(90)',
            'robot.stop()'
        ].join('\n');
    }

    if (id === 'ultrasonic') {
        return [
            hubImport,
            'from pybricks.pupdevices import UltrasonicSensor',
            'from pybricks.parameters import Port',
            'from pybricks.tools import wait',
            '',
            hubInit,
            'distance_sensor = UltrasonicSensor(Port.' + sensorPort + ')',
            '',
            'while True:',
            '    distance = distance_sensor.distance()',
            '    if distance < 150:',
            '        hub.display.text("STOP")',
            '    else:',
            '        hub.display.number(distance)',
            '    wait(50)'
        ].join('\n');
    }

    if (id === 'color') {
        return [
            hubImport,
            'from pybricks.pupdevices import ColorSensor',
            'from pybricks.parameters import Port',
            'from pybricks.tools import wait',
            '',
            hubInit,
            'color_sensor = ColorSensor(Port.' + sensorPort + ')',
            '',
            'while True:',
            '    detected_color = color_sensor.color()',
            '    reflection = color_sensor.reflection()',
            '    hub.display.text(str(detected_color))',
            '    wait(100)'
        ].join('\n');
    }

    return [
        hubImport,
        'from pybricks.tools import wait',
        '',
        hubInit,
        'hub.imu.reset_heading(0)',
        '',
        'while True:',
        '    heading = hub.imu.heading()',
        '    hub.display.number(heading)',
        '    wait(50)'
    ].join('\n');
};

const initialSettings = {
    hubType: 'PrimeHub',
    leftPort: 'A',
    rightPort: 'B',
    sensorPort: 'C'
};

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
    const [settings, setSettings] = useState({
        ...initialSettings,
        ...(saved && saved.settings ? saved.settings : {})
    });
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
        setCode(createTemplate(selectedTemplate, settings));
        setMessage('Wczytano przykład: ' + templates.find(item => item.id === selectedTemplate).name + '.');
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
