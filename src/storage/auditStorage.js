import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_LOGS = [];

function getLogs() {
  return load('audit') || [];
}

function persistLogs(logs) {
  save('audit', logs);
}

export async function getAllAuditLogs() {
  try {
    const json = await apiRequest('api/audit.php');
    if (json.success && Array.isArray(json.data)) {
      persistLogs(json.data);
      return json.data;
    }
  } catch (e) {}
  return getLogs();
}

export async function getAuditLogById(id, currentUser) {
  try {
    const json = await apiRequest(`api/audit.php?id=${encodeURIComponent(id)}`);
    if (json.success && json.data) return json.data;
  } catch (e) {}
  return findById(getLogs(), id);
}

export async function logAction(action, currentUser, resourceType = null, resourceId = null, details = null) {
  const actorUsername = currentUser?.username || 'admin';
  const payload = {
    action,
    username: actorUsername,
    resourceType,
    resourceId: typeof resourceId === 'number' ? resourceId : null,
    details: typeof details === 'string' ? details : JSON.stringify(details || {}),
    status: 'success',
  };

  try {
    fetch('api/audit.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch (e) {}

  const logs = getLogs();
  logs.unshift({
    id: nextId(logs),
    action,
    resourceType,
    resourceId,
    details,
    status: 'success',
    actorUsername,
    createdAt: new Date().toISOString(),
  });
  persistLogs(logs.slice(0, 500));
  return logs[0];
}

export function formatAuditTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
}

export function formatAuditStatus(status) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}
