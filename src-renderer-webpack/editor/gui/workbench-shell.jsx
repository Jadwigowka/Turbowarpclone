import React, {useEffect, useRef, useState} from 'react';
import styles from './workbench-shell.css';
import ScriptEditor from './script-editor.jsx';
import SpikeWorkspace from './spike-workspace.jsx';
import AssetsWorkspace from './assets-workspace.jsx';
import ThreeDWorkspace from './three-d-workspace.jsx';
import {createProject, exportActiveProject, getActiveProject, importProject, renameActiveProject, PROJECT_CHANGE_EVENT} from './project-store';

const workspaces = [
    {id: 'home', label: 'Start', icon: '⌂'},
    {id: '2d', label: 'Scratch 2D', icon: '2D'},
    {id: '3d', label: 'Scena 3D', icon: '3D'},
    {id: 'script', label: 'Skrypty', icon: 'Py'},
    {id: 'visual', label: 'Grafy', icon: 'G'},
    {id: 'assets', label: 'Zasoby', icon: 'A'},
    {id: 'animation', label: 'Animacja', icon: 'An'},
    {id: 'debug', label: 'Debuger', icon: 'D'},
    {id: 'spike', label: 'LEGO SPIKE', icon: 'SP'}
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
                    <span className={styles.status}>Projekt lokalny</span>
                    <button className={styles.topButton} type="button" onClick={handleCreateProject}>Nowy</button>
                    <button className={styles.topButton} type="button" onClick={handleExportProject}>Eksport</button>
                    <button className={styles.topButton} type="button" onClick={() => importProjectRef.current?.click()}>Import</button>
                    <input ref={importProjectRef} type="file" accept=".json,.twstudio.json,application/json" style={{display: 'none'}} onChange={handleImportProject} />
                    
                </div>
            </header>

            <div className={styles.workspace}>
                <nav className={styles.sidebar} aria-label="Workspace navigation">
                    <div className={styles.sidebarLabel}>OBSZARY ROBOCZE</div>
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
                        <span>Projekt lokalny</span>
                    </div>
                </nav>

                <main className={styles.main}>
                    <div className={styles.workspaceBar}>
                        <div className={styles.breadcrumb}>
                            <span>Projekt</span>
                            <span className={styles.breadcrumbDivider}>/</span>
                            <strong>{workspaces.find(item => item.id === activeWorkspace).label}</strong>
                        </div>
                        
                    </div>

                    <section className={styles.content}>
                        {activeWorkspace === 'home' ? (
                            <div className={styles.homeDashboard}>
                                <div className={styles.homeHero}>
                                    <div className={styles.homeEyebrow}>PROJEKT</div>
                                    <h1>Obszary robocze</h1>
                                    <p>Wybierz edytor, w którym chcesz pracować.</p>
                                </div>
                                <div className={styles.homeCards}>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('2d')}>
                                        <span className={styles.homeCardIcon}>▧</span>
                                        <strong>Scratch 2D</strong>
                                        <span>Edytor blokowy i podgląd projektu.</span>
                                        <em>Otwórz</em>
                                    </button>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('script')}>
                                        <span className={styles.homeCardIcon}>⌘</span>
                                        <strong>Edytor skryptów</strong>
                                        <span>Python, Scratch Text i pliki projektu.</span>
                                        <em>Otwórz edytor →</em>
                                    </button>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('assets')}>
                                        <span className={styles.homeCardIcon}>▤</span>
                                        <strong>Biblioteka zasobów</strong>
                                        <span>Pliki graficzne, dźwięki i pozostałe zasoby.</span>
                                        <em>Otwórz</em>
                                    </button>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('spike')}>
                                        <span className={styles.homeCardIcon}>▣</span>
                                        <strong>LEGO SPIKE</strong>
                                        <span>Programowanie Huba w Pybricks MicroPython.</span>
                                        <em>Otwórz</em>
                                    </button>
                                    <button type="button" className={styles.homeCard} onClick={() => setActiveWorkspace('3d')}>
                                        <span className={styles.homeCardIcon}>◇</span>
                                        <strong>Edytor 3D</strong>
                                        <span>Obiekty 3D, transformacje i hierarchia sceny.</span>
                                        <em>Otwórz</em>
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
                                
                                <h1>{workspaceInfo[activeWorkspace].title}</h1>
                                <p>{workspaceInfo[activeWorkspace].description}</p>
                                <div className={styles.moduleStatus}>Moduł niedostępny</div>
                            </div>
                        )}
                    </section>
                </main>
            </div>
        </div>
    );
};

export default WorkbenchShell;
