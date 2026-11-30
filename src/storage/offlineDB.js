

const DB_NAME = 'tshs_offline_db';
const DB_VERSION = 1;

export const STORES = {
  ATTENDANCE_QUEUE: 'attendance_queue',
  JOURNAL_QUEUE: 'journal_queue',
  STUDENT_QUEUE: 'student_queue',
  IMAGE_STORE: 'image_store',
  SYNC_LOG: 'sync_log'
};

let _db = null;

export function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported in this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      
      if (!db.objectStoreNames.contains(STORES.ATTENDANCE_QUEUE)) {
        const as = db.createObjectStore(STORES.ATTENDANCE_QUEUE, { keyPath: 'localId' });
        as.createIndex('syncStatus', 'syncStatus', { unique: false });
        as.createIndex('createdAt', 'createdAt', { unique: false });
        as.createIndex('username', 'username', { unique: false });
      }
      
      if (!db.objectStoreNames.contains(STORES.JOURNAL_QUEUE)) {
        const js = db.createObjectStore(STORES.JOURNAL_QUEUE, { keyPath: 'localId' });
        js.createIndex('syncStatus', 'syncStatus', { unique: false });
        js.createIndex('createdAt', 'createdAt', { unique: false });
        js.createIndex('username', 'username', { unique: false });
      }
      
      if (!db.objectStoreNames.contains(STORES.STUDENT_QUEUE)) {
        const ss = db.createObjectStore(STORES.STUDENT_QUEUE, { keyPath: 'localId' });
        ss.createIndex('syncStatus', 'syncStatus', { unique: false });
        ss.createIndex('lrn', 'lrn', { unique: false });
      }
      
      if (!db.objectStoreNames.contains(STORES.IMAGE_STORE)) {
        db.createObjectStore(STORES.IMAGE_STORE, { keyPath: 'localId' });
      }
      
      if (!db.objectStoreNames.contains(STORES.SYNC_LOG)) {
        const sl = db.createObjectStore(STORES.SYNC_LOG, { keyPath: 'id', autoIncrement: true });
        sl.createIndex('ts', 'ts', { unique: false });
      }
    };
    req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    req.onerror = (e) => reject(e.target.error);
  });
}

export function generateLocalId() {
  return 'local_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

export async function saveToQueue(storeName, record) {
  const db = await openDB();
  const localId = record.localId || generateLocalId();
  const entry = {
    ...record,
    localId,
    syncStatus: record.syncStatus || 'pending',
    createdAt: record.createdAt || new Date().toISOString(),
    retryCount: record.retryCount || 0,
    type: record.type || storeName.replace('_queue', '')
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(entry);
    req.onsuccess = () => resolve(localId);
    req.onerror = (e) => reject(e.target.error);
  });
}

export async function getQueue(storeName, status = null) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    let req;
    if (status) {
      const idx = store.index('syncStatus');
      req = idx.getAll(status);
    } else {
      req = store.getAll();
    }
    req.onsuccess = (e) => resolve(e.target.result || []);
    req.onerror = (e) => reject(e.target.error);
  });
}

export async function getAllPending() {
  const [attendance, journals, students] = await Promise.all([
    getQueue(STORES.ATTENDANCE_QUEUE, 'pending'),
    getQueue(STORES.JOURNAL_QUEUE, 'pending'),
    getQueue(STORES.STUDENT_QUEUE, 'pending')
  ]);
  return { attendance, journals, students };
}

export async function markSynced(storeName, localId, serverId = null) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const getReq = store.get(localId);
    getReq.onsuccess = (e) => {
      const record = e.target.result;
      if (!record) { resolve(false); return; }
      record.syncStatus = 'synced';
      record.syncedAt = new Date().toISOString();
      if (serverId) record.serverId = serverId;
      const putReq = store.put(record);
      putReq.onsuccess = () => resolve(true);
      putReq.onerror = (e2) => reject(e2.target.error);
    };
    getReq.onerror = (e) => reject(e.target.error);
  });
}

export async function markFailed(storeName, localId, errorMsg = '') {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const getReq = store.get(localId);
    getReq.onsuccess = (e) => {
      const record = e.target.result;
      if (!record) { resolve(false); return; }
      record.syncStatus = 'failed';
      record.lastError = errorMsg;
      record.retryCount = (record.retryCount || 0) + 1;
      record.lastRetryAt = new Date().toISOString();
      if (record.retryCount >= 5) record.syncStatus = 'permanently_failed';
      const putReq = store.put(record);
      putReq.onsuccess = () => resolve(true);
      putReq.onerror = (e2) => reject(e2.target.error);
    };
    getReq.onerror = (e) => reject(e.target.error);
  });
}

export async function saveImage(localId, dataUrl, meta = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.IMAGE_STORE, 'readwrite');
    const store = tx.objectStore(STORES.IMAGE_STORE);
    const req = store.put({ localId, dataUrl, savedAt: new Date().toISOString(), ...meta });
    req.onsuccess = () => resolve(true);
    req.onerror = (e) => reject(e.target.error);
  });
}

export async function getImage(localId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.IMAGE_STORE, 'readonly');
    const store = tx.objectStore(STORES.IMAGE_STORE);
    const req = store.get(localId);
    req.onsuccess = (e) => resolve(e.target.result || null);
    req.onerror = (e) => reject(e.target.error);
  });
}

export async function deleteFromQueue(storeName, localId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(localId);
    req.onsuccess = () => resolve(true);
    req.onerror = (e) => reject(e.target.error);
  });
}

export async function clearOldSynced(storeName, daysOld = 7) {
  const db = await openDB();
  const cutoff = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000).toISOString();
  const records = await getQueue(storeName, 'synced');
  const toDelete = records.filter(r => r.syncedAt && r.syncedAt < cutoff);
  for (const r of toDelete) {
    await deleteFromQueue(storeName, r.localId);
  }
  return toDelete.length;
}

export async function logSync(event, detail = {}) {
  try {
    const db = await openDB();
    const tx = db.transaction(STORES.SYNC_LOG, 'readwrite');
    const store = tx.objectStore(STORES.SYNC_LOG);
    store.add({ event, detail, ts: Date.now(), iso: new Date().toISOString() });
  } catch (e) {   }
}
