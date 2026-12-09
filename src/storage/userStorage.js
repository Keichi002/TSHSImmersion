import { apiRequest } from './apiClient.js?v=20261107_v7';
import { load, save, seedIfEmpty, nextId, findById, findByUsername } from './localStore.js';
import { purgeLocalStudentCaches } from '../utils/studentBulkCleanup.js?v=20261209_v44';
import { generateComplexPassword } from '../utils/security.js?v=20261209_v32';

const SEED_USERS = [];

const USERS_CACHE_TTL_MS = 15000;
let cachedUsersSnapshot = null;
let cachedUsersActor = '';
let cachedUsersFetchedAt = 0;
let inFlightUsersPromise = null;

function getUsers() {
  return load('users') || [];
}

export function getCachedUsers() {
  if (Array.isArray(cachedUsersSnapshot) && cachedUsersSnapshot.length > 0) {
    return cachedUsersSnapshot;
  }
  return getUsers();
}

export function invalidateUsersCache() {
  cachedUsersSnapshot = null;
  cachedUsersActor = '';
  cachedUsersFetchedAt = 0;
}

function persistUsers(users) {
  save('users', users);
  cachedUsersSnapshot = users;
  try {
    localStorage.setItem('capstone_users', JSON.stringify(users));
  } catch (e) {}
}

export async function getAllUsers(currentUser, force = false) {
  let actor = currentUser;
  if (!actor && typeof window !== 'undefined' && window.currentUser) actor = window.currentUser;
  if (!actor && typeof sessionStorage !== 'undefined') {
    try { actor = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
  }
  const actorUsername = actor?.username || 'admin';
  const actorRole = actor?.role || 'admin';
  const actorKey = `${actorUsername}:${actorRole}`;
  const forceRefresh = force === true || Boolean(force && force.force);

  if (!forceRefresh && cachedUsersSnapshot && cachedUsersActor === actorKey && (Date.now() - cachedUsersFetchedAt) < USERS_CACHE_TTL_MS) {
    return cachedUsersSnapshot;
  }
  if (!forceRefresh && inFlightUsersPromise && inFlightUsersPromise.actorKey === actorKey) {
    return inFlightUsersPromise.promise;
  }

  const runFetch = (async () => {
    let fetchedUsers = null;
    let isLiveApi = false;
    try {
      const json = await apiRequest(`api/users.php?actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}&_t=${Date.now()}`);
      if (json && json.success && Array.isArray(json.data)) {
        fetchedUsers = json.data;
        isLiveApi = true;
      }
    } catch (e) {}

    if (!fetchedUsers || !fetchedUsers.length) {
      if (!isLiveApi) {
        fetchedUsers = getUsers();
      } else {
        fetchedUsers = [];
      }
    }

    // When live database is connected, MySQL is the authoritative source of truth.
    // Purge any stale localStorage caches from dropped tables or deleted teachers/students.
    if (isLiveApi) {
      try {
        const validDbUsernames = new Set(fetchedUsers.map(u => String(u.username || '').toLowerCase()));
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith('capstone_teacher_synced_students_')) {
            const tUser = k.replace('capstone_teacher_synced_students_', '').toLowerCase();
            if (!validDbUsernames.has(tUser)) {
              localStorage.removeItem(k);
            }
          }
        }
      } catch (err) {}
    } else {
      // Only in offline fallback mode without database connection do we merge local teacher rosters
      try {
        const existingUsernames = new Set(fetchedUsers.map(u => String(u.username || '').toLowerCase()));
        const existingNames = new Set(fetchedUsers.map(u => String(u.fullName || u.full_name || '').toLowerCase()));

        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('capstone_teacher_synced_students_')) {
            const stored = JSON.parse(localStorage.getItem(k) || '{}');
            Object.entries(stored).forEach(([name, data]) => {
              const cleanName = String(name || '').trim();
              if (!cleanName || existingNames.has(cleanName.toLowerCase())) return;
              const pAccount = data?.portalAccount;
              if (!pAccount || !pAccount.active) return;
              const prof = data?.profile || {};
              const uName = (pAccount.username || prof.email?.split('@')[0] || cleanName.toLowerCase().replace(/[^a-z0-9]/g, '.'));
              if (existingUsernames.has(uName.toLowerCase())) return;

              const studentUser = {
                id: 'local_' + Math.random().toString(36).substr(2, 7),
                fullName: cleanName,
                username: uName,
                email: prof.email || prof.contact || `${uName}@gmail.com`,
                role: 'student',
                status: 'active',
                lrn: prof.lrn || '',
                track: prof.track || 'TVL-ICT',
                section: prof.section || 'A',
                companyAssignment: prof.company || '',
                company: prof.company || '',
                teacherName: prof.teacherName || '',
                teacherUsername: prof.teacherUsername || k.replace('capstone_teacher_synced_students_', ''),
                teacherId: prof.teacherId || null,
                createdAt: new Date().toISOString()
              };
              fetchedUsers.push(studentUser);
              existingNames.add(cleanName.toLowerCase());
              existingUsernames.add(uName.toLowerCase());
            });
          }
        }
      } catch (err) {}
    }

    // Permanent removal: Student Trainee must NEVER appear or be revived
    fetchedUsers = (fetchedUsers || []).filter(u => {
      const fn = String(u.fullName || u.full_name || '').trim().toLowerCase();
      const un = String(u.username || '').trim().toLowerCase();
      return fn !== 'student trainee' && !fn.includes('trainee') && un !== 'student';
    });

    persistUsers(fetchedUsers);
    if (isLiveApi) {
      cachedUsersActor = actorKey;
      cachedUsersFetchedAt = Date.now();
    }
    return fetchedUsers;
  })();

  if (!forceRefresh) {
    inFlightUsersPromise = { actorKey, promise: runFetch };
  }
  try {
    return await runFetch;
  } finally {
    if (inFlightUsersPromise && inFlightUsersPromise.promise === runFetch) {
      inFlightUsersPromise = null;
    }
  }
}

export async function getUserByUsername(username, currentUser) {
  try {
    const json = await apiRequest(`api/users.php?username=${encodeURIComponent(username)}`);
    if (json.success && json.data) return json.data;
  } catch (e) {}
  return findByUsername(getUsers(), username);
}

export async function getUserById(id, currentUser) {
  try {
    const json = await apiRequest(`api/users.php?id=${encodeURIComponent(id)}`);
    if (json.success && json.data) return json.data;
  } catch (e) {}
  return findById(getUsers(), id);
}

export async function createUser(data = {}, currentUser) {
  let actor = currentUser;
  if (!actor && typeof window !== 'undefined' && window.currentUser) actor = window.currentUser;
  if (!actor && typeof sessionStorage !== 'undefined') {
    try { actor = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
  }
  const actorUsername = actor?.username || 'admin';
  const actorRole = actor?.role || 'admin';
  const actorId = actor?.id || null;

  const username = String(data.username || data.fullName?.toLowerCase().replace(/\s+/g, '.') || `user_${Date.now()}`).toLowerCase().trim();
  const payload = {
    fullName: data.fullName || data.full_name || 'Unnamed User',
    firstName: data.firstName || data.first_name || '',
    middleName: data.middleName || data.middle_name || '',
    lastName: data.lastName || data.last_name || '',
    suffix: data.suffix || '',
    username: username,
    email: data.email || '',
    role: (data.role || 'student').toLowerCase(),
    subRole: data.subRole || data.sub_role || ((data.role || '').toLowerCase() === 'monitor' ? 'monitor' : null),
    password: data.password || generateComplexPassword(),
    status: (data.status || 'active').toLowerCase(),
    contactNumber: data.contactNumber || data.contact_number || data.phone || '',
    lrn: data.lrn || '',
    track: data.track || '',
    section: data.section || 'A',
    sectionAssignment: data.sectionAssignment || data.section_assignment || data.advisorySection || data.section || '',
    schoolYear: data.schoolYear || data.school_year || '2026-2027',
    companyAssignment: data.companyAssignment || data.company_assignment || data.company || '',
    companyAssignments: Array.isArray(data.companyAssignments)
      ? data.companyAssignments
      : (Array.isArray(data.company_assignments) ? data.company_assignments : undefined),
    dob: data.dob || data.birthdate || '',
    gender: data.gender || '',
    address: data.address || '',
    guardian: data.guardian || data.parent || '',
    guardianContact: data.guardianContact || data.guardian_contact || '',
    teacherId: data.teacherId || data.teacher_id || null,
    teacherUsername: data.teacherUsername || data.teacher_username || '',
    teacherName: data.teacherName || data.teacher_name || '',
    sendEmail: data.sendEmail !== false,
    actorUsername,
    actorRole,
    actorId
  };

  try {
    const json = await apiRequest('api/users.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (json && json.success && json.data) {
      try {
        purgeLocalStudentCaches([{
          id: json.data.id,
          userId: json.data.id,
          username: json.data.username || payload.username,
          email: json.data.email || payload.email,
          name: json.data.fullName || json.data.full_name || payload.fullName,
          fullName: json.data.fullName || json.data.full_name || payload.fullName,
          lrn: json.data.lrn || payload.lrn || ''
        }], null, '', { keepInUsersList: true });
      } catch (e) {}
      invalidateUsersCache();
      const users = getUsers();
      users.unshift(json.data);
      persistUsers(users);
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

  const users = getUsers();
  const normFullName = (payload.fullName || '').trim().toLowerCase();
  const dupName = users.find(u => String(u.fullName || '').trim().toLowerCase() === normFullName);
  if (dupName) {
    const err = new Error(`The full name '${payload.fullName}' is already registered.`);
    err.field = 'fullName';
    throw err;
  }
  const normEmail = (payload.email || '').trim().toLowerCase();
  const dupEmail = users.find(u => String(u.email || '').trim().toLowerCase() === normEmail);
  if (dupEmail) {
    const err = new Error(`The email address '${payload.email}' is already registered.`);
    err.field = 'email';
    throw err;
  }
  if (findByUsername(users, username)) {
    const err = new Error(`The login username '${username}' is already taken.`);
    err.field = 'username';
    throw err;
  }
  const record = {
    id: nextId(users),
    fullName: payload.fullName,
    firstName: payload.firstName,
    middleName: payload.middleName,
    lastName: payload.lastName,
    suffix: payload.suffix,
    username: payload.username,
    role: payload.role,
    email: payload.email,
    password: payload.password,
    status: payload.status,
    createdAt: new Date().toISOString(),
  };
  users.push(record);
  persistUsers(users);
  return record;
}

export async function updateUser(id, data = {}, currentUser) {
  let actor = (currentUser && currentUser.username) ? currentUser : null;
  if (!actor && typeof window !== 'undefined' && window.currentUser && window.currentUser.username) actor = window.currentUser;
  if (!actor && typeof sessionStorage !== 'undefined') {
    try {
      const parsed = JSON.parse(sessionStorage.getItem('user') || 'null');
      if (parsed && parsed.username) actor = parsed;
    } catch (e) {}
  }
  if (!actor && typeof localStorage !== 'undefined') {
    try {
      const parsed = JSON.parse(localStorage.getItem('currentUser') || localStorage.getItem('user') || 'null');
      if (parsed && parsed.username) actor = parsed;
    } catch (e) {}
  }
  const actorUsername = actor?.username || 'admin';
  const actorRole = actor?.role || 'admin';

  const payload = {
    actorUsername,
    actorRole
  };
  if (data.fullName !== undefined) payload.fullName = data.fullName;
  if (data.firstName !== undefined) payload.firstName = data.firstName;
  if (data.middleName !== undefined) payload.middleName = data.middleName;
  if (data.lastName !== undefined) payload.lastName = data.lastName;
  if (data.suffix !== undefined) payload.suffix = data.suffix;
  if (data.username !== undefined) payload.username = data.username;
  if (data.email !== undefined) payload.email = data.email;
  if (data.role !== undefined) {
    payload.role = data.role.toLowerCase();
    if (payload.role === 'monitor') payload.subRole = 'monitor';
  }
  if (data.subRole !== undefined) payload.subRole = data.subRole;
  if (data.sub_role !== undefined) payload.sub_role = data.sub_role;
  if (data.companyAssignment !== undefined) payload.companyAssignment = data.companyAssignment;
  if (data.companyAssignments !== undefined) payload.companyAssignments = data.companyAssignments;
  if (data.company_assignments !== undefined) payload.company_assignments = data.company_assignments;
  if (data.sectionAssignment !== undefined) payload.sectionAssignment = data.sectionAssignment;
  if (data.track !== undefined || data.strand !== undefined) payload.track = data.track || data.strand || '';
  if (data.status !== undefined) payload.status = data.status.toLowerCase();
  if (data.password !== undefined) payload.password = data.password;
  if (data.currentPassword !== undefined) payload.currentPassword = data.currentPassword;
  if (data.photo !== undefined) payload.photo = data.photo;
  if (data.sendCredentials !== undefined) payload.sendCredentials = data.sendCredentials;
  if (data.send_credentials !== undefined) payload.send_credentials = data.send_credentials;

  try {
    const json = await apiRequest(`api/users.php?id=${encodeURIComponent(id)}&actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Actor-Username': actorUsername,
        'X-Actor-Role': actorRole
      },
      body: JSON.stringify(payload)
    });
    if (json && json.success && json.data) {
      invalidateUsersCache();
      const users = getUsers();
      const idx = users.findIndex((u) => String(u.id) === String(id));
      if (idx !== -1) users[idx] = json.data;
      persistUsers(users);
      return json.data;
    }
    if (json && (json.error || json.message)) {
      const err = new Error(json.error || json.message);
      if (json.field) err.field = json.field;
      throw err;
    }
    if (!json) {
      throw new Error('Unable to reach server to update account. Please try again.');
    }
  } catch (e) {
    throw e;
  }

  const users = getUsers();
  const target = findById(users, id);
  if (!target) throw new Error('User not found.');
  if (payload.fullName) {
    const norm = payload.fullName.trim().toLowerCase();
    const dup = users.find(u => String(u.id) !== String(id) && String(u.fullName || '').trim().toLowerCase() === norm);
    if (dup) {
      const err = new Error(`The full name '${payload.fullName}' is already registered to another user account.`);
      err.field = 'fullName';
      throw err;
    }
  }
  if (payload.email) {
    const norm = payload.email.trim().toLowerCase();
    const dup = users.find(u => String(u.id) !== String(id) && String(u.email || '').trim().toLowerCase() === norm);
    if (dup) {
      const err = new Error(`The email address '${payload.email}' is already registered to another user account.`);
      err.field = 'email';
      throw err;
    }
  }
  if (payload.username) {
    const norm = payload.username.trim().toLowerCase();
    const dup = users.find(u => String(u.id) !== String(id) && String(u.username || '').trim().toLowerCase() === norm);
    if (dup) {
      const err = new Error(`The login username '${payload.username}' is already taken by another user account.`);
      err.field = 'username';
      throw err;
    }
  }

  Object.assign(target, data);
  if (data.password !== undefined) target.password = String(data.password);
  persistUsers(users);
  return target;
}

export async function deleteUser(id, currentUser) {
  const targetStr = String(id ?? '').toLowerCase().trim();
  let actor = currentUser;
  if (!actor && typeof window !== 'undefined' && window.currentUser) actor = window.currentUser;
  if (!actor && typeof sessionStorage !== 'undefined') {
    try { actor = JSON.parse(sessionStorage.getItem('user') || 'null'); } catch (e) {}
  }
  const actorUsername = actor?.username || 'admin';
  const actorRole = actor?.role || 'admin';

  const json = await apiRequest(`api/users.php?username=${encodeURIComponent(id)}&id=${encodeURIComponent(id)}&actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: id, id, actorUsername, actorRole })
  });
  if (json && json.success === false) {
    const err = new Error(json.error || json.message || 'Unable to delete account.');
    if (json.code) err.code = json.code;
    throw err;
  }

  const existingUsersBeforeDelete = [...(Array.isArray(cachedUsersSnapshot) ? cachedUsersSnapshot : []), ...getUsers()];
  const matchedUsers = existingUsersBeforeDelete.filter((user) =>
    String(user?.id ?? '').toLowerCase().trim() === targetStr ||
    String(user?.username || '').toLowerCase().trim() === targetStr ||
    String(user?.fullName || user?.full_name || '').toLowerCase().trim() === targetStr ||
    String(user?.email || '').toLowerCase().trim() === targetStr
  );

  invalidateUsersCache();
  const users = getUsers().filter((user) =>
    String(user.id).toLowerCase().trim() !== targetStr &&
    String(user.username || '').toLowerCase().trim() !== targetStr &&
    String(user.fullName || '').toLowerCase().trim() !== targetStr &&
    !String(user.fullName || '').toLowerCase().includes('trainee')
  );
  persistUsers(users);

  const purgeItems = [
    { id, userId: id, username: String(id), name: String(id) },
    ...matchedUsers.map(u => ({
      id: u.id,
      userId: u.id,
      username: u.username || '',
      email: u.email || '',
      name: u.fullName || u.full_name || '',
      fullName: u.fullName || u.full_name || '',
      lrn: u.lrn || ''
    }))
  ];
  const targetMatchers = new Set([
    targetStr,
    ...matchedUsers.flatMap(u => [
      String(u.id ?? '').toLowerCase().trim(),
      String(u.username || '').toLowerCase().trim(),
      String(u.fullName || u.full_name || '').toLowerCase().trim(),
      String(u.email || '').toLowerCase().trim()
    ])
  ].filter(Boolean));

  try {
    purgeLocalStudentCaches(purgeItems);
  } catch (e) {}

  try {
    if (typeof localStorage !== 'undefined') {
      for (const acadKey of ['academic', 'capstone_local_academic']) {
        const rawAcad = localStorage.getItem(acadKey);
        if (!rawAcad) continue;
        try {
          const acadList = JSON.parse(rawAcad);
          if (Array.isArray(acadList)) {
            let acadChanged = false;
            const updatedAcad = acadList.map(r => {
              const tName = String(r?.teacherName || '').toLowerCase().trim();
              if (tName && (targetMatchers.has(tName) || [...targetMatchers].some(m => m.length >= 3 && tName.includes(m)))) {
                acadChanged = true;
                return { ...r, teacherName: '' };
              }
              return r;
            });
            if (acadChanged) {
              localStorage.setItem(acadKey, JSON.stringify(updatedAcad));
            }
          }
        } catch (e) {}
      }

      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('capstone_teacher_synced_students_')) {
          try {
            const stored = JSON.parse(localStorage.getItem(k) || '{}');
            let changed = false;
            for (const [name, data] of Object.entries(stored)) {
              const uName = String(data?.portalAccount?.username || '').toLowerCase();
              const normName = name.toLowerCase().trim();
              if (targetMatchers.has(normName) || (uName && targetMatchers.has(uName)) || targetStr.includes('trainee') || normName.includes('trainee')) {
                delete stored[name];
                changed = true;
              }
            }
            if (changed) {
              if (Object.keys(stored).length === 0) localStorage.removeItem(k);
              else localStorage.setItem(k, JSON.stringify(stored));
            }
          } catch (e) {
            localStorage.removeItem(k);
          }
        }
      }
    }
  } catch (e) {}

  return true;
}

export function formatRole(role) {
  const map = { admin: 'Admin', teacher: 'Teacher', student: 'Student', supervisor: 'Supervisor' };
  return map[role] || role;
}

export function formatStatus(status) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}
