import React, {useEffect, useState} from 'react';
import styles from './workbench-shell.css';
import ScriptEditor from './script-editor.jsx';
import SpikeWorkspace from './spike-workspace.jsx';
import AssetsWorkspace from './assets-workspace.jsx';

const workspaces = [
    {id: 'home', label: 'Home', icon: '⌂'},
    {id: '2d', label: '2D', icon: '▧'},
    {id: 'script', label: 'Script', icon: '⌘'},
    {id: 'visual', label: 'Visual', icon: '▦'},
    {id: 'assets', label: 'Assets', icon: '▤'},
    {id: 'animation', label: 'Animation', icon: '◷'},
    {id: 'debug', label: 'Debug', icon: '⌁'},
    {id: 'spike', label: 'LEGO SPIKE', icon: '▣'}
];

const workspaceInfo = {
    script: {
        title: 'Script Editor',
        description: 'Edytor Python i Scratch Text z interpreterem, podglądem duszka, konsolą i sterowaniem projektem Scratch.'
    },
    visual: {
        title: 'Visual Scripting',
        description: 'Tutaj powstanie edytor grafów i bloków, z możliwością współpracy z edytorem tekstowym.'
    },
    assets: {
        title: 'Assets',
        description: 'Lokalna biblioteka plików projektu z podglądem, wyszukiwaniem, importem i eksportem.'
    },
    animation: {
        title: 'Animation',
        description: 'Oś czasu, klatki kluczowe i animowanie obiektów.'
    },
    debug: {
        title: 'Debug',
        description: 'Konsola, błędy, punkty przerwania i narzędzia diagnostyczne.'
    },
    spike: {
        title: 'LEGO SPIKE',
        description: 'Środowisko Pybricks MicroPython: wieloplikowy edytor, terminal REPL, połączenie USB/Bluetooth i eksport projektów.'
    }
};

const WorkbenchShell = ({children}) => {
    const [activeWorkspace, setActiveWorkspace] = useState(() => {
        try {
            const saved = localStorage.getItem('turbowarp-studio:active-workspace');
            return workspaces.some(item => item.id === saved) ? saved : 'home';
        } catch (error) {
            return 'home';
        }
    });
    const [projectName, setProjectName] = useState(() => {
        try {
            return localStorage.getItem('turbowarp-studio:project-name') || 'Untitled Project';
        } catch (error) {
            return 'Untitled Project';
        }
    });

    useEffect(() => {
        try {
            localStorage.setItem('turbowarp-studio:active-workspace', activeWorkspace);
        } catch (error) {
            // Workspace selection remains available for this session.
        }
    }, [activeWorkspace]);

    useEffect(() => {
        try {
            localStorage.setItem('turbowarp-studio:project-name', projectName);
        } catch (error) {
            // Project name remains available for this session.
        }
    }, [projectName]);

    return (
        <div className={styles.workbench}>
            <header className={styles.topbar}>
                <div className={styles.brand}>
                    <span className={styles.brandMark}>T</span>
                    <span>TurboWarp Studio</span>
                    <span className={styles.projectName}>{projectName}</span>
                </div>
                <div className={styles.topbarActions}>
                    <span className={styles.status}>LOCAL PROJECT</span>
                    <button className={styles.topButton} type="button" onClick={() => setActiveWorkspace('home')}>Home</button>
                </div>
            </header>

            <div className={styles.workspace}>
                <nav className={styles.sidebar} aria-label="Workspace navigation">
                    <div className={styles.sidebarLabel}>WORKSPACE</div>
                    {workspaces.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            className={`${styles.navItem} ${activeWorkspace === item.id ? styles.navItemActive : ''}`}
                            onClick={() => setActiveWorkspace(item.id)}
                            aria-current={activeWorkspace === item.id ? 'page' : undefined}
                        >
                            <span className={styles.navIcon}>{item.icon}</span>
                            <span>{item.label}</span>
                        </button>
                    ))}
                    <div className={styles.sidebarFooter}>
                        <span className={styles.footerDot} />
                        <span>Ready for projects</span>
                    </div>
                </nav>

                <main className={styles.main}>
                    <div className={styles.workspaceBar}>
                        <div className={styles.breadcrumb}>
                            <span>PROJECT</span>
                            <span className={styles.breadcrumbDivider}>/</span>
                            <strong>{workspaces.find(item => item.id === activeWorkspace).label}</strong>
                        </div>
                        <div className={styles.workspaceHint}>TURBOWARP ENGINE</div>
                    </div>

                    <section className={styles.content}>
                        {activeWorkspace === 'home' ? (
                            <div className={styles.homeDashboard}>
                                <div className={styles.homeHero}>
                                    <div className={styles.homeEyebrow}>TURBOWARP STUDIO</div>
                                    <h1>Co chcesz dzisiaj stworzyć?</h1>
                                    <p>Wybierz środowisko. Ostatnio używany obszar roboczy jest zapamiętywany automatycznie.</p>
                                </div>
                                <div className={styles.homeCards}>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('2d')}>
                                        <span className={styles.homeCardIcon}>▧</span>
                                        <strong>Scratch 2D</strong>
                                        <span>Uruchom edytor blokowy, scenę i podgląd projektu.</span>
                                        <em>Otwórz edytor →</em>
                                    </button>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('script')}>
                                        <span className={styles.homeCardIcon}>⌘</span>
                                        <strong>Edytor skryptów</strong>
                                        <span>Python i Scratch Text, pliki projektu, interpreter i podgląd.</span>
                                        <em>Otwórz edytor →</em>
                                    </button>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('assets')}>
                                        <span className={styles.homeCardIcon}>▤</span>
                                        <strong>Biblioteka zasobów</strong>
                                        <span>Importuj, przeglądaj i pobieraj lokalne grafiki, dźwięki oraz pliki.</span>
                                        <em>Otwórz bibliotekę →</em>
                                    </button>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('spike')}>
                                        <span className={styles.homeCardIcon}>▣</span>
                                        <strong>LEGO SPIKE</strong>
                                        <span>Pybricks, połączenie z Hubem, kompilacja i wysyłanie programu.</span>
                                        <em>Podłącz Huba →</em>
                                    </button>
                                </div>
                                <div className={styles.homeFooter}>
                                    <strong>Gotowe do pracy</strong>
                                    <span>Scratch i edytor skryptów są dostępne od razu. LEGO SPIKE wymaga podłączenia kompatybilnego Huba.</span>
                                </div>
                            </div>
                        ) : null}
                        <div className={styles.editorHost} style={{display: activeWorkspace === '2d' ? 'block' : 'none'}}>
                            {children}
                        </div>
                        {activeWorkspace === 'script' ? <ScriptEditor projectName={projectName} setProjectName={setProjectName} /> : null}
                        {activeWorkspace === 'spike' ? <SpikeWorkspace /> : null}
                        {activeWorkspace === 'assets' ? <AssetsWorkspace /> : null}
                        {activeWorkspace !== 'home' && activeWorkspace !== '2d' && activeWorkspace !== 'script' && activeWorkspace !== 'spike' && activeWorkspace !== 'assets' && (
                            <div className={styles.comingSoon}>
                                <div className={styles.comingSoonIcon}>
                                    {workspaces.find(item => item.id === activeWorkspace).icon}
                                </div>
                                <div className={styles.eyebrow}>WORKSPACE MODULE</div>
                                <h1>{workspaceInfo[activeWorkspace].title}</h1>
                                <p>{workspaceInfo[activeWorkspace].description}</p>
                                <div className={styles.moduleStatus}>PLANNED MODULE <span /></div>
                            </div>
                        )}
                    </section>
                </main>
            </div>
        </div>
    );
};

export default WorkbenchShell;
