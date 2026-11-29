/**
 * The books this browser already downloaded, in IndexedDB, so opening a book again is instant
 * and costs no traffic. Keyed `sourceId:fileSha256`: a replaced file has another hash and simply
 * misses. Only the few most recently opened books are kept.
 *
 * Everything here is best effort. A private window, blocked storage or a full disk makes every
 * call answer "nothing cached", and the reader streams the book from the server as if this did
 * not exist.
 */
const DB_NAME = "beyou-books";
const FILES = "files";
const META = "meta";
/** Books kept at once. A textbook is 10 to 60 MB, so this stays well under any browser quota. */
export const MAX_CACHED_BOOKS = 4;

type Meta = { key: string; size: number; usedAt: number };

export const bookCacheKey = (source: { id: string; fileSha256?: string | null }): string | null =>
    source.fileSha256 ? `${source.id}:${source.fileSha256}` : null;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
        try {
            if (typeof indexedDB === "undefined") return resolve(null);
            const request = indexedDB.open(DB_NAME, 1);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES);
                if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "key" });
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => resolve(null);
            request.onblocked = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
    return dbPromise;
}

const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
});

const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

/** The cached file, or null. Marks the book as just used. */
export async function readCachedBook(key: string): Promise<Blob | null> {
    try {
        const db = await openDb();
        if (!db) return null;
        const tx = db.transaction([FILES, META], "readwrite");
        const blob = await read<Blob | undefined>(tx.objectStore(FILES).get(key));
        if (blob) {
            const meta = await read<Meta | undefined>(tx.objectStore(META).get(key));
            tx.objectStore(META).put({ key, size: meta?.size ?? blob.size, usedAt: Date.now() } satisfies Meta);
        }
        await done(tx);
        return blob ?? null;
    } catch {
        return null;
    }
}

/** Keeps a fully downloaded book, dropping the least recently used ones past the limit. */
export async function cacheBook(key: string, data: Uint8Array): Promise<void> {
    try {
        const db = await openDb();
        if (!db) return;
        const blob = new Blob([data as BlobPart], { type: "application/pdf" });
        const tx = db.transaction([FILES, META], "readwrite");
        tx.objectStore(FILES).put(blob, key);
        tx.objectStore(META).put({ key, size: blob.size, usedAt: Date.now() } satisfies Meta);
        const all = await read<Meta[]>(tx.objectStore(META).getAll());
        const stale = all.sort((a, b) => b.usedAt - a.usedAt).slice(MAX_CACHED_BOOKS);
        for (const old of stale) {
            tx.objectStore(FILES).delete(old.key);
            tx.objectStore(META).delete(old.key);
        }
        await done(tx);
    } catch {
        // Quota or storage refused: the next open streams the book again.
    }
}
