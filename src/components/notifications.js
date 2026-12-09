import { sanitizeHTML, showToast, openModal, closeModal, openAppConfirm } from '../utils/security.js?v=20261209_v32';
import { faIcon, notificationIcon } from '../utils/icons.js?v=20260922_v1';
import {
  getInboxAnnouncements,
  getAnnouncementNotificationsForRole,
  getAnnouncementsForRole,
  getAnnouncementById,
  deleteAnnouncement,
  markAnnouncementAsRead,
  getAnnouncementPriorityMeta,
  isTeacherAuthoredAnnouncement,
  findRawAnnouncementById,
  resolveAnnouncementEffectiveRole
} from '../storage/announcementStorage.js?v=20261210_v56';
import { getFlaggedAttendanceForStudentCached, getFlaggedAttendanceCache } from '../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { navigateToSection } from './navigation.js?v=20261210_v52';

const $ = (id) => document.getElementById(id);
const DEFAULT_NOTIFICATIONS = [];
let notificationItems = [];
let isNotificationPanelOpen = false;
let notificationDropdownInitialized = false;

function getUser() {
  return window.currentUser || null;
}

function formatDate(val) {
  if (!val) return 'N/A';
  const d = new Date(val);
  return isNaN(d.getTime()) ? String(val) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

let currentUser = null;
export function setNotificationUser(u) {
  currentUser = u;
  if (typeof window !== 'undefined') {
    window.__studentInboxAnnouncements = [];
    window.__liveNotifications = [];
  }
}

export function getUserReadNotificationKey(username = null) {
  const user = username || currentUser?.username || 'guest';
  return `capstone_read_notifs_${user}`;
}

export function getUserReadNotificationIds(username = null) {
  try {
    const raw = localStorage.getItem(getUserReadNotificationKey(username));
    if (raw) return new Set(JSON.parse(raw));
  } catch (e) {}
  return new Set();
}

export function setUserNotificationReadState(ids, isRead = true, username = null) {
  const user = username || currentUser?.username || 'guest';
  const currentSet = getUserReadNotificationIds(user);
  const targetIds = Array.isArray(ids) ? ids : [ids];
  
  targetIds.forEach(id => {
    if (id) {
      const sId = String(id);
      if (isRead) {
        currentSet.add(sId);
        if (sId.startsWith('db-notif-')) {
          currentSet.add(sId.replace('db-notif-', ''));
        } else if (!isNaN(Number(sId))) {
          currentSet.add(`db-notif-${sId}`);
        }
      } else {
        currentSet.delete(sId);
        if (sId.startsWith('db-notif-')) {
          currentSet.delete(sId.replace('db-notif-', ''));
        } else if (!isNaN(Number(sId))) {
          currentSet.delete(`db-notif-${sId}`);
        }
      }
    }
  });
  localStorage.setItem(getUserReadNotificationKey(user), JSON.stringify(Array.from(currentSet)));

  
  if (Array.isArray(window.__liveNotifications)) {
    window.__liveNotifications.forEach(n => {
      const match = targetIds.some(tid => 
        String(tid) === String(n.id) || 
        String(tid) === `db-notif-${n.id}` || 
        Number(tid) === Number(n.id)
      );
      if (match) {
        n.isRead = isRead;
        n.is_read = isRead ? 1 : 0;
      }
    });
  }

  
  try {
    targetIds.forEach(id => {
      let dbId = null;
      if (String(id).startsWith('db-notif-')) {
        dbId = String(id).replace('db-notif-', '');
      } else if (!isNaN(Number(id))) {
        dbId = id;
      }
      if (dbId) {
        fetch('api/notifications.php', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: dbId,
            isRead: isRead ? 1 : 0,
            username: user,
            role: currentUser?.role || '',
            actorUsername: user,
            actorRole: currentUser?.role || ''
          })
        }).catch(() => {});
      }
    });
  } catch (e) {}

  if (typeof window !== 'undefined' && window.syncNotificationBell) {
    window.syncNotificationBell();
  }
}

if (typeof window !== 'undefined') {
  window.getUserReadNotificationIds = getUserReadNotificationIds;
  window.setUserNotificationReadState = setUserNotificationReadState;
}

function formatNotificationTime(val) {
  if (!val) return 'Recent';
  const norm = String(val).replace(' ', 'T');
  const d = new Date(norm);
  if (isNaN(d.getTime())) return String(val);
  const now = Date.now();
  const diffSec = Math.floor((now - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatDate(d);
}

export async function fetchLiveNotifications() {
  if (!currentUser || !currentUser.username) return;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const userParam = encodeURIComponent(currentUser.username);
    const roleParam = encodeURIComponent(currentUser.role || 'student');
    const q = `?username=${userParam}&role=${roleParam}&actorUsername=${userParam}&actorRole=${roleParam}&limit=30&_t=${Date.now()}`;
    const res = await fetch(`api/notifications.php${q}`, {
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      if (res.status === 403) {
        try {
          const errJson = await res.json();
          if (
            errJson &&
            (errJson.code === 'ACCOUNT_DEACTIVATED' || errJson.forceLogout === true) &&
            typeof window.__capstoneForceLogoutOnDeactivation === 'function'
          ) {
            window.__capstoneForceLogoutOnDeactivation(errJson.error || errJson.message);
          }
        } catch (e) {}
      }
      return;
    }
    const json = await res.json();
    if (json && json.success) {
      window.__liveNotifications = Array.isArray(json.data) ? json.data : [];
      window.__notificationUnreadCount = typeof json.unreadCount === 'number' ? json.unreadCount : 0;
      if (typeof window.syncNotificationBell === 'function') {
        window.syncNotificationBell();
      }
    }

    
    const activeRole = String(currentUser.role || '').toLowerCase().trim();
    if (activeRole === 'admin') {
      window.__studentInboxAnnouncements = [];
    } else {
      try {
        const inboxRes = await getInboxAnnouncements(currentUser);
        if (Array.isArray(inboxRes)) {
          const prevSig = Array.isArray(window.__studentInboxAnnouncements)
            ? window.__studentInboxAnnouncements.map(a => `${a?.id}:${a?.updatedAt || a?.createdAt || ''}:${a?.title || ''}`).join('|')
            : '';
          const nextSig = inboxRes.map(a => `${a?.id}:${a?.updatedAt || a?.createdAt || ''}:${a?.title || ''}`).join('|');
          window.__studentInboxAnnouncements = inboxRes;
          if (typeof window.syncNotificationBell === 'function') {
            window.syncNotificationBell();
          }
          const isEditingForm = typeof window.isProfileFormActive === 'function' && window.isProfileFormActive();
          const sec = String(window.currentSection || '');
          const isAnnSection = sec === 'Dashboard' || sec === 'Dashboard Overview' || sec === 'Announcements' || !sec;
          const emptyDashBox = typeof document !== 'undefined' && document.getElementById('teacherDashboardAnnouncementsEmpty');
          if (
            !isEditingForm &&
            typeof window.renderWorkspace === 'function' &&
            isAnnSection &&
            (nextSig !== prevSig || (emptyDashBox && inboxRes.length > 0))
          ) {
            window.renderWorkspace();
          }
        }
      } catch (ie) {}
    }
  } catch (e) {
    
  } finally {
    clearTimeout(timeoutId);
  }
}
window.fetchLiveNotifications = fetchLiveNotifications;

const SUPERVISOR_EXCLUDED_DOC_NOTIF_TYPES = new Set([
  'document_submitted',
  'student_info_sheet_submitted',
  'portfolio_activity_submitted',
  'reflection_submitted',
  'requirement_submitted',
  'file_submitted',
  'file_uploaded'
]);

function shouldExcludeNotificationForRole(role, rawItem = {}) {
  const normRole = String(role || '').toLowerCase().trim();
  const rawType = String(rawItem.rawType || rawItem.type || '').toLowerCase().trim();
  const title = String(rawItem.title || '').toLowerCase().trim();
  const relatedId = rawItem.announcementId ?? rawItem.relatedId ?? rawItem.related_id ?? null;

  if (normRole === 'admin') {
    if (rawType.includes('announcement') || String(rawItem.category || '').toLowerCase() === 'announcements') {
      if (isTeacherAuthoredAnnouncement(rawItem)) {
        return true;
      }
      if (relatedId != null) {
        const rawAnn = findRawAnnouncementById(relatedId);
        if (rawAnn && isTeacherAuthoredAnnouncement(rawAnn)) {
          return true;
        }
      }
    }
  }

  if (normRole === 'supervisor') {
    if (SUPERVISOR_EXCLUDED_DOC_NOTIF_TYPES.has(rawType)) {
      return true;
    }
    if (
      title.includes('information sheet')
      || title.includes('document submitted')
      || (title.includes('submitted') && title.includes('document'))
      || title.includes('reflection submitted')
      || title.includes('portfolio activity')
    ) {
      return true;
    }
  }

  return false;
}

function getStoredNotifications() {
  if (!currentUser) return DEFAULT_NOTIFICATIONS.map((item) => ({ ...item }));

  const readIds = getUserReadNotificationIds(currentUser.username);
  
  
  const liveNotifs = (Array.isArray(window.__liveNotifications) ? window.__liveNotifications : [])
    .filter((n) => !shouldExcludeNotificationForRole(currentUser.role, n));
  const mappedLive = liveNotifs.map(n => {
    const type = String(n.type || '').toLowerCase();
    const title = String(n.title || '').toLowerCase();
    let tone = 'info';
    let icon = 'bell';
    let category = 'general';

    if (type.includes('supervisor_id') || title.includes('supervisor id')) {
      tone = title.includes('returned') ? 'danger' : (title.includes('verified') ? 'success' : 'info');
      icon = 'id-card';
      category = 'supervisor_verification';
    } else if (type.includes('announcement') || title.includes('announcement')) {
      tone = title.includes('urgent') ? 'danger' : (title.includes('important') || title.includes('reminder')) ? 'warning' : 'info';
      icon = 'bullhorn';
      category = 'announcements';
    } else if (type.includes('moa') || title.includes('moa')) {
      tone = (title.includes('received') || type.includes('received')) ? 'success' : 'info';
      icon = 'file-contract';
      category = 'moa';
    } else if (title.includes('approved') || type.includes('approved')) {
      tone = 'success';
      icon = 'circle-check';
      category = 'documents';
    } else if (title.includes('revision') || title.includes('returned') || title.includes('rejected') || type.includes('returned') || type.includes('rejected')) {
      tone = 'danger';
      icon = 'triangle-exclamation';
      category = 'documents';
    } else if (type.includes('report') || type.includes('journal') || title.includes('journal') || title.includes('accomplishment')) {
      tone = title.includes('approved') ? 'success' : (title.includes('returned') || title.includes('revision') ? 'danger' : 'info');
      icon = 'file-lines';
      category = 'reports';
    } else if (title.includes('submitted') || type.includes('submitted') || type.includes('document')) {
      tone = 'info';
      icon = 'file-lines';
      category = 'documents';
    } else if (type.includes('attendance') || title.includes('attendance') || title.includes('shift') || title.includes('dtr')) {
      tone = 'warning';
      icon = 'clock';
      category = 'attendance';
    } else if (type.includes('eval') || title.includes('eval') || title.includes('grade')) {
      tone = 'primary';
      icon = 'star';
      category = 'evaluations';
    }

    const rawDate = n.createdAt || n.created_at || '';
    let ts = Date.now();
    if (rawDate) {
      const d = new Date(String(rawDate).replace(' ', 'T'));
      if (!isNaN(d.getTime())) ts = d.getTime();
    }

    const isReadLocally = readIds.has(`db-notif-${n.id}`) || readIds.has(String(n.id)) || readIds.has(Number(n.id));
    const isUnread = !n.isRead && !n.is_read && !isReadLocally;

    return {
      id: `db-notif-${n.id}`,
      dbId: n.id,
      announcementId: (category === 'announcements' && (n.relatedId || n.related_id)) ? (n.relatedId || n.related_id) : null,
      category,
      icon,
      title: n.title || 'Notification',
      description: n.message || '',
      detail: n.message || '',
      time: formatNotificationTime(rawDate),
      timestamp: ts,
      tone,
      type: tone,
      unread: isUnread
    };
  });

  const effRole = resolveAnnouncementEffectiveRole(currentUser);
  const annNotifs = Array.isArray(getAnnouncementNotificationsForRole(effRole, null, currentUser)) ? getAnnouncementNotificationsForRole(effRole, null, currentUser) : [];
  let baseNotifs = [];

  if (currentUser.role === 'student') {
    const studentFlagged = Array.isArray(getFlaggedAttendanceForStudentCached(currentUser.displayName || currentUser.username))
      ? getFlaggedAttendanceForStudentCached(currentUser.displayName || currentUser.username)
      : [];
    const flaggedStudentItems = studentFlagged.map(f => ({
      id: `notif-flag-s-${f.id}`,
      category: 'attendance',
      icon: 'triangle-exclamation',
      title: `Attendance Shift Flagged: ${f.date}`,
      description: `Your immersion shift on ${f.date} was flagged by your Teacher Coordinator. Reason: ${f.reason}`,
      detail: `Shift on ${f.date} was flagged: ${f.reason}`,
      time: 'Recent',
      timestamp: f.timestamp || Date.now(),
      tone: 'danger',
      type: 'danger'
    }));

    baseNotifs = [...flaggedStudentItems];
  } else if (currentUser.role === 'supervisor') {
    const allFlagged = Array.isArray(getFlaggedAttendanceCache()) ? getFlaggedAttendanceCache() : [];
    const flaggedSupervisorItems = allFlagged.map(f => ({
      id: `notif-flag-sup-${f.id}`,
      category: 'attendance',
      icon: 'triangle-exclamation',
      title: `Trainee Shift Flagged: ${f.studentName || 'Student'}`,
      description: `Shift attendance on ${f.date} was flagged by Teacher Coordinator. Reason: ${f.reason}`,
      detail: `Flagged trainee ${f.studentName} on ${f.date}: ${f.reason}`,
      time: 'Recent',
      timestamp: f.timestamp || Date.now(),
      tone: 'danger',
      type: 'danger'
    }));

    baseNotifs = [...flaggedSupervisorItems];
  } else if (['teacher', 'adviser', 'monitor'].includes(currentUser.role)) {
    if (typeof window.getTeacherLiveNotifications === 'function') {
      try {
        const teacherExtra = window.getTeacherLiveNotifications() || [];
        baseNotifs = [...teacherExtra];
      } catch (e) {}
    }
  } else {
    const allFlagged = Array.isArray(getFlaggedAttendanceCache()) ? getFlaggedAttendanceCache() : [];
    const flaggedAdminItems = allFlagged.map(f => ({
      id: `notif-flag-adm-${f.id}`,
      category: 'attendance',
      icon: 'triangle-exclamation',
      title: `Attendance Flagged: ${f.studentName || 'Student'}`,
      description: `Teacher flagged shift record on ${f.date}. Reason: ${f.reason}`,
      detail: `Flagged ${f.studentName} on ${f.date}: ${f.reason}`,
      time: 'Recent',
      timestamp: f.timestamp || Date.now(),
      tone: 'danger',
      type: 'danger'
    }));

    baseNotifs = [...flaggedAdminItems];
  }

  
  const combined = [...mappedLive, ...annNotifs, ...baseNotifs];
  const seenIds = new Set();
  const annByAnnouncementId = new Map();
  const deduped = [];
  for (const item of combined) {
    const annIdKey = item.announcementId != null ? String(item.announcementId) : null;
    if (annIdKey && annByAnnouncementId.has(annIdKey)) {
      const existing = annByAnnouncementId.get(annIdKey);
      // Merge richer announcement fields (full message, imageData, priority, authorName) into the primary entry
      if (item.imageData && !existing.imageData) existing.imageData = item.imageData;
      if (item.priority && !existing.priority) existing.priority = item.priority;
      if (item.authorName && !existing.authorName) existing.authorName = item.authorName;
      if (item.createdAt && !existing.createdAt) existing.createdAt = item.createdAt;
      if (item.audience && !existing.audience) existing.audience = item.audience;
      if (item.description && (!existing.description || item.description.length > existing.description.length)) {
        existing.description = item.description;
        existing.detail = item.detail || item.description;
      }
      if (item.id && !existing.altNotifIds) existing.altNotifIds = [];
      if (item.id && item.id !== existing.id) existing.altNotifIds.push(item.id);
      if (existing.unread === false || item.unread === false) {
        existing.unread = false;
      }
      continue;
    }
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id);
      deduped.push(item);
      if (annIdKey) annByAnnouncementId.set(annIdKey, item);
    }
  }

  const mapped = deduped.map(item => ({
    ...item,
    unread: typeof item.unread === 'boolean' ? item.unread : !readIds.has(item.id),
    timestamp: item.timestamp || Date.now()
  }));

  
  mapped.sort((a, b) => {
    if (a.unread !== b.unread) {
      return a.unread ? -1 : 1; 
    }
    return (b.timestamp || 0) - (a.timestamp || 0); 
  });

  return mapped;
}

window.syncNotificationBell = function() {
  notificationItems = getStoredNotifications();
  renderNotificationsDropdown();
};

function findAnnouncementInCache(announcementId) {
  if (!announcementId && announcementId !== 0) return null;
  const target = String(announcementId);
  const effRole = resolveAnnouncementEffectiveRole(currentUser);
  const pools = [
    Array.isArray(window.__studentInboxAnnouncements) ? window.__studentInboxAnnouncements : [],
    Array.isArray(window.__teacherSentAnnouncements) ? window.__teacherSentAnnouncements : [],
    getAnnouncementsForRole(effRole, null, currentUser) || []
  ];
  for (const list of pools) {
    const hit = list.find((a) => a && String(a.id) === target);
    if (hit) return hit;
  }
  return null;
}

function renderAnnouncementPopoutBody(ann) {
  const meta = typeof getAnnouncementPriorityMeta === 'function'
    ? getAnnouncementPriorityMeta(ann.priority)
    : { accent: '#2563eb', className: 'announcement-priority-general', label: ann.priority || 'General Notice' };
  const authorText = ann.authorName || ann.createdBy || 'School Coordinator';
  const dateSource = ann.createdAt || ann.updatedAt;
  const dateText = dateSource ? new Date(String(dateSource).replace(' ', 'T')).toLocaleString() : 'Recent';
  const audienceText = ann.audience || 'Everyone';
  const safeImg = ann.imageData && String(ann.imageData).startsWith('data:image/') ? ann.imageData : '';
  const activeUser = getUser() || (typeof window !== 'undefined' ? (window.__teacherActiveUser || window.__adminActiveUser || window.__capstoneCurrentUser) : null) || {};
  const activeRole = resolveAnnouncementEffectiveRole(activeUser);
  const activeUsername = String(activeUser.username || '').trim().toLowerCase();
  const activeFullName = String(activeUser.fullName || activeUser.full_name || activeUser.displayName || '').trim().toLowerCase();
  const activeId = Number(activeUser.userId ?? activeUser.id ?? 0);
  const annIdNum = Number(ann.id);
  const annAuthorId = Number(ann.authorId ?? ann.author_id ?? 0);
  const annCreatedBy = String(ann.createdBy || ann.created_by || '').trim().toLowerCase();
  const annAuthorName = String(ann.authorName || ann.author_name || '').trim().toLowerCase();
  const isOwner = (activeId > 0 && annAuthorId > 0 && activeId === annAuthorId)
    || (activeUsername !== '' && (annCreatedBy === activeUsername || annAuthorName === activeUsername))
    || (activeFullName !== '' && (annCreatedBy === activeFullName || annAuthorName === activeFullName));
  const canDelete = Number.isFinite(annIdNum) && annIdNum > 0 && (activeRole === 'admin' || isOwner);
  const safeModalTitleJs = sanitizeHTML(String(ann.title || 'Announcement')).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  return `
    <div class="ann-popout-shell">
      <div class="ann-popout-header" style="border-left: 4px solid ${meta.accent};">
        <div class="ann-popout-header-main">
          <div class="ann-popout-badges">
            <span class="announcement-type ${meta.className}">
              <span class="announcement-priority-dot"></span>${sanitizeHTML(meta.label)}
            </span>
            <span class="ann-popout-audience-pill">
              <i class="fa-solid fa-users"></i> ${sanitizeHTML(audienceText)}
            </span>
          </div>
          <h4 class="ann-popout-title">${sanitizeHTML(ann.title || 'Announcement')}</h4>
          <div class="ann-popout-meta">
            <span class="ann-popout-meta-chip"><i class="fa-solid fa-user-tie"></i> From: <strong>${sanitizeHTML(authorText)}</strong></span>
            <span class="ann-popout-meta-chip"><i class="fa-regular fa-clock"></i> ${sanitizeHTML(dateText)}</span>
          </div>
        </div>
      </div>

      <div class="ann-popout-section">
        <p class="ann-popout-section-label"><i class="fa-solid fa-align-left"></i> Announcement Details</p>
        <div class="ann-popout-message" style="border-left-color: ${meta.accent};">${sanitizeHTML(ann.message || ann.description || ann.detail || 'No additional details provided.')}</div>
      </div>

      ${safeImg ? `
        <div class="ann-popout-section">
          <p class="ann-popout-section-label"><i class="fa-regular fa-image"></i> Attachment</p>
          <div class="ann-popout-image-wrap">
            <img src="${safeImg}" alt="Announcement attachment" class="ann-popout-image" />
            <div class="ann-popout-image-caption">
              <span><i class="fa-regular fa-image"></i> Attached Image</span>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="ann-popout-footer" style="display:flex; justify-content:flex-end; align-items:center; gap:8px;">
        ${canDelete ? `<button type="button" class="btn btn-danger" style="background:#dc2626; color:#ffffff; border-color:#dc2626; display:inline-flex; align-items:center; gap:6px;" onclick="window.deleteAnnouncementFromModal(${annIdNum}, '${safeModalTitleJs}')"><i class="fa-solid fa-trash-can"></i> Delete</button>` : ''}
        <button type="button" class="btn btn-primary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;
}

window.deleteAnnouncementFromModal = async function(id, title = 'this announcement') {
  if (!id) return;
  const confirmed = await openAppConfirm({
    title: 'Delete Announcement',
    message: `Are you sure you want to delete "${title}"? This will remove it from all recipients.`,
    confirmLabel: 'Delete',
    danger: true
  });
  if (!confirmed) return;

  const activeUser = getUser() || (typeof window !== 'undefined' ? (window.__teacherActiveUser || window.__adminActiveUser || window.__capstoneCurrentUser) : null) || {};
  try {
    await deleteAnnouncement(id, activeUser);
    closeModal();
    showToast('Announcement deleted successfully.', 'success');
    if (typeof window.refreshAdminWorkspace === 'function') {
      window.refreshAdminWorkspace();
    } else if (typeof window.renderWorkspace === 'function') {
      window.renderWorkspace();
    }
  } catch (err) {
    showToast(err?.message || 'Failed to delete announcement.', 'error');
  }
};

window.openAnnouncementPopoutModal = async function(announcementOrId, notifId = null, fallbackNotif = null) {
  closeNotificationDropdown();

  let annId = null;
  let initialObj = null;
  if (announcementOrId && typeof announcementOrId === 'object') {
    initialObj = announcementOrId;
    annId = announcementOrId.announcementId ?? announcementOrId.id ?? null;
  } else if (announcementOrId !== null && announcementOrId !== undefined && announcementOrId !== '') {
    annId = announcementOrId;
  }

  let resolved = annId != null ? findAnnouncementInCache(annId) : null;
  if (!resolved && initialObj) {
    resolved = {
      id: annId,
      title: initialObj.title || fallbackNotif?.title || 'Announcement',
      message: initialObj.message || initialObj.description || initialObj.detail || '',
      priority: initialObj.priority || 'General Notice',
      audience: initialObj.audience || 'Everyone',
      authorName: initialObj.authorName || initialObj.createdBy || '',
      createdAt: initialObj.createdAt || null,
      imageData: initialObj.imageData || null
    };
  } else if (!resolved && fallbackNotif) {
    resolved = {
      id: annId,
      title: fallbackNotif.title || 'Announcement',
      message: fallbackNotif.description || fallbackNotif.detail || '',
      priority: fallbackNotif.priority || 'General Notice',
      audience: fallbackNotif.audience || 'Everyone',
      authorName: fallbackNotif.authorName || '',
      createdAt: fallbackNotif.createdAt || null,
      imageData: fallbackNotif.imageData || null
    };
  }

  // Always fetch latest announcement detail when ID exists and imageData/message might not be loaded yet
  if (annId != null && !isNaN(Number(annId)) && (!resolved || !resolved.imageData || !resolved.message || String(resolved.message).endsWith('...'))) {
    try {
      const fresh = await getAnnouncementById(annId, currentUser);
      if (fresh && fresh.id != null) {
        resolved = { ...(resolved || {}), ...fresh };
      }
    } catch (e) {}
  }

  if (!resolved) {
    showToast('Announcement details are currently unavailable.', 'info');
    return;
  }

  // Mark notification(s) & recipient read state in sync
  const idsToMark = [];
  if (notifId) idsToMark.push(notifId);
  if (fallbackNotif?.altNotifIds?.length) idsToMark.push(...fallbackNotif.altNotifIds);
  if (annId != null) {
    const stored = getStoredNotifications();
    stored.forEach((n) => {
      if (String(n.announcementId || '') === String(annId)) {
        if (n.id) idsToMark.push(n.id);
        if (Array.isArray(n.altNotifIds)) idsToMark.push(...n.altNotifIds);
      }
    });
  }
  if (idsToMark.length) {
    setUserNotificationReadState(Array.from(new Set(idsToMark)), true, currentUser?.username);
  }
  if (annId != null && !isNaN(Number(annId))) {
    try {
      await markAnnouncementAsRead(annId, currentUser);
      if (Array.isArray(window.__studentInboxAnnouncements)) {
        const hit = window.__studentInboxAnnouncements.find(a => String(a.id) === String(annId));
        if (hit) {
          hit.isRead = true;
          hit.is_read = true;
        }
      }
    } catch (e) {}
  }

  if (typeof window.syncNotificationBell === 'function') {
    window.syncNotificationBell();
  }

  openModal('Announcement Details', renderAnnouncementPopoutBody(resolved));
};

window.handleNotificationItemClick = function(category, notifId = null) {
  closeNotificationDropdown();
  const stored = getStoredNotifications();
  const matched = notifId ? stored.find(n => String(n.id) === String(notifId)) : null;

  const idsToMark = [];
  if (notifId) idsToMark.push(notifId);
  if (matched?.altNotifIds?.length) idsToMark.push(...matched.altNotifIds);
  if (idsToMark.length) {
    setUserNotificationReadState(Array.from(new Set(idsToMark)), true, currentUser?.username);
  }

  const normCat = String(category || matched?.category || '').toLowerCase();
  if (normCat === 'announcements' || normCat === 'announcement' || matched?.announcementId != null) {
    window.openAnnouncementPopoutModal(matched?.announcementId ?? matched, notifId, matched);
    return;
  }

  const role = String(currentUser?.role || '').toLowerCase();
  if (role === 'teacher' || role === 'adviser') {
    if (category === 'moa') {
      navigateToSection('MOA');
    } else if (category === 'documents') {
      navigateToSection('Document Compliance & Review');
    } else if (category === 'attendance') {
      navigateToSection('DTR & Attendance Monitoring');
    } else if (category === 'reports') {
      navigateToSection('Daily Learning Journals');
    } else if (category === 'evaluations') {
      navigateToSection('DepEd Final Immersion Evaluation & Grading');
    } else {
      navigateToSection('Notifications');
    }
  } else if (role === 'monitor') {
    if (category === 'moa') {
      navigateToSection('MOA');
    } else if (category === 'documents' || category === 'reports') {
      navigateToSection('Daily Learning Journal');
    } else if (category === 'attendance') {
      navigateToSection('Monitoring');
    } else if (category === 'evaluations') {
      navigateToSection('Evaluation and Feedback');
    } else {
      navigateToSection('Dashboard');
    }
  } else if (role === 'supervisor') {
    if (category === 'supervisor_verification') {
      navigateToSection('Profile');
    } else if (category === 'moa') {
      navigateToSection('MOA');
    } else if (category === 'documents') {
      navigateToSection('Assigned Student');
    } else if (category === 'attendance') {
      navigateToSection('Attendance DTR Verification');
    } else if (category === 'reports') {
      navigateToSection('Daily Learning Journal');
    } else if (category === 'evaluations') {
      navigateToSection('Evaluation & Feedback');
    } else {
      navigateToSection('Dashboard Overview');
    }
  } else if (role === 'admin') {
    if (category === 'supervisor_verification') {
      navigateToSection('Supervisor ID Verification');
    } else if (category === 'moa') {
      navigateToSection('Partner Industries & MOA');
    } else if (category === 'evaluations') {
      navigateToSection('Performance Evaluation');
    } else {
      navigateToSection('Dashboard');
    }
  } else if (role === 'student') {
    if (category === 'documents') {
      navigateToSection('Requirements & Documents');
    } else if (category === 'attendance') {
      navigateToSection('Attendance');
    } else if (category === 'reports') {
      navigateToSection('Daily Learning Journal');
    } else if (category === 'evaluations' || category === 'grades') {
      navigateToSection('Evaluations');
    } else {
      navigateToSection('Notifications');
    }
  } else {
    navigateToSection('Notifications');
  }
};

function persistNotifications() {
  const key = `capstone_notifications_${currentUser?.username || 'guest'}`;
  localStorage.setItem(key, JSON.stringify(notificationItems));
}

function getUnreadNotificationCount() {
  return getStoredNotifications().filter((item) => item.unread).length;
}

function renderNotificationsDropdown() {
  const badge = document.getElementById('notificationBadge');
  const notificationList = document.getElementById('notificationList');
  if (!notificationList || !badge) return;

  notificationItems = getStoredNotifications();
  const unreadItems = notificationItems.filter((item) => item.unread);
  const unreadCount = unreadItems.length;

  badge.textContent = unreadCount > 99 ? '99+' : unreadCount;
  if (unreadCount > 0) {
    badge.classList.add('has-unread');
    badge.style.display = 'grid';
  } else {
    badge.classList.remove('has-unread');
    badge.style.display = 'none';
  }

  if (!unreadItems.length) {
    notificationList.innerHTML = `
      <div class="notification-empty-state">
        <div class="notification-empty-icon">${faIcon('circle-check', 'solid')}</div>
        <strong>No unread notifications</strong>
        <p>You're all caught up! Review past alerts in View All.</p>
      </div>
    `;
    return;
  }

  notificationList.innerHTML = unreadItems.slice(0, 5).map((item) => `
    <article class="notification-item unread" style="cursor:pointer;" onclick="window.handleNotificationItemClick('${item.category || ''}', '${item.id || ''}')">
      <div class="notification-item-icon ${item.tone || 'info'}">${notificationIcon(item.icon || item.tone || 'info')}</div>
      <div class="notification-item-body">
        <div class="notification-item-head">
          <strong>${sanitizeHTML(item.title || 'Notification')}</strong>
          <span class="notification-status-pill">Unread</span>
        </div>
        <p>${sanitizeHTML(item.description || item.detail || '')}</p>
        <span class="notification-time">${sanitizeHTML(item.time || '')}</span>
      </div>
    </article>
  `).join('');
}

function closeNotificationDropdown() {
  const notificationDropdown = document.getElementById('notificationDropdown');
  if (!notificationDropdown) return;
  isNotificationPanelOpen = false;
  notificationDropdown.classList.remove('is-open');
  setTimeout(() => {
    if (!isNotificationPanelOpen) notificationDropdown.classList.add('hidden');
  }, 180);
}

function openNotificationDropdown() {
  const notificationDropdown = document.getElementById('notificationDropdown');
  if (!notificationDropdown) return;
  isNotificationPanelOpen = true;
  notificationDropdown.classList.remove('hidden');
  requestAnimationFrame(() => {
    notificationDropdown.classList.add('is-open');
  });
}

function toggleNotificationDropdown() {
  const notificationDropdown = document.getElementById('notificationDropdown');
  if (!notificationDropdown) return;
  if (isNotificationPanelOpen) {
    closeNotificationDropdown();
  } else {
    notificationItems = getStoredNotifications();
    renderNotificationsDropdown();
    openNotificationDropdown();
  }
}

function markAllNotificationsRead() {
  const allItems = getStoredNotifications();
  const allIds = allItems.map(i => i.id).filter(Boolean);
  setUserNotificationReadState(allIds, true, currentUser?.username);

  if (Array.isArray(window.__liveNotifications)) {
    window.__liveNotifications.forEach(n => {
      n.isRead = true;
      n.is_read = 1;
    });
  }
  window.__notificationUnreadCount = 0;

  if (currentUser?.username) {
    fetch('api/notifications.php', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        markAll: 1,
        username: currentUser.username,
        role: currentUser.role,
        actorUsername: currentUser.username,
        actorRole: currentUser.role
      })
    }).catch(() => {});
  }

  notificationItems = getStoredNotifications();
  renderNotificationsDropdown();
  showToast('All notifications marked as read.', 'success');
}

window.openAllNotificationsModal = function(activeFilter = 'all') {
  closeNotificationDropdown();
  const allItems = getStoredNotifications();
  const unreadCount = allItems.filter(i => i.unread).length;
  const readCount = allItems.length - unreadCount;

  let displayItems = allItems;
  if (activeFilter === 'unread') {
    displayItems = allItems.filter(i => i.unread);
  } else if (activeFilter === 'read') {
    displayItems = allItems.filter(i => !i.unread);
  }

  const content = `
    <div class="notifications-modal-wrapper" style="display:flex; flex-direction:column; gap:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
        <div class="notif-filter-tabs" style="display:flex; gap:6px;">
          <button type="button" class="btn btn-small ${activeFilter === 'all' ? 'btn-primary' : 'btn-secondary'}" onclick="window.openAllNotificationsModal('all')" style="padding:5px 12px; font-size:13.5px;">All (${allItems.length})</button>
          <button type="button" class="btn btn-small ${activeFilter === 'unread' ? 'btn-primary' : 'btn-secondary'}" onclick="window.openAllNotificationsModal('unread')" style="padding:5px 12px; font-size:13.5px;">Unread (${unreadCount})</button>
          <button type="button" class="btn btn-small ${activeFilter === 'read' ? 'btn-primary' : 'btn-secondary'}" onclick="window.openAllNotificationsModal('read')" style="padding:5px 12px; font-size:13.5px;">Read (${readCount})</button>
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500; font-size:14px; color:#475569; margin:0; user-select:none;">
            <input type="checkbox" id="modalSelectAllNotifs" onchange="window.toggleModalSelectAllNotifs(this.checked)" style="width:15px; height:15px; cursor:pointer;" />
            <span>Select All (<span id="modalSelectedCount">0</span>)</span>
          </label>
          <button type="button" class="btn btn-secondary btn-small" id="modalMarkSelectedReadBtn" onclick="window.markSelectedNotifsReadFromModal('${activeFilter}')" disabled style="padding:4px 10px; font-size:13.5px; display:inline-flex; align-items:center; gap:5px;">
            <i class="fa-solid fa-envelope-open"></i> Mark Selected
          </button>
          <button type="button" class="btn btn-secondary btn-small" onclick="window.markAllNotifsReadFromModal('${activeFilter}')" style="padding:4px 10px; font-size:13.5px; display:inline-flex; align-items:center; gap:5px;">
            <i class="fa-solid fa-check-double"></i> Mark All
          </button>
        </div>
      </div>

      <div id="modalNotifsList" style="max-height:380px; overflow-y:auto; display:flex; flex-direction:column; gap:10px; padding-right:4px;">
        ${displayItems.length > 0 ? displayItems.map(item => {
          const toneColor = item.tone === 'warning' ? '#d97706' : item.tone === 'success' ? '#059669' : '#0284c7';
          const toneBg = item.tone === 'warning' ? '#fef3c7' : item.tone === 'success' ? '#d1fae5' : '#e0f2fe';
          const iconName = item.icon === 'circle-check' ? 'circle-check' : item.icon === 'clock' ? 'clock' : item.icon === 'star' ? 'star' : (item.tone === 'warning' ? 'clock' : item.tone === 'success' ? 'circle-check' : 'bell');

          return `
            <article class="modal-notif-row" data-id="${item.id}" style="display:flex; align-items:flex-start; gap:12px; padding:12px 14px; border:1px solid ${item.unread ? '#cbd5e1' : '#e2e8f0'}; border-left:3.5px solid ${item.unread ? toneColor : '#cbd5e1'}; background:${item.unread ? '#ffffff' : '#f8fafc'}; border-radius:8px; transition:all 0.15s ease;">
              <div style="padding-top:2px; flex-shrink:0;">
                <input type="checkbox" class="modal-notif-checkbox" data-id="${item.id}" onchange="window.updateModalNotifSelection()" style="width:16px; height:16px; cursor:pointer;" />
              </div>
              <div style="flex:1; min-width:0; display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
                  <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                    <div style="display:flex; align-items:center; justify-content:center; width:30px; height:30px; border-radius:8px; background:${toneBg}; color:${toneColor}; flex-shrink:0;">
                      <i class="fa-solid fa-${iconName}"></i>
                    </div>
                    <strong style="font-size:15px; color:#1e293b; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sanitizeHTML(item.title || 'Notification')}</strong>
                  </div>
                  <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                    <span style="font-size:13.5px; color:#94a3b8;"><i class="fa-regular fa-clock" style="margin-right:3px;"></i>${sanitizeHTML(item.time || 'Today')}</span>
                    ${item.unread ? `<span title="Unread" style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${toneColor}; flex-shrink:0;"></span>` : ''}
                  </div>
                </div>

                <p style="margin:0; font-size:14.5px; color:#475569; line-height:1.45; word-break:break-word;">${sanitizeHTML(item.description || item.detail || '')}</p>

                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding-top:2px;">
                  <div>
                    ${item.category ? `
                      <span style="font-size:13.5px; color:#64748b; display:inline-flex; align-items:center; gap:4px; text-transform:capitalize;">
                        <i class="fa-solid fa-tag" style="font-size:12px; color:#94a3b8;"></i> ${sanitizeHTML(item.category)}
                      </span>
                    ` : ''}
                  </div>
                  <div style="display:flex; align-items:center; gap:6px;">
                    ${item.category ? `
                      <button type="button" class="btn btn-secondary btn-small" style="font-size:13.5px; padding:3px 9px;" onclick="${(item.category === 'announcements' || item.category === 'announcement' || item.announcementId != null) ? `window.handleNotificationItemClick('${item.category}', '${item.id || ''}')` : `window.handleNotificationItemClick('${item.category}', '${item.id || ''}'); closeModal();`}">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> ${(item.category === 'announcements' || item.category === 'announcement' || item.announcementId != null) ? 'View Announcement' : 'Open Section'}
                      </button>
                    ` : ''}
                    ${item.unread ? `
                      <button type="button" class="btn btn-secondary btn-small" style="font-size:13.5px; padding:3px 9px;" onclick="window.markSingleNotificationRead('${item.id}', '${activeFilter}')">
                        <i class="fa-solid fa-check"></i> Mark as Read
                      </button>
                    ` : `
                      <span style="color:#059669; font-weight:600; font-size:13.5px; display:inline-flex; align-items:center; gap:4px; padding:2px 4px;">
                        <i class="fa-solid fa-circle-check"></i> Read
                      </span>
                    `}
                  </div>
                </div>
              </div>
            </article>
          `;
        }).join('') : `
          <div style="text-align:center; padding:36px 16px; color:#64748b;">
            <i class="fa-solid fa-bell-slash" style="font-size:32px; color:#cbd5e1; margin-bottom:8px;"></i>
            <p style="font-weight:600; margin:0 0 4px 0;">No notifications found</p>
            <p style="font-size:14.5px; margin:0;">${activeFilter === 'unread' ? 'You have read all your notifications!' : 'There are no notifications to display.'}</p>
          </div>
        `}
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px; padding-top:12px; border-top:1px solid #e2e8f0; margin-top:4px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
      </div>
    </div>
  `;

  openModal('All Notifications', content);
};

window.toggleModalSelectAllNotifs = function(isChecked) {
  const checkboxes = document.querySelectorAll('.modal-notif-checkbox');
  checkboxes.forEach(cb => { cb.checked = isChecked; });
  window.updateModalNotifSelection();
};

window.updateModalNotifSelection = function() {
  const checkboxes = Array.from(document.querySelectorAll('.modal-notif-checkbox'));
  const checked = checkboxes.filter(cb => cb.checked);
  const countEl = document.getElementById('modalSelectedCount');
  const btn = document.getElementById('modalMarkSelectedReadBtn');
  const selectAll = document.getElementById('modalSelectAllNotifs');

  if (countEl) countEl.textContent = checked.length;
  if (btn) btn.disabled = checked.length === 0;
  if (selectAll) {
    selectAll.checked = checkboxes.length > 0 && checked.length === checkboxes.length;
    selectAll.indeterminate = checked.length > 0 && checked.length < checkboxes.length;
  }
};

window.markSelectedNotifsReadFromModal = function(activeFilter = 'all') {
  const checkboxes = Array.from(document.querySelectorAll('.modal-notif-checkbox:checked'));
  const ids = checkboxes.map(cb => cb.dataset.id).filter(Boolean);

  if (!ids.length) {
    showToast('Please select at least one notification.', 'warning');
    return;
  }

  setUserNotificationReadState(ids, true, currentUser?.username);
  window.openAllNotificationsModal(activeFilter);
  showToast(`Marked ${ids.length} notification${ids.length > 1 ? 's' : ''} as read.`, 'success');
};

window.markAllNotifsReadFromModal = function(activeFilter = 'all') {
  const allItems = getStoredNotifications();
  const allIds = allItems.map(i => i.id).filter(Boolean);

  setUserNotificationReadState(allIds, true, currentUser?.username);
  window.__notificationUnreadCount = 0;
  if (currentUser?.username) {
    fetch('api/notifications.php', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        markAll: 1,
        username: currentUser.username,
        role: currentUser.role,
        actorUsername: currentUser.username,
        actorRole: currentUser.role
      })
    }).catch(() => {});
  }
  window.openAllNotificationsModal(activeFilter);
  showToast('All notifications marked as read.', 'success');
};

window.markSingleNotificationRead = function(notifId, activeFilter = 'all') {
  setUserNotificationReadState([notifId], true, currentUser?.username);
  window.openAllNotificationsModal(activeFilter);
  showToast('Notification marked as read.', 'success');
};

function navigateToNotificationsPage() {
  closeNotificationDropdown();
  navigateToSection('Notifications');
}

function initializeNotifications() {
  notificationItems = getStoredNotifications();
  renderNotificationsDropdown();

  if (notificationDropdownInitialized) return;

  const bellBtn = document.getElementById('notificationBellBtn');
  if (bellBtn) {
    bellBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleNotificationDropdown();
    });
  }

  const markAllBtn = document.getElementById('markAllReadBtn');
  if (markAllBtn) {
    markAllBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      markAllNotificationsRead();
    });
  }

  const viewAllBtn = document.getElementById('viewAllNotificationsBtn');
  if (viewAllBtn) {
    viewAllBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      window.openAllNotificationsModal();
    });
  }

  document.addEventListener('click', (event) => {
    const shell = document.querySelector('.notification-shell');
    if (!shell || shell.contains(event.target)) return;
    closeNotificationDropdown();
  });

  notificationDropdownInitialized = true;
}

export {
  initializeNotifications,
  renderNotificationsDropdown,
  closeNotificationDropdown,
  openNotificationDropdown,
  toggleNotificationDropdown,
  markAllNotificationsRead,
  getStoredNotifications,
  persistNotifications,
  getUnreadNotificationCount,
  navigateToNotificationsPage
};

