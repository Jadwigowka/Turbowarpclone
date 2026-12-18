import React, {useEffect, useRef, useState} from 'react';
import styles from './workbench-shell.css';
import ScriptEditor from './script-editor.jsx';
import SpikeWorkspace from './spike-workspace.jsx';
import AssetsWorkspace from './assets-workspace.jsx';
import ThreeDWorkspace from './three-d-workspace.jsx';
import {createProject, exportActiveProject, getActiveProject, importProject, renameActiveProject, PROJECT_CHANGE_EVENT} from './project-store';

const workspaces = [
    {id: 'home', label: 'Home', icon: '⌂'},
    {id: '2d', label: '2D', icon: '▧'},
    {id: '3d', label: '3D', icon: '◇'},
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
    '3d': {
        title: 'Edytor 3D',
        description: 'Moduł 3D jest zaplanowany po ustabilizowaniu edytora 2D. Nie ma jeszcze renderera ani widoku sceny.'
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
    const importProjectRef = useRef(null);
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

    useEffect(() => {
        let active = true;
        getActiveProject().then(project => {
            if (active) setProjectName(project.name);
        }).catch(error => {
            if (active) console.error('Could not load the active project:', error);
        });
        const handleProjectChange = event => {
            if (event.detail && typeof event.detail.name === 'string') {
                setProjectName(event.detail.name);
            }
        };
        window.addEventListener(PROJECT_CHANGE_EVENT, handleProjectChange);
        return () => {
            active = false;
            window.removeEventListener(PROJECT_CHANGE_EVENT, handleProjectChange);
        };
    }, []);

    const handleCreateProject = async () => {
        const name = window.prompt('Nazwa nowego projektu:', 'Untitled Project');
        if (name === null) return;
        try {
            await createProject(name);
        } catch (error) {
            window.alert('Nie udało się utworzyć projektu: ' + error.message);
        }
    };

    const handleRenameProject = event => {
        setProjectName(event.target.value);
    };

    const handleSaveProjectName = async () => {
        try {
            await renameActiveProject(projectName);
        } catch (error) {
            window.alert('Nie udało się zmienić nazwy projektu: ' + error.message);
        }
    };

    const handleImportProject = async event => {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        try {
            const project = await importProject(file);
            setProjectName(project.name);
        } catch (error) {
            window.alert('Nie udało się zaimportować projektu: ' + error.message);
        }
    };

    const handleExportProject = async () => {
        try {
            await exportActiveProject();
        } catch (error) {
            window.alert('Nie udało się wyeksportować projektu: ' + error.message);
        }
    };

    return (
        <div className={styles.workbench}>
            <header className={styles.topbar}>
                <div className={styles.brand}>
                    <span className={styles.brandMark}>T</span>
                    <span>TurboWarp Studio</span>
                    <input className={styles.projectNameInput} aria-label="Nazwa projektu" value={projectName} onChange={handleRenameProject} onBlur={handleSaveProjectName} />
                </div>
                <div className={styles.topbarActions}>
                    <span className={styles.status}>LOCAL PROJECT</span>
                    <button className={styles.topButton} type="button" onClick={handleCreateProject}>Nowy</button>
                    <button className={styles.topButton} type="button" onClick={handleExportProject}>Eksport</button>
                    <button className={styles.topButton} type="button" onClick={() => importProjectRef.current?.click()}>Import</button>
                    <input ref={importProjectRef} type="file" accept=".json,.twstudio.json,application/json" style={{display: 'none'}} onChange={handleImportProject} />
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
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('3d')}>
                                        <span className={styles.homeCardIcon}>◇</span>
                                        <strong>Edytor 3D</strong>
                                        <span>Twórz sceny, dodawaj bryły i edytuj ich pozycję, obrót oraz skalę.</span>
                                        <em>Otwórz scenę →</em>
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
                        {activeWorkspace === '3d' ? <ThreeDWorkspace /> : null}
                        {activeWorkspace !== 'home' && activeWorkspace !== '2d' && activeWorkspace !== 'script' && activeWorkspace !== 'spike' && activeWorkspace !== 'assets' && activeWorkspace !== '3d' && (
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
