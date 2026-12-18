import React from 'react';
import styles from './workspace-shell.css';

const TABS = [
    {id: '2d', label: '2D'},
    {id: '3d', label: '3D'},
    {id: 'script', label: 'Script'},
    {id: 'visual', label: 'Visual'},
    {id: 'assets', label: 'Zasoby'},
    {id: 'animation', label: 'Animacja'},
    {id: 'debug', label: 'Debug'},
    {id: 'spike', label: 'LEGO SPIKE'}
];

const PANEL_CONTENT = {
    '3d': {
        eyebrow: 'ŚRODOWISKO 3D',
        title: 'Edytor 3D',
        description: 'Tryb 3D jest zaplanowany na kolejny etap. Najpierw powstanie stabilny edytor 2D i system projektów.',
        status: 'W PLANIE'
    },
    script: {
        eyebrow: 'EDYTOR KODU',
        title: 'Script Editor',
        description: 'Osobna przestrzeń na skrypty, karty plików, podświetlanie składni, autouzupełnianie i diagnostykę.',
        status: 'BAZA INTERFEJSU'
    },
    visual: {
        eyebrow: 'PROGRAMOWANIE WIZUALNE',
        title: 'Visual Scripting',
        description: 'Tutaj będzie można tworzyć logikę za pomocą bloków i grafów. Integrację z istniejącym silnikiem Scratch zachowamy jako punkt wyjścia.',
        status: 'BAZA INTERFEJSU'
    },
    assets: {
        eyebrow: 'ZASOBY PROJEKTU',
        title: 'Assets',
        description: 'Przeglądarka plików projektu, grafiki, dźwięki, modele i pozostałe zasoby.',
        status: 'BAZA INTERFEJSU'
    },
    animation: {
        eyebrow: 'ANIMACJA',
        title: 'Animation Timeline',
        description: 'Oś czasu, klatki kluczowe i animowanie właściwości obiektów.',
        status: 'BAZA INTERFEJSU'
    },
    debug: {
        eyebrow: 'DIAGNOSTYKA',
        title: 'Debugger',
        description: 'Konsola, komunikaty błędów, punkty przerwania i podgląd zmiennych.',
        status: 'BAZA INTERFEJSU'
    },
    spike: {
        eyebrow: 'ROBOTYKA',
        title: 'LEGO SPIKE Mode',
        description: 'Osobny tryb dla SPIKE Prime. Docelowo obsłuży Pybricks, oficjalne LEGO SPIKE MicroPython oraz programowanie blokowe — jako oddzielne środowiska.',
        status: 'BAZA INTERFEJSU'
    }
};

class WorkspaceShell extends React.Component {
    constructor (props) {
        super(props);
        this.state = {
            activeTab: '2d'
        };
    }

    renderPlaceholder (tab) {
        const content = PANEL_CONTENT[tab.id];

        return (
            <section
                key={tab.id}
                className={`${styles.panel} ${this.state.activeTab === tab.id ? styles.visible : styles.hidden}`}
                aria-hidden={this.state.activeTab !== tab.id}
            >
                <div className={styles.placeholderWrap}>
                    <div className={styles.placeholderCard}>
                        <div className={styles.eyebrow}>{content.eyebrow}</div>
                        <h1 className={styles.placeholderTitle}>{content.title}</h1>
                        <p className={styles.description}>{content.description}</p>
                        <span className={styles.status}>{content.status}</span>
                    </div>
                </div>
            </section>
        );
    }

    render () {
        return (
            <div className={styles.shell}>
                <header className={styles.topbar}>
                    <div className={styles.brand}>
                        <div className={styles.brandMark}>TW</div>
                        <div className={styles.brandText}>
                            <div className={styles.brandName}>TURBOWARP STUDIO</div>
                            <div className={styles.brandSubtitle}>Środowisko tworzenia</div>
                        </div>
                    </div>

                    <nav className={styles.navigation} aria-label="Główne zakładki">
                        {TABS.map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                className={`${styles.tab} ${this.state.activeTab === tab.id ? styles.active : ''}`}
                                aria-pressed={this.state.activeTab === tab.id}
                                onClick={() => this.setState({activeTab: tab.id})}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </nav>

                    <div className={styles.topbarStatus}>WERSJA ROZWOJOWA</div>
                </header>

                <main className={styles.main}>
                    <section
                        className={`${styles.panel} ${this.state.activeTab === '2d' ? styles.visible : styles.hidden}`}
                        aria-hidden={this.state.activeTab !== '2d'}
                    >
                        <div className={styles.editorHost}>
                            {this.props.children}
                        </div>
                    </section>
                    {TABS.filter(tab => tab.id !== '2d').map(tab => this.renderPlaceholder(tab))}
                </main>
            </div>
        );
    }
}

export default WorkspaceShell;
