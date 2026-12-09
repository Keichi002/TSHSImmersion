import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_PARTNERS = [];

const PARTNERS_CACHE_TTL_MS = 15000;
let cachedPartnersSnapshot = null;
let cachedPartnersFetchedAt = 0;
let inFlightPartnersPromise = null;

function getPartners() {
  return load('partners') || [];
}

export function getCachedPartners() {
  if (Array.isArray(cachedPartnersSnapshot) && cachedPartnersSnapshot.length > 0) {
    return cachedPartnersSnapshot;
  }
  return getPartners();
}

export function invalidatePartnersCache() {
  cachedPartnersSnapshot = null;
  cachedPartnersFetchedAt = 0;
}

function persistPartners(partners) {
  save('partners', partners);
  cachedPartnersSnapshot = partners;
}

function getActorParams(currentUser) {
  let actor = currentUser;
  if (!actor && typeof window !== 'undefined' && window.currentUser) {
    actor = window.currentUser;
  }
  if (!actor && typeof sessionStorage !== 'undefined') {
    try {
      actor = JSON.parse(sessionStorage.getItem('user') || 'null');
    } catch (e) {}
  }
  const username = actor?.username || 'admin';
  const role = actor?.role || 'admin';
  const userId = actor?.id || null;
  return { actorUsername: username, actorRole: role, actorId: userId };
}

let cachedPartnersActor = '';

export async function getAllPartners(currentUser, force = false) {
  const { actorUsername, actorRole } = getActorParams(currentUser);
  const actorKey = `${actorUsername}:${actorRole}`;
  const forceRefresh = force === true || Boolean(force && force.force);

  if (!forceRefresh && cachedPartnersSnapshot && cachedPartnersActor === actorKey && (Date.now() - cachedPartnersFetchedAt) < PARTNERS_CACHE_TTL_MS) {
    return cachedPartnersSnapshot;
  }
  if (!forceRefresh && inFlightPartnersPromise && inFlightPartnersPromise.actorKey === actorKey) {
    return inFlightPartnersPromise.promise;
  }

  const runFetch = (async () => {
    try {
      const json = await apiRequest(`api/partners.php?actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`);
      if (json && json.success && Array.isArray(json.data)) {
        persistPartners(json.data);
        cachedPartnersActor = actorKey;
        cachedPartnersFetchedAt = Date.now();
        return json.data;
      }
    } catch (e) {}
    return getPartners();
  })();

  if (!forceRefresh) {
    inFlightPartnersPromise = { actorKey, promise: runFetch };
  }
  try {
    return await runFetch;
  } finally {
    if (inFlightPartnersPromise && inFlightPartnersPromise.promise === runFetch) {
      inFlightPartnersPromise = null;
    }
  }
}

export async function getPartnerById(id, currentUser) {
  const { actorUsername, actorRole } = getActorParams(currentUser);
  try {
    const json = await apiRequest(`api/partners.php?id=${encodeURIComponent(id)}&actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`);
    if (json && json.success && json.data) return json.data;
  } catch (e) {}
  return findById(getPartners(), id);
}

export async function createPartner(data = {}, currentUser) {
  const { actorUsername, actorRole, actorId } = getActorParams(currentUser);
  const payload = {
    companyName: data.companyName || 'Unnamed Company',
    industrySector: data.industrySector || '',
    address: data.address || 'Not specified',
    contactPerson: data.contactPerson || '',
    contactPosition: data.contactPosition || data.position || '',
    contactNumber: data.contactNumber || data.phone || '',
    email: data.email || '',
    slotsAvailable: Number(data.slotsAvailable || data.slots) || 0,
    moaStatus: computeAutoMoaStatus(data.expirationDate || null),
    dateSigned: data.dateSigned || null,
    expirationDate: data.expirationDate || null,
    actorUsername,
    actorRole,
    actorId
  };

  try {
    const json = await apiRequest(`api/partners.php?actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (json && json.success && json.data) {
      invalidatePartnersCache();
      const partners = getPartners();
      partners.unshift(json.data);
      persistPartners(partners);
      return json.data;
    }
    if (json && (json.error || json.message)) {
      const err = new Error(json.error || json.message);
      if (json.field) err.field = json.field;
      throw err;
    }
    if (!json) throw new Error('Unable to reach server. Please check your connection or server status.');
  } catch (e) {
    throw e;
  }

  const partners = getPartners();
  const normCompName = (payload.companyName || '').trim().toLowerCase();
  const dup = partners.find(p => String(p.companyName || p.company_name || '').trim().toLowerCase() === normCompName);
  if (dup) {
    const err = new Error(`The partner company "${payload.companyName}" already exists.`);
    err.field = 'companyName';
    throw err;
  }
  const record = {
    id: nextId(partners),
    ...payload,
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  partners.push(record);
  persistPartners(partners);
  return record;
}

export async function updatePartner(id, data = {}, currentUser) {
  const { actorUsername, actorRole, actorId } = getActorParams(currentUser);
  const payload = {
    ...data,
    ...(data.expirationDate !== undefined
      ? { moaStatus: computeAutoMoaStatus(data.expirationDate) }
      : (data.moaStatus !== undefined || data.moa_status !== undefined
          ? { moaStatus: normalizeMoaStatusCode(data.moaStatus ?? data.moa_status, 'active') }
          : {})),
    actorUsername,
    actorRole,
    actorId
  };
  try {
    const json = await apiRequest(`api/partners.php?id=${encodeURIComponent(id)}&actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (json && json.success && json.data) {
      invalidatePartnersCache();
      const partners = getPartners();
      const idx = partners.findIndex((p) => String(p.id) === String(id));
      if (idx !== -1) partners[idx] = json.data;
      persistPartners(partners);
      return json.data;
    }
    if (json && (json.error || json.message)) {
      const err = new Error(json.error || json.message);
      if (json.field) err.field = json.field;
      throw err;
    }
    if (!json) throw new Error('Unable to reach server. Please check your connection or server status.');
  } catch (e) {
    throw e;
  }

  const partners = getPartners();
  const target = findById(partners, id);
  if (!target) throw new Error('Partner not found.');
  const normCompName = (data.companyName || '').trim().toLowerCase();
  if (normCompName) {
    const dup = partners.find(p => String(p.id) !== String(id) && String(p.companyName || p.company_name || '').trim().toLowerCase() === normCompName);
    if (dup) {
      const err = new Error(`The partner company "${data.companyName}" already exists.`);
      err.field = 'companyName';
      throw err;
    }
  }
  Object.assign(target, data);
  persistPartners(partners);
  return target;
}

export async function deletePartner(id, currentUser) {
  const { actorUsername, actorRole, actorId } = getActorParams(currentUser);
  try {
    const json = await apiRequest(`api/partners.php?id=${encodeURIComponent(id)}&actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorUsername, actorRole, actorId })
    });
    if (json && json.success) {
      invalidatePartnersCache();
      if (typeof window !== 'undefined') {
        window.__teacherMoaState = null;
      }
      const partners = getPartners().filter((p) => String(p.id) !== String(id));
      persistPartners(partners);
      return true;
    }
    if (json && json.error) throw new Error(json.error);
  } catch (e) {
    if (e.message) throw e;
  }

  const partners = getPartners().filter((p) => String(p.id) !== String(id));
  persistPartners(partners);
  return true;
}

export function isPartnerMoaExpired(expirationDate) {
  const raw = String(expirationDate || '').trim();
  if (!raw) return false;
  const datePart = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const parsed = new Date(raw);
    return !Number.isNaN(parsed.getTime()) && parsed < new Date();
  }
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return datePart < today;
}

export function computeAutoMoaStatus(expirationDate) {
  return isPartnerMoaExpired(expirationDate) ? 'expired' : 'active';
}

export function normalizeMoaStatusCode(status, fallback = 'active') {
  const s = String(status ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return fallback;
  if (s.includes('expir') || s.includes('inactive') || s.includes('terminat') || s.includes('cancel')) {
    return 'expired';
  }
  if (s.includes('pending') || s.includes('review') || s.includes('draft') || s.includes('renewal')) {
    return 'pending';
  }
  if (s === 'active' || s.includes('approv') || s.includes('valid')) {
    return 'active';
  }
  return fallback;
}

export function formatMoaStatus(status, expirationDate = null) {
  if (expirationDate !== null && expirationDate !== undefined && String(expirationDate).trim() !== '') {
    return isPartnerMoaExpired(expirationDate) ? 'Expired' : 'Active';
  }
  const code = normalizeMoaStatusCode(status, 'active');
  return code === 'expired' ? 'Expired' : 'Active';
}
