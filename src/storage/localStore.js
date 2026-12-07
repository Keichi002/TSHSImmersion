const PREFIX = 'capstone_local_';
const META_KEY = 'meta';
const SCHEMA_VERSION = '2026.11.07.purge_v2';

export function ensureSchemaVersion() {
  try {
    if (typeof window !== 'undefined' && window.__capstoneSchemaChecked) {
      return;
    }
    const raw = localStorage.getItem(getKey(META_KEY));
    const current = raw ? JSON.parse(raw) : null;
    const isNewVersion = !current || current.schemaVersion !== SCHEMA_VERSION;

    if (!isNewVersion) {
      if (typeof window !== 'undefined') window.__capstoneSchemaChecked = true;
      return;
    }

    const doomed = new Set();
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;

      // Absolute purge of any key or value containing "trainee"
      if (key.toLowerCase().includes('trainee')) {
        doomed.add(key);
        continue;
      }
      try {
        const valStr = localStorage.getItem(key) || '';
        if (valStr.length < 50000 && valStr.toLowerCase().includes('student trainee')) {
          doomed.add(key);
          continue;
        }
      } catch (e) {}

      if (
        key.startsWith(PREFIX) ||
        key.startsWith('capstone_teacher_') ||
        key.startsWith('capstone_admin_state_') ||
        key.startsWith('capstone_offline_') ||
        key === 'capstone_users' ||
        key === 'capstone_partners' ||
        key === 'capstone_academic' ||
        key === 'capstone_tracks' ||
        key === 'users' ||
        key === 'academic' ||
        key === 'partners' ||
        key === 'tracks'
      ) {
        if (key !== getKey(META_KEY)) doomed.add(key);
      }
    }
    doomed.forEach((key) => localStorage.removeItem(key));
    localStorage.setItem(getKey(META_KEY), JSON.stringify({ schemaVersion: SCHEMA_VERSION }));
    if (typeof window !== 'undefined') window.__capstoneSchemaChecked = true;
  } catch (err) {
  }
}

// Automatically enforce schema purge on module load
try {
  ensureSchemaVersion();
} catch (e) {}

export function getKey(name) {
  return PREFIX + name;
}

export function load(name, fallback) {
  try {
    const raw = localStorage.getItem(getKey(name));
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (err) {
    console.warn(`Unable to read local storage "${name}":`, err);
    return fallback;
  }
}

export function save(name, value) {
  try {
    localStorage.setItem(getKey(name), JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`Unable to persist local storage "${name}":`, err);
    return false;
  }
}

export function seedIfEmpty(name, seedValue) {
  const raw = localStorage.getItem(getKey(name));
  if (raw == null) {
    save(name, seedValue);
    return seedValue;
  }
  return load(name, seedValue);
}

export function nextId(items) {
  return items.reduce((max, item) => Math.max(max, Number(item?.id) || 0), 0) + 1;
}

export function findById(items, id) {
  return items.find((item) => String(item?.id) === String(id)) || null;
}

export function findByUsername(items, username) {
  const normalized = String(username || '').toLowerCase().trim();
  return items.find((item) => String(item?.username || '').toLowerCase() === normalized) || null;
}
