const db = new Promise((resolve, reject) => {
  if (!globalThis.indexedDB) {
    reject(new Error('IndexedDB is unavailable.'));
    return;
  }
  const request = indexedDB.open('touch-grass-journal', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('entries', { keyPath: 'id' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
db.catch(() => {});

export async function readEntries() {
  const connection = await db;
  return new Promise((resolve, reject) => {
    const request = connection.transaction('entries').objectStore('entries').getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.date.localeCompare(a.date) || b.savedAt - a.savedAt));
    request.onerror = () => reject(request.error);
  });
}

export async function putEntry(entry, previousVersion) {
  const connection = await db;
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('entries', 'readwrite');
    const entries = transaction.objectStore('entries');
    const request = entries.get(entry.id);
    let saved;
    request.onsuccess = () => {
      const existing = request.result;
      if (existing?.state === 'complete' || (previousVersion && existing?.savedAt !== previousVersion)) {
        saved = existing;
      } else {
        saved = entry;
        entries.put(entry);
      }
    };
    transaction.oncomplete = () => resolve(saved);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function removeEntry(id, previousVersion) {
  const connection = await db;
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('entries', 'readwrite');
    const entries = transaction.objectStore('entries');
    const request = entries.get(id);
    request.onsuccess = () => {
      if (request.result?.savedAt === previousVersion) entries.delete(id);
    };
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}
