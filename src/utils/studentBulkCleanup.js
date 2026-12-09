/**
 * Remove deleted/recreated user accounts from in-memory profiles and cached localStorage/sessionStorage collections.
 */
export function purgeLocalStudentCaches(items = [], studentProfilesMap = null, teacherUsername = '', options = {}) {
  const list = Array.isArray(items) ? items : [];
  const keepInUsersList = Boolean(options && options.keepInUsersList);
  const namesSet = new Set(list.map(x => String(x?.name || x?.fullName || x?.full_name || '').trim().toLowerCase()).filter(Boolean));
  const usernamesSet = new Set(
    list
      .flatMap(x => [x?.username, x?.email])
      .map(v => String(v || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const idsSet = new Set(list.flatMap(x => [x?.userId, x?.id, x?.profileId]).map(v => String(v || '').trim()).filter(Boolean));
  const lrnsSet = new Set(list.map(x => String(x?.lrn || '').trim()).filter(Boolean));

  const matchesStudentRecord = (nameKey, obj = {}) => {
    const cleanKey = String(nameKey || '').trim().toLowerCase();
    const uName = String(obj?.username || obj?.studentUsername || obj?.student_username || obj?.portalAccount?.username || '').trim().toLowerCase();
    const email = String(obj?.email || obj?.profile?.email || '').trim().toLowerCase();
    const fName = String(obj?.fullName || obj?.full_name || obj?.studentName || obj?.student_name || obj?.name || '').trim().toLowerCase();
    const uid = String(obj?.userId ?? obj?.user_id ?? obj?.studentId ?? obj?.student_id ?? obj?.id ?? '').trim();
    const lrn = String(obj?.lrn || obj?.profile?.lrn || '').trim();
    return (cleanKey && (namesSet.has(cleanKey) || usernamesSet.has(cleanKey)))
      || (fName && namesSet.has(fName))
      || (uName && usernamesSet.has(uName))
      || (email && usernamesSet.has(email))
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

  if (!keepInUsersList) {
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
  }

  // Reset in-memory teacher MOA & Activity Bank caches so stale entries never linger
  try {
    if (typeof window !== 'undefined') {
      window.__teacherMoaState = null;
      window.__teacherActivitiesCache = null;
      window.__teacherCustomSubsCache = null;
    }
  } catch (e) {}

  // Remove per-user localStorage/sessionStorage keys (reports, attendance, files, profiles, artifacts, activities, face, notifications, themes)
  try {
    const exactSuffixPrefixes = [
      'capstone_student_profile_',
      'capstone_student_artifacts_',
      'capstone_student_info_sheet_',
      'capstone_student_face_',
      'capstone_teacher_profile_',
      'capstone_teacher_files_',
      'capstone_teacher_synced_students_',
      'capstone_teacher_roster_',
      'capstone_supervisor_profile_',
      'capstone_read_notifs_',
      'capstone_theme_',
      'capstone_theme_config_'
    ];

    // Always drop legacy unscoped global activity bank cache
    try { localStorage.removeItem('teacher_custom_activities_list'); } catch (e) {}

    const normNamesSet = new Set([...namesSet].map(n => n.replace(/[^a-z0-9]/g, '')).filter(Boolean));
    const encodedNamesSet = new Set([...namesSet].map(n => encodeURIComponent(n).toLowerCase()).filter(Boolean));

    if ((usernamesSet.size > 0 || namesSet.size > 0) && typeof localStorage.length === 'number' && typeof localStorage.key === 'function') {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        const lowerKey = key.toLowerCase();
        let shouldRemove = false;
        for (const u of usernamesSet) {
          if (lowerKey.startsWith(`student_${u}_`) || lowerKey.startsWith(`teacher_custom_activities_list_${u}_`)) {
            shouldRemove = true;
            break;
          }
          for (const pref of exactSuffixPrefixes) {
            if (lowerKey === `${pref}${u}`) {
              shouldRemove = true;
              break;
            }
          }
          if (shouldRemove) break;
        }
        if (!shouldRemove && normNamesSet.size > 0) {
          for (const nn of normNamesSet) {
            if (lowerKey.startsWith(`portfolio_act_sub_${nn}_`)) {
              shouldRemove = true;
              break;
            }
          }
        }
        if (!shouldRemove && encodedNamesSet.size > 0) {
          for (const en of encodedNamesSet) {
            if (lowerKey.startsWith(`portfolio_act_${en}_`) || lowerKey === `portfolio_clearance_${en}`) {
              shouldRemove = true;
              break;
            }
          }
        }
        if (shouldRemove) keysToRemove.push(key);
      }
      for (const k of keysToRemove) {
        try { localStorage.removeItem(k); } catch (e) {}
      }
    }

    if (typeof sessionStorage !== 'undefined' && usernamesSet.size > 0 && typeof sessionStorage.length === 'number' && typeof sessionStorage.key === 'function') {
      const sKeysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (!key) continue;
        const lowerKey = key.toLowerCase();
        for (const u of usernamesSet) {
          if (lowerKey === `capstone_active_section_${u}` || lowerKey.startsWith(`student_${u}_`)) {
            sKeysToRemove.push(key);
            break;
          }
        }
      }
      for (const k of sKeysToRemove) {
        try { sessionStorage.removeItem(k); } catch (e) {}
      }
    }
  } catch (e) {}

  try {
    const syncedKeys = [];
    const rosterKeys = [];
    const arrayCacheKeys = [];
    const objectOrArrayCacheKeys = [];
    if (teacherUsername) {
      syncedKeys.push(`capstone_teacher_synced_students_${teacherUsername}`);
      rosterKeys.push(`capstone_teacher_roster_${teacherUsername}`);
    }
    if (typeof localStorage.length === 'number' && typeof localStorage.key === 'function') {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (!teacherUsername && key.startsWith('capstone_teacher_synced_students_')) syncedKeys.push(key);
        else if (!teacherUsername && key.startsWith('capstone_teacher_roster_')) rosterKeys.push(key);
        else if (
          key === 'capstone_attendance_records' ||
          key.startsWith('capstone_attendance_records_') ||
          key === 'capstone_teacher_journals' ||
          key.startsWith('capstone_teacher_journals_') ||
          key === 'capstone_transfer_requests'
        ) {
          arrayCacheKeys.push(key);
        } else if (
          key === 'capstone_teacher_evaluations' ||
          key === 'capstone_supervisor_evaluations' ||
          key.startsWith('capstone_teacher_files_')
        ) {
          objectOrArrayCacheKeys.push(key);
        }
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

    for (const key of arrayCacheKeys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter(r => !matchesStudentRecord('', r));
        if (filtered.length !== parsed.length) {
          localStorage.setItem(key, JSON.stringify(filtered));
        }
      }
    }

    for (const key of objectOrArrayCacheKeys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter(r => !matchesStudentRecord('', r));
        if (filtered.length !== parsed.length) {
          localStorage.setItem(key, JSON.stringify(filtered));
        }
      } else if (parsed && typeof parsed === 'object') {
        let changed = false;
        for (const k of Object.keys(parsed)) {
          if (matchesStudentRecord(k, parsed[k])) {
            delete parsed[k];
            changed = true;
          }
        }
        if (changed) {
          localStorage.setItem(key, JSON.stringify(parsed));
        }
      }
    }
  } catch (e) {}
}
