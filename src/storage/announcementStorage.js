import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_ANNOUNCEMENTS = [];

const TEACHER_AUTHOR_ROLES = new Set([
  'teacher',
  'teacher_adviser',
  'teacher adviser',
  'teacher_monitor',
  'teacher monitor',
  'adviser',
  'monitor',
  'coordinator'
]);

export function findRawAnnouncementById(id) {
  if (id === null || id === undefined || id === '') return null;
  const all = getAnnouncementsFallback();
  return Array.isArray(all) ? (all.find((a) => a && String(a.id) === String(id)) || null) : null;
}

export function isTeacherAuthoredAnnouncement(ann) {
  if (!ann || typeof ann !== 'object') return false;
  const authorRole = String(ann.authorRole || ann.author_role || '').toLowerCase().trim();
  if (authorRole && TEACHER_AUTHOR_ROLES.has(authorRole)) {
    return true;
  }
  const audience = String(ann.audience || '').toLowerCase().trim();
  const targetType = String(ann.targetType || ann.target_type || '').toLowerCase().trim();
  if (!authorRole && (audience === 'all designated students' || targetType === 'designated')) {
    return true;
  }
  return false;
}

function getAnnouncementsFallback() {
  return seedIfEmpty('announcements', SEED_ANNOUNCEMENTS);
}

function persistAnnouncementsFallback(announcements) {
  save('announcements', announcements);
}

export async function getAllAnnouncements(currentUser = null) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const roleHint = currentUser?.role || window.__capstoneCurrentUser?.role || '';
      const query = roleHint ? `?role=${encodeURIComponent(roleHint)}` : '';
      const json = await apiRequest(`api/announcements.php${query}`);
      if (json && json.success && Array.isArray(json.data)) {
        persistAnnouncementsFallback(json.data);
        return json.data;
      }
    }
  } catch (e) {}
  return getAnnouncementsFallback();
}

export async function getAnnouncementById(id, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest(`api/announcements.php?id=${encodeURIComponent(id)}`);
      if (json && json.success && json.data) {
        return json.data;
      }
    }
  } catch (e) {}
  const all = await getAllAnnouncements();
  return all.find((a) => String(a.id) === String(id)) || null;
}

export async function createAnnouncement(data = {}, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const payload = {
          title: data.title || '',
          audience: data.audience || 'Everyone',
          priority: data.priority || 'General Notice',
          message: data.message || '',
          imageData: data.imageData || null,
          status: data.status || 'Published',
          targetType: data.targetType || 'all',
          targetValue: data.targetValue || null,
          strand: data.strand || null,
          section: data.section || null,
          recipientId: data.recipientId || null,
          actorUsername: currentUser?.username || 'admin',
          actorRole: currentUser?.role || 'admin',
          actorId: currentUser?.id || null,
          authorName: currentUser?.fullName || currentUser?.displayName || currentUser?.full_name || currentUser?.name || currentUser?.username || 'Coordinator'
        };
      const json = await apiRequest('api/announcements.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (json && json.success && json.data) {
        const created = json.data;
        const all = getAnnouncementsFallback();
        all.unshift(created);
        persistAnnouncementsFallback(all);
        return created;
      }
    }
  } catch (e) {
    console.error('Announcement API create failed, falling back:', e);
  }

  const announcements = getAnnouncementsFallback();
  const record = {
    id: nextId(announcements),
    title: data.title || '',
    audience: data.audience || 'Everyone',
    priority: data.priority || 'General Notice',
    message: data.message || '',
    imageData: data.imageData || null,
    status: data.status || 'Published',
    createdAt: new Date().toISOString(),
  };
  announcements.unshift(record);
  persistAnnouncementsFallback(announcements);
  return record;
}

export async function updateAnnouncement(id, data = {}, currentUser) {
  const now = new Date().toISOString();
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/announcements.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          title: data.title,
          audience: data.audience,
          priority: data.priority,
          message: data.message,
          ...(data.imageData !== undefined ? { imageData: data.imageData } : {}),
          status: data.status,
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        const all = getAnnouncementsFallback();
        const target = all.find((a) => String(a.id) === String(id));
        if (target) Object.assign(target, json.data);
        persistAnnouncementsFallback(all);
        if (typeof window !== 'undefined' && typeof window.syncNotificationBell === 'function') {
          window.syncNotificationBell();
        }
        return json.data;
      }
    }
  } catch (e) {}

  const announcements = getAnnouncementsFallback();
  const target = findById(announcements, id);
  if (!target) throw new Error('Announcement not found.');
  Object.assign(target, data, { updatedAt: now });
  persistAnnouncementsFallback(announcements);
  if (typeof window !== 'undefined' && typeof window.syncNotificationBell === 'function') {
    window.syncNotificationBell();
  }
  return target;
}

export async function deleteAnnouncement(id, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const actorUsername = currentUser?.username || 'admin';
      const actorRole = currentUser?.role || 'admin';
      const json = await apiRequest(`api/announcements.php?id=${encodeURIComponent(id)}&actorUsername=${encodeURIComponent(actorUsername)}&actorRole=${encodeURIComponent(actorRole)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          actorUsername,
          actorRole,
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success) {
        const announcements = getAnnouncementsFallback().filter((a) => String(a.id) !== String(id));
        persistAnnouncementsFallback(announcements);
        return true;
      }
      if (json && json.error) throw new Error(json.error);
    }
  } catch (e) {
    if (e.message) throw e;
  }

  const announcements = getAnnouncementsFallback().filter((a) => String(a.id) !== String(id));
  persistAnnouncementsFallback(announcements);
  return true;
}

export async function getInboxAnnouncements(currentUser) {
  const uRole = String(currentUser?.role || '').toLowerCase().trim();
  if (uRole === 'admin') {
    return [];
  }
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const uName = currentUser?.username || '';
      const json = await apiRequest(`api/announcements.php?my_inbox=1&username=${encodeURIComponent(uName)}&role=${encodeURIComponent(uRole)}`);
      if (json && json.success && Array.isArray(json.data)) {
        return json.data;
      }
    }
  } catch (e) {}
  return getAnnouncementsForRole(currentUser?.role || 'student');
}

export async function getSentAnnouncements(currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const uName = currentUser?.username || '';
      const json = await apiRequest(`api/announcements.php?sent_by_me=1&author=${encodeURIComponent(uName)}`);
      if (json && json.success && Array.isArray(json.data)) {
        return json.data;
      }
    }
  } catch (e) {}
  return [];
}

export async function markAnnouncementAsRead(id, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const uName = currentUser?.username || '';
      const json = await apiRequest('api/announcements.php', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mark_read',
          id: id,
          username: uName
        })
      });
      if (json && json.success) {
        if (typeof window !== 'undefined' && typeof window.syncNotificationBell === 'function') {
          window.syncNotificationBell();
        }
        return true;
      }
    }
  } catch (e) {}
  return true;
}

export function formatAnnouncementPriority(priority) {
  const map = { 'General Notice': 'General Notice', 'Important Reminder': 'Important Reminder', 'Urgent Alert': 'Urgent Alert' };
  return map[priority] || priority;
}

/**
 * Resolve visual color tokens and CSS modifier class for an announcement priority level.
 */
export function getAnnouncementPriorityMeta(priority) {
  const label = String(priority || 'General Notice').trim() || 'General Notice';
  const normalized = label.toLowerCase();
  if (
    normalized.includes('urgent') ||
    normalized.includes('emergency') ||
    normalized.includes('critical') ||
    normalized === 'danger'
  ) {
    return {
      key: 'urgent',
      label,
      badgeTone: 'danger',
      className: 'announcement-priority-urgent',
      accent: '#dc2626',
      dotColor: '#dc2626',
      bg: '#fef2f2',
      text: '#b91c1c',
      border: '#fecaca'
    };
  }
  if (
    normalized.includes('important') ||
    normalized.includes('reminder') ||
    normalized.includes('warning') ||
    normalized === 'high'
  ) {
    return {
      key: 'important',
      label,
      badgeTone: 'warning',
      className: 'announcement-priority-important',
      accent: '#f97316',
      dotColor: '#ea580c',
      bg: '#fff7ed',
      text: '#c2410c',
      border: '#fed7aa'
    };
  }
  return {
    key: 'general',
    label,
    badgeTone: 'info',
    className: 'announcement-priority-general',
    accent: '#2563eb',
    dotColor: '#2563eb',
    bg: '#eff6ff',
    text: '#1d4ed8',
    border: '#bfdbfe'
  };
}

export function getAnnouncementsForRole(role, items = null, currentStudentUser = null) {
  const normalizedRole = String(role || '').toLowerCase().trim();
  let all = Array.isArray(items) ? items : getAnnouncementsFallback();

  if (!items && normalizedRole === 'student' && typeof window !== 'undefined' && Array.isArray(window.__studentInboxAnnouncements) && window.__studentInboxAnnouncements.length > 0) {
    const byId = new Map();
    all.forEach((a) => {
      if (a && a.id != null) byId.set(String(a.id), a);
    });
    window.__studentInboxAnnouncements.forEach((a) => {
      if (a && a.id != null) {
        byId.set(String(a.id), { ...(byId.get(String(a.id)) || {}), ...a, _inboxVerified: true });
      }
    });
    all = Array.from(byId.values()).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }

  if (normalizedRole === 'admin') {
    return all.filter((a) => !isTeacherAuthoredAnnouncement(a));
  }

  const sUser = currentStudentUser || (typeof window !== 'undefined' ? window.currentUser : null);
  const sUsername = String(sUser?.username || '').trim().toLowerCase();
  const sSection = String(sUser?.sectionAssignment || sUser?.section || sUser?.config?.sections?.Profile?.section || '').trim().toLowerCase();
  const sStrand = String(sUser?.strand || sUser?.track || sUser?.config?.sections?.Profile?.track || sUser?.config?.sections?.Profile?.strand || '').trim().toLowerCase();
  const sTeacher = String(sUser?.config?.sections?.Profile?.coordinator || sUser?.config?.sections?.Profile?.teacherAdviser || sUser?.teacherUsername || '').trim().toLowerCase();

  return all.filter((a) => {
    const isPublished = String(a.status || 'Published').toLowerCase() === 'published';
    if (!isPublished) return false;
    if (normalizedRole === 'student' && a._inboxVerified) return true;

    const authorRole = String(a.authorRole || a.author_role || '').toLowerCase();
    const isTeacher = ['teacher', 'teacher_adviser', 'teacher_monitor', 'adviser', 'monitor'].includes(authorRole);

    if (isTeacher && normalizedRole === 'student') {
      // Teacher announcements are strictly scoped to the teacher's class section and managed students
      if (Array.isArray(a.recipients) && a.recipients.length > 0) {
        return a.recipients.some(r => {
          const rUname = typeof r === 'string' ? r : (r?.username || '');
          return String(rUname).trim().toLowerCase() === sUsername;
        });
      }
      const targetType = String(a.targetType || a.target_type || '').toLowerCase();
      const targetValue = String(a.targetValue || a.target_value || '').toLowerCase();
      if (targetType === 'section' && targetValue && sSection) {
        return targetValue === sSection;
      }
      if (targetType === 'strand' && targetValue && sStrand) {
        return targetValue === sStrand || sStrand.includes(targetValue);
      }
      const authorName = String(a.authorName || a.createdBy || '').toLowerCase();
      if (sTeacher && authorName && (authorName.includes(sTeacher) || sTeacher.includes(authorName))) {
        return true;
      }
      // If none match, student cannot see teacher announcements from other sections or teachers
      return false;
    }

    const audience = String(a.audience || 'Everyone').toLowerCase().trim();
    if (audience === 'everyone' || audience === 'all' || audience.includes('all portal') || audience.includes('all users')) {
      return true;
    }

    if (normalizedRole === 'student' && (audience.includes('student') || audience === 'students')) {
      return true;
    }

    if (normalizedRole === 'teacher' && (audience.includes('teacher') || audience === 'teachers')) {
      return true;
    }

    if (normalizedRole === 'supervisor' && (audience.includes('supervisor') || audience === 'supervisors')) {
      return true;
    }

    return false;
  });
}

export function getAnnouncementNotificationsForRole(role, items = null) {
  const normalizedRole = String(role || '').toLowerCase().trim();
  const roleItems = getAnnouncementsForRole(role, items);
  const inboxItems = !items && normalizedRole !== 'admin' && typeof window !== 'undefined' && Array.isArray(window.__studentInboxAnnouncements)
    ? window.__studentInboxAnnouncements
    : [];

  // Merge role fallback items and live DB inbox items by ID (live inbox wins so imageData & isRead stay fresh)
  const mergedMap = new Map();
  roleItems.forEach((a) => {
    if (a && a.id != null) mergedMap.set(String(a.id), a);
  });
  inboxItems.forEach((a) => {
    if (a && a.id != null) {
      const existing = mergedMap.get(String(a.id)) || {};
      mergedMap.set(String(a.id), { ...existing, ...a });
    }
  });
  const announcements = Array.from(mergedMap.values()).filter((a) => normalizedRole !== 'admin' || !isTeacherAuthoredAnnouncement(a));

  return announcements.map((a) => {
    const priority = String(a.priority || 'General Notice').toLowerCase();
    const tone = priority.includes('urgent') ? 'danger' : priority.includes('important') ? 'warning' : 'info';
    const activeDate = a.updatedAt || a.createdAt;
    const dateStr = activeDate ? (new Date(activeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : 'Recent';
    const timestamp = activeDate ? new Date(activeDate).getTime() : Date.now();
    const versionKey = a.updatedAt ? new Date(a.updatedAt).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : '0');
    const isDbRead = a.isRead === true || a.is_read === 1 || a.is_read === true;
    return {
      id: `notif-ann-${a.id}-v${versionKey}`,
      announcementId: a.id,
      category: 'announcements',
      icon: 'bullhorn',
      title: a.title || 'System Announcement',
      description: a.message || '',
      detail: a.message || '',
      imageData: a.imageData || a.image_data || null,
      priority: a.priority || 'General Notice',
      authorName: a.authorName || a.createdBy || 'Coordinator',
      createdAt: a.createdAt || a.updatedAt || null,
      time: dateStr,
      timestamp: timestamp,
      ...(isDbRead ? { unread: false } : {}),
      tone: tone,
      type: tone,
      audience: a.audience || 'Everyone'
    };
  });
}

/**
 * Validate and optionally resize a teacher-selected image file into a clean data URL
 * suitable for storing inside announcements.image_data (MEDIUMTEXT).
 */
export async function prepareAnnouncementImageFile(file) {
  if (!file) return null;
  const mime = String(file.type || '').toLowerCase();
  if (!/^image\/(png|jpe?g|gif|webp)$/.test(mime)) {
    throw new Error('Please select a PNG, JPG, GIF, or WebP image.');
  }

  const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(blob);
  });

  const rawDataUrl = await readAsDataUrl(file);
  if (mime === 'image/gif') {
    if (rawDataUrl.length > 3.5 * 1024 * 1024) {
      throw new Error('GIF image is too large (max ~2.5 MB).');
    }
    return rawDataUrl;
  }

  // Resize oversized photos cleanly via canvas so database payload stays fast and compact
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Selected file could not be loaded as an image.'));
    el.src = rawDataUrl;
  });

  const MAX_DIM = 1400;
  let { width, height } = img;
  if (width <= MAX_DIM && height <= MAX_DIM && rawDataUrl.length <= 1.2 * 1024 * 1024) {
    return rawDataUrl;
  }

  const scale = Math.min(1, MAX_DIM / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const outMime = mime === 'image/png' ? 'image/png' : 'image/jpeg';
  let result = canvas.toDataURL(outMime, 0.85);
  if (result.length > 3.5 * 1024 * 1024) {
    result = canvas.toDataURL('image/jpeg', 0.72);
  }
  if (result.length > 4.5 * 1024 * 1024) {
    throw new Error('Image is still too large after compression. Please pick a smaller image.');
  }
  return result;
}
