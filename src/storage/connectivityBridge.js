/**
 * connectivityBridge.js
 * =====================
 * TSHS Work Immersion — System-Wide Connectivity Engine
 *
 * This module is the single source of truth for cross-role data flow.
 * Every critical action (deployment, DTR approval, evaluation submission,
 * journal approval, clearance grant, user create/deactivate) dispatches
 * a typed event here so that ALL active portals stay perfectly in sync.
 *
 * ┌─────────────────────────────────────────────────────────┐
 * │  Student ←→ Teacher ←→ Supervisor ←→ Administrator     │
 * └─────────────────────────────────────────────────────────┘
 *
 * Event flow:
 *  1. An action module calls a `bridge.emit(EVENT_TYPE, payload)`.
 *  2. The bridge persists the event in localStorage (cross-tab sync).
 *  3. All registered listeners receive the event immediately.
 *  4. The bridge fires a `CustomEvent` on `window` for portal-level
 *     workspace re-renders and notification bell updates.
 */

import { apiRequest } from './apiClient.js';
import { logAction } from './auditStorage.js';

// ─────────────────────────────────────────────────────────────────────────────
// EVENT TYPE CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

export const BRIDGE_EVENTS = Object.freeze({
  // Deployment
  STUDENT_DEPLOYED:          'student:deployed',
  STUDENT_TRANSFERRED:       'student:transferred',

  // Attendance / DTR
  DTR_SUBMITTED:             'dtr:submitted',
  DTR_APPROVED:              'dtr:approved',
  DTR_RETURNED:              'dtr:returned',

  // Journals & Accomplishments
  JOURNAL_SUBMITTED:         'journal:submitted',
  JOURNAL_APPROVED:          'journal:approved',
  JOURNAL_RETURNED:          'journal:returned',
  ACCOMPLISHMENT_SUBMITTED:  'accomplishment:submitted',
  ACCOMPLISHMENT_APPROVED:   'accomplishment:approved',

  // Documents / Requirements
  DOCUMENT_UPLOADED:         'document:uploaded',
  DOCUMENT_APPROVED:         'document:approved',
  DOCUMENT_RETURNED:         'document:returned',

  // Evaluations
  SUPERVISOR_EVAL_SEALED:    'eval:supervisor_sealed',
  TEACHER_EVAL_SUBMITTED:    'eval:teacher_submitted',
  FINAL_GRADE_COMPUTED:      'eval:final_grade_computed',

  // Portfolio & Clearance
  PORTFOLIO_UPDATED:         'portfolio:updated',
  CLEARANCE_GRANTED:         'clearance:granted',

  // Announcements
  ANNOUNCEMENT_CREATED:      'announcement:created',
  ANNOUNCEMENT_UPDATED:      'announcement:updated',

  // User Accounts
  USER_CREATED:              'user:created',
  USER_DEACTIVATED:          'user:deactivated',
  USER_ACTIVATED:            'user:activated',
  USER_DEPLOYED:             'user:deployed',

  // Activity Bank (Teacher Activities)
  ACTIVITY_CREATED:          'activity:created',
  ACTIVITY_ASSIGNED:         'activity:assigned',
  ACTIVITY_SUBMITTED:        'activity:submitted',
  ACTIVITY_APPROVED:         'activity:approved',
  ACTIVITY_RETURNED:         'activity:returned',
});

// ─────────────────────────────────────────────────────────────────────────────
// INTERNAL STATE
// ─────────────────────────────────────────────────────────────────────────────

const _listeners = new Map();  // eventType → Set<Function>
const STORAGE_KEY = 'capstone_bridge_last_event';

// ─────────────────────────────────────────────────────────────────────────────
// CORE BRIDGE API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Register a listener for a bridge event type.
 * @param {string} eventType
 * @param {Function} handler  (payload) => void
 * @returns {Function}  Call to unsubscribe.
 */
export function onBridgeEvent(eventType, handler) {
  if (!_listeners.has(eventType)) _listeners.set(eventType, new Set());
  _listeners.get(eventType).add(handler);
  return () => _listeners.get(eventType)?.delete(handler);
}

/**
 * Emit a bridge event.  Fires all local listeners, broadcasts cross-tab
 * via localStorage, dispatches a window CustomEvent, and writes an audit
 * log asynchronously.
 *
 * @param {string} eventType   One of BRIDGE_EVENTS.*
 * @param {Object} payload     Serialisable data about the action
 * @param {Object} [actor]     currentUser object (for audit)
 */
export function emitBridgeEvent(eventType, payload = {}, actor = null) {
  const envelope = {
    type: eventType,
    payload,
    actorUsername: actor?.username || _getCurrentActorUsername(),
    actorRole:     actor?.role     || _getCurrentActorRole(),
    ts: Date.now(),
  };

  // 1. Fire local (same-tab) listeners
  _dispatch(envelope);

  // 2. Cross-tab broadcast via localStorage
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(envelope));
  } catch (e) { /* quota */ }

  // 3. Fire a CustomEvent on window so workspace handlers can re-render
  try {
    window.dispatchEvent(new CustomEvent('bridge:event', { detail: envelope }));
    // Role-specific events
    window.dispatchEvent(new CustomEvent(`bridge:${eventType}`, { detail: envelope }));
  } catch (e) { /* SSR guard */ }

  // 4. Async audit trail (fire-and-forget)
  _writeAudit(envelope, actor);
}

/** Convenience alias */
export const emit = emitBridgeEvent;

// ─────────────────────────────────────────────────────────────────────────────
// VALIDATION GUARDS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns true (and shows a toast) if a guard condition fails.
 * Prevents invalid actions before they reach storage.
 */
export function validateAction(action, context = {}) {
  const { showToast } = _getUtils();

  switch (action) {
    case 'time_in': {
      const { student } = context;
      if (!student?.companyAssignment && !student?.company_assignment) {
        showToast('Cannot time in: Student has not been deployed to a company yet.', 'warning');
        return false;
      }
      return true;
    }

    case 'supervisor_appraise': {
      const { supervisorCompany, studentCompany } = context;
      if (supervisorCompany && studentCompany &&
          String(supervisorCompany).toLowerCase().trim() !== String(studentCompany).toLowerCase().trim()) {
        showToast('Cannot appraise: This student is not assigned to your company.', 'error');
        return false;
      }
      return true;
    }

    case 'supervisor_dtr_review': {
      const { supervisorCompany, dtrCompany } = context;
      if (supervisorCompany && dtrCompany &&
          String(supervisorCompany).toLowerCase().trim() !== String(dtrCompany).toLowerCase().trim()) {
        showToast('Cannot verify: This DTR record does not belong to your company.', 'error');
        return false;
      }
      return true;
    }

    case 'final_grade': {
      const { supervisorScore, teacherScore } = context;
      if (supervisorScore == null || supervisorScore === 0) {
        showToast('Final grade cannot be computed: Supervisor 60% evaluation is missing.', 'warning');
        return false;
      }
      if (teacherScore == null || teacherScore === 0) {
        showToast('Final grade cannot be computed: Teacher 40% evaluation is missing.', 'warning');
        return false;
      }
      return true;
    }

    case 'deploy_to_company': {
      const { moaStatus } = context;
      if (String(moaStatus || '').toLowerCase() === 'expired') {
        showToast('Cannot deploy: The MOA with this partner company has expired.', 'error');
        return false;
      }
      return true;
    }

    case 'teacher_approve_dtr': {
      const { record } = context;
      if (!record) {
        showToast('DTR record not found.', 'error');
        return false;
      }
      if (String(record.status || record.verificationStatus || '').toLowerCase() === 'pending' &&
          !record.timeOut && record.timeOut !== '—') {
        showToast('Cannot approve: Student has not submitted a Time-Out for this shift.', 'warning');
        return false;
      }
      return true;
    }

    case 'teacher_portfolio_review': {
      const { activity } = context;
      if (!activity) {
        showToast('Activity not found.', 'error');
        return false;
      }
      if (!activity.submissionUrl && !activity.submissionText && !activity.fileId) {
        showToast('Cannot review: Student has not submitted this activity yet.', 'warning');
        return false;
      }
      return true;
    }

    default:
      return true;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// FINAL GRADE COMPUTATION HELPER
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Compute and persist the final combined grade for a student.
 * Only fires if BOTH supervisor (60%) and teacher (40%) scores exist.
 *
 * @param {string|number} studentId
 * @param {number} supervisorScore   0–100 percentage
 * @param {number} teacherScore      0–100 percentage
 * @param {Object} [actor]
 * @returns {number|null}  finalGrade or null if either score is missing
 */
export async function computeAndSaveFinalGrade(studentId, supervisorScore, teacherScore, actor = null) {
  if (!validateAction('final_grade', { supervisorScore, teacherScore })) return null;

  const finalGrade = Math.round((supervisorScore * 0.6 + teacherScore * 0.4) * 100) / 100;

  // Persist to API
  try {
    await apiRequest('api/final-grades.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId,
        supervisorScore,
        teacherScore,
        finalGrade,
        actorUsername: actor?.username || _getCurrentActorUsername(),
      }),
    });
  } catch (e) {
    console.warn('[Bridge] Final grade API error:', e);
  }

  emitBridgeEvent(BRIDGE_EVENTS.FINAL_GRADE_COMPUTED, {
    studentId,
    supervisorScore,
    teacherScore,
    finalGrade,
  }, actor);

  return finalGrade;
}

// ─────────────────────────────────────────────────────────────────────────────
// REFRESH HELPERS  (trigger workspace re-renders for active portals)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Force the active portal workspace to re-render without a full page reload.
 * Works for Student, Teacher, Supervisor, and Admin portals.
 */
export function refreshActiveWorkspace(reason = '') {
  if (reason) console.debug('[Bridge] Workspace refresh triggered by:', reason);

  try {
    // Teacher portal
    if (typeof window.syncTeacherWorkspace === 'function') {
      window.syncTeacherWorkspace();
    } else if (window.__teacherCtx || window.__teacherActiveUser) {
      window.dispatchEvent(new CustomEvent('teacher-data-updated'));
    }

    // Supervisor portal
    if (typeof window.syncSupervisorDataFromDatabase === 'function') {
      window.syncSupervisorDataFromDatabase(window.__supervisorCtx, true);
    }

    // Student portal
    if (typeof window.renderWorkspace === 'function' &&
        (window.__studentCtx || window.__capstoneCurrentUser?.role === 'student') &&
        !(typeof window.isStudentJournalFormActive === 'function' && window.isStudentJournalFormActive()) &&
        !(typeof window.isProfileFormActive === 'function' && window.isProfileFormActive()) &&
        !window.__upfEditMode) {
      window.renderWorkspace();
    }

    // Admin portal
    if (typeof window.renderAdminWorkspace === 'function' &&
        (window.__adminCtx || window.__capstoneCurrentUser?.role === 'admin')) {
      window.renderAdminWorkspace();
    }

    // Notification bell
    if (typeof window.syncNotificationBell === 'function') {
      window.syncNotificationBell();
    }
  } catch (e) {
    console.warn('[Bridge] Workspace refresh error:', e);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CROSS-TAB STORAGE LISTENER
// ─────────────────────────────────────────────────────────────────────────────

function _handleStorageEvent(e) {
  if (e.key !== STORAGE_KEY || !e.newValue) return;
  try {
    const envelope = JSON.parse(e.newValue);
    _dispatch(envelope);
    // Trigger re-render in the receiving tab
    refreshActiveWorkspace(`cross-tab: ${envelope.type}`);
  } catch (err) { /* ignore */ }
}

// ─────────────────────────────────────────────────────────────────────────────
// BRIDGE EVENT → PORTAL REFRESH WIRING
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Default handlers: when any bridge event is fired, trigger a workspace
 * refresh for the affected portals.  Portals that aren't active are no-ops.
 */
function _wireDefaultRefreshHandlers() {
  // All events that should cause teacher portal to refresh
  const TEACHER_EVENTS = [
    BRIDGE_EVENTS.DTR_SUBMITTED,
    BRIDGE_EVENTS.DTR_APPROVED,
    BRIDGE_EVENTS.DTR_RETURNED,
    BRIDGE_EVENTS.JOURNAL_SUBMITTED,
    BRIDGE_EVENTS.JOURNAL_APPROVED,
    BRIDGE_EVENTS.JOURNAL_RETURNED,
    BRIDGE_EVENTS.ACCOMPLISHMENT_SUBMITTED,
    BRIDGE_EVENTS.DOCUMENT_UPLOADED,
    BRIDGE_EVENTS.DOCUMENT_APPROVED,
    BRIDGE_EVENTS.SUPERVISOR_EVAL_SEALED,
    BRIDGE_EVENTS.FINAL_GRADE_COMPUTED,
    BRIDGE_EVENTS.STUDENT_DEPLOYED,
    BRIDGE_EVENTS.STUDENT_TRANSFERRED,
    BRIDGE_EVENTS.CLEARANCE_GRANTED,
    BRIDGE_EVENTS.ACTIVITY_SUBMITTED,
  ];

  const SUPERVISOR_EVENTS = [
    BRIDGE_EVENTS.DTR_SUBMITTED,
    BRIDGE_EVENTS.JOURNAL_SUBMITTED,
    BRIDGE_EVENTS.ACCOMPLISHMENT_SUBMITTED,
    BRIDGE_EVENTS.STUDENT_DEPLOYED,
    BRIDGE_EVENTS.STUDENT_TRANSFERRED,
  ];

  const STUDENT_EVENTS = [
    BRIDGE_EVENTS.DTR_APPROVED,
    BRIDGE_EVENTS.DTR_RETURNED,
    BRIDGE_EVENTS.JOURNAL_APPROVED,
    BRIDGE_EVENTS.JOURNAL_RETURNED,
    BRIDGE_EVENTS.ACCOMPLISHMENT_APPROVED,
    BRIDGE_EVENTS.DOCUMENT_APPROVED,
    BRIDGE_EVENTS.DOCUMENT_RETURNED,
    BRIDGE_EVENTS.SUPERVISOR_EVAL_SEALED,
    BRIDGE_EVENTS.TEACHER_EVAL_SUBMITTED,
    BRIDGE_EVENTS.FINAL_GRADE_COMPUTED,
    BRIDGE_EVENTS.CLEARANCE_GRANTED,
    BRIDGE_EVENTS.ANNOUNCEMENT_CREATED,
    BRIDGE_EVENTS.ACTIVITY_APPROVED,
    BRIDGE_EVENTS.ACTIVITY_RETURNED,
    BRIDGE_EVENTS.ACTIVITY_ASSIGNED,
  ];

  const ADMIN_EVENTS = Object.values(BRIDGE_EVENTS); // Admin sees everything

  const triggerTeacher = (envelope) => {
    if (!window.__teacherCtx && !window.__teacherActiveUser) return;
    window.dispatchEvent(new CustomEvent('teacher-data-updated', { detail: envelope }));
    if (typeof window.syncNotificationBell === 'function') window.syncNotificationBell();
  };

  const triggerSupervisor = (envelope) => {
    if (!window.__supervisorCtx) return;
    if (typeof window.syncSupervisorDataFromDatabase === 'function') {
      window.syncSupervisorDataFromDatabase(window.__supervisorCtx, true);
    }
  };

  const triggerStudent = (envelope) => {
    if (!window.__studentCtx && window.__capstoneCurrentUser?.role !== 'student') return;
    if (!(typeof window.isStudentJournalFormActive === 'function' && window.isStudentJournalFormActive()) &&
        !(typeof window.isProfileFormActive === 'function' && window.isProfileFormActive()) &&
        !window.__upfEditMode) {
      if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
    }
    if (typeof window.syncNotificationBell === 'function') window.syncNotificationBell();
  };

  const triggerAdmin = (envelope) => {
    if (!window.__adminCtx && window.__capstoneCurrentUser?.role !== 'admin') return;
    if (typeof window.renderAdminWorkspace === 'function') window.renderAdminWorkspace();
  };

  TEACHER_EVENTS.forEach(et => onBridgeEvent(et, triggerTeacher));
  SUPERVISOR_EVENTS.forEach(et => onBridgeEvent(et, triggerSupervisor));
  STUDENT_EVENTS.forEach(et => onBridgeEvent(et, triggerStudent));
  ADMIN_EVENTS.forEach(et => onBridgeEvent(et, triggerAdmin));
}

// ─────────────────────────────────────────────────────────────────────────────
// DEPLOYMENT SYNC
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Called after a student is deployed to a company.
 * Updates the student's profile company, notifies the supervisor portal,
 * and fires an audit log.
 *
 * @param {Object} params
 * @param {string|number} params.studentId
 * @param {string} params.studentName
 * @param {string} params.studentUsername
 * @param {string} params.companyName
 * @param {string} params.supervisorUsername
 * @param {string} params.teacherUsername
 * @param {Object} [actor]
 */
export async function notifyStudentDeployed(params, actor = null) {
  const { studentId, studentName, companyName } = params;

  // Update student profile via API (best-effort)
  try {
    await apiRequest(`api/users.php?id=${encodeURIComponent(studentId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyAssignment: companyName,
        actorUsername: actor?.username || _getCurrentActorUsername(),
        actorRole:     actor?.role     || _getCurrentActorRole(),
      }),
    });
  } catch (e) {
    console.warn('[Bridge] notifyStudentDeployed API error:', e);
  }

  // Synchronously update Supervisor local cache so supervisor sees the student immediately
  try {
    const keys = ['capstone_local_sup_assigned_students', 'sup_assigned_students'];
    keys.forEach(k => {
      const raw = localStorage.getItem(k);
      let list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) list = [];
      const match = list.find(s => (s.name || '').toLowerCase() === (studentName || '').toLowerCase() || String(s.id) === String(studentId));
      if (match) {
        match.hostCompany = companyName;
        if (params.supervisorName) match.supervisorName = params.supervisorName;
        if (params.supervisorUsername) match.supervisorUsername = params.supervisorUsername;
        if (params.supervisorId) match.supervisorId = params.supervisorId;
        if (params.monitorName) match.monitorName = params.monitorName;
        if (params.monitorUsername) match.monitorUsername = params.monitorUsername;
        if (params.monitorId) match.monitorId = params.monitorId;
      } else if (companyName) {
        list.push({
          id: studentId ? `st-${studentId}` : `st-${Date.now()}`,
          name: studentName,
          email: `${(studentName || 'student').toLowerCase().replace(/\s+/g, '.')}@tshs.edu.ph`,
          lrn: params.lrn || '',
          strand: params.strand || 'TVL-ICT',
          section: params.section || 'A',
          teacherAdviser: params.teacherName || 'Teacher Adviser',
          hostCompany: companyName,
          supervisorName: params.supervisorName || '',
          supervisorUsername: params.supervisorUsername || '',
          supervisorId: params.supervisorId || null,
          monitorName: params.monitorName || '',
          monitorUsername: params.monitorUsername || '',
          monitorId: params.monitorId || null,
          renderedHours: 0,
          requiredHours: 80,
          placementStatus: 'Assigned'
        });
      }
      localStorage.setItem(k, JSON.stringify(list));
    });
  } catch (err) {}

  emitBridgeEvent(BRIDGE_EVENTS.STUDENT_DEPLOYED, params, actor);
}


// ─────────────────────────────────────────────────────────────────────────────
// DTR APPROVAL SYNC
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Called after supervisor approves a DTR.
 * The student's hours are updated on both sides.
 */
export function notifyDtrApproved(recordId, studentId, studentName, hours, actor = null) {
  emitBridgeEvent(BRIDGE_EVENTS.DTR_APPROVED, {
    recordId,
    studentId,
    studentName,
    hours,
  }, actor);
}

/**
 * Called after supervisor returns/flags a DTR.
 */
export function notifyDtrReturned(recordId, studentId, studentName, remarks, actor = null) {
  emitBridgeEvent(BRIDGE_EVENTS.DTR_RETURNED, {
    recordId,
    studentId,
    studentName,
    remarks,
  }, actor);
}

// ─────────────────────────────────────────────────────────────────────────────
// EVALUATION SYNC
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Called after supervisor seals the 60% evaluation.
 * Attempts to fetch the teacher's existing 40% score and compute final grade.
 */
export async function notifySupervisorEvalSealed(studentId, studentName, weightedScore60, actor = null) {
  emitBridgeEvent(BRIDGE_EVENTS.SUPERVISOR_EVAL_SEALED, {
    studentId,
    studentName,
    supervisorScore: weightedScore60,
  }, actor);

  // Try to compute final grade if teacher evaluation already exists
  try {
    const json = await apiRequest(`api/teacher-eval.php?student_id=${encodeURIComponent(studentId)}`);
    if (json?.success && json.data?.rating_40pct != null) {
      await computeAndSaveFinalGrade(
        studentId,
        weightedScore60,
        json.data.rating_40pct,
        actor,
      );
    }
  } catch (e) {
    // Teacher eval not yet submitted — final grade will be computed when teacher submits
  }
}

/**
 * Called after teacher submits the 40% evaluation.
 * Attempts to fetch the supervisor's 60% score and compute final grade.
 */
export async function notifyTeacherEvalSubmitted(studentId, studentName, teacherScore40, actor = null) {
  emitBridgeEvent(BRIDGE_EVENTS.TEACHER_EVAL_SUBMITTED, {
    studentId,
    studentName,
    teacherScore: teacherScore40,
  }, actor);

  // Try to compute final grade if supervisor evaluation already exists
  try {
    const json = await apiRequest(`api/supervisor-eval.php?student_id=${encodeURIComponent(studentId)}`);
    if (json?.success && json.data?.rating_60pct != null) {
      await computeAndSaveFinalGrade(
        studentId,
        json.data.rating_60pct,
        teacherScore40,
        actor,
      );
    }
  } catch (e) {
    // Supervisor eval not yet submitted
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ANNOUNCEMENT DEDUPLICATION
// ─────────────────────────────────────────────────────────────────────────────

const _announcementSeenTitles = new Set();

/**
 * Returns true if this announcement title+message combination was already
 * emitted in this session (prevents duplicate creation).
 */
export function isAnnouncementDuplicate(title, message) {
  const key = `${String(title || '').trim().toLowerCase()}|${String(message || '').trim().toLowerCase()}`;
  if (_announcementSeenTitles.has(key)) return true;
  _announcementSeenTitles.add(key);
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT HOURS SYNC  (called by supervisor DTR approval to update student dashboard)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Updates the student-side hours display when supervisor approves/batch-approves DTR.
 * Stores the approved hours in a bridge-specific localStorage key that the
 * student portal can read on next render.
 *
 * @param {string} studentUsername
 * @param {number} totalApprovedHours
 */
export function syncStudentHoursCache(studentUsername, totalApprovedHours) {
  if (!studentUsername) return;
  try {
    const key = `bridge_hours_${String(studentUsername).toLowerCase()}`;
    localStorage.setItem(key, JSON.stringify({
      hours: Number(totalApprovedHours) || 0,
      updatedAt: Date.now(),
    }));
  } catch (e) { /* quota */ }
}

/**
 * Read the bridge-cached hours for a student (used by student portal on load).
 * @param {string} studentUsername
 * @returns {number}
 */
export function readStudentHoursCache(studentUsername) {
  if (!studentUsername) return 0;
  try {
    const key = `bridge_hours_${String(studentUsername).toLowerCase()}`;
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Number(parsed?.hours) || 0;
  } catch (e) {
    return 0;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// INTERNALS
// ─────────────────────────────────────────────────────────────────────────────

function _dispatch(envelope) {
  const handlers = _listeners.get(envelope.type);
  if (!handlers) return;
  handlers.forEach(fn => {
    try { fn(envelope.payload, envelope); } catch (e) {
      console.warn('[Bridge] Listener error:', e);
    }
  });
}

async function _writeAudit(envelope, actor) {
  const actorObj = actor || { username: envelope.actorUsername, role: envelope.actorRole };
  const resourceType = envelope.type.split(':')[0] || 'system';
  const detail = `[${envelope.type}] ${JSON.stringify(envelope.payload || {}).substring(0, 200)}`;
  try {
    await logAction(envelope.type, actorObj, resourceType, null, detail);
  } catch (e) { /* non-critical */ }
}

function _getCurrentActorUsername() {
  try {
    const user = window.currentUser ||
                 window.__capstoneCurrentUser ||
                 window.__teacherActiveUser ||
                 window.__supervisorCtx ||
                 window.__adminCtx ||
                 JSON.parse(sessionStorage.getItem('user') || 'null');
    return user?.username || 'system';
  } catch (e) { return 'system'; }
}

function _getCurrentActorRole() {
  try {
    const user = window.currentUser ||
                 window.__capstoneCurrentUser ||
                 window.__teacherActiveUser ||
                 window.__supervisorCtx ||
                 window.__adminCtx ||
                 JSON.parse(sessionStorage.getItem('user') || 'null');
    return user?.role || 'system';
  } catch (e) { return 'system'; }
}

function _getUtils() {
  if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
    return { showToast: window.showToast };
  }
  return { showToast: (msg, type) => console.warn(`[Bridge Toast][${type}] ${msg}`) };
}

// ─────────────────────────────────────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────────────────────────────────────

let _initialized = false;

export function initConnectivityBridge() {
  if (_initialized) return;
  _initialized = true;

  // Cross-tab sync
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', _handleStorageEvent);
  }

  // Wire default portal refresh handlers
  _wireDefaultRefreshHandlers();

  console.debug('[Bridge] Connectivity bridge initialized.');
}

// Auto-init when imported in a browser context
if (typeof window !== 'undefined') {
  initConnectivityBridge();
}

// Expose on window for inline HTML onclick handlers
if (typeof window !== 'undefined') {
  window.emitBridgeEvent    = emitBridgeEvent;
  window.validateBridgeAction = validateAction;
  window.computeAndSaveFinalGrade = computeAndSaveFinalGrade;
}
