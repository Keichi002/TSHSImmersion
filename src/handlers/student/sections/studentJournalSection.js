import { studentState, saveStudentState, loadStudentState, getStudentStorageKey } from '../studentState.js?v=20261210_v59';
import {
  STUDENT_DOCUMENTS,
  getDownloadUrl,
  getDocumentSummary,
  round,
  slugify,
  renderStudentLoadingState,
  formatDate,
  formatTime,
  getHoursFromRecord,
  getStudentProgressMetrics,
  getStudentKpis,
  renderProgressBar,
  getJournalStatusBadge,
  getJournalStatusLabel,
  getJournalStats,
  getHoursFromRange,
  getLocalDateYYYYMMDD,
  normalizeTimeToHHMM,
  resolveAttendanceShiftInfo
} from '../studentHelpers.js?v=20261210_v54';
import { sanitizeHTML, showToast, openModal, closeModal } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260922_v1';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260922_v1';
import { getFilesByUser, saveFile } from '../../../storage/fileStorage.js?v=20260922_v1';
import { getAnnouncementsForRole, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261210_v56';
import { getFlaggedAttendanceForStudentCached } from '../../../storage/flaggedAttendanceStorage.js?v=20260922_v1';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260922_v1';
import { checkStudentInfoSheetStatus, openStudentInfoSheetModal, viewStudentInfoSheet } from '../studentInfoSheet.js?v=20261210_v59';
import { openFaceRegistrationModal } from '../../../components/faceModal.js?v=20260922_v1';
import { getStudentFaceInfo } from '../../../utils/faceRecognition.js?v=20260922_v1';
import { findJournalById } from '../../../utils/journalView.js?v=20261209_v2';

export function renderStudentReports(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};
  const currentSection = ctx.currentSection || window.currentSection || 'Dashboard';
  const section = currentSection;
  const sectionInfo = ctx.sectionInfo || currentUser?.config?.sections?.[section] || {};
  const studentAttendanceRecords = ctx.studentAttendanceRecords || studentState.attendanceRecords || [];
  const studentReports = ctx.studentReports || studentState.reports || [];
  const studentOpenAttendance = ctx.studentOpenAttendance !== undefined ? ctx.studentOpenAttendance : studentState.openAttendance;
  const studentModuleViews = ctx.studentModuleViews || studentState.moduleViews || {};
  const studentJournalView = ctx.studentJournalView || studentState.journalView || 'management';
  const studentJournalDraft = ctx.studentJournalDraft || studentState.journalDraft || null;
  const studentJournalEditId = ctx.studentJournalEditId || studentState.journalEditId || null;
  const studentJournalSearch = ctx.studentJournalSearch || studentState.journalSearch || '';
  const studentJournalStatusFilter = ctx.studentJournalStatusFilter || studentState.journalStatusFilter || 'all';
  const studentJournalDateFilter = ctx.studentJournalDateFilter || studentState.journalDateFilter || '';
  const studentJournalSort = ctx.studentJournalSort || studentState.journalSort || 'newest';
  const studentJournalPage = ctx.studentJournalPage || studentState.journalPage || 1;
  const studentDocumentQuery = ctx.studentDocumentQuery || studentState.documentQuery || '';
  const studentDocumentStatusFilter = ctx.studentDocumentStatusFilter || studentState.documentStatusFilter || 'all';
  const studentDocumentSort = ctx.studentDocumentSort || studentState.documentSort || 'name';
  const studentDocumentPage = ctx.studentDocumentPage || studentState.documentPage || 1;
  const studentAttendanceQuery = ctx.studentAttendanceQuery || studentState.attendanceQuery || '';
  const studentAttendanceStatusFilter = ctx.studentAttendanceStatusFilter || studentState.attendanceStatusFilter || 'all';
  const studentAttendanceSort = ctx.studentAttendanceSort || studentState.attendanceSort || 'newest';
  const studentAttendancePage = ctx.studentAttendancePage || studentState.attendancePage || 1;
  const moduleSubnav = ctx.moduleSubnav || '';
  let html = '';
      const journalEntries = Array.isArray(studentReports)
        ? studentReports.filter((entry) => entry && (entry.activitySummary || entry.tasksCompleted || entry.dailyActivity || entry.summary || entry.hoursRendered !== undefined || entry.type === 'journal'))
        : [];
      const filteredEntries = journalEntries.filter((entry) => {
        const query = studentJournalSearch.trim().toLowerCase();
        const matchesQuery = !query || String(entry.activitySummary || entry.tasksCompleted || entry.dailyActivity || entry.summary || '').toLowerCase().includes(query) || String(entry.date || '').includes(query);
        const filterDate = String(studentJournalDateFilter || '').trim().slice(0, 10);
        const entryDate = String(entry.date || entry.journal_date || '').trim().slice(0, 10);
        const matchesDate = !filterDate || entryDate === filterDate;
        return matchesQuery && matchesDate;
      }).sort((a, b) => {
        if (studentJournalSort === 'oldest') return new Date(a.date || 0) - new Date(b.date || 0);
        if (studentJournalSort === 'hours') return (Number(b.hoursRendered) || 0) - (Number(a.hoursRendered) || 0);
        return new Date(b.date || 0) - new Date(a.date || 0);
      });
      const pageSize = 6;
      const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
      const activePage = Math.min(studentJournalPage, totalPages);
      const startIndex = (activePage - 1) * pageSize;
      const pageEntries = filteredEntries.slice(startIndex, startIndex + pageSize);
      const stats = getJournalStats(journalEntries);
      const company = currentUser.config?.sections?.Profile?.company || currentUser.config?.sections?.Dashboard?.assignedIndustry || 'Not assigned';

      if (studentJournalView === 'add') {
        const entry = studentJournalEditId ? findJournalById(journalEntries, studentJournalEditId) : null;
        const draft = studentJournalDraft || entry || {};
        const defaultDate = draft.date || getLocalDateYYYYMMDD();
        const shiftInfo = resolveAttendanceShiftInfo(studentAttendanceRecords, studentOpenAttendance, defaultDate);
        const isShiftFinished = shiftInfo.isShiftFinished;
        const isClockedInOnly = shiftInfo.isClockedIn && !shiftInfo.isShiftFinished;

        const timeIn = shiftInfo.timeIn || '';
        const timeOut = shiftInfo.isShiftFinished ? (shiftInfo.timeOut || '') : '';
        const computedHours = shiftInfo.isShiftFinished ? (Number(shiftInfo.hoursRendered) || 0) : 0;
        const canSubmitJournal = Boolean(shiftInfo.isShiftFinished && timeIn && timeOut);

        const helperStateClass = isShiftFinished ? 'is-complete' : (isClockedInOnly ? 'is-clocked-in' : 'is-locked');
        const helperIcon = isShiftFinished ? 'fa-circle-check' : (isClockedInOnly ? 'fa-clock' : 'fa-lock');
        const helperMsg = isShiftFinished
          ? 'Shift completed for this date: Time In, Time Out, and Hours Rendered are locked to your attendance record.'
          : (isClockedInOnly
              ? `Timed in at ${formatTime(timeIn)} for this date. You must complete Time Out before you can submit this journal entry.`
              : 'No completed attendance shift for this date. You must Time In and Time Out before you can submit a journal entry.');
        const currentDay = typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1;
        html += `
          <div class="journal-shell">
            <div class="journal-page-header sjf-page-header">
              <div>
                <div class="sjf-header-meta">
                  <p class="eyebrow" style="margin:0;">Immersion Day ${currentDay}</p>
                  <span class="student-badge student-badge-info" style="font-weight:700;">Day ${currentDay} of 10</span>
                </div>
                <h3 style="margin:4px 0 2px 0;">${studentJournalEditId ? 'Edit Journal Entry' : `Add Day ${currentDay} Journal Entry`}</h3>
                <p class="muted">Capture your Day ${currentDay} workday activities in a structured format for coordinator review.</p>
              </div>
            </div>
            ${moduleSubnav}
            <div class="journal-form-card">
              <form id="studentJournalForm" class="student-journal-form sjf-form">
                <div class="sjf-section">
                  <div class="sjf-section-head">
                    <i class="fa-solid fa-calendar-check"></i>
                    <span>Shift &amp; Attendance Record</span>
                  </div>
                  <div class="sjf-meta-grid">
                    <div class="sjf-field">
                      <label>Shift Day</label>
                      <input type="text" class="form-input sjf-input-day" value="Day ${currentDay} of 10" readonly />
                    </div>
                    <div class="sjf-field">
                      <label for="journalCompany">Company / Partner Industry</label>
                      <input type="text" id="journalCompany" class="form-input sjf-input-readonly" value="${sanitizeHTML(company)}" readonly />
                    </div>
                    <div class="sjf-field">
                      <label for="journalDate">Date</label>
                      <input type="date" id="journalDate" class="form-input" value="${sanitizeHTML(defaultDate)}" required />
                    </div>
                  </div>
                  <div id="journalAttendanceShiftHelper" class="sjf-shift-banner ${helperStateClass}">
                    <i class="fa-solid ${helperIcon}"></i>
                    <span>${helperMsg}</span>
                  </div>
                  <div class="sjf-meta-grid">
                    <div class="sjf-field">
                      <label for="journalTimeIn">Time In <i class="fa-solid fa-lock sjf-lock-icon" title="Locked to attendance record"></i></label>
                      <input type="time" id="journalTimeIn" class="form-input sjf-input-locked" value="${sanitizeHTML(timeIn)}" data-autofilled="1" readonly disabled title="Locked to your attendance Time In record" />
                    </div>
                    <div class="sjf-field">
                      <label for="journalTimeOut">Time Out <i class="fa-solid fa-lock sjf-lock-icon" title="Locked to attendance record"></i></label>
                      <input type="time" id="journalTimeOut" class="form-input sjf-input-locked" value="${sanitizeHTML(timeOut)}" data-autofilled="1" readonly disabled title="Locked to your attendance Time Out record" />
                    </div>
                    <div class="sjf-field">
                      <label for="journalHoursRendered">Hours Rendered</label>
                      <input type="text" id="journalHoursRendered" class="form-input sjf-input-locked" value="${sanitizeHTML(String(computedHours))}" data-autofilled="1" readonly />
                    </div>
                  </div>
                </div>

                <div class="sjf-section">
                  <div class="sjf-section-head">
                    <i class="fa-solid fa-pen-to-square"></i>
                    <span>Daily Activities &amp; Learnings</span>
                  </div>
                  <div class="sjf-field">
                    <label for="journalActivity">Daily Activity <span class="sjf-required">*</span></label>
                    <textarea id="journalActivity" class="form-input" rows="5" placeholder="Describe the tasks, duties, and activities you completed during today's shift..." required>${sanitizeHTML(draft.activitySummary || draft.dailyActivity || '')}</textarea>
                  </div>
                  <div class="sjf-field">
                    <label for="journalSkills">Skills Learned</label>
                    <textarea id="journalSkills" class="form-input" rows="3" placeholder="List technical skills, tools, or workplace practices you learned today...">${sanitizeHTML(draft.skillsLearned || '')}</textarea>
                  </div>
                  <div class="sjf-two-col">
                    <div class="sjf-field">
                      <label for="journalProblems">Problems Encountered</label>
                      <textarea id="journalProblems" class="form-input" rows="3" placeholder="Note any challenges or issues encountered during the shift...">${sanitizeHTML(draft.problemsEncountered || '')}</textarea>
                    </div>
                    <div class="sjf-field">
                      <label for="journalSolutions">Solutions Applied</label>
                      <textarea id="journalSolutions" class="form-input" rows="3" placeholder="Describe how you resolved or addressed those challenges...">${sanitizeHTML(draft.solutionsApplied || '')}</textarea>
                    </div>
                  </div>
                  <div class="sjf-reflection-box">
                    <label for="journalReflection" class="sjf-reflection-label"><i class="fa-solid fa-lightbulb"></i><span>Daily Learning Reflection &amp; Insights <span class="sjf-required">*</span></span></label>
                    <p class="sjf-reflection-hint">Reflect on your personal growth, work attitudes, and lessons learned during today's shift.</p>
                    <textarea id="journalReflection" class="form-input sjf-reflection-textarea" rows="4" placeholder="What key insights, professional values, or technical lessons did you gain today? How did you adapt to challenges?" required>${sanitizeHTML(draft.reflection || '')}</textarea>
                  </div>
                </div>

                <div class="sjf-section">
                  <div class="sjf-section-head">
                    <i class="fa-solid fa-paperclip"></i>
                    <span>Supervisor Remarks &amp; Attachments</span>
                  </div>
                  <div class="sjf-field">
                    <label for="journalSupervisorRemarks">Supervisor Remarks</label>
                    <textarea id="journalSupervisorRemarks" class="form-input sjf-input-readonly" rows="2" readonly>${sanitizeHTML(draft.supervisorRemarks || 'Awaiting supervisor review.')}</textarea>
                  </div>
                  <div class="sjf-field">
                    <label for="journalAttachments">Attachments</label>
                    <input type="file" id="journalAttachments" class="form-input sjf-file-input" multiple />
                    <p class="sjf-field-hint">You can attach images or files related to today's work.</p>
                  </div>
                </div>

                <div class="journal-form-actions sjf-actions">
                  <button class="btn btn-secondary" type="button" onclick="window.openStudentJournalManagement()">Cancel</button>
                  <button class="btn btn-secondary" type="button" onclick="window.handleStudentJournalDraft()"><i class="fa-solid fa-floppy-disk" style="margin-right:6px;"></i>Save Draft</button>
                  <button class="btn btn-primary sjf-submit-btn" id="studentJournalSubmitBtn" type="submit" ${canSubmitJournal ? '' : 'disabled'} title="${canSubmitJournal ? 'Submit daily learning journal' : 'Complete both Time In and Time Out before submitting'}">${canSubmitJournal ? '<i class="fa-solid fa-paper-plane" style="margin-right:6px;"></i>Submit Journal' : '<i class="fa-solid fa-lock" style="margin-right:6px;"></i>Submit Journal (Time In &amp; Out Required)'}</button>
                </div>
              </form>
            </div>
          </div>
        `;
      } else if (studentJournalView === 'view') {
        const entry = findJournalById(journalEntries, studentJournalEditId) || studentState.activeJournalEntry || null;
        const entryAttachments = Array.isArray(entry?.attachments)
          ? entry.attachments
          : (Array.isArray(entry?.photoAttachments) ? entry.photoAttachments : []);
        const resolvedEntryId = entry ? (entry.id ?? entry.dbId ?? entry.journalId ?? (entry.date ? `journal-${String(entry.date).slice(0, 10)}` : '')) : '';
        const safeEntryId = sanitizeHTML(String(resolvedEntryId));
        const safeEntryDate = sanitizeHTML(String(entry?.date || '').slice(0, 10));
        const safeEntryDay = Number(entry?.dayNumber || entry?.day_number || 0) || 0;
        const dayBadgeHtml = safeEntryDay > 0
          ? `<span class="student-badge student-badge-info">Day ${safeEntryDay}</span>`
          : '';
        const hoursText = `${entry?.hoursRendered ?? 0}h`;
        const companyText = entry?.company || entry?.companyName || company || 'Not assigned';
        const timeInText = entry?.timeIn ? formatTime(entry.timeIn) : '—';
        const timeOutText = entry?.timeOut ? formatTime(entry.timeOut) : '—';
        const activityText = entry?.activitySummary || entry?.tasksCompleted || entry?.dailyActivity || entry?.summary || 'No activity recorded.';
        const skillsText = entry?.skillsLearned || entry?.skillsApplied || 'No skills listed.';
        const problemsText = entry?.problemsEncountered || 'None listed.';
        const solutionsText = entry?.solutionsApplied || 'None listed.';
        const reflectionText = entry?.reflection || 'No reflection recorded.';
        const remarksText = entry?.supervisorRemarks || 'No supervisor remarks yet.';

        html += `
          <div class="journal-shell">
            <div class="journal-page-header">
              <div>
                <p class="eyebrow">Daily Learning Journal</p>
                <h3>${entry ? 'Journal Entry Details' : 'Journal not found'}</h3>
              </div>
              <div class="journal-page-actions">
                ${entry ? `<button class="btn btn-secondary" type="button" onclick="window.printStudentJournal('${safeEntryId}', '${safeEntryDate}', ${safeEntryDay})"><i class="fa-solid fa-print"></i> Print</button>` : ''}
                <button class="btn btn-primary" type="button" onclick="window.openStudentJournalManagement()"><i class="fa-solid fa-arrow-left"></i> Back to Journal List</button>
              </div>
            </div>
            ${entry ? `
              <div class="journal-view-card">
                <div class="sjd-hero">
                  <div class="sjd-hero-top">
                    ${dayBadgeHtml}
                    <h4 class="sjd-date-title">${sanitizeHTML(formatDate(entry.date))}</h4>
                  </div>
                  <div class="sjd-meta-chips">
                    <span class="sjd-meta-chip"><i class="fa-solid fa-building"></i> <span>Company:</span> <strong>${sanitizeHTML(companyText)}</strong></span>
                    <span class="sjd-meta-chip"><i class="fa-solid fa-right-to-bracket"></i> <span>Time In:</span> <strong>${sanitizeHTML(timeInText)}</strong></span>
                    <span class="sjd-meta-chip"><i class="fa-solid fa-right-from-bracket"></i> <span>Time Out:</span> <strong>${sanitizeHTML(timeOutText)}</strong></span>
                    <span class="sjd-meta-chip"><i class="fa-solid fa-clock"></i> <span>Hours:</span> <strong>${sanitizeHTML(hoursText)}</strong></span>
                  </div>
                </div>

                <div class="sjd-sections">
                  <div class="sjd-section">
                    <p class="sjd-section-label"><i class="fa-solid fa-list-check" style="color:#2563eb;"></i> Daily Activity</p>
                    <p class="sjd-section-box is-activity">${sanitizeHTML(activityText)}</p>
                  </div>

                  <div class="sjd-section">
                    <p class="sjd-section-label"><i class="fa-solid fa-screwdriver-wrench" style="color:#10b981;"></i> Skills Learned</p>
                    <p class="sjd-section-box is-skills">${sanitizeHTML(skillsText)}</p>
                  </div>

                  <div class="sjd-two-col">
                    <div class="sjd-section">
                      <p class="sjd-section-label"><i class="fa-solid fa-triangle-exclamation" style="color:#f97316;"></i> Problems Encountered</p>
                      <p class="sjd-section-box is-problems">${sanitizeHTML(problemsText)}</p>
                    </div>
                    <div class="sjd-section">
                      <p class="sjd-section-label"><i class="fa-solid fa-wrench" style="color:#06b6d4;"></i> Solutions Applied</p>
                      <p class="sjd-section-box is-solutions">${sanitizeHTML(solutionsText)}</p>
                    </div>
                  </div>

                  <div class="sjd-section">
                    <p class="sjd-section-label"><i class="fa-solid fa-lightbulb" style="color:#8b5cf6;"></i> Learner's Reflection</p>
                    <p class="sjd-section-box is-reflection">${sanitizeHTML(reflectionText)}</p>
                  </div>

                  <div class="sjd-section">
                    <p class="sjd-section-label"><i class="fa-solid fa-comment-dots" style="color:#f59e0b;"></i> Supervisor Remarks</p>
                    <p class="sjd-section-box is-remarks">${sanitizeHTML(remarksText)}</p>
                  </div>

                  <div class="sjd-section">
                    <p class="sjd-section-label"><i class="fa-solid fa-paperclip" style="color:#64748b;"></i> Attachments</p>
                    <div class="sjd-section-box is-attachments">
                      ${entryAttachments.length ? `
                        <div class="sjd-attachment-list">
                          ${entryAttachments.map((att) => `<span class="sjd-attachment-chip"><i class="fa-solid fa-file"></i> ${sanitizeHTML(String(att))}</span>`).join('')}
                        </div>
                      ` : '<span class="sjd-muted-value">No attachments</span>'}
                    </div>
                  </div>
                </div>
              </div>
            ` : `
              <div class="journal-view-card">
                <div class="sjd-empty">
                  <p class="muted">The selected journal entry could not be found.</p>
                </div>
              </div>
            `}
          </div>
        `;
      } else {
        html += `
          <div class="journal-shell">
            <div class="journal-page-header">
              <div>
                <div style="display:flex; align-items:center; gap:8px;">
                  <p class="eyebrow" style="margin:0;">Journal Management</p>
                  <span class="student-badge student-badge-info" style="font-weight:700;">Active Immersion: Day ${typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1} of 10</span>
                </div>
                <h3 style="margin:4px 0 2px 0;">Daily Learning Journal</h3>
                <p class="muted">Track your daily learning journals and rendered hours for your active immersion shift.</p>
              </div>
            </div>
            ${moduleSubnav}

            <!-- 10-Day Work Immersion Stepper Tracker -->
            <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:16px 20px; margin-bottom:16px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <strong style="font-size:15px; color:#0f172a;">10-Day Work Immersion Journey</strong>
                  <span class="student-badge student-badge-info" style="font-size:13px; font-weight:700;">Active: Day ${typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1} of 10</span>
                </div>
                ${(() => {
                  const curDay = typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1;
                  const loggedCount = journalEntries.filter(j => {
                    const dn = Number(j.dayNumber || j.day_number);
                    return dn >= 1 && dn < curDay && (j.status === 'submitted' || j.status === 'approved' || j.activitySummary || j.dailyActivity);
                  }).length;
                  const pastDaysCount = Math.max(0, curDay - 1);
                  return `
                    <span style="font-size:13.5px; color:#64748b;">
                      ${curDay === 1 
                        ? 'Day 1 in progress &bull; Days 2-10 locked until respective workday' 
                        : `${loggedCount} of ${pastDaysCount} past shift days logged &bull; Day ${curDay} in progress`}
                    </span>
                  `;
                })()}
              </div>
              <div style="display:flex; gap:8px; overflow-x:auto; padding-bottom:6px;">
                ${Array.from({ length: 10 }, (_, i) => {
                  const d = i + 1;
                  const curDay = typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1;
                  const isPast = d < curDay;
                  const isCurrent = d === curDay;
                  const isFuture = d > curDay;
                  const entry = journalEntries.find(j => Number(j.dayNumber || j.day_number) === d) || null;
                  const hasEntry = Boolean(entry && (entry.status === 'submitted' || entry.status === 'approved' || entry.activitySummary || entry.dailyActivity));

                  let border = '#e2e8f0';
                  let bg = '#f8fafc';
                  let textColor = '#94a3b8';
                  let icon = '<i class="fa-solid fa-lock" style="font-size:13px; color:#94a3b8;"></i>';
                  let subtext = 'Locked';

                  if (isPast) {
                    if (hasEntry) {
                      border = '#10b981';
                      bg = '#f0fdf4';
                      textColor = '#15803d';
                      icon = '<i class="fa-solid fa-check" style="font-size:13px; color:#10b981;"></i>';
                      subtext = 'Submitted';
                    } else {
                      border = '#f59e0b';
                      bg = '#fffbeb';
                      textColor = '#b45309';
                      icon = '<i class="fa-solid fa-circle-exclamation" style="font-size:13px; color:#d97706;"></i>';
                      subtext = 'Not Logged';
                    }
                  } else if (isCurrent) {
                    border = hasEntry ? '#10b981' : '#2563eb';
                    bg = hasEntry ? '#f0fdf4' : '#eff6ff';
                    textColor = hasEntry ? '#15803d' : '#1e40af';
                    icon = hasEntry 
                      ? '<i class="fa-solid fa-check" style="font-size:13px; color:#10b981;"></i>' 
                      : '<i class="fa-solid fa-pen" style="font-size:13px; color:#2563eb;"></i>';
                    subtext = hasEntry ? 'Submitted' : 'Active Today';
                  }

                  return `
                    <div style="flex:1; min-width:68px; border:1.5px solid ${border}; background:${bg}; border-radius:8px; padding:8px 4px; text-align:center; display:flex; flex-direction:column; align-items:center; gap:4px; transition:transform 0.15s;" title="${isFuture ? 'Day ' + d + ' is locked until following day' : 'Day ' + d + (isPast && !hasEntry ? ' (Missed / Not Submitted)' : '')}">
                      <span style="font-size:13.5px; font-weight:700; color:${textColor};">Day ${d}</span>
                      <div style="width:22px; height:22px; border-radius:50%; background:#ffffff; display:flex; align-items:center; justify-content:center; border:1px solid ${border};">
                        ${icon}
                      </div>
                      <span style="font-size:11.5px; font-weight:600; color:${textColor}; white-space:nowrap;">${subtext}</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="journal-stats-grid">
              <div class="journal-stat-card"><strong>Day ${typeof window.__studentCurrentDay === 'number' ? window.__studentCurrentDay : 1}</strong><span>Current Immersion Day</span></div>
              <div class="journal-stat-card"><strong>${stats.total} / 10</strong><span>Journal Days Logged</span></div>
              <div class="journal-stat-card"><strong>${journalEntries.length}</strong><span>Submitted Entries</span></div>
              <div class="journal-stat-card"><strong>${stats.hours}h</strong><span>Total Hours Rendered</span></div>
            </div>
            <div class="journal-toolbar">
              <input id="studentJournalSearch" type="text" class="form-input" placeholder="Search by activity or date" value="${sanitizeHTML(studentJournalSearch)}" />
              <input id="studentJournalDate" type="date" class="form-input" value="${sanitizeHTML(studentJournalDateFilter)}" />
              <select id="studentJournalSort" class="form-input">
                <option value="newest" ${studentJournalSort === 'newest' ? 'selected' : ''}>Newest first</option>
                <option value="oldest" ${studentJournalSort === 'oldest' ? 'selected' : ''}>Oldest first</option>
                <option value="hours" ${studentJournalSort === 'hours' ? 'selected' : ''}>Hours</option>
              </select>
            </div>
            <div class="table-container">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="table-header">Entry #</th>
                    <th class="table-header">Date</th>
                    <th class="table-header">Time In</th>
                    <th class="table-header">Time Out</th>
                    <th class="table-header">Hours</th>
                    <th class="table-header">Activity Summary</th>
                    <th class="table-header">Supervisor Remarks</th>
                    <th class="table-header">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${pageEntries.length ? pageEntries.map((entry, index) => {
                    const resolvedEntryId = entry.id ?? entry.dbId ?? entry.journalId ?? (entry.date ? `journal-${String(entry.date).slice(0, 10)}` : `journal-${startIndex + index + 1}`);
                    const safeEntryId = sanitizeHTML(String(resolvedEntryId));
                    const safeEntryDate = sanitizeHTML(String(entry.date || '').slice(0, 10));
                    const safeEntryDay = Number(entry.dayNumber || entry.day_number || 0) || 0;
                    return `
                    <tr class="table-row">
                      <td class="table-cell">${sanitizeHTML(String(startIndex + index + 1))}</td>
                      <td class="table-cell">${sanitizeHTML(formatDate(entry.date))}</td>
                      <td class="table-cell">${sanitizeHTML(entry.timeIn || '—')}</td>
                      <td class="table-cell">${sanitizeHTML(entry.timeOut || '—')}</td>
                      <td class="table-cell">${sanitizeHTML(String(entry.hoursRendered || 0))}h</td>
                      <td class="table-cell">${sanitizeHTML(entry.activitySummary || entry.tasksCompleted || entry.dailyActivity || entry.summary || 'No summary')}</td>
                      <td class="table-cell">${sanitizeHTML(entry.supervisorRemarks || 'No supervisor remarks yet')}</td>
                      <td class="table-cell">
                        <div class="document-action-group">
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.viewStudentReport('${safeEntryId}', '${safeEntryDate}', ${safeEntryDay})">View</button>
                          <button class="btn btn-secondary btn-small" type="button" onclick="window.printStudentJournal('${safeEntryId}', '${safeEntryDate}', ${safeEntryDay})">Print</button>
                        </div>
                      </td>
                    </tr>
                  `;
                  }).join('') : '<tr class="table-row"><td class="table-cell" colspan="8"><div class="student-empty-state"><strong>No journal entries found.</strong><p>Start by adding your first daily journal entry.</p></div></td></tr>'}
                </tbody>
              </table>
            </div>
            <div class="student-pagination">
              <span>Page ${activePage} of ${totalPages}</span>
              <div class="student-pagination-actions">
                <button class="btn btn-secondary btn-small" type="button" ${activePage <= 1 ? 'disabled' : ''} onclick="window.changeStudentJournalPage(${activePage - 1})">Previous</button>
                <button class="btn btn-primary btn-small" type="button" ${activePage >= totalPages ? 'disabled' : ''} onclick="window.changeStudentJournalPage(${activePage + 1})">Next</button>
              </div>
            </div>
          </div>
        `;
      }
  return html;
}
