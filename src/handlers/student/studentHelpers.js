import { sanitizeHTML } from '../../utils/security.js?v=20261209_v32';
import { faIcon } from '../../utils/icons.js?v=20260922_v1';
import { readStudentHoursCache } from '../../storage/connectivityBridge.js?v=20261209_v29';
import { getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';



const STUDENT_DOCUMENTS = [
  'Application Letter',
  'Resume',
  'Barangay Clearance',
  'Police Clearance',
  "Mayor's Clearance",
  'Medical Certificate',
  'Parent Consent'
];


function getUser() {
  return window.currentUser || null;
}

function getDownloadUrl(file) {
  if (!file) return '#';
  const u = getUser();
  const appendActor = (baseUrl) => {
    if (!baseUrl) return baseUrl;
    let normalizedUrl = String(baseUrl);
    if (normalizedUrl.includes('api/download.php')) {
      normalizedUrl = normalizedUrl.replace('api/download.php?', 'api/files.php?action=download&').replace('api/download.php', 'api/files.php?action=download');
    }
    if (!normalizedUrl.includes('api/files.php')) return normalizedUrl;
    if (!u || !u.username || normalizedUrl.includes('actorUsername=')) return normalizedUrl;
    const sep = normalizedUrl.includes('?') ? '&' : '?';
    const role = encodeURIComponent(u.role || 'student');
    const actorUser = encodeURIComponent(u.username);
    const actorId = u.id ? `&actorId=${encodeURIComponent(u.id)}` : '';
    return `${normalizedUrl}${sep}actorUsername=${actorUser}&actorRole=${role}${actorId}`;
  };
  if (file.fileUrl) return getApiEndpoint(appendActor(file.fileUrl));
  if (file.id) return getApiEndpoint(appendActor(`api/files.php?action=download&id=${encodeURIComponent(file.id)}`));
  if (file.fileData) return file.fileData;
  if (!file.file_path) return '#';
  const storedName = String(file.file_path).split(/[/\\]/).pop();
  return getApiEndpoint(`uploads/${encodeURIComponent(u?.username || '')}/${encodeURIComponent(storedName)}`);
}

function getDocumentSummary(files) {
  const normDoc = (s) => String(s || '').toLowerCase().replace(/&#x27;|&#39;|&apos;/g, "'").replace(/[^a-z0-9]/g, '');
  return STUDENT_DOCUMENTS.map((name) => {
    const targetNorm = normDoc(name);
    const existing = Array.isArray(files)
      ? files.filter(file => {
          const raw = String(file.document_name || file.documentName || file.name || '');
          return raw.toLowerCase() === name.toLowerCase() || normDoc(raw) === targetNorm;
        })
      : [];
    
    
    if (existing.length > 1) {
      existing.sort((a, b) => {
        const vDiff = (Number(b.version) || 0) - (Number(a.version) || 0);
        if (vDiff !== 0) return vDiff;
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
    }

    let status = 'unsubmitted';
    if (existing.length > 0) {
      const latestFile = existing[0];
      const latestStatus = String(latestFile.status || '').toLowerCase().trim();
      
      if (latestStatus === 'approved') {
        status = 'approved';
      } else if (['rejected', 'needs revision', 'returned'].includes(latestStatus)) {
        status = 'rejected';
      } else if (existing.some(f => String(f.status || '').toLowerCase().trim() === 'approved')) {
        status = 'approved';
      } else if (existing.some(f => ['rejected', 'needs revision', 'returned'].includes(String(f.status || '').toLowerCase().trim()))) {
        status = 'rejected';
      } else {
        status = 'pending';
      }
    }
    const latest = existing[0] || null;
    return { id: slugify(name), name, uploaded: existing.length > 0, status, remarks: latest?.remarks || '', latest, files: existing };
  });
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function slugify(value) {
  return String(value || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function renderStudentLoadingState(title, subtitle) {
  return `
    <div class="student-loading-card">
      <div class="student-loading-icon">${faIcon('hourglass-half', 'solid')}</div>
      <h4>${sanitizeHTML(title)}</h4>
      <p>${sanitizeHTML(subtitle)}</p>
    </div>
  `;
}

function formatDate(value) {
  const date = new Date(value);
  return isNaN(date.getTime()) ? value : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(value) {
  const date = new Date(value);
  return isNaN(date.getTime()) ? value : date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function getHoursFromRecord(record) {
  if (!record) return 0;
  if (String(record.status || '').trim().toLowerCase() === 'absent') return 0;
  const isEarlyLeaveRec = Boolean(record.earlyLeave || record.early_leave || record.earlyLeaveReason || record.early_leave_reason || /\bearly leave\b/i.test(String(record.remarks || '')));
  const isTeacherVerified = String(record.teacherStatus || record.teacher_status || '').trim().toLowerCase() === 'verified';
  if (isEarlyLeaveRec && isTeacherVerified) return 8;
  if (record.hoursRendered !== undefined && record.hoursRendered !== null && !isNaN(Number(record.hoursRendered)) && Number(record.hoursRendered) > 0) {
    return Math.round(Number(record.hoursRendered) * 100) / 100;
  }
  if (!record.timeIn || !record.timeOut) return 0;
  const start = new Date(record.timeIn.includes('T') ? record.timeIn : `1970-01-01T${record.timeIn}`);
  const end = new Date(record.timeOut.includes('T') ? record.timeOut : `1970-01-01T${record.timeOut}`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return 0;
  const diff = Math.max(0, (end - start) / (1000 * 60 * 60));
  return Math.round(diff * 100) / 100;
}

function getStudentProgressMetrics(files, attendanceRecords, reports) {
  const user = getUser();
  const requiredHours = user?.config?.sections?.Attendance?.requiredHours || 80;
  const recHours = (attendanceRecords || []).reduce((sum, rec) => sum + getHoursFromRecord(rec), 0);
  const bridgeHours = readStudentHoursCache(user?.username);
  const completedHours = Math.max(recHours, bridgeHours);
  const remainingHours = Math.max(requiredHours - completedHours, 0);
  const attendanceStatus = (completedHours >= requiredHours && completedHours > 0) 
    ? 'Complete' 
    : (completedHours > 0 ? 'Ongoing' : 'Not Started');

  const documents = getDocumentSummary(files);
  const totalDocs = documents.length || STUDENT_DOCUMENTS.length;
  const uploadedDocs = documents.filter(item => item.uploaded).length;
  const documentComplete = totalDocs > 0 ? Math.round((uploadedDocs / totalDocs) * 100) : 0;
  const attendanceProgress = requiredHours > 0 ? Math.min(100, Math.round((completedHours / requiredHours) * 100)) : 0;
  const accomplishmentComplete = Math.min(100, Math.round(((reports || []).length / 10) * 100));

  return {
    requiredHours,
    completedHours: Math.round(completedHours * 10) / 10,
    remainingHours: Math.round(remainingHours * 10) / 10,
    attendanceStatus,
    documentComplete,
    attendanceProgress,
    accomplishmentComplete,
    documentsUploaded: uploadedDocs,
    documentsTotal: totalDocs,
    reportsSubmitted: (reports || []).length
  };
}

function getStudentKpis(files, attendanceRecords, reports) {
  const progress = getStudentProgressMetrics(files, attendanceRecords, reports);
  return [
    { label: 'Total Required Hours', value: `${progress.requiredHours}h` },
    { label: 'Hours Completed', value: `${progress.completedHours}h` },
    { label: 'Remaining Hours', value: `${progress.remainingHours}h` },
    { label: 'Attendance Status', value: progress.attendanceStatus }
  ];
}

function renderProgressBar(label, value, color) {
  const num = typeof value === 'number' && !isNaN(value) ? Math.min(Math.max(Math.round(value), 0), 100) : 0;
  return `
    <div class="progress-group" style="margin-bottom:14px;">
      <div class="progress-label" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; font-size:14px; color:#334155;">
        <span style="font-weight:500;">${sanitizeHTML(label)}</span>
        <strong style="font-weight:700; color:#1e293b;">${num}%</strong>
      </div>
      <div class="progress-track" style="background:#e2e8f0; height:8px; border-radius:999px; overflow:hidden;">
        <div class="progress-fill" style="width: ${num}%; background: ${color}; height:100%; border-radius:999px; transition:width 0.3s ease;"></div>
      </div>
    </div>
  `;
}

function getJournalStatusBadge(status) {
  const normalized = String(status || 'pending').toLowerCase();
  if (normalized === 'approved') return 'student-badge-success';
  if (normalized === 'rejected') return 'student-badge-danger';
  if (normalized === 'returned') return 'student-badge-info';
  return 'student-badge-warning';
}

function getJournalStatusLabel(status) {
  const normalized = String(status || 'pending').toLowerCase();
  if (normalized === 'approved') return 'Approved';
  if (normalized === 'rejected') return 'Rejected';
  if (normalized === 'returned') return 'Returned';
  if (normalized === 'submitted') return 'Submitted';
  return 'Pending';
}

function getJournalStats(entries) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const approved = safeEntries.filter(entry => String(entry.status || '').toLowerCase() === 'approved').length;
  const pending = safeEntries.filter(entry => ['pending', 'submitted', 'returned'].includes(String(entry.status || '').toLowerCase())).length;
  const hours = safeEntries.reduce((sum, entry) => sum + (Number(entry.hoursRendered) || 0), 0);
  return { total: safeEntries.length, approved, pending, hours };
}


export function getLocalDateYYYYMMDD(dateObj = new Date()) {
  if (typeof window !== 'undefined' && typeof window.getPhilippinesDateString === 'function') {
    const p = window.getPhilippinesDateString();
    if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
  }
  const d = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function normalizeTimeToHHMM(val) {
  if (!val) return '';
  const raw = String(val).trim();
  if (!raw || raw === '--:--' || raw === '00:00:00' || raw === '00:00') return '';

  const ampmMatch = raw.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)\b/i);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = parseInt(ampmMatch[2], 10);
    const mer = ampmMatch[3].toUpperCase();
    if (mer === 'PM' && h < 12) h += 12;
    if (mer === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  if (raw.includes('T')) {
    const d = new Date(raw);
    if (!isNaN(d.getTime())) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    const afterT = raw.split('T')[1] || '';
    const mT = afterT.match(/^(\d{1,2}):(\d{2})/);
    if (mT) return `${mT[1].padStart(2, '0')}:${mT[2]}`;
  }

  const spaceTimeMatch = raw.match(/^\d{4}-\d{2}-\d{2}\s+(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (spaceTimeMatch) {
    return `${spaceTimeMatch[1].padStart(2, '0')}:${spaceTimeMatch[2]}`;
  }

  const hhmmMatch = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (hhmmMatch) {
    return `${hhmmMatch[1].padStart(2, '0')}:${hhmmMatch[2]}`;
  }

  return '';
}

export function getHoursFromRange(timeIn, timeOut) {
  const normIn = normalizeTimeToHHMM(timeIn);
  const normOut = normalizeTimeToHHMM(timeOut);
  if (!normIn || !normOut) return 0;

  const [inH, inM] = normIn.split(':').map(Number);
  const [outH, outM] = normOut.split(':').map(Number);
  if ([inH, inM, outH, outM].some(n => Number.isNaN(n))) return 0;

  const startMins = inH * 60 + inM;
  const endMins = outH * 60 + outM;
  if (endMins <= startMins) return 0;

  let totalMins = endMins - startMins;
  const lunchStart = 12 * 60;
  const lunchEnd = 13 * 60;
  if (startMins < lunchStart && endMins > lunchStart) {
    const overlap = Math.min(endMins, lunchEnd) - Math.max(startMins, lunchStart);
    if (overlap > 0) totalMins = Math.max(0, totalMins - overlap);
  }

  const hours = Math.min(8, totalMins / 60);
  return Math.round(hours * 100) / 100;
}

export function resolveAttendanceShiftInfo(records, openAttendance, targetDate) {
  const safeDate = String(targetDate || '').slice(0, 10);
  if (!safeDate) {
    return { record: null, timeIn: '', timeOut: '', hoursRendered: 0, isClockedIn: false, isShiftFinished: false };
  }

  const normalizeRecDate = (rec) => {
    const raw = String(rec?.date || rec?.shiftDate || rec?.shift_date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    const tIn = String(rec?.timeIn || rec?.time_in || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(tIn)) return tIn.slice(0, 10);
    return raw;
  };

  const cleanShiftTime = (val) => {
    const raw = String(val ?? '').trim();
    if (!raw || raw === '--' || raw === '—' || raw.toLowerCase() === 'null' || raw === '00:00' || raw === '00:00:00') {
      return '';
    }
    const hhmm = normalizeTimeToHHMM(raw);
    return hhmm && hhmm !== '00:00' ? hhmm : '';
  };

  const allCandidates = [...(Array.isArray(records) ? records : [])];
  if (openAttendance) allCandidates.push(openAttendance);

  const validRecords = allCandidates.filter(r => {
    if (!r) return false;
    const st = String(r.status || '').trim().toLowerCase();
    if (['absent', 'unexcused', 'make-up duty'].includes(st)) return false;
    return normalizeRecDate(r) === safeDate;
  });

  const pickTimes = (r) => {
    const tIn = cleanShiftTime(r.timeIn || r.time_in || r.amTimeIn || r.am_time_in || r.pmTimeIn || r.pm_time_in || r.timeInFormatted);
    const tOut = cleanShiftTime(r.timeOut || r.time_out || r.pmTimeOut || r.pm_time_out || r.amTimeOut || r.am_time_out || r.timeOutFormatted);
    return { tIn, tOut };
  };

  const chosen = validRecords.find(r => {
    const { tIn, tOut } = pickTimes(r);
    return Boolean(tIn && tOut);
  }) || validRecords.find(r => Boolean(pickTimes(r).tIn)) || null;

  if (!chosen) {
    return { record: null, timeIn: '', timeOut: '', hoursRendered: 0, isClockedIn: false, isShiftFinished: false };
  }

  const { tIn, tOut } = pickTimes(chosen);
  const isClockedIn = Boolean(tIn);
  const isShiftFinished = Boolean(tIn && tOut);
  const recHours = getHoursFromRecord(chosen);
  const hrs = isShiftFinished
    ? (recHours > 0 ? Math.round(recHours * 100) / 100 : getHoursFromRange(tIn, tOut))
    : 0;

  return { record: chosen, timeIn: tIn, timeOut: tOut, hoursRendered: hrs, isClockedIn, isShiftFinished };
}

export function syncSharedAttendanceRecord(record) {
  try {
    const raw = localStorage.getItem('capstone_attendance_records');
    let records = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(records)) records = [];
    const idx = records.findIndex(r => String(r.id) === String(record.id) || (r.username === record.username && r.date === record.date && !r.timeOut));
    if (idx >= 0) {
      records[idx] = { ...records[idx], ...record };
    } else {
      records.push(record);
    }
    localStorage.setItem('capstone_attendance_records', JSON.stringify(records));
  } catch (e) {}
}

export async function checkStudentCompliance(username) {
  try {
    const res = await fetch('api/compliance.php?username=' + encodeURIComponent(username || ''));
    const json = await res.json();
    if (json.success) {
      window.__studentCompliant = true;
      window.__studentComplianceMissing = json.data?.missing || [];
      window.__studentComplianceApproved = json.data?.approved || 0;
      window.__studentComplianceTotal = json.data?.total || 11;
      return true;
    }
  } catch (e) {
    window.__studentCompliant = true;
  }
  return true;
}
window.checkStudentCompliance = checkStudentCompliance;

export function areAllRequirementsApproved(files) {
  let fileList = (Array.isArray(files) && files.length > 0) ? files : window.studentFiles;
  if (!Array.isArray(fileList) || !fileList.length) {
    try {
      const u = window.currentUser?.username;
      if (u) {
        const raw = localStorage.getItem(`student_${u}_files`);
        if (raw) fileList = JSON.parse(raw);
      }
    } catch (e) {}
  }
  const docs = getDocumentSummary(fileList || []);
  if (!docs.length) return false;
  return docs.every(doc => doc.status === 'approved');
}
window.areAllRequirementsApproved = areAllRequirementsApproved;

export function areAllRequirementsSubmitted(files) {
  let fileList = (Array.isArray(files) && files.length > 0) ? files : window.studentFiles;
  if (!Array.isArray(fileList) || !fileList.length) {
    try {
      const u = window.currentUser?.username;
      if (u) {
        const raw = localStorage.getItem(`student_${u}_files`);
        if (raw) fileList = JSON.parse(raw);
      }
    } catch (e) {}
  }
  const docs = getDocumentSummary(fileList || []);
  if (!docs.length) return false;
  return docs.every(doc => doc.uploaded);
}
window.areAllRequirementsSubmitted = areAllRequirementsSubmitted;

function isPresentShiftRecord(r) {
  if (!r) return false;
  const st = String(r.status || '').trim().toLowerCase();
  if (['absent', 'unexcused', 'excused', 'make-up duty', 'make-up completed'].includes(st)) return false;
  const tIn = String(r.timeIn || r.time_in || '').trim();
  const hasRealIn = Boolean(tIn && tIn !== '00:00:00' && tIn !== '00:00' && tIn !== '--' && tIn !== '—' && tIn.toLowerCase() !== 'null');
  const hasAmPmIn = Boolean(r.amTimeIn || r.am_time_in || r.pmTimeIn || r.pm_time_in);
  return hasRealIn || hasAmPmIn;
}

function isCreditedExcusedAbsence(r) {
  if (!r) return false;
  const st = String(r.status || '').trim().toLowerCase();
  const isExcusedOrCompleted = st === 'excused' || st === 'make-up completed';
  const isVerified = Boolean(r.verified || String(r.teacherStatus || r.teacher_status || '').trim().toLowerCase() === 'verified' || isExcusedOrCompleted);
  const hrs = Number(r.hoursRendered ?? r.hours_rendered ?? r.hours ?? 0);
  return isExcusedOrCompleted && isVerified && hrs > 0;
}

function isProgressionDayRecord(r) {
  return isPresentShiftRecord(r) || isCreditedExcusedAbsence(r);
}

export function getCurrentImmersionDay(attendanceRecords, reports) {
  const records = Array.isArray(attendanceRecords) ? attendanceRecords : (studentState?.attendanceRecords || []);
  const repList = Array.isArray(reports) ? reports : (studentState?.reports || []);

  // Count present shift dates AND teacher-credited Excused absences (e.g. 8h credited).
  // Uncredited absences / Make-up Duty (0h) do NOT advance the unlocked day.
  const progressionRecords = records.filter(isProgressionDayRecord);
  const shiftDates = Array.from(new Set(
    progressionRecords.map(r => String(r.date || r.shiftDate || r.shift_date || '').trim().slice(0, 10)).filter(Boolean)
  )).sort();

  // Journal report day numbers
  const repDayNumbers = repList.map(r => Number(r.dayNumber || r.day_number)).filter(n => n >= 1 && n <= 10);
  const maxRepDay = repDayNumbers.length > 0 ? Math.max(...repDayNumbers) : 0;

  const todayStr = (typeof window.getPhilippinesDateString === 'function')
    ? window.getPhilippinesDateString()
    : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

  // If there are no progression shift dates and no reports, it is Day 1
  if (shiftDates.length === 0 && maxRepDay === 0) {
    return 1;
  }

  // If today is a present shift date, Day N unlocks on the N-th progression day
  const isPresentToday = records.some(r => {
    if (!r) return false;
    const d = String(r.date || r.shiftDate || r.shift_date || '').trim().slice(0, 10);
    return d === todayStr && isPresentShiftRecord(r);
  });
  const todayIndex = shiftDates.indexOf(todayStr);
  if (isPresentToday && todayIndex !== -1) {
    return Math.min(Math.max(todayIndex + 1, maxRepDay > todayIndex ? maxRepDay : (todayIndex + 1)), 10);
  }

  // Count completed progression shifts (completed present shifts + teacher-credited excused absences)
  const completedShifts = progressionRecords.filter(r => isCreditedExcusedAbsence(r) || Boolean(r.timeOut || r.time_out) || Number(r.hoursRendered || r.hours || 0) > 0);
  const completedDates = new Set(
    completedShifts.map(r => String(r.date || r.shiftDate || r.shift_date || '').trim().slice(0, 10)).filter(Boolean)
  );
  const completedCount = Math.max(completedDates.size, maxRepDay);

  // If today is an uncredited absence (Absent / Make-up Duty), do not unlock a new day today
  const isUncreditedAbsentToday = records.some(r => {
    if (!r) return false;
    const d = String(r.date || r.shiftDate || r.shift_date || '').trim().slice(0, 10);
    return d === todayStr && !isProgressionDayRecord(r);
  });
  if (isUncreditedAbsentToday) {
    return Math.min(Math.max(completedCount, 1), 10);
  }

  // Today is a new day before timing in (or today itself was excused/credited): upcoming day is completedCount + 1
  return Math.min(Math.max(completedCount + 1, 1), 10);
}
window.getCurrentImmersionDay = getCurrentImmersionDay;

/**
 * Return student-facing coordinator remarks for a document, suppressing generic
 * default approval boilerplate while keeping explicit or rejection feedback.
 */
export function getDisplayDocumentRemarks(rawRemarks, { isRejected = false, includePendingFallback = false } = {}) {
  const clean = String(rawRemarks || '').trim();
  const isGenericApproved = /^approved by advisory teacher(\s*\/\s*coordinator)?\.?$/i.test(clean);
  if (clean && !isGenericApproved) {
    return clean;
  }
  if (isRejected) {
    return 'Revision requested by coordinator. Please review requirement guidelines and re-upload.';
  }
  return includePendingFallback ? 'No coordinator remarks provided yet.' : '';
}

export function getStudentRenderedHours(attendanceRecords, portfolioData = null) {
  const user = getUser();
  const recHours = (Array.isArray(attendanceRecords) ? attendanceRecords : []).reduce((sum, rec) => sum + getHoursFromRecord(rec), 0);
  const pHours = Number(portfolioData?.attendance?.totalHours ?? portfolioData?.summary?.hoursCompleted ?? 0) || 0;
  const bridgeHours = readStudentHoursCache(user?.username);
  return Math.round(Math.max(recHours, pHours, bridgeHours) * 100) / 100;
}

export function resolveJournalDayNumber(entry, attendanceRecords = [], existingReports = [], fallbackCurrentDay = 1) {
  const explicitDay = Number(entry?.dayNumber || entry?.day_number);
  if (Number.isFinite(explicitDay) && explicitDay >= 1 && explicitDay <= 10) {
    return Math.trunc(explicitDay);
  }
  const entryDate = String(entry?.date || entry?.journal_date || '').trim().slice(0, 10);
  if (entryDate && Array.isArray(attendanceRecords) && attendanceRecords.length > 0) {
    const validShiftDates = Array.from(new Set(
      attendanceRecords
        .filter(isProgressionDayRecord)
        .map(r => String(r.date || r.shiftDate || r.shift_date || '').trim().slice(0, 10))
        .filter(Boolean)
    )).sort();
    const idx = validShiftDates.indexOf(entryDate);
    if (idx !== -1) {
      return Math.min(Math.max(idx + 1, 1), 10);
    }
  }
  if (entryDate && Array.isArray(existingReports) && existingReports.length > 0) {
    const matched = existingReports.find(r => String(r?.date || r?.journal_date || '').trim().slice(0, 10) === entryDate);
    const matchedDay = Number(matched?.dayNumber || matched?.day_number);
    if (Number.isFinite(matchedDay) && matchedDay >= 1 && matchedDay <= 10) {
      return Math.trunc(matchedDay);
    }
  }
  const cur = Number(fallbackCurrentDay);
  return Math.min(Math.max(Number.isFinite(cur) && cur >= 1 ? Math.trunc(cur) : 1, 1), 10);
}

export function buildStudentDocumentPreviewModalHtml({ file, docName }) {
  const fileName = file.file_name || file.fileName || file.name || 'document';
  const url = getDownloadUrl(file) || '#';
  const mime = String(file.fileType || file.file_type || '').toLowerCase();
  const ext = String(fileName).includes('.') ? String(fileName).split('.').pop().toLowerCase() : '';
  const isImage = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) || mime.startsWith('image/') || url.startsWith('data:image/');
  const isPdf = ext === 'pdf' || mime === 'application/pdf' || url.startsWith('data:application/pdf');
  const version = file.version || 1;
  const uploadDate = (file.uploadedAt || file.uploaded_at || file.created_at) ? formatDate(file.uploadedAt || file.uploaded_at || file.created_at) : 'Recently uploaded';
  const rawStatus = String(file.status || 'pending').toLowerCase().trim();
  const isApproved = rawStatus === 'approved';
  const isRejected = ['rejected', 'returned', 'needs revision', 'denied'].includes(rawStatus);
  const statusBadgeClass = isApproved ? 'student-badge-success' : isRejected ? 'student-badge-danger' : 'student-badge-warning';
  const statusText = isApproved ? 'Approved' : isRejected ? (rawStatus === 'returned' ? 'Resubmission Required' : 'Returned / Denied') : 'Pending Review';
  const remarks = (file.remarks || '').trim();
  const displayModalRemarks = getDisplayDocumentRemarks(remarks, { isRejected, includePendingFallback: !isApproved });
  const resolvedDocTitle = file.document_name || file.documentName || docName;

  let previewContent = '';
  if (url !== '#' && isImage) {
    previewContent = `
      <div class="student-doc-preview-box">
        <img src="${sanitizeHTML(url)}" alt="${sanitizeHTML(fileName)}" style="max-width:100%; max-height:460px; object-fit:contain; border-radius:6px; display:block;"
             onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='block';" />
        <div style="display:none; padding:28px 16px; text-align:center;">
          <i class="fa-solid fa-file-image" style="font-size:40px; color:#64748b; margin-bottom:8px;"></i>
          <p style="margin:0 0 4px 0; font-weight:600; font-size:15.5px;">${sanitizeHTML(fileName)}</p>
          <p class="muted" style="margin:0; font-size:14px;">Unable to load inline image preview. Use Open Full File or Download below.</p>
        </div>
      </div>
    `;
  } else if (url !== '#' && isPdf) {
    const pdfSrc = url.startsWith('data:') ? url : `${url}${url.includes('#') ? '' : '#toolbar=1&navpanes=0'}`;
    previewContent = `
      <div class="student-doc-preview-box student-doc-preview-pdf">
        <iframe src="${sanitizeHTML(pdfSrc)}" style="width:100%; height:480px; border:none; background:#ffffff; border-radius:6px;" title="Document Preview"></iframe>
      </div>
    `;
  } else {
    const fileIcon = isPdf ? 'fa-file-pdf' : isImage ? 'fa-file-image' : 'fa-file-lines';
    const iconColor = isPdf ? '#dc2626' : isImage ? '#16a34a' : '#2563eb';
    previewContent = `
      <div class="student-doc-preview-fallback">
        <i class="fa-solid ${fileIcon}" style="font-size:44px; color:${iconColor}; margin-bottom:10px;"></i>
        <p style="margin:0 0 4px 0; font-weight:700; font-size:15.5px;">${sanitizeHTML(fileName)}</p>
        <p class="muted" style="margin:0; font-size:14px;">
          ${url === '#' ? 'File source is not available offline.' : `Inline browser preview is not supported for .${sanitizeHTML(ext || 'file')} files. Use Open Full File or Download below.`}
        </p>
      </div>
    `;
  }

  return `
    <div class="student-doc-preview-modal space-y-4" style="padding:4px;">
      <div class="student-doc-preview-meta">
        <div>
          <h4 style="margin:0 0 4px 0; font-size:16.5px; font-weight:700;">${sanitizeHTML(resolvedDocTitle)} <span class="muted" style="font-size:13.5px; font-weight:500;">(v${version})</span></h4>
          <p class="muted" style="margin:0; font-size:14px;"><i class="fa-regular fa-calendar"></i> Uploaded: <strong>${sanitizeHTML(uploadDate)}</strong> &bull; File: <strong>${sanitizeHTML(fileName)}</strong></p>
        </div>
        <div>
          <span class="student-badge ${statusBadgeClass}">${sanitizeHTML(statusText)}</span>
        </div>
      </div>

      ${previewContent}

      ${displayModalRemarks ? `
      <div class="student-doc-preview-remarks" style="background:${isRejected ? '#fef2f2' : isApproved ? '#f0fdf4' : '#f8fafc'}; padding:12px 14px; border-radius:8px; border:1px solid ${isRejected ? '#fecaca' : isApproved ? '#bbf7d0' : '#e2e8f0'}; font-size:14.5px; margin:10px 0;">
        <p style="margin:0 0 4px 0; font-weight:600; color:${isRejected ? '#991b1b' : isApproved ? '#166534' : '#334155'};"><i class="fa-solid fa-comment-dots" style="color:${isRejected ? '#ef4444' : isApproved ? '#16a34a' : '#64748b'};"></i> Coordinator Remarks:</p>
        <p style="margin:0; color:${isRejected ? '#7f1d1d' : isApproved ? '#14532d' : '#475569'}; font-style:italic;">${sanitizeHTML(displayModalRemarks)}</p>
      </div>
      ` : ''}

      <div class="student-doc-preview-actions">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${url !== '#' ? `
            <a href="${sanitizeHTML(url)}" target="_blank" rel="noopener" class="btn btn-secondary btn-small" style="display:inline-flex; align-items:center; gap:6px; text-decoration:none;">
              <i class="fa-solid fa-arrow-up-right-from-square"></i> Open Full File
            </a>
            <a href="${sanitizeHTML(url)}" download="${sanitizeHTML(fileName)}" class="btn btn-secondary btn-small" style="display:inline-flex; align-items:center; gap:6px; text-decoration:none;">
              <i class="fa-solid fa-download"></i> Download
            </a>
          ` : ''}
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${(file.id && !isApproved) ? `
            <button type="button" class="btn btn-danger btn-small" onclick="window.unsubmitDocument(${file.id}, '${sanitizeHTML(resolvedDocTitle).replace(/'/g, "\\'")}');" style="display:inline-flex; align-items:center; gap:6px; background:#ef4444; color:#fff; border:none; cursor:pointer;">
              <i class="fa-solid fa-trash-can"></i> Unsubmit
            </button>
          ` : ''}
          ${!isApproved ? `
            <label class="btn btn-primary btn-small" style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; margin:0;" title="Select a file to replace this document">
              <i class="fa-solid fa-cloud-arrow-up"></i> ${isRejected ? 'Resubmit Document' : 'Replace File'}
              <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" onchange="window.replaceStudentDocumentFile(this, '${sanitizeHTML(resolvedDocTitle).replace(/'/g, "\\'")}', ${file.id || 'null'})" />
            </label>
          ` : ''}
          <button type="button" class="btn btn-secondary btn-small" onclick="closeModal()">Close</button>
        </div>
      </div>
    </div>
  `;
}

export {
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
  getJournalStats
};
