/**
 * Remove deleted student accounts from in-memory profiles and cached localStorage collections.
 */
export function purgeLocalStudentCaches(items = [], studentProfilesMap = null, teacherUsername = '') {
  const list = Array.isArray(items) ? items : [];
  const namesSet = new Set(list.map(x => String(x?.name || x?.fullName || x?.full_name || '').trim().toLowerCase()).filter(Boolean));
  const usernamesSet = new Set(list.map(x => String(x?.username || '').trim().toLowerCase()).filter(Boolean));
  const idsSet = new Set(list.flatMap(x => [x?.userId, x?.id, x?.profileId]).map(v => String(v || '').trim()).filter(Boolean));
  const lrnsSet = new Set(list.map(x => String(x?.lrn || '').trim()).filter(Boolean));

  const matchesStudentRecord = (nameKey, obj = {}) => {
    const cleanKey = String(nameKey || '').trim().toLowerCase();
    const uName = String(obj?.username || obj?.portalAccount?.username || '').trim().toLowerCase();
    const fName = String(obj?.fullName || obj?.full_name || obj?.name || '').trim().toLowerCase();
    const uid = String(obj?.userId ?? obj?.user_id ?? obj?.id ?? '').trim();
    const lrn = String(obj?.lrn || obj?.profile?.lrn || '').trim();
    return (cleanKey && (namesSet.has(cleanKey) || usernamesSet.has(cleanKey)))
      || (fName && namesSet.has(fName))
      || (uName && usernamesSet.has(uName))
      || (uid && idsSet.has(uid))
      || (lrn && lrnsSet.has(lrn));
  };

  const profsMap = studentProfilesMap || (typeof window !== 'undefined' ? (window.studentProfiles || window.__studentProfiles) : null);
  if (profsMap && typeof profsMap === 'object') {
    for (const k of Object.keys(profsMap)) {
      if (matchesStudentRecord(k, profsMap[k])) {
        delete profsMap[k];
      }
    }
  }
  if (typeof studentProfiles !== 'undefined' && studentProfiles && typeof studentProfiles === 'object' && studentProfiles !== profsMap) {
    for (const k of Object.keys(studentProfiles)) {
      if (matchesStudentRecord(k, studentProfiles[k])) {
        delete studentProfiles[k];
      }
    }
  }

  if (typeof localStorage === 'undefined') return;

  try {
    const rawUsers = localStorage.getItem('capstone_users');
    if (rawUsers) {
      const usersArr = JSON.parse(rawUsers);
      if (Array.isArray(usersArr)) {
        const filtered = usersArr.filter(u => !matchesStudentRecord('', u));
        localStorage.setItem('capstone_users', JSON.stringify(filtered));
      }
    }
  } catch (e) {}

  try {
    const syncedKeys = [];
    const rosterKeys = [];
    if (teacherUsername) {
      syncedKeys.push(`capstone_teacher_synced_students_${teacherUsername}`);
      rosterKeys.push(`capstone_teacher_roster_${teacherUsername}`);
    } else if (typeof localStorage.length === 'number' && typeof localStorage.key === 'function') {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (key.startsWith('capstone_teacher_synced_students_')) syncedKeys.push(key);
        else if (key.startsWith('capstone_teacher_roster_')) rosterKeys.push(key);
      }
    }

    for (const key of syncedKeys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const k of Object.keys(parsed)) {
          if (matchesStudentRecord(k, parsed[k])) {
            delete parsed[k];
          }
        }
        localStorage.setItem(key, JSON.stringify(parsed));
      }
    }

    for (const key of rosterKeys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        localStorage.setItem(key, JSON.stringify(parsed.filter(r => !matchesStudentRecord('', r))));
      }
    }
  } catch (e) {}
}
