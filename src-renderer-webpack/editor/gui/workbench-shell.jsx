import React, {useState} from 'react';
import styles from './workbench-shell.css';
import ScriptEditor from './script-editor.jsx';
import SpikeWorkspace from './spike-workspace.jsx';

const workspaces = [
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
        description: 'Przeglądarka zasobów projektu: grafiki, dźwięki, skrypty i pliki.'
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
    const [activeWorkspace, setActiveWorkspace] = useState('2d');
    const [projectName, setProjectName] = useState('Untitled Project');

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
                    <button className={styles.topButton} type="button" onClick={() => setActiveWorkspace("script")}>Project</button>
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
                        <span>Studio preview</span>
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
                        <div className={styles.editorHost} style={{display: activeWorkspace === '2d' ? 'block' : 'none'}}>
                            {children}
                        </div>
                        {activeWorkspace === 'script' ? <ScriptEditor projectName={projectName} setProjectName={setProjectName} /> : null}
                        {activeWorkspace === 'spike' ? <SpikeWorkspace /> : null}
                        {activeWorkspace !== '2d' && activeWorkspace !== 'script' && activeWorkspace !== 'spike' && (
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
