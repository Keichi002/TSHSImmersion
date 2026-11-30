

import {
  getQueue, markSynced, markFailed, getAllPending, getImage, logSync, STORES
} from './offlineDB.js';
import { getApiEndpoint } from './apiClient.js';
import { isOnline } from './connectivityMonitor.js';

let _syncing = false;
let _retryTimer = null;
const MAX_RETRIES = 5;

function fireEvent(name, detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

async function safeFetch(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  try { return { ok: res.ok, status: res.status, data: JSON.parse(text) }; }
  catch { return { ok: false, status: res.status, data: null, raw: text }; }
}

export async function sync() {
  if (_syncing) return;
  if (!isOnline()) return;

  _syncing = true;
  fireEvent('sync:start');
  logSync('sync_start');

  try {
    const pending = await getAllPending();
    const total = pending.attendance.length + pending.journals.length + pending.students.length;

    if (total === 0) {
      _syncing = false;
      fireEvent('sync:complete', { message: 'No pending records.', total: 0, synced: 0 });
      return;
    }

    let synced = 0;
    let failed = 0;

    for (const record of pending.students) {
      if (record.retryCount >= MAX_RETRIES) continue;
      const result = await syncSingleRecord(record, 'student');
      if (result.ok) { synced++; } else { failed++; }
      fireEvent('sync:progress', { synced, failed, total });
    }

    for (const record of pending.journals) {
      if (record.retryCount >= MAX_RETRIES) continue;
      const result = await syncSingleRecord(record, 'journal');
      if (result.ok) { synced++; } else { failed++; }
      fireEvent('sync:progress', { synced, failed, total });
    }

    for (const record of pending.attendance) {
      if (record.retryCount >= MAX_RETRIES) continue;
      const result = await syncAttendanceWithImage(record);
      if (result.ok) { synced++; } else { failed++; }
      fireEvent('sync:progress', { synced, failed, total });
    }

    logSync('sync_complete', { synced, failed, total });

    if (failed > 0 && synced === 0) {
      fireEvent('sync:failed', { message: `${failed} record(s) failed to sync. Will retry.` });
    } else {
      fireEvent('sync:complete', { synced, failed, total });
    }

    if (failed > 0) {
      scheduleRetry();
    }
  } catch (err) {
    console.error('[SyncEngine] Sync error:', err);
    fireEvent('sync:failed', { message: err.message });
    logSync('sync_error', { error: err.message });
  } finally {
    _syncing = false;
  }
}

async function syncSingleRecord(record, type) {
  const storeName = type === 'student' ? STORES.STUDENT_QUEUE :
                    type === 'journal' ? STORES.JOURNAL_QUEUE : STORES.ATTENDANCE_QUEUE;
  try {
    const url = getApiEndpoint('api/sync.php');
    const result = await safeFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, records: [{ ...record, syncId: record.localId }] })
    });

    if (result.ok && result.data?.success) {
      const syncResult = result.data?.data?.results?.[0];
      const serverId = syncResult?.serverId || null;
      const alreadySynced = syncResult?.status === 'already_synced';
      await markSynced(storeName, record.localId, serverId);
      return { ok: true, serverId, alreadySynced };
    } else {
      const errMsg = result.data?.error || result.data?.data?.results?.[0]?.error || 'Server error';
      await markFailed(storeName, record.localId, errMsg);
      return { ok: false, error: errMsg };
    }
  } catch (err) {
    await markFailed(storeName, record.localId, err.message);
    return { ok: false, error: err.message };
  }
}

async function syncAttendanceWithImage(record) {
  
  let photoData = record.photoData || null;
  if (!photoData) {
    try {
      const imgRecord = await getImage(record.localId);
      if (imgRecord?.dataUrl) photoData = imgRecord.dataUrl;
    } catch {   }
  }

  const enrichedRecord = { ...record, photoData, syncId: record.localId };

  try {
    const url = getApiEndpoint('api/sync.php');
    const result = await safeFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'attendance', records: [enrichedRecord] })
    });

    if (result.ok && result.data?.success) {
      const syncResult = result.data?.data?.results?.[0];
      const serverId = syncResult?.serverId || null;
      await markSynced(STORES.ATTENDANCE_QUEUE, record.localId, serverId);
      return { ok: true, serverId };
    } else {
      const errMsg = result.data?.error || 'Attendance sync failed';
      await markFailed(STORES.ATTENDANCE_QUEUE, record.localId, errMsg);
      return { ok: false, error: errMsg };
    }
  } catch (err) {
    await markFailed(STORES.ATTENDANCE_QUEUE, record.localId, err.message);
    return { ok: false, error: err.message };
  }
}

function scheduleRetry() {
  clearTimeout(_retryTimer);
  _retryTimer = setTimeout(() => {
    if (isOnline()) sync();
  }, 30000);
}

export function initSyncEngine() {
  if (typeof window === 'undefined') return;
  window.addEventListener('connectivity:online', () => {
    setTimeout(sync, 1200);
  });
  if (isOnline()) {
    setTimeout(sync, 2500);
  }
}

export function triggerSync() {
  return sync();
}

if (typeof window !== 'undefined') {
  window.triggerSync = triggerSync;
}

export function isSyncing() {
  return _syncing;
}

