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

const identityMatrix = () => [
    1, 0, 0, 0, 0, 1, 0, 0,
    0, 0, 1, 0, 0, 0, 0, 1
];

const multiplyMatrix = (a, b) => {
    const out = new Array(16).fill(0);
    for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
            for (let index = 0; index < 4; index++) {
                out[column * 4 + row] += a[index * 4 + row] * b[column * 4 + index];
            }
        }
    }
    return out;
};

const invertMatrix = matrix => {
    const rows = Array.from({length: 4}, (_, row) => [
        matrix[row], matrix[4 + row], matrix[8 + row], matrix[12 + row],
        row === 0 ? 1 : 0, row === 1 ? 1 : 0, row === 2 ? 1 : 0, row === 3 ? 1 : 0
    ]);
    for (let column = 0; column < 4; column++) {
        let pivot = column;
        for (let row = column + 1; row < 4; row++) {
            if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
        }
        if (Math.abs(rows[pivot][column]) < 1e-10) return null;
        [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
        const divisor = rows[column][column];
        for (let index = 0; index < 8; index++) rows[column][index] /= divisor;
        for (let row = 0; row < 4; row++) {
            if (row === column) continue;
            const factor = rows[row][column];
            for (let index = 0; index < 8; index++) rows[row][index] -= factor * rows[column][index];
        }
    }
    const inverse = new Array(16);
    for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 4; column++) inverse[column * 4 + row] = rows[row][column + 4];
    }
    return inverse;
};

const makeTransformMatrix = object => {
    const [x, y, z] = (object.rotation || [0, 0, 0]).map(value => value * Math.PI / 180);
    const [sx, sy, sz] = object.scale || [1, 1, 1];
    const cx = Math.cos(x), xx = Math.sin(x);
    const cy = Math.cos(y), yy = Math.sin(y);
    const cz = Math.cos(z), zz = Math.sin(z);
    const rotation = [
        cz * cy, zz * cy, -yy, 0,
        cz * yy * xx - zz * cx, zz * yy * xx + cz * cx, cy * xx, 0,
        cz * yy * cx + zz * xx, zz * yy * cx - cz * xx, cy * cx, 0,
        0, 0, 0, 1
    ];
    rotation[0] *= sx; rotation[1] *= sx; rotation[2] *= sx;
    rotation[4] *= sy; rotation[5] *= sy; rotation[6] *= sy;
    rotation[8] *= sz; rotation[9] *= sz; rotation[10] *= sz;
    rotation[12] = object.position[0];
    rotation[13] = object.position[1];
    rotation[14] = object.position[2];
    return rotation;
};

const getWorldMatrix = (object, objects, visited = new Set()) => {
    if (!object || visited.has(object.id)) return identityMatrix();
    visited.add(object.id);
    const parent = objects.find(candidate => candidate.id === object.parentId && candidate.type === 'group');
    const local = makeTransformMatrix(object);
    return parent ? multiplyMatrix(getWorldMatrix(parent, objects, visited), local) : local;
};

const transformDirection = (matrix, vector) => [
    matrix[0] * vector[0] + matrix[4] * vector[1] + matrix[8] * vector[2],
    matrix[1] * vector[0] + matrix[5] * vector[1] + matrix[9] * vector[2],
    matrix[2] * vector[0] + matrix[6] * vector[1] + matrix[10] * vector[2]
];

const decomposeMatrix = matrix => {
    const position = [matrix[12], matrix[13], matrix[14]];
    const scale = [
        Math.hypot(matrix[0], matrix[1], matrix[2]),
        Math.hypot(matrix[4], matrix[5], matrix[6]),
        Math.hypot(matrix[8], matrix[9], matrix[10])
    ];
    if (scale.some(value => value < 1e-8)) return null;
    const r00 = matrix[0] / scale[0], r10 = matrix[1] / scale[0], r20 = matrix[2] / scale[0];
    const r21 = matrix[6] / scale[1], r22 = matrix[10] / scale[2];
    const r01 = matrix[4] / scale[1], r11 = matrix[5] / scale[1];
    const y = Math.asin(Math.max(-1, Math.min(1, -r20)));
    const x = Math.atan2(r21, r22);
    const z = Math.atan2(r10, r00);
    if (Math.abs(r20) > .9999) {
        return {position, scale, rotation: [0, y * 180 / Math.PI, Math.atan2(-r01, r11) * 180 / Math.PI]};
    }
    return {position, scale, rotation: [x * 180 / Math.PI, y * 180 / Math.PI, z * 180 / Math.PI]};
};

const reparentTransform = (object, nextParent, objects) => {
    const world = getWorldMatrix(object, objects);
    const parentWorld = nextParent ? getWorldMatrix(nextParent, objects) : identityMatrix();
    const inverseParent = invertMatrix(parentWorld);
    if (!inverseParent) return null;
    return decomposeMatrix(multiplyMatrix(inverseParent, world));
};

const normalizeScene = objects => {
    const usedIds = new Set();
    const normalized = objects.filter(object => {
        if (!object) return false;
        if (object.type === 'group' || ['cube', 'sphere', 'plane'].includes(object.type)) return true;
        if (object.type !== 'mesh' || !object.meshData) return false;
        const {positions, normals} = object.meshData;
        return Array.isArray(positions) && Array.isArray(normals) &&
            positions.length >= 9 && positions.length <= 180000 &&
            positions.length % 9 === 0 && normals.length === positions.length &&
            positions.every(Number.isFinite) && normals.every(Number.isFinite);
    }).slice(0, 500).map(object => {
        let id = typeof object.id === 'string' && object.id ? object.id : createId();
        if (usedIds.has(id)) id = createId();
        usedIds.add(id);
        return {
            id,
            name: String(object.name || object.type || 'Object').slice(0, 60),
            type: object.type,
            parentId: typeof object.parentId === 'string' ? object.parentId : null,
            position: readVector(object.position, [0, .5, 0]),
            rotation: readVector(object.rotation, [0, 0, 0]),
            scale: readVector(object.scale, [1, 1, 1], .01),
            color: /^#[0-9a-f]{6}$/i.test(object.color || '') ? object.color : '#7777dd',
            visible: object.visible !== false,
            locked: object.locked === true,
            ...(object.type === 'mesh' ? {
                meshData: {
                    positions: object.meshData.positions.map(Number),
                    normals: object.meshData.normals.map(Number)
                }
            } : {})
        };
    });
    const groupIds = new Set(normalized.filter(object => object.type === 'group').map(object => object.id));
    const byId = new Map(normalized.map(object => [object.id, object]));
    const validParent = object => {
        if (!groupIds.has(object.parentId) || object.parentId === object.id) return null;
        const visited = new Set([object.id]);
        let current = byId.get(object.parentId);
        while (current) {
            if (visited.has(current.id)) return null;
            visited.add(current.id);
            current = byId.get(current.parentId);
        }
        return object.parentId;
    };
    return normalized.map(object => ({...object, parentId: validParent(object)}));
};

const parseOBJ = source => {
    const vertices = [];
    const positions = [];
    const normals = [];
    const lines = source.split(/\r?\n/);
    const resolveIndex = (index, length) => {
        const value = Number(index);
        if (!Number.isInteger(value) || value === 0) return -1;
        return value > 0 ? value - 1 : length + value;
    };
    const addTriangle = (a, b, c) => {
        const edgeA = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const edgeB = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const normal = [
            edgeA[1] * edgeB[2] - edgeA[2] * edgeB[1],
            edgeA[2] * edgeB[0] - edgeA[0] * edgeB[2],
            edgeA[0] * edgeB[1] - edgeA[1] * edgeB[0]
        ];
        const length = Math.hypot(...normal) || 1;
        const unitNormal = normal.map(value => value / length);
        [a, b, c].forEach(vertex => {
            positions.push(...vertex);
            normals.push(...unitNormal);
        });
        if (positions.length > 180000) throw new Error('Model OBJ przekracza limit 20 000 trójkątów.');
    };
    lines.forEach(line => {
        const trimmed = line.split('#')[0].trim();
        if (!trimmed) return;
        const parts = trimmed.split(/\s+/);
        if (parts[0] === 'v') {
            const vertex = parts.slice(1, 4).map(Number);
            if (vertex.length !== 3 || !vertex.every(Number.isFinite)) {
                throw new Error('Plik OBJ zawiera nieprawidłowy wierzchołek.');
            }
            vertices.push(vertex);
        } else if (parts[0] === 'f') {
            if (parts.length < 4) return;
            const face = parts.slice(1).map(token => {
                const index = resolveIndex(token.split('/')[0], vertices.length);
                if (index < 0 || index >= vertices.length) {
                    throw new Error('Plik OBJ zawiera nieprawidłowy indeks ściany.');
                }
                return vertices[index];
            });
            for (let index = 1; index < face.length - 1; index++) {
                addTriangle(face[0], face[index], face[index + 1]);
            }
        }
    });
    if (!positions.length) throw new Error('Plik OBJ nie zawiera obsługiwanej geometrii.');
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < positions.length; index += 3) {
        for (let axis = 0; axis < 3; axis++) {
            minimum[axis] = Math.min(minimum[axis], positions[index + axis]);
            maximum[axis] = Math.max(maximum[axis], positions[index + axis]);
        }
    }
    const center = minimum.map((value, axis) => (value + maximum[axis]) * .5);
    const largestExtent = Math.max(
        maximum[0] - minimum[0],
        maximum[1] - minimum[1],
        maximum[2] - minimum[2],
        .0001
    );
    const fitScale = 1.5 / largestExtent;
    for (let index = 0; index < positions.length; index += 3) {
        positions[index] = (positions[index] - center[0]) * fitScale;
        positions[index + 1] = (positions[index + 1] - center[1]) * fitScale;
        positions[index + 2] = (positions[index + 2] - center[2]) * fitScale;
    }
    return {positions, normals};
};


const parseGLB = buffer => {
    const view = new DataView(buffer);
    if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) {
        throw new Error('Nieprawidłowy plik GLB.');
    }
    if (view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== buffer.byteLength) {
        throw new Error('Obsługiwany jest wyłącznie poprawny format GLB 2.0.');
    }
    let json = null;
    let binaryChunk = null;
    let offset = 12;
    while (offset + 8 <= buffer.byteLength) {
        const length = view.getUint32(offset, true);
        const type = view.getUint32(offset + 4, true);
        const start = offset + 8;
        const end = start + length;
        if (end > buffer.byteLength) throw new Error('Plik GLB ma uszkodzoną strukturę chunków.');
        if (type === 0x4e4f534a) {
            json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, start, length)).trim());
        } else if (type === 0x004e4942) {
            binaryChunk = new DataView(buffer, start, length);
        }
        offset = end;
    }
    if (!json || !binaryChunk || !json.meshes || !json.bufferViews || !json.accessors) {
        throw new Error('GLB nie zawiera obsługiwanej geometrii osadzonej w pliku.');
    }
    if (json.buffers?.[0]?.uri) throw new Error('GLB z zewnętrznymi plikami binarnymi nie jest obsługiwany.');
    const readAccessor = (accessorIndex, expectedType, allowedTypes) => {
        const accessor = json.accessors[accessorIndex];
        if (!accessor || accessor.type !== expectedType || !allowedTypes.includes(accessor.componentType)) {
            throw new Error('GLB zawiera nieobsługiwany typ atrybutu.');
        }
        const bufferView = json.bufferViews[accessor.bufferView];
        if (!bufferView || (bufferView.buffer || 0) !== 0) {
            throw new Error('GLB odwołuje się do nieobsługiwanego bufora.');
        }
        const componentBytes = accessor.componentType === 5126 ? 4 :
            accessor.componentType === 5125 ? 4 : accessor.componentType === 5123 ? 2 : 1;
        const components = expectedType === 'VEC3' ? 3 : 1;
        const stride = bufferView.byteStride || componentBytes * components;
        const start = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
        const end = start + Math.max(0, accessor.count - 1) * stride + componentBytes * components;
        if (!Number.isInteger(accessor.count) || accessor.count < 1 || end > binaryChunk.byteLength ||
            stride < componentBytes * components) {
            throw new Error('GLB zawiera nieprawidłowy zakres danych.');
        }
        const values = [];
        for (let index = 0; index < accessor.count; index++) {
            const item = [];
            for (let component = 0; component < components; component++) {
                const address = start + index * stride + component * componentBytes;
                let value;
                if (accessor.componentType === 5126) value = binaryChunk.getFloat32(address, true);
                else if (accessor.componentType === 5125) value = binaryChunk.getUint32(address, true);
                else if (accessor.componentType === 5123) value = binaryChunk.getUint16(address, true);
                else value = binaryChunk.getUint8(address);
                item.push(value);
            }
            values.push(components === 1 ? item[0] : item);
        }
        return values;
    };
    const positions = [];
    const normals = [];
    json.meshes.forEach(mesh => (mesh.primitives || []).forEach(primitive => {
        if (primitive.mode !== undefined && primitive.mode !== 4) return;
        if (primitive.extensions || primitive.targets) {
            throw new Error('GLB z rozszerzeniami geometrii lub morph targetami nie jest obsługiwany.');
        }
        const positionAccessor = json.accessors[primitive.attributes?.POSITION];
        if (!positionAccessor || positionAccessor.type !== 'VEC3' || positionAccessor.componentType !== 5126) {
            throw new Error('GLB musi zawierać pozycje wierzchołków jako float32 VEC3.');
        }
        const vertices = readAccessor(primitive.attributes.POSITION, 'VEC3', [5126]);
        const vertexNormals = primitive.attributes.NORMAL === undefined
            ? null
            : readAccessor(primitive.attributes.NORMAL, 'VEC3', [5126]);
        if (vertexNormals && vertexNormals.length !== vertices.length) {
            throw new Error('GLB zawiera niezgodną liczbę normalnych.');
        }
        const indices = primitive.indices === undefined
            ? vertices.map((_, index) => index)
            : readAccessor(primitive.indices, 'SCALAR', [5121, 5123, 5125]);
        if (indices.length % 3 !== 0) throw new Error('GLB zawiera niepełne trójkąty.');
        for (let index = 0; index < indices.length; index += 3) {
            const triangle = indices.slice(index, index + 3);
            if (triangle.some(vertex => !Number.isInteger(vertex) || vertex < 0 || vertex >= vertices.length)) {
                throw new Error('GLB zawiera nieprawidłowy indeks wierzchołka.');
            }
            const a = vertices[triangle[0]], b = vertices[triangle[1]], c = vertices[triangle[2]];
            const edgeA = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            const edgeB = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            const faceNormal = [
                edgeA[1] * edgeB[2] - edgeA[2] * edgeB[1],
                edgeA[2] * edgeB[0] - edgeA[0] * edgeB[2],
                edgeA[0] * edgeB[1] - edgeA[1] * edgeB[0]
            ];
            const normalLength = Math.hypot(...faceNormal) || 1;
            const flatNormal = faceNormal.map(value => value / normalLength);
            triangle.forEach(vertexIndex => {
                const vertex = vertices[vertexIndex];
                if (!vertex.every(Number.isFinite)) throw new Error('GLB zawiera nieprawidłowe współrzędne.');
                positions.push(...vertex);
                const normal = vertexNormals ? vertexNormals[vertexIndex] : flatNormal;
                if (!normal.every(Number.isFinite)) throw new Error('GLB zawiera nieprawidłowe normalne.');
                const length = Math.hypot(...normal) || 1;
                normals.push(...normal.map(value => value / length));
            });
            if (positions.length > 180000) throw new Error('Model GLB przekracza limit 20 000 trójkątów.');
        }
    }));
    if (!positions.length) throw new Error('GLB nie zawiera obsługiwanych trójkątów.');
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < positions.length; index += 3) {
        for (let axis = 0; axis < 3; axis++) {
            minimum[axis] = Math.min(minimum[axis], positions[index + axis]);
            maximum[axis] = Math.max(maximum[axis], positions[index + axis]);
        }
    }
    const center = minimum.map((value, axis) => (value + maximum[axis]) * .5);
    const largestExtent = Math.max(maximum[0] - minimum[0], maximum[1] - minimum[1], maximum[2] - minimum[2], .0001);
    const fitScale = 1.5 / largestExtent;
    for (let index = 0; index < positions.length; index += 3) {
        positions[index] = (positions[index] - center[0]) * fitScale;
        positions[index + 1] = (positions[index + 1] - center[1]) * fitScale;
        positions[index + 2] = (positions[index + 2] - center[2]) * fitScale;
    }
    return {positions, normals};
};

const ThreeDWorkspace = () => {
    const canvasRef = useRef(null);
    const rendererRef = useRef(null);
    const importRef = useRef(null);
    const [objects, setObjects] = useState(createDefaultScene);
    const [selectedId, setSelectedId] = useState('cube-default');
    const [selectedIds, setSelectedIds] = useState(['cube-default']);
    const [projectHydrated, setProjectHydrated] = useState(false);
    const hydratedOnce = useRef(false);
    const historyRef = useRef({past: [], future: [], lastObjects: null, lastSelectedId: '', restoring: false, pending: false, pendingTimer: null});
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const [error, setError] = useState('');
    const [sceneName, setSceneName] = useState('Scene');
    const [transformMode, setTransformMode] = useState('move');
    const [axisSpace, setAxisSpace] = useState('global');
    const [projectionMode, setProjectionMode] = useState('perspective');
    const [gridVisible, setGridVisible] = useState(true);
    const [axesVisible, setAxesVisible] = useState(true);
    const [snapSettings, setSnapSettings] = useState({move: .25, rotate: 15, scale: .1});
    const [collapsedGroups, setCollapsedGroups] = useState({});
    const [sceneFilter, setSceneFilter] = useState('');
    const [dropTargetId, setDropTargetId] = useState('');

    const selectedObject = objects.find(object => object.id === selectedId) || null;

    useEffect(() => {
        let cancelled = false;
        let loadVersion = 0;
        const hydrate = async () => {
            const version = ++loadVersion;
            if (historyRef.current.pendingTimer) window.clearTimeout(historyRef.current.pendingTimer);
            historyRef.current = {past: [], future: [], lastObjects: null, lastSelectedId: '', restoring: false, pending: false, pendingTimer: null};
            setCanUndo(false);
            setCanRedo(false);
            setProjectHydrated(false);
            try {
                const saved = await loadWorkspaceData('3d');
                if (cancelled || version !== loadVersion) return;
                if (saved && Array.isArray(saved.objects)) {
                    const normalized = normalizeScene(saved.objects);
                    setObjects(normalized);
                    const nextSelectedId = normalized.some(object => object.id === saved.selectedId)
                        ? saved.selectedId
                        : (normalized[0] ? normalized[0].id : '');
                    setSelectedId(nextSelectedId);
                    setSelectedIds(nextSelectedId ? [nextSelectedId] : []);
                    setSceneName(String(saved.sceneName || 'Scene'));
                } else if (hydratedOnce.current) {
                    setObjects(createDefaultScene());
                    setSelectedId('cube-default');
                    setSelectedIds(['cube-default']);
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
            renderer.setOnSelect(id => {
                setSelectedId(id);
                setSelectedIds([id]);
            });
            renderer.setOnTransformChange((id, property, vector) => {
                setObjects(current => current.map(object => object.id === id ? {...object, [property]: vector} : object));
            });
            renderer.setSelectedId(selectedId);
            renderer.setSnapSettings(snapSettings);
            renderer.setGridVisible(gridVisible);
            renderer.setAxesVisible(axesVisible);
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

    useEffect(() => {
        if (rendererRef.current) rendererRef.current.setSnapSettings(snapSettings);
    }, [snapSettings]);

    useEffect(() => {
        if (rendererRef.current) rendererRef.current.setGridVisible(gridVisible);
    }, [gridVisible]);

    useEffect(() => {
        if (rendererRef.current) rendererRef.current.setAxesVisible(axesVisible);
    }, [axesVisible]);

    useEffect(() => {
        if (!projectHydrated) return;
        const history = historyRef.current;
        if (history.restoring) {
            history.restoring = false;
            history.pending = false;
            if (history.pendingTimer) window.clearTimeout(history.pendingTimer);
            history.pendingTimer = null;
        } else if (history.lastObjects && history.lastObjects !== objects) {
            if (!history.pending) {
                history.past.push({objects: history.lastObjects, selectedId: history.lastSelectedId});
                if (history.past.length > 50) history.past.shift();
                history.future = [];
            }
            history.pending = true;
            if (history.pendingTimer) window.clearTimeout(history.pendingTimer);
            history.pendingTimer = window.setTimeout(() => {
                history.pending = false;
                history.pendingTimer = null;
            }, 600);
        }
        history.lastObjects = objects;
        history.lastSelectedId = selectedId;
        setCanUndo(history.past.length > 0);
        setCanRedo(history.future.length > 0);
    }, [objects, selectedId, projectHydrated]);

    const updateSnapSetting = (property, value) => {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) return;
        setSnapSettings(current => ({
            ...current,
            [property]: Math.max(0, Math.min(1000, numericValue))
        }));
    };

    const selectAllObjects = () => {
        const ids = objects.map(object => object.id);
        setSelectedIds(ids);
        setSelectedId(ids[0] || '');
    };

    const clearSelection = () => {
        setSelectedIds([]);
        setSelectedId('');
    };

    const selectSceneObject = (id, event) => {
        if (event && (event.ctrlKey || event.metaKey)) {
            const next = selectedIds.includes(id)
                ? selectedIds.filter(item => item !== id)
                : [...selectedIds, id];
            setSelectedIds(next);
            if (!next.length) setSelectedId('');
            else if (!next.includes(selectedId)) setSelectedId(next[next.length - 1]);
            return;
        }
        setSelectedId(id);
        setSelectedIds([id]);
    };

    const groups = objects.filter(object => object.type === 'group');
    const getAncestorGroups = object => {
        const ancestors = [];
        const visited = new Set();
        let parent = groups.find(group => group.id === object?.parentId);
        while (parent && !visited.has(parent.id)) {
            ancestors.push(parent);
            visited.add(parent.id);
            parent = groups.find(group => group.id === parent.parentId);
        }
        return ancestors;
    };
    const selectedTransformLocked = Boolean(selectedObject && (
        selectedObject.locked || getAncestorGroups(selectedObject).some(group => group.locked)
    ));
    const selectedRootObjects = objects.filter(object =>
        selectedIds.includes(object.id) &&
        !getAncestorGroups(object).some(group => selectedIds.includes(group.id))
    );
    const canAlignSelection = selectedRootObjects.length > 1 &&
        selectedRootObjects.every(object => !object.locked && !getAncestorGroups(object).some(group => group.locked));
    const canDistributeSelection = selectedRootObjects.length > 2 &&
        selectedRootObjects.every(object => !object.locked && !getAncestorGroups(object).some(group => group.locked));
    const activeParentGroup = selectedObject?.type === 'group'
        ? selectedObject
        : groups.find(group => group.id === selectedObject?.parentId) || null;
    const activeParentGroupUnavailable = Boolean(activeParentGroup && (
        activeParentGroup.locked ||
        activeParentGroup.visible === false ||
        getAncestorGroups(activeParentGroup).some(group => group.locked || group.visible === false)
    ));
    const sceneRows = [];
    const normalizedFilter = sceneFilter.trim().toLocaleLowerCase();
    const filteredIds = new Set();
    if (normalizedFilter) {
        objects.filter(object => object.name.toLocaleLowerCase().includes(normalizedFilter)).forEach(object => {
            filteredIds.add(object.id);
            getAncestorGroups(object).forEach(group => filteredIds.add(group.id));
            if (object.type === 'group') {
                const includeDescendants = groupId => objects.filter(child => child.parentId === groupId).forEach(child => {
                    filteredIds.add(child.id);
                    if (child.type === 'group') includeDescendants(child.id);
                });
                includeDescendants(object.id);
            }
        });
    }
    const appendSceneRows = (parentId, depth) => {
        objects.filter(object => object.parentId === parentId).forEach(object => {
            if (normalizedFilter && !filteredIds.has(object.id)) return;
            sceneRows.push({object, depth});
            if (object.type === 'group' && (!collapsedGroups[object.id] || normalizedFilter)) {
                appendSceneRows(object.id, depth + 1);
            }
        });
    };
    appendSceneRows(null, 0);

    const collapseAllGroups = () => {
        setCollapsedGroups(Object.fromEntries(groups.map(group => [group.id, true])));
    };

    const expandAllGroups = () => {
        setCollapsedGroups({});
    };

    const createEmptyGroup = () => {
        if (activeParentGroupUnavailable) return;
        const group = {
            id: createId(),
            name: 'Group',
            type: 'group',
            parentId: activeParentGroup ? activeParentGroup.id : null,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            color: '#7777dd',
            visible: true,
            locked: false
        };
        setObjects(current => [...current, group]);
        setSelectedId(group.id);
        setSelectedIds([group.id]);
    };

    const createGroup = () => {
        const members = objects.filter(object => selectedIds.includes(object.id) && object.type !== 'group');
        if (!members.length || members.length !== selectedIds.length) return;
        const parentId = members[0].parentId || null;
        if (members.some(object => (object.parentId || null) !== parentId)) return;
        const group = {
            id: createId(), name: 'Group', type: 'group', parentId,
            position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
            color: '#7777dd', visible: true, locked: false
        };
        setObjects(current => [...current.map(object =>
            selectedIds.includes(object.id) ? {...object, parentId: group.id} : object
        ), group]);
        setSelectedId(group.id);
        setSelectedIds([group.id]);
    };

    const addObject = type => {
        if (activeParentGroupUnavailable) return;
        const labels = {cube: 'Cube', sphere: 'Sphere', plane: 'Plane'};
        const parentId = activeParentGroup ? activeParentGroup.id : null;
        const siblingCount = objects.filter(object => object.parentId === parentId && object.type !== 'group').length;
        const object = {
            id: createId(),
            name: labels[type] || 'Object',
            type,
            parentId,
            position: [siblingCount * .35, type === 'plane' ? .01 : .5, 0],
            rotation: [0, 0, 0],
            scale: type === 'plane' ? [2, 1, 2] : [1, 1, 1],
            color: type === 'sphere' ? '#54b8a8' : type === 'plane' ? '#9a9eaa' : '#7777dd'
        };
        setObjects(current => [...current, object]);
        setSelectedId(object.id);
        setSelectedIds([object.id]);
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

    const alignSelected = axis => {
        if (!canAlignSelection) return;
        const axisIndex = {x: 0, y: 1, z: 2}[axis];
        const worldPositions = selectedRootObjects.map(object => {
            const matrix = getWorldMatrix(object, objects);
            return [matrix[12], matrix[13], matrix[14]];
        });
        const target = worldPositions.reduce((sum, position) => sum + position[axisIndex], 0) / worldPositions.length;
        const changes = new Map(selectedRootObjects.map(object => {
            const world = getWorldMatrix(object, objects);
            const parent = groups.find(group => group.id === object.parentId);
            const parentInverse = parent ? invertMatrix(getWorldMatrix(parent, objects)) : identityMatrix();
            const delta = [0, 0, 0];
            delta[axisIndex] = target - world[12 + axisIndex];
            const localDelta = parentInverse ? transformDirection(parentInverse, delta) : delta;
            return [object.id, object.position.map((value, index) => value + localDelta[index])];
        }));
        setObjects(current => current.map(object =>
            changes.has(object.id) ? {...object, position: changes.get(object.id)} : object
        ));
    };

    const distributeSelected = axis => {
        if (!canDistributeSelection) return;
        const axisIndex = {x: 0, y: 1, z: 2}[axis];
        const ordered = selectedRootObjects.map(object => {
            const matrix = getWorldMatrix(object, objects);
            return {object, worldValue: matrix[12 + axisIndex]};
        }).sort((a, b) => a.worldValue - b.worldValue);
        const minimum = ordered[0].worldValue;
        const maximum = ordered[ordered.length - 1].worldValue;
        const changes = new Map(ordered.map((entry, index) => {
            const target = minimum + (maximum - minimum) * index / (ordered.length - 1);
            const parent = groups.find(group => group.id === entry.object.parentId);
            const parentInverse = parent ? invertMatrix(getWorldMatrix(parent, objects)) : identityMatrix();
            const delta = [0, 0, 0];
            delta[axisIndex] = target - entry.worldValue;
            const localDelta = parentInverse ? transformDirection(parentInverse, delta) : delta;
            return [
                entry.object.id,
                entry.object.position.map((value, component) => value + localDelta[component])
            ];
        }));
        setObjects(current => current.map(object =>
            changes.has(object.id) ? {...object, position: changes.get(object.id)} : object
        ));
    };

    const resetSelectedTransform = () => {
        if (!selectedObject || selectedTransformLocked) return;
        setObjects(current => current.map(object => object.id === selectedId
            ? {...object, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1]}
            : object
        ));
    };

    const duplicateSelected = () => {
        if (!selectedObject) return;
        const selectedRoots = objects.filter(object =>
            selectedIds.includes(object.id) &&
            !getAncestorGroups(object).some(group => selectedIds.includes(group.id))
        );
        const subtree = [];
        const collectChildren = parentId => objects.filter(object => object.parentId === parentId).forEach(object => {
            subtree.push(object);
            if (object.type === 'group') collectChildren(object.id);
        });
        selectedRoots.filter(object => object.type === 'group').forEach(group => collectChildren(group.id));
        const sourceObjects = [...selectedRoots, ...subtree.filter(object =>
            !selectedRoots.some(root => root.id === object.id)
        )];
        const idMap = new Map(sourceObjects.map(object => [object.id, createId()]));
        const copies = sourceObjects.map(object => {
            const isRoot = selectedRoots.some(root => root.id === object.id);
            return {
                ...object,
                id: idMap.get(object.id),
                name: object.name + ' Copy',
                parentId: idMap.get(object.parentId) || object.parentId,
                position: isRoot
                    ? [object.position[0] + .75, object.position[1], object.position[2] + .5]
                    : [...object.position],
                visible: true,
                locked: false
            };
        });
        const copiedRoots = selectedRoots.map(object => idMap.get(object.id));
        setObjects(current => [...current, ...copies]);
        setSelectedId(copiedRoots[0] || '');
        setSelectedIds(copiedRoots);
    };

    const deleteSelected = () => {
        if (!selectedObject) return;
        const deletedIds = new Set(selectedIds.length ? selectedIds : [selectedId]);
        const remaining = objects.filter(object => !deletedIds.has(object.id)).map(object => {
            if (!deletedIds.has(object.parentId)) return object;
            let parent = groups.find(group => group.id === object.parentId);
            while (parent && deletedIds.has(parent.id)) {
                parent = groups.find(group => group.id === parent.parentId);
            }
            const transform = reparentTransform(object, parent, objects);
            return transform ? {...object, parentId: parent ? parent.id : null, ...transform} : {...object, parentId: null};
        });
        setObjects(remaining);
        setSelectedId(remaining[0] ? remaining[0].id : '');
        setSelectedIds(remaining[0] ? [remaining[0].id] : []);
    };

    const undo = () => {
        const history = historyRef.current;
        if (!history.past.length) return;
        if (history.pendingTimer) window.clearTimeout(history.pendingTimer);
        history.pendingTimer = null;
        history.pending = false;
        history.future.push({objects, selectedId});
        const previous = history.past.pop();
        const restoredId = previous.objects.some(object => object.id === previous.selectedId)
            ? previous.selectedId
            : (previous.objects[0] ? previous.objects[0].id : '');
        history.restoring = true;
        setObjects(previous.objects);
        setSelectedId(restoredId);
        setSelectedIds(restoredId ? [restoredId] : []);
        setCanUndo(history.past.length > 0);
        setCanRedo(true);
    };

    const redo = () => {
        const history = historyRef.current;
        if (!history.future.length) return;
        if (history.pendingTimer) window.clearTimeout(history.pendingTimer);
        history.pendingTimer = null;
        history.pending = false;
        history.past.push({objects, selectedId});
        const next = history.future.pop();
        const restoredId = next.objects.some(object => object.id === next.selectedId)
            ? next.selectedId
            : (next.objects[0] ? next.objects[0].id : '');
        history.restoring = true;
        setObjects(next.objects);
        setSelectedId(restoredId);
        setSelectedIds(restoredId ? [restoredId] : []);
        setCanUndo(true);
        setCanRedo(history.future.length > 0);
    };

    useEffect(() => () => {
        if (historyRef.current.pendingTimer) window.clearTimeout(historyRef.current.pendingTimer);
    }, []);

    useEffect(() => {
        const handleHistoryShortcut = event => {
            const target = event.target;
            if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
            const key = event.key.toLowerCase();
            if (event.ctrlKey || event.metaKey) {
                if (key === 'a' && event.shiftKey) {
                    event.preventDefault();
                    clearSelection();
                } else if (key === 'a') {
                    event.preventDefault();
                    selectAllObjects();
                } else if (key === 'z' && event.shiftKey) {
                    event.preventDefault();
                    redo();
                } else if (key === 'z') {
                    event.preventDefault();
                    undo();
                } else if (key === 'y') {
                    event.preventDefault();
                    redo();
                } else if (key === 'g') {
                    event.preventDefault();
                    createGroup();
                }
            } else if (key === 'delete' || key === 'backspace') {
                event.preventDefault();
                deleteSelected();
            } else if (key === 'd' && event.shiftKey) {
                event.preventDefault();
                duplicateSelected();
            }
        };
        window.addEventListener('keydown', handleHistoryShortcut);
        return () => window.removeEventListener('keydown', handleHistoryShortcut);
    }, [undo, redo, selectAllObjects, clearSelection]);

    const renameSelected = () => {
        if (!selectedObject) return;
        const nextName = window.prompt('New object name:', selectedObject.name);
        if (nextName === null) return;
        const name = nextName.trim().slice(0, 60);
        if (!name) return;
        setObjects(current => current.map(object =>
            object.id === selectedId ? {...object, name} : object
        ));
    };

    const toggleObjectProperty = (id, property) => {
        setObjects(current => current.map(object => {
            if (object.id !== id) return object;
            const nextValue = property === 'visible'
                ? object.visible === false
                : object.locked !== true;
            return {...object, [property]: nextValue};
        }));
    };

    const toggleSelectedProperty = property => {
        const selectedObjects = objects.filter(object => selectedIds.includes(object.id));
        if (!selectedObjects.length) return;
        const shouldEnable = selectedObjects.some(object =>
            property === 'visible' ? object.visible === false : object.locked !== true
        );
        setObjects(current => current.map(object =>
            selectedIds.includes(object.id) ? {...object, [property]: shouldEnable} : object
        ));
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
            if (file.size > 10 * 1024 * 1024) throw new Error('Plik przekracza limit 10 MB.');
            if (file.name.toLowerCase().endsWith('.obj') || file.name.toLowerCase().endsWith('.glb')) {
                const isGLB = file.name.toLowerCase().endsWith('.glb');
                const meshData = isGLB ? parseGLB(await file.arrayBuffer()) : parseOBJ(await file.text());
                if (activeParentGroupUnavailable) throw new Error('Nie można dodawać obiektów do ukrytej lub zablokowanej grupy.');
                const importedObject = {
                    id: createId(),
                    name: file.name.replace(/\.(obj|glb)$/i, '').slice(0, 60) || (isGLB ? 'GLB Model' : 'OBJ Model'),
                    type: 'mesh',
                    parentId: activeParentGroup ? activeParentGroup.id : null,
                    position: [0, .5, 0],
                    rotation: [0, 0, 0],
                    scale: [1, 1, 1],
                    color: '#a8a8b8',
                    meshData
                };
                setObjects(current => [...current, importedObject]);
                setSelectedId(importedObject.id);
                setSelectedIds([importedObject.id]);
                setError('');
                return;
            }
            const parsed = JSON.parse(await file.text());
            if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.objects)) {
                throw new Error('Nieobsługiwany format sceny 3D.');
            }
            const imported = normalizeScene(parsed.objects);
            setObjects(imported);
            setSelectedId(imported[0] ? imported[0].id : '');
            setSelectedIds(imported[0] ? [imported[0].id] : []);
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
                <div className={styles.panelHeading}>ADD OBJECT{activeParentGroup ? <span>to {activeParentGroup.name}</span> : null}</div>
                <div className={styles.addButtons}>
                    <button type="button" onClick={() => addObject('cube')} disabled={activeParentGroupUnavailable}>+ Cube</button>
                    <button type="button" onClick={() => addObject('sphere')} disabled={activeParentGroupUnavailable}>+ Sphere</button>
                    <button type="button" onClick={() => addObject('plane')} disabled={activeParentGroupUnavailable}>+ Plane</button>
                    <button type="button" onClick={createEmptyGroup} disabled={activeParentGroupUnavailable}>+ Group</button>
                    <button type="button" onClick={createGroup} disabled={!selectedIds.length || selectedIds.some(id => { const object = objects.find(item => item.id === id); return !object || object.type === 'group'; }) || new Set(selectedIds.map(id => objects.find(object => object.id === id)?.parentId || null)).size > 1}>Group selected</button>
                </div>
                <div className={styles.panelHeading}>SCENE <span>{objects.filter(object => object.type !== 'group').length} objects</span></div>
                <div className={styles.sceneTreeActions}>
                    <button type="button" onClick={expandAllGroups} disabled={!groups.length}>Expand all</button>
                    <button type="button" onClick={collapseAllGroups} disabled={!groups.length}>Collapse all</button>
                </div>
                <input
                    className={styles.sceneSearch}
                    type="search"
                    placeholder="Search objects..."
                    aria-label="Search scene objects"
                    value={sceneFilter}
                    onChange={event => setSceneFilter(event.target.value)}
                />
                <div className={styles.objectList}>
                    {sceneRows.map(({object, depth}) => (
                        <div
                            key={object.id}
                            className={[
                                depth ? styles.objectChildRow : styles.objectRow,
                                dropTargetId === object.id ? styles.objectDropTarget : ''
                            ].join(' ')}
                            draggable
                            onDragStart={event => {
                                event.dataTransfer.setData('text/plain', object.id);
                                event.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragEnd={() => setDropTargetId('')}
                            onDragOver={event => {
                                if (object.type !== 'group') return;
                                event.preventDefault();
                                event.dataTransfer.dropEffect = 'move';
                                setDropTargetId(object.id);
                            }}
                            onDrop={event => {
                                if (object.type !== 'group') return;
                                event.preventDefault();
                                const draggedId = event.dataTransfer.getData('text/plain');
                                const dragged = objects.find(item => item.id === draggedId);
                                const targetUnavailable = object.locked || object.visible === false ||
                                    getAncestorGroups(object).some(group => group.locked || group.visible === false);
                                if (!dragged || dragged.id === object.id || targetUnavailable ||
                                    dragged.locked || getAncestorGroups(dragged).some(group => group.locked) ||
                                    getAncestorGroups(object).some(group => group.id === dragged.id)) {
                                    setDropTargetId('');
                                    return;
                                }
                                const transform = reparentTransform(dragged, object, objects);
                                if (!transform) {
                                    setDropTargetId('');
                                    return;
                                }
                                setObjects(current => current.map(item => item.id === dragged.id
                                    ? {...item, parentId: object.id, ...transform}
                                    : item
                                ));
                                setSelectedId(dragged.id);
                                setSelectedIds([dragged.id]);
                                setDropTargetId('');
                            }}
                        >
                            {object.type === 'group' ? (
                                <>
                                    <button type="button" className={[
                                        selectedIds.includes(object.id) ? styles.objectSelected : styles.objectItem,
                                        object.visible === false ? styles.objectHidden : '',
                                        object.locked ? styles.objectLocked : ''
                                    ].join(' ')} onClick={event => selectSceneObject(object.id, event)} title={object.name}>
                                        <span className={styles.objectGlyph}>▰</span>
                                        <span className={styles.objectName}>{object.name}</span>
                                    </button>
                                    <button type="button" className={styles.objectToggle} aria-label={collapsedGroups[object.id] ? 'Expand group' : 'Collapse group'} aria-pressed={!collapsedGroups[object.id]} onClick={() => setCollapsedGroups(current => ({...current, [object.id]: !current[object.id]}))}>{collapsedGroups[object.id] ? '▸' : '▾'}</button>
                                    <button type="button" className={styles.objectToggle} aria-label={object.visible === false ? 'Show group' : 'Hide group'} aria-pressed={object.visible !== false} onClick={() => toggleObjectProperty(object.id, 'visible')}>{object.visible === false ? '○' : '●'}</button>
                                    <button type="button" className={styles.objectToggle} aria-label={object.locked ? 'Unlock group' : 'Lock group'} aria-pressed={object.locked === true} onClick={() => toggleObjectProperty(object.id, 'locked')}>{object.locked ? '▣' : '□'}</button>
                                </>
                            ) : (
                                <>
                                    <button type="button" className={[
                                        selectedIds.includes(object.id) ? styles.objectSelected : styles.objectItem,
                                        object.visible === false ? styles.objectHidden : '',
                                        object.locked ? styles.objectLocked : ''
                                    ].join(' ')} onClick={event => selectSceneObject(object.id, event)} title={object.name}>
                                        <span className={styles.objectGlyph}>{object.type === 'sphere' ? '●' : object.type === 'plane' ? '▱' : object.type === 'mesh' ? '△' : '■'}</span>
                                        <span className={styles.objectName}>{object.name}</span>
                                    </button>
                                    <button type="button" className={styles.objectToggle} aria-label={object.visible === false ? 'Show object' : 'Hide object'} aria-pressed={object.visible !== false} onClick={() => toggleObjectProperty(object.id, 'visible')}>{object.visible === false ? '○' : '●'}</button>
                                    <button type="button" className={styles.objectToggle} aria-label={object.locked ? 'Unlock object' : 'Lock object'} aria-pressed={object.locked === true} onClick={() => toggleObjectProperty(object.id, 'locked')}>{object.locked ? '▣' : '□'}</button>
                                </>
                            )}
                        </div>
                    ))}
                    {!objects.length ? <div className={styles.emptyObjects}>Scene is empty.</div> : null}
                    {objects.length > 0 && normalizedFilter && !sceneRows.length ? <div className={styles.emptyObjects}>No matching objects.</div> : null}
                </div>
                <div className={styles.sceneActions}>
                    <button type="button" onClick={selectAllObjects} disabled={!objects.length}>Select all</button>
                    <button type="button" onClick={clearSelection} disabled={!selectedIds.length}>Deselect all</button>
                    <button type="button" onClick={duplicateSelected} disabled={!selectedObject}>Duplicate</button>
                    <button type="button" onClick={renameSelected} disabled={!selectedObject || selectedIds.length > 1}>Rename</button>
                    <button type="button" onClick={deleteSelected} disabled={!selectedObject}>Delete</button>
                    <button type="button" onClick={() => toggleSelectedProperty('visible')} disabled={!selectedIds.length}>
                        {selectedIds.length && selectedIds.every(id => objects.find(object => object.id === id)?.visible !== false) ? 'Hide selected' : 'Show selected'}
                    </button>
                    <button type="button" onClick={() => toggleSelectedProperty('locked')} disabled={!selectedIds.length}>
                        {selectedIds.length && selectedIds.every(id => objects.find(object => object.id === id)?.locked === true) ? 'Unlock selected' : 'Lock selected'}
                    </button>
                    <button type="button" onClick={() => alignSelected('x')} disabled={!canAlignSelection}>Align X</button>
                    <button type="button" onClick={() => alignSelected('y')} disabled={!canAlignSelection}>Align Y</button>
                    <button type="button" onClick={() => alignSelected('z')} disabled={!canAlignSelection}>Align Z</button>
                    <button type="button" onClick={() => distributeSelected('x')} disabled={!canDistributeSelection}>Distribute X</button>
                    <button type="button" onClick={() => distributeSelected('y')} disabled={!canDistributeSelection}>Distribute Y</button>
                    <button type="button" onClick={() => distributeSelected('z')} disabled={!canDistributeSelection}>Distribute Z</button>
                </div>
                <div className={styles.panelFootnote}>Ctrl/Cmd-click selects multiple objects. Eye toggles visibility; lock prevents transforms.</div>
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
                        <div className={styles.transformModes} role="group" aria-label="Camera view">
                            {[
                                ['front', 'Front'],
                                ['back', 'Back'],
                                ['right', 'Right'],
                                ['left', 'Left'],
                                ['top', 'Top'],
                                ['bottom', 'Bottom'],
                                ['perspective', '3D']
                            ].map(([view, label]) => (
                                <button
                                    key={view}
                                    type="button"
                                    onClick={() => rendererRef.current && rendererRef.current.setCameraView(view)}
                                >{label}</button>
                            ))}
                        </div>
                        <div className={styles.transformModes} role="group" aria-label="Projection mode">
                            {['perspective', 'orthographic'].map(mode => (
                                <button
                                    key={mode}
                                    type="button"
                                    className={projectionMode === mode ? styles.modeActive : ''}
                                    aria-pressed={projectionMode === mode}
                                    onClick={() => {
                                        setProjectionMode(mode);
                                        if (rendererRef.current) rendererRef.current.setProjectionMode(mode);
                                    }}
                                >{mode === 'perspective' ? 'Perspective' : 'Orthographic'}</button>
                            ))}
                        </div>
                        <div className={styles.snapControls} role="group" aria-label="Transform snap increments">
                            {[
                                ['move', 'Move', .05],
                                ['rotate', 'Rotate', 1],
                                ['scale', 'Scale', .05]
                            ].map(([property, label, step]) => (
                                <label key={property}>{label}
                                    <input
                                        type="number"
                                        min="0"
                                        max="1000"
                                        step={step}
                                        value={snapSettings[property]}
                                        onChange={event => updateSnapSetting(property, event.target.value)}
                                        title="Set to 0 to disable snapping for this transform"
                                    />
                                </label>
                            ))}
                        </div>
                        <div className={styles.transformModes} role="group" aria-label="Viewport guides">
                            <button type="button" className={gridVisible ? styles.modeActive : ''} aria-pressed={gridVisible} onClick={() => setGridVisible(value => !value)}>Grid</button>
                            <button type="button" className={axesVisible ? styles.modeActive : ''} aria-pressed={axesVisible} onClick={() => setAxesVisible(value => !value)}>Axes</button>
                        </div>
                        <div className={styles.transformModes} role="group" aria-label="Transform axis space">
                            {['global', 'local'].map(space => (
                                <button
                                    key={space}
                                    type="button"
                                    className={axisSpace === space ? styles.modeActive : ''}
                                    aria-pressed={axisSpace === space}
                                    onClick={() => {
                                        setAxisSpace(space);
                                        if (rendererRef.current) rendererRef.current.setAxisSpace(space);
                                    }}
                                >{space === 'global' ? 'Global' : 'Local'}</button>
                            ))}
                        </div>
                        <button type="button" onClick={undo} disabled={!canUndo} title="Undo (Ctrl/Cmd+Z)">Undo</button>
                        <button type="button" onClick={redo} disabled={!canRedo} title="Redo (Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y)">Redo</button>
                        <button type="button" onClick={() => rendererRef.current && rendererRef.current.focusSelected()} disabled={!selectedObject || selectedObject.visible === false || getAncestorGroups(selectedObject).some(group => group.visible === false)}>Focus (F)</button>
                        <button type="button" onClick={() => rendererRef.current && rendererRef.current.frameScene()} disabled={!objects.some(object => object.type !== 'group' && object.visible !== false && getAncestorGroups(object).every(group => group.visible !== false))}>Frame all (Home)</button>
                        <button type="button" onClick={() => rendererRef.current && rendererRef.current.resetCamera()}>Reset camera</button>
                        <button type="button" onClick={exportScene}>Export scene</button>
                        <button type="button" onClick={() => importRef.current && importRef.current.click()}>Import scene</button>
                        <input ref={importRef} type="file" accept=".obj,.glb,.json,.tw3d.json,model/obj,model/gltf-binary,application/json" onChange={importScene} />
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
                            } else if (event.key.toLowerCase() === 'f') {
                                event.preventDefault();
                                if (rendererRef.current) rendererRef.current.focusSelected();
                            } else if (event.key === 'Home') {
                                event.preventDefault();
                                if (rendererRef.current) rendererRef.current.frameScene();
                            } else if (event.key === 'Escape') {
                                setTransformMode('move');
                                if (rendererRef.current) rendererRef.current.setTransformMode('move');
                            }
                        }}
                    />
                    <div className={styles.viewportHint}>Drag to orbit · Shift/right/middle-drag to pan · Drag gizmo squares to move in a plane · Shift to snap</div>
                    {error ? <div className={styles.viewportError}>{error}</div> : null}
                </div>
                <div className={styles.viewportStatus}>
                    <span>{objects.length} object{objects.length === 1 ? '' : 's'}</span>
                    <span>Grid: 1 unit</span>
                    <span>Projection: {projectionMode === 'perspective' ? 'Perspective' : 'Orthographic'}</span>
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
                        <label className={styles.propertyLabel}>Parent group
                            <select value={selectedObject.parentId || ''} onChange={event => {
                                const newParent = groups.find(group => group.id === event.target.value) || null;
                                if (newParent && (newParent.id === selectedId || getAncestorGroups(newParent).some(group => group.id === selectedId))) return;
                                const transform = reparentTransform(selectedObject, newParent, objects);
                                if (!transform) return;
                                setObjects(current => current.map(object => object.id === selectedId
                                    ? {...object, parentId: newParent ? newParent.id : null, ...transform}
                                    : object
                                ));
                            }}>
                                <option value="">Scene root</option>
                                {groups.filter(group =>
                                    group.id !== selectedId &&
                                    !getAncestorGroups(group).some(ancestor => ancestor.id === selectedId)
                                ).map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                            </select>
                        </label>
                        <label className={styles.propertyLabel}>Color
                            <input className={styles.colorInput} type="color" value={selectedObject.color} onChange={event => updateSelected('color', 0, event.target.value)} />
                        </label>
                        <button
                            type="button"
                            className={styles.resetTransformButton}
                            onClick={resetSelectedTransform}
                            disabled={selectedTransformLocked}
                        >Reset transform</button>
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
                                                disabled={selectedTransformLocked}
                                                onChange={event => updateSelected(property, index, event.target.value)}
                                            />
                                        </label>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </>
                )}
                <div className={styles.propertiesFootnote}>
                    {selectedObject && selectedObject.type === 'group'
                        ? 'Position, rotation and scale are inherited by nested child objects.'
                        : selectedTransformLocked
                            ? 'Object or its parent group is locked. Unlock it in the Scene panel to edit transforms.'
                            : 'Transforms are measured in scene units. Rotation values are degrees.'}
                </div>
            </aside>
        </div>
    );
};

export default ThreeDWorkspace;
