import React, {useEffect, useMemo, useRef, useState} from 'react';
import styles from './assets-workspace.css';

const DATABASE_NAME = 'turbowarp-studio-assets';
const STORE_NAME = 'assets';
const MAX_FILE_SIZE = 25 * 1024 * 1024;

const openDatabase = () => new Promise((resolve, reject) => {
    if (!window.indexedDB) {
        reject(new Error('IndexedDB is unavailable in this environment.'));
        return;
    }
    const request = window.indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
            database.createObjectStore(STORE_NAME, {keyPath: 'id'});
        }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open the asset database.'));
});

const runTransaction = async (mode, action) => {
    const database = await openDatabase();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = database.transaction(STORE_NAME, mode);
            const store = transaction.objectStore(STORE_NAME);
            let result;
            try {
                result = action(store);
            } catch (error) {
                reject(error);
                return;
            }
            transaction.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
            transaction.onerror = () => reject(transaction.error || new Error('Asset storage operation failed.'));
            transaction.onabort = () => reject(transaction.error || new Error('Asset storage operation was cancelled.'));
        });
    } finally {
        database.close();
    }
};

const loadAssets = async () => {
    const database = await openDatabase();
    try {
        return await new Promise((resolve, reject) => {
            const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error || new Error('Could not read stored assets.'));
        });
    } finally {
        database.close();
    }
};

const formatSize = bytes => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
};

const getKind = type => {
    if (type.startsWith('image/')) return 'image';
    if (type.startsWith('audio/')) return 'audio';
    if (type.startsWith('video/')) return 'video';
    if (type.startsWith('text/')) return 'text';
    return 'file';
};

const AssetsWorkspace = () => {
    const [assets, setAssets] = useState([]);
    const [query, setQuery] = useState('');
    const [kind, setKind] = useState('all');
    const [selectedId, setSelectedId] = useState(null);
    const [status, setStatus] = useState('Ładowanie biblioteki zasobów…');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const inputRef = useRef(null);
    const selectedAsset = assets.find(asset => asset.id === selectedId) || null;

    const refresh = async preferredId => {
        const stored = await loadAssets();
        stored.sort((a, b) => b.addedAt - a.addedAt);
        setAssets(stored);
        setSelectedId(current => preferredId || (stored.some(asset => asset.id === current) ? current : stored[0]?.id || null));
        setStatus(stored.length ? stored.length + ' zapisanych zasobów' : 'Biblioteka jest pusta');
    };

    useEffect(() => {
        refresh().catch(error => {
            setError(error.message || 'Nie udało się otworzyć biblioteki zasobów.');
            setStatus('Błąd biblioteki');
        });
    }, []);

    const filteredAssets = useMemo(() => assets.filter(asset => {
        const matchesQuery = asset.name.toLocaleLowerCase().includes(query.toLocaleLowerCase());
        return matchesQuery && (kind === 'all' || getKind(asset.type) === kind);
    }), [assets, query, kind]);

    const previewUrl = useMemo(() => {
        if (!selectedAsset) return null;
        return URL.createObjectURL(selectedAsset.blob);
    }, [selectedAsset]);

    useEffect(() => () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
    }, [previewUrl]);

    const importFiles = async event => {
        const selected = Array.from(event.target.files || []);
        event.target.value = '';
        if (!selected.length) return;
        setBusy(true);
        setError('');
        let added = 0;
        const skipped = [];
        try {
            for (const file of selected) {
                if (file.size > MAX_FILE_SIZE) {
                    skipped.push(file.name + ' (limit 25 MB)');
                    continue;
                }
                const id = window.crypto && window.crypto.randomUUID
                    ? window.crypto.randomUUID()
                    : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
                const record = {
                    id,
                    name: file.name,
                    type: file.type || 'application/octet-stream',
                    size: file.size,
                    lastModified: file.lastModified,
                    addedAt: Date.now(),
                    blob: file
                };
                await runTransaction('readwrite', store => store.put(record));
                added += 1;
            }
            await refresh();
            setStatus('Dodano ' + added + ' plików' + (skipped.length ? ' · pominięto ' + skipped.length : ''));
            if (skipped.length) setError('Pominięte pliki: ' + skipped.join(', '));
        } catch (error) {
            setError(error.message || 'Nie udało się zapisać plików. Sprawdź wolne miejsce w pamięci aplikacji.');
        } finally {
            setBusy(false);
        }
    };

    const deleteAsset = async asset => {
        if (!window.confirm('Usunąć zasób „' + asset.name + '” z lokalnej biblioteki?')) return;
        setBusy(true);
        setError('');
        try {
            await runTransaction('readwrite', store => store.delete(asset.id));
            await refresh();
        } catch (error) {
            setError(error.message || 'Nie udało się usunąć zasobu.');
        } finally {
            setBusy(false);
        }
    };

    const downloadAsset = asset => {
        const url = URL.createObjectURL(asset.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = asset.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const renderPreview = () => {
        if (!selectedAsset || !previewUrl) {
            return <div className={styles.emptyPreview}>Wybierz zasób z listy, aby zobaczyć podgląd.</div>;
        }
        const assetKind = getKind(selectedAsset.type);
        if (assetKind === 'image') {
            return <img className={styles.imagePreview} src={previewUrl} alt={selectedAsset.name} />;
        }
        if (assetKind === 'audio') {
            return <audio className={styles.mediaPreview} src={previewUrl} controls />;
        }
        if (assetKind === 'video') {
            return <video className={styles.videoPreview} src={previewUrl} controls />;
        }
        if (assetKind === 'text' || selectedAsset.type.includes('json') || /\\.(txt|md|json|xml|csv|py|js|css|html)$/i.test(selectedAsset.name)) {
            return <div className={styles.textPreview}>Plik tekstowy. Pobierz go, aby otworzyć w odpowiednim edytorze.</div>;
        }
        return <div className={styles.filePreview}>Podgląd tego formatu nie jest dostępny. Możesz pobrać oryginalny plik.</div>;
    };

    return (
        <div className={styles.assetsWorkspace}>
            <header className={styles.assetsHeader}>
                <div>
                    <div className={styles.eyebrow}>PROJECT LIBRARY</div>
                    <h1>Biblioteka zasobów</h1>
                    <p>Grafiki, dźwięki, wideo i pozostałe pliki przechowywane lokalnie na tym urządzeniu.</p>
                </div>
                <div className={styles.headerActions}>
                    <button type="button" onClick={() => inputRef.current?.click()} disabled={busy}>
                        {busy ? 'Przetwarzanie…' : '＋ Importuj pliki'}
                    </button>
                    <input ref={inputRef} className={styles.hiddenInput} type="file" multiple onChange={importFiles} />
                </div>
            </header>

            <div className={styles.assetToolbar}>
                <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Szukaj zasobów…" aria-label="Szukaj zasobów" />
                <select value={kind} onChange={event => setKind(event.target.value)} aria-label="Filtr typu zasobu">
                    <option value="all">Wszystkie typy</option>
                    <option value="image">Obrazy</option>
                    <option value="audio">Dźwięki</option>
                    <option value="video">Wideo</option>
                    <option value="text">Tekst</option>
                    <option value="file">Pozostałe</option>
                </select>
                <span>{assets.length} plików · limit 25 MB na plik</span>
            </div>

            {error ? <div className={styles.errorMessage} role="alert">{error}</div> : null}

            <div className={styles.assetLayout}>
                <section className={styles.assetList} aria-label="Lista zasobów">
                    {filteredAssets.length ? filteredAssets.map(asset => (
                        <button
                            type="button"
                            key={asset.id}
                            className={selectedId === asset.id ? styles.assetSelected : styles.assetRow}
                            onClick={() => setSelectedId(asset.id)}
                        >
                            <span className={styles.assetType}>{getKind(asset.type).toUpperCase().slice(0, 3)}</span>
                            <span className={styles.assetName}>{asset.name}</span>
                            <span className={styles.assetSize}>{formatSize(asset.size)}</span>
                        </button>
                    )) : (
                        <div className={styles.emptyList}>
                            {assets.length ? 'Brak wyników dla wybranego filtra.' : 'Nie dodano jeszcze żadnych plików.'}
                        </div>
                    )}
                </section>

                <section className={styles.assetDetails}>
                    <div className={styles.previewArea}>{renderPreview()}</div>
                    {selectedAsset ? (
                        <div className={styles.assetInfo}>
                            <div className={styles.assetMetadata}>
                                <strong title={selectedAsset.name}>{selectedAsset.name}</strong>
                                <span>{selectedAsset.type} · {formatSize(selectedAsset.size)}</span>
                            </div>
                            <div className={styles.detailActions}>
                                <button type="button" onClick={() => downloadAsset(selectedAsset)}>Pobierz</button>
                                <button type="button" className={styles.deleteButton} onClick={() => deleteAsset(selectedAsset)} disabled={busy}>Usuń</button>
                            </div>
                        </div>
                    ) : null}
                </section>
            </div>
            <footer className={styles.assetsStatus}>{status} · Dane pozostają na tym urządzeniu i nie są wysyłane na serwer.</footer>
        </div>
    );
};

export default AssetsWorkspace;
