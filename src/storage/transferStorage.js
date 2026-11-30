import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_TRANSFERS = [

];

const DUMMY_TRANSFER_STUDENTS = new Set();

function getTransfers() {
  const list = seedIfEmpty('transfers', SEED_TRANSFERS);
  const clean = list.filter(t => !DUMMY_TRANSFER_STUDENTS.has(t.studentName));
  if (clean.length !== list.length) {
    save('transfers', clean.length > 0 ? clean : SEED_TRANSFERS);
    return clean.length > 0 ? clean : SEED_TRANSFERS;
  }
  return list;
}

function persistTransfers(transfers) {
  save('transfers', transfers);
}

export async function getAllTransfers() {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/transfers.php');
      if (json && json.success && Array.isArray(json.data)) {
        const records = json.data.map((t) => ({
          id: t.id,
          studentName: t.studentName,
          studentId: t.username || '',
          username: t.username,
          strand: t.strand || t.track || '',
          currentCompany: t.currentCompany,
          requestedCompany: t.newCompany || t.requestedCompany,
          newCompany: t.newCompany || t.requestedCompany,
          reason: t.reason,
          justification: t.justification || t.reason,
          dateSubmitted: (t.createdAt || '').split(' ')[0] || new Date().toISOString().split('T')[0],
          status: t.status || 'Pending',
          remarks: t.remarks || '',
          createdAt: t.createdAt
        }));
        persistTransfers(records);
        return records;
      }
    }
  } catch (e) {}
  return getTransfers();
}

export async function getTransferById(id, currentUser) {
  const all = await getAllTransfers();
  return all.find((t) => String(t.id) === String(id)) || null;
}

export async function createTransfer(data = {}, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/transfers.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: data.studentName || currentUser?.fullName || currentUser?.displayName || '',
          username: data.username || currentUser?.username || '',
          currentCompany: data.currentCompany || '',
          newCompany: data.requestedCompany || data.newCompany || '',
          requestedCompany: data.requestedCompany || data.newCompany || '',
          reason: data.reason || 'Location / Proximity',
          justification: data.justification || data.reason || 'Commute optimization',
          actorUsername: currentUser?.username || '',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        const all = getTransfers();
        all.unshift(json.data);
        persistTransfers(all);
        return json.data;
      }
    }
  } catch (e) {}

  const transfers = getTransfers();
  const record = {
    id: nextId(transfers),
    studentName: data.studentName || '',
    studentId: data.studentId || '',
    username: data.username || '',
    strand: data.strand || '',
    currentCompany: data.currentCompany || '',
    requestedCompany: data.requestedCompany || '',
    newCompany: data.requestedCompany || '',
    reason: data.reason || '',
    justification: data.justification || '',
    dateSubmitted: data.dateSubmitted || new Date().toISOString().split('T')[0],
    status: data.status || 'Pending',
    remarks: data.remarks || '',
    createdAt: new Date().toISOString(),
  };
  transfers.push(record);
  persistTransfers(transfers);
  return record;
}

export async function updateTransfer(id, data = {}, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/transfers.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: id,
          status: data.status,
          remarks: data.remarks || '',
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        const all = getTransfers();
        const target = all.find((t) => String(t.id) === String(id));
        if (target) Object.assign(target, json.data);
        persistTransfers(all);
        return json.data;
      }
    }
  } catch (e) {}

  const transfers = getTransfers();
  const target = findById(transfers, id);
  if (!target) throw new Error('Transfer request not found.');
  Object.assign(target, data);
  persistTransfers(transfers);
  return target;
}

export async function deleteTransfer(id, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest(`api/transfers.php?id=${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (json && json.success) {
        const transfers = getTransfers().filter((t) => String(t.id) !== String(id));
        persistTransfers(transfers);
        return true;
      }
    }
  } catch (e) {}

  const transfers = getTransfers().filter((t) => String(t.id) !== String(id));
  persistTransfers(transfers);
  return true;
}

export function formatTransferStatus(status) {
  const map = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };
  return map[String(status).toLowerCase()] || status;
}
