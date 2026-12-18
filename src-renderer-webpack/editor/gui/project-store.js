const DATABASE_NAME = 'turbowarp-studio-projects';
const STORE_NAME = 'projects';
const ACTIVE_PROJECT_KEY = 'turbowarp-studio:active-project';
const CHANGE_EVENT = 'turbowarp:project-changed';
const SCHEMA_VERSION = 1;
let activeProjectPromise = null;

const openDatabase = () => new Promise((resolve, reject) => {
    if (!window.indexedDB) {
        reject(new Error('IndexedDB is unavailable.'));
        return;
    }
    const request = window.indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
            request.result.createObjectStore(STORE_NAME, {keyPath: 'id'});
        }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open project storage.'));
});

const withStore = async (mode, callback) => {
    const database = await openDatabase();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, mode);
            const store = transaction.objectStore(STORE_NAME);
            const request = callback(store);
            transaction.oncomplete = () => resolve(request && request.result);
            transaction.onerror = () => reject(transaction.error || new Error('Project storage failed.'));
            transaction.onabort = () => reject(transaction.error || new Error('Project storage was cancelled.'));
        });
    } finally {
        database.close();
    }
};

const createId = () => window.crypto && window.crypto.randomUUID
    ? window.crypto.randomUUID()
    : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

const announceProjectChange = project => {
    window.localStorage.setItem(ACTIVE_PROJECT_KEY, project.id);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, {detail: project}));
};

export const getActiveProject = async () => {
    if (!activeProjectPromise) {
        activeProjectPromise = (async () => {
            let id = null;
            try {
                id = window.localStorage.getItem(ACTIVE_PROJECT_KEY);
            } catch (error) {
                // The default project is still created below.
            }
            if (id) {
                const existing = await withStore('readonly', store => store.get(id));
                if (existing) return existing;
            }
            const project = {
                id: createId(),
                schemaVersion: SCHEMA_VERSION,
                name: 'Untitled Project',
                createdAt: Date.now(),
                updatedAt: Date.now(),
                workspaces: {}
            };
            await withStore('readwrite', store => store.put(project));
            announceProjectChange(project);
            return project;
        })();
    }
    try {
        return await activeProjectPromise;
    } finally {
        activeProjectPromise = null;
    }
};

const updateProjectRecord = async (id, update) => {
    const database = await openDatabase();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(id);
            let updated;
            request.onsuccess = () => {
                if (!request.result) {
                    transaction.abort();
                    reject(new Error('The active project no longer exists.'));
                    return;
                }
                updated = update(request.result);
                store.put(updated);
            };
            request.onerror = () => reject(request.error || new Error('Could not read the active project.'));
            transaction.oncomplete = () => resolve(updated);
            transaction.onerror = () => reject(transaction.error || new Error('Could not update the active project.'));
            transaction.onabort = () => reject(transaction.error || new Error('Project update was cancelled.'));
        });
    } finally {
        database.close();
    }
};

export const saveWorkspaceData = async (workspace, data) => {
    if (typeof workspace !== 'string' || !workspace) throw new Error('Workspace name is required.');
    const project = await getActiveProject();
    return updateProjectRecord(project.id, current => ({
        ...current,
        workspaces: {...current.workspaces, [workspace]: data},
        updatedAt: Date.now()
    }));
};

export const loadWorkspaceData = async workspace => {
    const project = await getActiveProject();
    return project.workspaces && Object.prototype.hasOwnProperty.call(project.workspaces, workspace)
        ? project.workspaces[workspace]
        : null;
};

export const renameActiveProject = async name => {
    const project = await getActiveProject();
    const updated = await updateProjectRecord(project.id, current => ({
        ...current,
        name: String(name || '').trim().slice(0, 100) || 'Untitled Project',
        updatedAt: Date.now()
    }));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, {detail: updated}));
    return updated;
};

export const createProject = async name => {
    const project = {
        id: createId(),
        schemaVersion: SCHEMA_VERSION,
        name: String(name || '').trim().slice(0, 100) || 'Untitled Project',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        workspaces: {}
    };
    await withStore('readwrite', store => store.put(project));
    announceProjectChange(project);
    return project;
};

export const exportActiveProject = async () => {
    const project = await getActiveProject();
    const blob = new Blob([JSON.stringify(project, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = (project.name.replace(/[^a-z0-9._-]+/gi, '-') || 'project') + '.twstudio.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const importProject = async file => {
    if (!file || file.size > 50 * 1024 * 1024) throw new Error('Project file is missing or larger than 50 MB.');
    const parsed = JSON.parse(await file.text());
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION ||
        typeof parsed.name !== 'string' || !parsed.workspaces ||
        typeof parsed.workspaces !== 'object' || Array.isArray(parsed.workspaces)) {
        throw new Error('Unsupported or invalid TurboWarp Studio project file.');
    }
    const project = {
        id: createId(),
        schemaVersion: SCHEMA_VERSION,
        name: parsed.name.slice(0, 100),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        workspaces: parsed.workspaces
    };
    await withStore('readwrite', store => store.put(project));
    announceProjectChange(project);
    return project;
};

export const PROJECT_CHANGE_EVENT = CHANGE_EVENT;
