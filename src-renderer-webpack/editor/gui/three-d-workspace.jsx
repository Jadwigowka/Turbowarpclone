import React, {useEffect, useRef, useState} from 'react';
import {loadWorkspaceData, saveWorkspaceData, PROJECT_CHANGE_EVENT} from './project-store';
import {createSceneRenderer} from './three-d-renderer';
import styles from './three-d-workspace.css';

const createDefaultScene = () => [{
    id: 'cube-default',
    name: 'Cube',
    type: 'cube',
    position: [0, .5, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#7777dd'
}];

const createId = () => window.crypto && window.crypto.randomUUID
    ? window.crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);

const readVector = (value, fallback, minimum = -Infinity) => Array.isArray(value) && value.length === 3
    ? value.map((item, index) => {
        const number = Number(item);
        return Number.isFinite(number) ? Math.max(minimum, number) : fallback[index];
    })
    : fallback;

const normalizeScene = objects => {
    const usedIds = new Set();
    return objects.filter(object =>
        object && ['cube', 'sphere', 'plane'].includes(object.type)
    ).slice(0, 500).map(object => {
        let id = typeof object.id === 'string' && object.id ? object.id : createId();
        if (usedIds.has(id)) id = createId();
        usedIds.add(id);
        return {
            id,
            name: String(object.name || object.type || 'Object').slice(0, 60),
            type: object.type,
            position: readVector(object.position, [0, .5, 0]),
            rotation: readVector(object.rotation, [0, 0, 0]),
            scale: readVector(object.scale, [1, 1, 1], .01),
            color: /^#[0-9a-f]{6}$/i.test(object.color || '') ? object.color : '#7777dd'
        };
    });
};

const ThreeDWorkspace = () => {
    const canvasRef = useRef(null);
    const rendererRef = useRef(null);
    const importRef = useRef(null);
    const [objects, setObjects] = useState(createDefaultScene);
    const [selectedId, setSelectedId] = useState('cube-default');
    const [projectHydrated, setProjectHydrated] = useState(false);
    const hydratedOnce = useRef(false);
    const [error, setError] = useState('');
    const [sceneName, setSceneName] = useState('Scene');
    const [transformMode, setTransformMode] = useState('move');

    const selectedObject = objects.find(object => object.id === selectedId) || null;

    useEffect(() => {
        let cancelled = false;
        let loadVersion = 0;
        const hydrate = async () => {
            const version = ++loadVersion;
            setProjectHydrated(false);
            try {
                const saved = await loadWorkspaceData('3d');
                if (cancelled || version !== loadVersion) return;
                if (saved && Array.isArray(saved.objects)) {
                    const normalized = normalizeScene(saved.objects);
                    setObjects(normalized);
                    setSelectedId(normalized.some(object => object.id === saved.selectedId)
                        ? saved.selectedId
                        : (normalized[0] ? normalized[0].id : ''));
                    setSceneName(String(saved.sceneName || 'Scene'));
                } else if (hydratedOnce.current) {
                    setObjects(createDefaultScene());
                    setSelectedId('cube-default');
                    setSceneName('Scene');
                }
                hydratedOnce.current = true;
            } catch (loadError) {
                if (!cancelled) setError('Nie można wczytać sceny: ' + loadError.message);
            } finally {
                if (!cancelled && version === loadVersion) setProjectHydrated(true);
            }
        };
        hydrate();
        const handleProjectChange = () => hydrate();
        window.addEventListener(PROJECT_CHANGE_EVENT, handleProjectChange);
        return () => {
            cancelled = true;
            window.removeEventListener(PROJECT_CHANGE_EVENT, handleProjectChange);
        };
    }, []);

    useEffect(() => {
        if (!projectHydrated) return undefined;
        const timeout = window.setTimeout(() => {
            saveWorkspaceData('3d', {sceneName, objects, selectedId}).catch(saveError => {
                setError('Nie można zapisać sceny: ' + saveError.message);
            });
        }, 250);
        return () => window.clearTimeout(timeout);
    }, [objects, selectedId, sceneName, projectHydrated]);

    useEffect(() => {
        let renderer;
        try {
            renderer = createSceneRenderer(canvasRef.current);
            rendererRef.current = renderer;
            renderer.setObjects(objects);
            renderer.setOnSelect(setSelectedId);
            renderer.setOnTransformChange((id, property, vector) => {
                setObjects(current => current.map(object => object.id === id ? {...object, [property]: vector} : object));
            });
            renderer.setSelectedId(selectedId);
            setError('');
        } catch (rendererError) {
            setError(rendererError.message || 'Nie udało się uruchomić renderera 3D.');
        }
        return () => {
            if (renderer) renderer.dispose();
            rendererRef.current = null;
        };
    }, []);

    useEffect(() => {
        if (rendererRef.current) rendererRef.current.setObjects(objects);
    }, [objects]);

    useEffect(() => {
        if (rendererRef.current) rendererRef.current.setSelectedId(selectedId);
    }, [selectedId]);

    const addObject = type => {
        const labels = {cube: 'Cube', sphere: 'Sphere', plane: 'Plane'};
        const object = {
            id: createId(),
            name: labels[type] || 'Object',
            type,
            position: [objects.length * .35, type === 'plane' ? .01 : .5, 0],
            rotation: [0, 0, 0],
            scale: type === 'plane' ? [2, 1, 2] : [1, 1, 1],
            color: type === 'sphere' ? '#54b8a8' : type === 'plane' ? '#9a9eaa' : '#7777dd'
        };
        setObjects(current => [...current, object]);
        setSelectedId(object.id);
    };

    const updateSelected = (property, axis, value) => {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) return;
        setObjects(current => current.map(object => {
            if (object.id !== selectedId) return object;
            if (property === 'name' || property === 'color') return {...object, [property]: value};
            const next = [...object[property]];
            next[axis] = property === 'scale' ? Math.max(.01, numericValue) : numericValue;
            return {...object, [property]: next};
        }));
    };

    const duplicateSelected = () => {
        if (!selectedObject) return;
        const copy = {
            ...selectedObject,
            id: createId(),
            name: selectedObject.name + ' Copy',
            position: [selectedObject.position[0] + .75, selectedObject.position[1], selectedObject.position[2] + .5]
        };
        setObjects(current => [...current, copy]);
        setSelectedId(copy.id);
    };

    const deleteSelected = () => {
        if (!selectedObject) return;
        const remaining = objects.filter(object => object.id !== selectedId);
        setObjects(remaining);
        setSelectedId(remaining[0] ? remaining[0].id : '');
    };

    const exportScene = () => {
        const blob = new Blob([JSON.stringify({version: 1, sceneName, objects}, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = (sceneName.replace(/[^a-z0-9_-]+/gi, '-') || 'scene') + '.tw3d.json';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const importScene = async event => {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        try {
            if (file.size > 10 * 1024 * 1024) throw new Error('Plik sceny przekracza limit 10 MB.');
            const parsed = JSON.parse(await file.text());
            if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.objects)) {
                throw new Error('Nieobsługiwany format sceny 3D.');
            }
            const imported = normalizeScene(parsed.objects);
            setObjects(imported);
            setSelectedId(imported[0] ? imported[0].id : '');
            setSceneName(String(parsed.sceneName || 'Imported Scene').slice(0, 60));
            setError('');
        } catch (importError) {
            setError('Nie udało się zaimportować sceny: ' + importError.message);
        }
    };

    return (
        <div className={styles.workspace3d}>
            <aside className={styles.scenePanel}>
                <div className={styles.panelHeading}>SCENE</div>
                <label className={styles.sceneNameLabel}>
                    Scene name
                    <input value={sceneName} maxLength={60} onChange={event => setSceneName(event.target.value)} />
                </label>
                <div className={styles.panelHeading}>ADD OBJECT</div>
                <div className={styles.addButtons}>
                    <button type="button" onClick={() => addObject('cube')}>+ Cube</button>
                    <button type="button" onClick={() => addObject('sphere')}>+ Sphere</button>
                    <button type="button" onClick={() => addObject('plane')}>+ Plane</button>
                </div>
                <div className={styles.panelHeading}>OBJECTS <span>{objects.length}</span></div>
                <div className={styles.objectList}>
                    {objects.map(object => (
                        <button
                            key={object.id}
                            type="button"
                            className={object.id === selectedId ? styles.objectSelected : styles.objectItem}
                            onClick={() => setSelectedId(object.id)}
                        >
                            <span className={styles.objectGlyph}>{object.type === 'sphere' ? '●' : object.type === 'plane' ? '▱' : '■'}</span>
                            <span>{object.name}</span>
                        </button>
                    ))}
                    {!objects.length ? <div className={styles.emptyObjects}>Scene is empty.</div> : null}
                </div>
                <div className={styles.sceneActions}>
                    <button type="button" onClick={duplicateSelected} disabled={!selectedObject}>Duplicate</button>
                    <button type="button" onClick={deleteSelected} disabled={!selectedObject}>Delete</button>
                </div>
                <div className={styles.panelFootnote}>Scene data is saved in the current project.</div>
            </aside>

            <section className={styles.viewportColumn}>
                <div className={styles.viewportToolbar}>
                    <div><strong>3D VIEWPORT</strong><span>WebGL 2 · Perspective</span></div>
                    <div className={styles.viewportActions}>
                        <div className={styles.transformModes} role="group" aria-label="Transform mode">
                            {['move', 'rotate', 'scale'].map(mode => (
                                <button
                                    key={mode}
                                    type="button"
                                    className={transformMode === mode ? styles.modeActive : ''}
                                    aria-pressed={transformMode === mode}
                                    onClick={() => {
                                        setTransformMode(mode);
                                        if (rendererRef.current) rendererRef.current.setTransformMode(mode);
                                    }}
                                >{mode === 'move' ? 'Move (G)' : mode === 'rotate' ? 'Rotate (R)' : 'Scale (S)'}</button>
                            ))}
                        </div>
                        <button type="button" onClick={() => rendererRef.current && rendererRef.current.resetCamera()}>Reset camera</button>
                        <button type="button" onClick={exportScene}>Export scene</button>
                        <button type="button" onClick={() => importRef.current && importRef.current.click()}>Import scene</button>
                        <input ref={importRef} type="file" accept=".json,.tw3d.json,application/json" onChange={importScene} />
                    </div>
                </div>
                <div className={styles.viewport}>
                    <canvas
                        ref={canvasRef}
                        tabIndex={0}
                        aria-label="Interactive 3D scene viewport. Drag colored axis handles to transform the selected object."
                        onKeyDown={event => {
                            const modes = {g: 'move', r: 'rotate', s: 'scale'};
                            const mode = modes[event.key.toLowerCase()];
                            if (mode) {
                                event.preventDefault();
                                setTransformMode(mode);
                                if (rendererRef.current) rendererRef.current.setTransformMode(mode);
                            } else if (event.key === 'Escape') {
                                setTransformMode('move');
                                if (rendererRef.current) rendererRef.current.setTransformMode('move');
                            }
                        }}
                    />
                    <div className={styles.viewportHint}>Drag to orbit · Scroll to zoom · Drag colored axes to transform</div>
                    {error ? <div className={styles.viewportError}>{error}</div> : null}
                </div>
                <div className={styles.viewportStatus}>
                    <span>{objects.length} object{objects.length === 1 ? '' : 's'}</span>
                    <span>Grid: 1 unit</span>
                    <span>Camera: orbit</span>
                </div>
            </section>

            <aside className={styles.propertiesPanel}>
                <div className={styles.panelHeading}>PROPERTIES</div>
                {!selectedObject ? (
                    <div className={styles.emptyProperties}>Select an object or add a new primitive.</div>
                ) : (
                    <>
                        <label className={styles.propertyLabel}>Name
                            <input value={selectedObject.name} onChange={event => updateSelected('name', 0, event.target.value)} />
                        </label>
                        <label className={styles.propertyLabel}>Type
                            <input value={selectedObject.type} readOnly />
                        </label>
                        <label className={styles.propertyLabel}>Color
                            <input className={styles.colorInput} type="color" value={selectedObject.color} onChange={event => updateSelected('color', 0, event.target.value)} />
                        </label>
                        {['position', 'rotation', 'scale'].map(property => (
                            <div className={styles.transformGroup} key={property}>
                                <div className={styles.transformHeading}>{property}</div>
                                <div className={styles.axisInputs}>
                                    {['X', 'Y', 'Z'].map((axis, index) => (
                                        <label key={axis}><span>{axis}</span>
                                            <input
                                                type="number"
                                                step={property === 'rotation' ? 5 : .1}
                                                value={Number(selectedObject[property][index].toFixed(2))}
                                                onChange={event => updateSelected(property, index, event.target.value)}
                                            />
                                        </label>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </>
                )}
                <div className={styles.propertiesFootnote}>Transforms are measured in scene units. Rotation values are degrees.</div>
            </aside>
        </div>
    );
};

export default ThreeDWorkspace;
