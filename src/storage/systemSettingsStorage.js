import { load, save } from './localStore.js';

const SETTINGS_KEY = 'system_settings';

const DEFAULT_SETTINGS = {
  academicYear: '2026-2027',
  requiredHours: 80,
  requiredDocuments: ['Application Letter', 'Resume', 'Barangay Clearance', 'Police Clearance', "Mayor's Clearance", 'Medical Certificate', 'Parent Consent'],
  notificationsEnabled: true,
  coreSystemVersion: '2.4.1',
  lastSqlBackup: '2026-08-09 22:00:00',
  systemState: 'Operational'
};

function cleanRequiredDocs(list) {
  const arr = Array.isArray(list)
    ? list
    : (typeof list === 'string' ? list.split(',') : DEFAULT_SETTINGS.requiredDocuments);
  const cleaned = arr
    .map((s) => String(s || '').trim())
    .filter((s) => s !== '' && s.toLowerCase() !== 'industry assignment');
  return cleaned.length > 0 ? cleaned : [...DEFAULT_SETTINGS.requiredDocuments];
}

function getSettingsFallback() {
  const saved = load(SETTINGS_KEY, null);
  if (!saved) {
    save(SETTINGS_KEY, DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS };
  }
  const merged = { ...DEFAULT_SETTINGS, ...saved };
  merged.requiredDocuments = cleanRequiredDocs(merged.requiredDocuments);
  return merged;
}

function persistSettingsFallback(settings) {
  save(SETTINGS_KEY, settings);
}

let settingsMutationVersion = 0;
let lastLocalSaveAt = 0;

function resolveActor(currentUser) {
  const winUser = (typeof window !== 'undefined' && (window.__capstoneCurrentUser || window.__adminActiveUser)) || {};
  const user = currentUser || winUser || {};
  return {
    username: user.username || 'admin',
    role: String(user.role || 'admin').toLowerCase(),
    id: user.id || null
  };
}

export function getSystemSettings() {
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined' && (Date.now() - lastLocalSaveAt > 2500)) {
    const fetchVersion = settingsMutationVersion;
    const actor = resolveActor();
    const qs = `?actorUsername=${encodeURIComponent(actor.username)}&actorRole=${encodeURIComponent(actor.role)}${actor.id ? `&actorId=${encodeURIComponent(actor.id)}` : ''}`;
    fetch(`api/settings.php${qs}`)
      .then((res) => res.json())
      .then((json) => {
        if (fetchVersion !== settingsMutationVersion) return;
        if (json && json.success && json.data) {
          const fetched = {
            academicYear: json.data.academicYear || DEFAULT_SETTINGS.academicYear,
            requiredHours: Number(json.data.requiredHours) || DEFAULT_SETTINGS.requiredHours,
            requiredDocuments: cleanRequiredDocs(
              typeof json.data.requiredDocuments === 'string'
                ? json.data.requiredDocuments.split(',').map((s) => s.trim()).filter(Boolean)
                : (Array.isArray(json.data.requiredDocuments) ? json.data.requiredDocuments : DEFAULT_SETTINGS.requiredDocuments)
            ),
            notificationsEnabled: Boolean(json.data.notificationsEnabled),
            coreSystemVersion: json.data.coreSystemVersion || DEFAULT_SETTINGS.coreSystemVersion,
            lastSqlBackup: json.data.lastSqlBackup || DEFAULT_SETTINGS.lastSqlBackup,
            systemState: json.data.systemState || DEFAULT_SETTINGS.systemState
          };
          persistSettingsFallback(fetched);
        }
      })
      .catch((e) => console.warn('api/settings.php background fetch error:', e));
  }
  return getSettingsFallback();
}

export function saveSystemSettings(settings = {}, currentUser) {
  settingsMutationVersion += 1;
  lastLocalSaveAt = Date.now();
  const merged = { ...getSettingsFallback(), ...settings };
  persistSettingsFallback(merged);
  const actor = resolveActor(currentUser);

  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    fetch('api/settings.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academicYear: merged.academicYear,
        requiredHours: merged.requiredHours,
        requiredDocuments: Array.isArray(merged.requiredDocuments) ? merged.requiredDocuments.join(', ') : merged.requiredDocuments,
        notificationsEnabled: merged.notificationsEnabled,
        coreSystemVersion: merged.coreSystemVersion,
        lastSqlBackup: merged.lastSqlBackup,
        systemState: merged.systemState,
        actorUsername: actor.username,
        actorRole: actor.role,
        actorId: actor.id
      })
    }).catch((e) => console.warn('api/settings.php save fallback:', e));
  }

  return merged;
}

export function resetSystemSettings(currentUser) {
  settingsMutationVersion += 1;
  lastLocalSaveAt = Date.now();
  persistSettingsFallback(DEFAULT_SETTINGS);
  const actor = resolveActor(currentUser);

  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    fetch('api/settings.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...DEFAULT_SETTINGS,
        requiredDocuments: DEFAULT_SETTINGS.requiredDocuments.join(', '),
        actorUsername: actor.username,
        actorRole: actor.role,
        actorId: actor.id
      })
    }).catch((e) => console.warn('api/settings.php reset fallback:', e));
  }

  return { ...DEFAULT_SETTINGS };
}
