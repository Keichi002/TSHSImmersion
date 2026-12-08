import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_ACADEMIC = [];

export function deduplicateAcademicRecords(records = []) {
  if (!Array.isArray(records)) return [];
  const map = new Map();
  records.forEach((r) => {
    if (!r) return;
    const strand = String(r.strandCode || r.strand_code || '').trim().toLowerCase();
    const section = String(r.sectionName || r.section_name || '').trim().toLowerCase();
    const sy = String(r.schoolYear || r.school_year || '').trim().toLowerCase();
    const key = `${strand}::${section}::${sy}`;
    if (!map.has(key)) {
      map.set(key, { ...r });
    } else {
      const existing = map.get(key);
      if (!existing.teacherName && (r.teacherName || r.teacher)) {
        existing.teacherName = r.teacherName || r.teacher;
      }
      if ((r.studentCount || 0) > (existing.studentCount || 0)) {
        existing.studentCount = r.studentCount;
      }
    }
  });
  return [...map.values()];
}

const ACADEMIC_CACHE_TTL_MS = 15000;
let cachedAcademicSnapshot = null;
let cachedAcademicFetchedAt = 0;
let inFlightAcademicPromise = null;

function getAcademicFallback() {
  return deduplicateAcademicRecords(load('academic') || []);
}

export function getCachedAcademicRecords() {
  if (Array.isArray(cachedAcademicSnapshot) && cachedAcademicSnapshot.length > 0) {
    return cachedAcademicSnapshot;
  }
  return getAcademicFallback();
}

export function invalidateAcademicCache() {
  cachedAcademicSnapshot = null;
  cachedAcademicFetchedAt = 0;
}

function persistAcademicFallback(records) {
  const clean = deduplicateAcademicRecords(records);
  save('academic', clean);
  cachedAcademicSnapshot = clean;
}

export async function getAllAcademicRecords(force = false) {
  const forceRefresh = force === true || Boolean(force && force.force);
  if (!forceRefresh && cachedAcademicSnapshot && (Date.now() - cachedAcademicFetchedAt) < ACADEMIC_CACHE_TTL_MS) {
    return cachedAcademicSnapshot;
  }
  if (!forceRefresh && inFlightAcademicPromise) {
    return inFlightAcademicPromise;
  }

  const runFetch = (async () => {
    try {
      if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
        const json = await apiRequest('api/academic.php');
        if (json && json.success && Array.isArray(json.data)) {
          const clean = deduplicateAcademicRecords(json.data);
          persistAcademicFallback(clean);
          cachedAcademicFetchedAt = Date.now();
          return clean;
        }
      }
    } catch (e) {}
    return getAcademicFallback();
  })();

  if (!forceRefresh) {
    inFlightAcademicPromise = runFetch;
  }
  try {
    return await runFetch;
  } finally {
    if (inFlightAcademicPromise === runFetch) {
      inFlightAcademicPromise = null;
    }
  }
}

export async function getAcademicRecordById(id, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest(`api/academic.php?id=${encodeURIComponent(id)}`);
      if (json && json.success && json.data) {
        return json.data;
      }
    }
  } catch (e) {}
  const all = await getAllAcademicRecords();
  return all.find((r) => String(r.id) === String(id)) || null;
}

export async function createAcademicRecord(data = {}, currentUser) {
  const strandCode = (data.strandCode || 'TVL-ICT').trim();
  const strandName = (data.strandName || '').trim();
  const sectionName = (data.sectionName || '').trim();
  const teacherName = (data.teacherName || data.teacher_name || data.teacher || '').trim();
  const schoolYear = (data.schoolYear || '2026-2027').trim();
  const requiredHours = Number(data.requiredHours) || 80;
  const status = data.status || 'active';

  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    try {
      const json = await apiRequest('api/academic.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strandCode,
          strandName,
          sectionName,
          teacherName,
          schoolYear,
          requiredHours,
          status,
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        invalidateAcademicCache();
        const created = json.data;
        const all = getAcademicFallback();
        all.push(created);
        persistAcademicFallback(all);
        return created;
      }
      if (json && !json.success) {
        throw new Error(json.message || 'Failed to create academic record.');
      }
    } catch (e) {
      if (e.message && !e.message.toLowerCase().includes('fetch')) {
        throw e;
      }
    }
  }

  const records = getAcademicFallback();
  const dup = records.find(r => 
    String(r.strandCode).trim().toLowerCase() === strandCode.toLowerCase() &&
    String(r.sectionName).trim().toLowerCase() === sectionName.toLowerCase() &&
    String(r.schoolYear).trim().toLowerCase() === schoolYear.toLowerCase()
  );
  if (dup) {
    throw new Error(`Section "${sectionName}" already exists under ${strandCode} for school year ${schoolYear}.`);
  }

  let resolvedFallbackTeacher = teacherName;
  if (!resolvedFallbackTeacher && sectionName && strandCode) {
    const sibling = records.find(r =>
      String(r.strandCode || r.strand_code || '').trim().toLowerCase() === strandCode.toLowerCase() &&
      String(r.sectionName || r.section_name || '').trim().toLowerCase() === sectionName.toLowerCase() &&
      String(r.teacherName || r.teacher_name || r.teacher || '').trim() !== ''
    );
    if (sibling) {
      resolvedFallbackTeacher = String(sibling.teacherName || sibling.teacher_name || sibling.teacher || '').trim();
    }
  }

  const record = {
    id: nextId(records),
    strandCode,
    strandName,
    sectionName,
    teacherName: resolvedFallbackTeacher,
    schoolYear,
    requiredHours,
    status,
    createdAt: new Date().toISOString(),
  };
  records.push(record);
  persistAcademicFallback(records);
  return record;
}

export async function updateAcademicRecord(id, data = {}, currentUser) {
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    try {
      const json = await apiRequest('api/academic.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          strandCode: data.strandCode,
          strandName: data.strandName,
          sectionName: data.sectionName,
          teacherName: data.teacherName ?? data.teacher_name ?? data.teacher,
          schoolYear: data.schoolYear,
          requiredHours: data.requiredHours,
          status: data.status,
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        invalidateAcademicCache();
        const all = getAcademicFallback();
        const target = all.find((r) => String(r.id) === String(id));
        if (target) Object.assign(target, json.data);
        persistAcademicFallback(all);
        return json.data;
      }
      if (json && !json.success) {
        throw new Error(json.message || 'Failed to update academic record.');
      }
    } catch (e) {
      if (e.message && !e.message.toLowerCase().includes('fetch')) {
        throw e;
      }
    }
  }

  const records = getAcademicFallback();
  const target = findById(records, id);
  if (!target) throw new Error('Academic record not found.');
  Object.assign(target, data);
  persistAcademicFallback(records);
  return target;
}

export async function deleteAcademicRecord(idOrQuery, currentUser) {
  const actorUsername = currentUser?.username || 'admin';
  const actorRole = currentUser?.role || 'admin';
  const actorId = currentUser?.id || null;
  const isObj = typeof idOrQuery === 'object' && idOrQuery !== null;
  const targetId = isObj ? (idOrQuery.id || null) : idOrQuery;
  const strandCode = isObj ? (idOrQuery.strandCode || idOrQuery.strand_code || '') : '';
  const sectionName = isObj ? (idOrQuery.sectionName || idOrQuery.section_name || '') : '';

  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      let url = `api/academic.php?actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`;
      if (targetId) {
        url += `&id=${encodeURIComponent(targetId)}`;
      }
      if (strandCode) {
        url += `&strandCode=${encodeURIComponent(strandCode)}`;
      }
      if (sectionName) {
        url += `&sectionName=${encodeURIComponent(sectionName)}`;
      }
      const res = await fetch(url, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: targetId,
          strandCode,
          sectionName,
          actorUsername,
          actorRole,
          actorId
        })
      });
      const json = await res.json();
      if (json && json.success) {
        invalidateAcademicCache();
        let records = getAcademicFallback();
        if (isObj) {
          records = records.filter(r => {
            const codeMatch = strandCode ? String(r.strandCode).trim().toLowerCase() === String(strandCode).trim().toLowerCase() : true;
            const secMatch = sectionName ? String(r.sectionName).trim().toLowerCase() === String(sectionName).trim().toLowerCase() : true;
            return !(codeMatch && secMatch);
          });
        } else {
          records = records.filter((r) => String(r.id) !== String(targetId));
        }
        persistAcademicFallback(records);
        return true;
      }
      if (json && json.error) throw new Error(json.error);
    }
  } catch (e) {
    if (e.message) throw e;
  }

  let records = getAcademicFallback();
  if (typeof idOrQuery === 'object' && idOrQuery !== null) {
    records = records.filter(r => {
      const codeMatch = idOrQuery.strandCode ? String(r.strandCode).trim().toLowerCase() === String(idOrQuery.strandCode).trim().toLowerCase() : true;
      const secMatch = idOrQuery.sectionName ? String(r.sectionName).trim().toLowerCase() === String(idOrQuery.sectionName).trim().toLowerCase() : true;
      return !(codeMatch && secMatch);
    });
  } else {
    records = records.filter((r) => String(r.id) !== String(idOrQuery));
  }
  persistAcademicFallback(records);
  return true;
}

export function formatAcademicStatus(status) {
  return String(status || 'active').charAt(0).toUpperCase() + String(status || 'active').slice(1);
}

export async function getSectionStudents(sectionId, strandCode, sectionName) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const url = `api/academic.php?action=section_students&id=${encodeURIComponent(sectionId || '')}&strand=${encodeURIComponent(strandCode || '')}&section=${encodeURIComponent(sectionName || '')}`;
      const json = await apiRequest(url);
      if (json && json.success && json.data) {
        return json.data;
      }
    }
  } catch (e) {}
  return null;
}

