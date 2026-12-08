import { sanitizeHTML } from '../../utils/security.js?v=20261208_v1';
import { renderThemeSettingsCard } from '../../utils/theme.js?v=20261205_v9';
import { faIcon, avatarDataUri } from '../../utils/icons.js?v=20260921_v2';
import { getApiEndpoint } from '../../storage/apiClient.js?v=20260921_v2';
import { getAnnouncementsForRole } from '../../storage/announcementStorage.js?v=20261128_v7';
import { getSupervisorKpis } from '../../storage/supervisorStorage.js?v=20261208_v2';
import { supervisorState } from './supervisorState.js?v=20261207_v24';
import { renderSupervisorIdVerificationSheet } from './supervisorIdVerificationSheet.js?v=20261206_v15';
import { renderUnifiedProfilePage } from '../../components/profileEditor.js?v=20261208_v1';
import { collectSchoolYearOptions, resolveRecordSchoolYear, matchesYearFilter, renderYearOptionsHtml } from '../../utils/yearFilter.js?v=20261207_v24';

function renderSectionShell(title, intro, content) {
  return `
    <div class="supervisor-shell">
      ${intro ? `<p class="section-intro">${sanitizeHTML(intro)}</p>` : ''}
      ${content}
    </div>
  `;
}

function renderKpiCard(icon, label, value, detail = '', tone = 'primary') {
  return `
    <article class="supervisor-kpi-card ${sanitizeHTML(tone)}">
      <div class="supervisor-kpi-icon">${faIcon(icon, 'solid')}</div>
      <div class="supervisor-kpi-body">
        <p class="supervisor-kpi-label">${sanitizeHTML(label)}</p>
        <h4>${sanitizeHTML(String(value))}</h4>
        ${detail ? `<p class="supervisor-kpi-detail">${sanitizeHTML(detail)}</p>` : ''}
      </div>
    </article>
  `;
}

function renderStatusBadge(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'approved' || normalized === 'completed' || normalized === 'sealed' || normalized === 'present' || normalized === 'verified') {
    return `<span class="supervisor-badge supervisor-badge-success">${sanitizeHTML(status)}</span>`;
  }
  if (normalized === 'pending' || normalized === 'pending review' || normalized === 'in progress' || normalized === 'active' || normalized === 'late' || normalized === 'assigned') {
    return `<span class="supervisor-badge supervisor-badge-warning">${sanitizeHTML(status)}</span>`;
  }
  if (normalized === 'flagged' || normalized === 'rejected' || normalized === 'returned' || normalized === 'unassigned') {
    return `<span class="supervisor-badge supervisor-badge-danger">${sanitizeHTML(status)}</span>`;
  }
  return `<span class="supervisor-badge supervisor-badge-info">${sanitizeHTML(status)}</span>`;
}

function renderGeofenceIndicator(alert) {
  if (!alert) {
    return `<span class="supervisor-geofence-ok" style="display:inline-flex; align-items:center; gap:4px; color:#15803d; font-size:13.5px; font-weight:600;">${faIcon('location-dot', 'solid')} In Range</span>`;
  }
  return `<span class="supervisor-geofence-alert" style="display:inline-flex; align-items:center; gap:4px; color:#b91c1c; font-size:13.5px; font-weight:600;">${faIcon('triangle-exclamation', 'solid')} Geofence Alert</span>`;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return isNaN(date.getTime()) ? value : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function getStudentById(studentId) {
  return supervisorState.students.find((s) => String(s.id) === String(studentId) || String(s.dbId) === String(studentId)) || null;
}

function getAppraisalForStudent(studentId) {
  return supervisorState.appraisals.find((a) => String(a.studentId) === String(studentId) || String(a.studentDbId) === String(studentId)) || null;
}

function getDtrForStudent(studentId) {
  const normId = String(studentId || '').replace(/^st-/, '').toLowerCase();
  const targetStudent = supervisorState.students.find((s) => String(s.id) === String(studentId) || String(s.dbId) === normId);
  const targetName = targetStudent?.name?.toLowerCase();
  return supervisorState.dtrRecords.filter((r) => {
    if (String(r.studentId) === String(studentId)) return true;
    const rNorm = String(r.studentId || '').replace(/^st-/, '').toLowerCase();
    if (rNorm && rNorm === normId) return true;
    if (targetName && String(r.studentName || '').toLowerCase() === targetName) return true;
    return false;
  });
}

function getJournalsForStudent(studentId) {
  const normId = String(studentId || '').replace(/^st-/, '').toLowerCase();
  const targetStudent = supervisorState.students.find((s) => String(s.id) === String(studentId) || String(s.dbId) === normId);
  const targetName = targetStudent?.name?.toLowerCase();
  const targetUsername = targetStudent?.username?.toLowerCase();
  return supervisorState.journals.filter((j) => {
    if (String(j.studentId) === String(studentId)) return true;
    const jNorm = String(j.studentId || '').replace(/^st-/, '').toLowerCase();
    if (jNorm && jNorm === normId) return true;
    if (targetName && String(j.studentName || '').toLowerCase() === targetName) return true;
    if (targetUsername && String(j.username || '').toLowerCase() === targetUsername) return true;
    return false;
  });
}

function getMilestonesForStudent(studentId) {
  return supervisorState.milestones.filter((m) => String(m.studentId) === String(studentId));
}

function renderDashboardOverview(currentUser) {
  if (!currentUser || currentUser.role !== 'supervisor') return '';
  const kpis = getSupervisorKpis(supervisorState.students, supervisorState.dtrRecords, supervisorState.journals, supervisorState.milestones, supervisorState.appraisals);
  const welcome = currentUser.config?.sections?.['Dashboard Overview']?.welcome || currentUser.config?.sections?.['Dashboard']?.welcome || {};
  const currentCompany = currentUser.companyAssignment || currentUser.company || welcome.company || '';
  const isSupervisorVerified = Boolean(
    currentUser.idVerified || 
    currentUser.verified || 
    currentUser.id_verification_status === 'verified' || 
    window.__supervisorVerificationState?.status === 'verified'
  );

  // Calculate "Students Needing Attention" items
  const attentionItems = [];

  // 0. Pending MOA receipts for this company
  const pendingMoas = (supervisorState.moaSubmissions || []).filter(m => String(m.status || '').toLowerCase() !== 'received');
  if (pendingMoas.length > 0) {
    attentionItems.push({
      student: currentCompany || 'Partner Company',
      type: 'moa',
      title: `${pendingMoas.length} MOA${pendingMoas.length > 1 ? 's' : ''} Pending Receipt`,
      detail: `A Memorandum of Agreement was sent to ${sanitizeHTML(currentCompany || 'your company')} and awaits confirmation of receipt.`,
      actionLabel: 'View & Receive MOA',
      actionFn: "window.supervisorNavigate('MOA')",
      icon: 'file-contract',
      badgeClass: 'supervisor-badge-warning'
    });
  }

  // 1. Pending DTR records
  const pendingDtrGroup = {};
  supervisorState.dtrRecords.forEach(r => {
    if (String(r.verificationStatus || '').toLowerCase() === 'pending') {
      const sName = r.studentName || 'Student Intern';
      pendingDtrGroup[sName] = (pendingDtrGroup[sName] || 0) + 1;
    }
  });
  Object.entries(pendingDtrGroup).forEach(([sName, count]) => {
    attentionItems.push({
      student: sName,
      type: 'dtr',
      title: `${count} Unverified DTR Shift Log${count > 1 ? 's' : ''}`,
      detail: `Shift logs submitted by ${sanitizeHTML(sName)} require supervisor verification to credit hours.`,
      actionLabel: 'Verify DTR',
      actionFn: "window.supervisorFilterDtrForStudent('')",
      icon: 'clipboard-check',
      badgeClass: 'supervisor-badge-warning'
    });
  });

  // 2. Pending Journals
  const pendingJournalGroup = {};
  supervisorState.journals.forEach(j => {
    if (String(j.status || '').toLowerCase() === 'pending' || !j.guidanceRemarks) {
      const sName = j.studentName || 'Student Intern';
      pendingJournalGroup[sName] = (pendingJournalGroup[sName] || 0) + 1;
    }
  });
  Object.entries(pendingJournalGroup).forEach(([sName, count]) => {
    attentionItems.push({
      student: sName,
      type: 'journal',
      title: `${count} Journal Log${count > 1 ? 's' : ''} Awaiting Feedback`,
      detail: `${sanitizeHTML(sName)} submitted daily learning entries awaiting supervisor remarks.`,
      actionLabel: 'Review Journal',
      actionFn: "window.supervisorNavigate('Accomplishment Report')",
      icon: 'book-open',
      badgeClass: 'supervisor-badge-info'
    });
  });

  // 3. Students ready for 60% Evaluation (only unlocked once learner completes everything)
  supervisorState.students.forEach(s => {
    const ap = supervisorState.appraisals.find(a => String(a.studentId) === String(s.id) || a.studentName === s.name);
    if (s.evaluationEligible === true && (!ap || ap.status !== 'sealed')) {
      attentionItems.push({
        student: s.name,
        type: 'appraisal',
        title: 'All Requirements Completed — 60% Evaluation Ready',
        detail: `DepEd 60% performance evaluation for ${sanitizeHTML(s.name)} is unlocked and ready to be conducted.`,
        actionLabel: 'Evaluate Trainee',
        actionFn: `window.supervisorOpenAppraisal('${sanitizeHTML(s.id)}')`,
        icon: 'clipboard-user',
        badgeClass: 'supervisor-badge-primary'
      });
    }
  });

  const content = `
    <section class="supervisor-grid supervisor-dashboard-grid" style="gap: 16px;">
      <!-- 1. Company Header Card -->
      <article class="supervisor-card full-width" style="padding: 24px 28px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.12); border-left: 5px solid #3b82f6; background: linear-gradient(180deg, #182f4c 0%, #152a45 100%); box-shadow: 0 4px 20px -4px rgba(15, 23, 42, 0.2); color: #ffffff; grid-column: span 12;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 20px;">
          <div style="flex: 1; min-width: 280px;">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px; flex-wrap: wrap;">
              <span style="display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #93c5fd; background: rgba(59, 130, 246, 0.18); border: 1px solid rgba(59, 130, 246, 0.35); padding: 3px 10px; border-radius: 6px;">
                ${faIcon('building-user', 'solid')} Industry Partner Workspace
              </span>
              ${isSupervisorVerified ? `
                <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: #a7f3d0; font-weight: 600; background: rgba(16, 185, 129, 0.18); border: 1px solid rgba(16, 185, 129, 0.35); padding: 3px 10px; border-radius: 6px;">
                  ${faIcon('circle-check', 'solid')} Verified Supervisor
                </span>
              ` : `
                <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: #fde68a; font-weight: 600; background: rgba(245, 158, 11, 0.18); border: 1px solid rgba(245, 158, 11, 0.35); padding: 3px 10px; border-radius: 6px;">
                  ${faIcon('clock', 'solid')} Accreditation Active
                </span>
              `}
            </div>
            <h3 style="margin: 0 0 6px 0; font-size: 22px; font-weight: 700; color: #ffffff; letter-spacing: -0.01em;">
              ${sanitizeHTML(currentCompany)} — Immersion Supervision
            </h3>
            <p style="margin: 0; font-size: 15px; color: #cbd5e1; line-height: 1.5;">
              Supervisor: <strong style="color: #ffffff;">${sanitizeHTML(currentUser.displayName || welcome.name || 'Mr. Supervisor')}</strong> &bull; Location: <span style="color: #94a3b8;">${sanitizeHTML(welcome.companyAddress || 'Cagayan de Oro City')}</span> &bull; Sector: <span style="color: #94a3b8;">${sanitizeHTML(welcome.industry || 'Information Technology')}</span>
            </p>
          </div>
          <div style="display: flex; gap: 12px; align-items: center; background: rgba(255, 255, 255, 0.08); padding: 12px 18px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.12); flex-shrink: 0;">
            <div style="width: 44px; height: 44px; border-radius: 10px; background: #2563eb; color: #ffffff; display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.35);">
              ${faIcon('building', 'solid')}
            </div>
            <div>
              <span style="font-size: 13px; color: #94a3b8; font-weight: 600; text-transform: uppercase; display: block;">Host Company</span>
              <strong style="font-size: 15.5px; color: #ffffff; display: block;">${sanitizeHTML(currentCompany)}</strong>
            </div>
          </div>
        </div>
      </article>

      <!-- 2. Dashboard Section Title -->
      <div class="supervisor-dashboard-subhead" style="display: flex; align-items: center; justify-content: space-between; grid-column: span 12; margin: 4px 0 0 0;">
        <h2 style="font-size: 20px; font-weight: 700; color: #1e293b; margin: 0; letter-spacing: -0.01em;">Dashboard Overview</h2>
        <span class="badge badge-primary" style="text-transform: uppercase; font-size: 13px; font-weight: 700; letter-spacing: 0.05em; padding: 4px 12px; border-radius: 999px;">Industry Supervisor</span>
      </div>

      <!-- 3. Four Core Summary Cards -->
      <div class="supervisor-kpi-grid">
        ${renderKpiCard('users', 'Assigned Interns', kpis.assignedInterns, 'Total trainees deployed to company', 'primary')}
        ${renderKpiCard('user-clock', 'Currently On Immersion', kpis.onImmersion, 'Students who timed-in today', 'success')}
        ${renderKpiCard('hourglass-end', 'Completed 80 Hours', kpis.completed80, 'Students who reached required hours', 'info')}
        ${renderKpiCard('clipboard-user', 'Pending Evaluations', kpis.pendingAppraisals, 'Waiting for 60% evaluation', 'danger')}
      </div>

      <!-- 4. Students Needing Attention Section -->
      <article class="supervisor-card" style="grid-column: span 12; padding: 20px 24px;">
        <div class="supervisor-card-header" style="margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid #f1f5f9;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <div style="width: 30px; height: 30px; border-radius: 6px; background: #fee2e2; color: #dc2626; display: flex; align-items: center; justify-content: center; font-size: 14.5px;">
              ${faIcon('bell', 'solid')}
            </div>
            <h4 style="margin: 0; font-size: 16px; font-weight: 700; color: #1e293b;">Students Needing Attention</h4>
          </div>
          <span class="supervisor-badge ${attentionItems.length ? 'supervisor-badge-warning' : 'supervisor-badge-success'}">
            ${attentionItems.length ? `${attentionItems.length} Action Items` : 'All Caught Up'}
          </span>
        </div>

        ${attentionItems.length ? `
          <div class="supervisor-dashboard-scroll" style="display: flex; flex-direction: column; gap: 10px;">
            ${attentionItems.map(item => `
              <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 12px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
                <div style="display: flex; align-items: center; gap: 12px; flex: 1; min-width: 240px;">
                  <div style="width: 36px; height: 36px; border-radius: 8px; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; font-size: 16px; flex-shrink: 0;">
                    ${faIcon(item.icon, 'solid')}
                  </div>
                  <div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                      <strong style="font-size: 15px; color: #0f172a;">${sanitizeHTML(item.student)}</strong>
                      <span class="supervisor-badge ${item.badgeClass}" style="font-size: 13px;">${item.title}</span>
                    </div>
                    <p style="margin: 3px 0 0 0; font-size: 14px; color: #64748b;">${item.detail}</p>
                  </div>
                </div>
                <button class="btn btn-primary btn-small" type="button" onclick="${item.actionFn}" style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; font-size: 13.5px;">
                  ${faIcon('arrow-right', 'solid')} ${sanitizeHTML(item.actionLabel)}
                </button>
              </div>
            `).join('')}
          </div>
        ` : `
          <div style="padding: 16px 20px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; display: flex; align-items: center; gap: 14px;">
            <div style="width: 36px; height: 36px; border-radius: 50%; background: #dcfce7; color: #15803d; display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0;">
              ${faIcon('circle-check', 'solid')}
            </div>
            <div>
              <strong style="font-size: 15px; color: #15803d; display: block;">All Trainees Up to Date!</strong>
              <p style="margin: 2px 0 0 0; font-size: 14px; color: #166534; line-height: 1.4;">
                All attendance shift logs have been verified and submitted journals have been reviewed. No immediate action required.
              </p>
            </div>
          </div>
        `}
      </article>

      <!-- 5. Cohort Completion Rate Card -->
      <article class="supervisor-card supervisor-completion-card" style="grid-column: span 12;">
        <div class="supervisor-card-header">
          <h4>${faIcon('chart-line', 'solid')} Cohort Completion Rate</h4>
          <span class="supervisor-badge supervisor-badge-primary">${sanitizeHTML(String(kpis.completionRate))}% Completed</span>
        </div>
        <div class="supervisor-progress-track">
          <div class="supervisor-progress-fill" style="width: ${Math.min(kpis.completionRate, 100)}%;"></div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px; font-size: 14px; color: #64748b;">
          <span>Progress toward DepEd 80-hour mandatory work immersion threshold</span>
          <strong>${kpis.completed80} of ${kpis.assignedInterns} Interns Completed</strong>
        </div>
      </article>

      <!-- 6. Institutional Announcements -->
      <article class="supervisor-card" style="grid-column: span 12;">
        <div class="supervisor-card-header">
          <h4>${faIcon('bullhorn', 'solid')} Institutional Announcements & Reminders</h4>
          <span class="supervisor-badge supervisor-badge-info">Target: Industry Supervisors</span>
        </div>
        <div class="supervisor-dashboard-scroll" style="display: flex; flex-direction: column; gap: 10px; margin-top: 10px;">
          ${(() => {
            const announcements = getAnnouncementsForRole('supervisor');
            if (!announcements.length) {
              return '<p class="supervisor-muted" style="margin: 0; padding: 12px 0;">No active announcements for industry supervisors at this time.</p>';
            }
            return announcements.map(item => {
              const safeImg = item.imageData && String(item.imageData).startsWith('data:image/') ? item.imageData : '';
              return `
              <div style="padding: 12px 14px; background: #f8fafc; border-radius: 10px; border: 1px solid #e2e8f0; cursor: pointer;" onclick="window.openAnnouncementPopoutModal && window.openAnnouncementPopoutModal(${Number(item.id)})">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                  <strong style="font-size: 15px; color: #1e293b;">${sanitizeHTML(item.title || 'Announcement')}</strong>
                  <span class="supervisor-badge supervisor-badge-primary" style="font-size: 13px;">
                    ${sanitizeHTML(item.audience || 'Everyone')}
                  </span>
                </div>
                <p style="margin: 0; font-size: 14px; color: #64748b; line-height: 1.4;">${sanitizeHTML(item.message || '')}</p>
                ${safeImg ? `<img src="${safeImg}" alt="Announcement attachment" style="margin-top: 8px; max-width: 100%; max-height: 150px; border-radius: 8px; border: 1px solid #e2e8f0; object-fit: cover; display: block;" />` : ''}
                <small style="color: #94a3b8; font-size: 13px; margin-top: 4px; display: inline-block;">${item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Recent'}</small>
              </div>
            `;
            }).join('');
          })()}
        </div>
      </article>
    </section>
  `;

  if (currentUser.config?.sections?.['Dashboard Overview']) {
    currentUser.config.sections['Dashboard Overview'].intro = '';
  }
  return renderSectionShell('Dashboard Overview', '', content);
}

function renderAssignedStudents(currentUser) {
  if (!currentUser || currentUser.role !== 'supervisor') return '';
  supervisorState.selectedDtrStudent = '';
  window.__supervisorSelectedDtrStudent = '';
  const query = String(window.__supervisorStudentSearch || supervisorState.studentSearch || '').trim().toLowerCase();
  const placementFilter = window.__supervisorPlacementFilter || supervisorState.studentPlacementFilter || 'all';
  const studentYearFilter = String(window.__supervisorStudentYear || supervisorState.studentYearFilter || 'all').trim();
  const studentYears = collectSchoolYearOptions(supervisorState.students, s => [s.schoolYear, '2026-2027']);

  const currentCompany = currentUser.companyAssignment || currentUser.company || 'your company';

  const filtered = supervisorState.students.filter((student) => {
    const matchesQuery = !query ||
      String(student.name || '').toLowerCase().includes(query) ||
      String(student.lrn || '').toLowerCase().includes(query) ||
      String(student.strand || '').toLowerCase().includes(query) ||
      String(student.teacherAdviser || '').toLowerCase().includes(query);

    const sRendered = Number(student.renderedHours) || 0;
    const sRequired = Number(student.requiredHours) || 80;
    const effectiveStatus = (sRendered >= sRequired && sRequired > 0 && sRendered > 0)
      ? 'completed'
      : (sRendered > 0 ? 'active' : 'assigned');

    const matchesPlacement = placementFilter === 'all' || 
      (placementFilter === 'active' && (effectiveStatus === 'active' || effectiveStatus === 'in progress')) ||
      (placementFilter === 'completed' && effectiveStatus === 'completed') ||
      (placementFilter === 'assigned' && effectiveStatus === 'assigned');

    const matchesYear = matchesYearFilter(studentYearFilter, student.schoolYear, '2026-2027');

    return matchesQuery && matchesPlacement && matchesYear;
  });

  const content = `
    <section class="supervisor-card">
      <div class="supervisor-card-header">
        <h4>${faIcon('users-viewfinder', 'solid')} Assigned Student</h4>
        <span class="supervisor-badge supervisor-badge-primary">${supervisorState.students.length} Total Interns</span>
      </div>
      <div class="supervisor-toolbar">
        <div class="supervisor-search-box">
          ${faIcon('magnifying-glass', 'solid')}
          <input id="supervisorStudentSearch" class="form-input" type="text" placeholder="Search by name, LRN, strand, or teacher adviser..." value="${sanitizeHTML(window.__supervisorStudentSearch || supervisorState.studentSearch || '')}" />
        </div>
        <select id="supervisorStudentYearFilter" class="form-input supervisor-select" title="Filter by School Year">
          ${renderYearOptionsHtml(studentYears, studentYearFilter, { allLabel: 'All Years', prefix: 'SY ' })}
        </select>
        <select id="supervisorPlacementFilter" class="form-input supervisor-select">
          <option value="all" ${placementFilter === 'all' ? 'selected' : ''}>All Placement States</option>
          <option value="active" ${placementFilter === 'active' ? 'selected' : ''}>Active / In Progress</option>
          <option value="completed" ${placementFilter === 'completed' ? 'selected' : ''}>Completed (80 Hours)</option>
          <option value="assigned" ${placementFilter === 'assigned' ? 'selected' : ''}>Assigned / Onboarding</option>
        </select>
      </div>

      <div class="supervisor-table-wrap" style="overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%;">
        <table class="supervisor-table" style="width: 100%; min-width: 100%;">
          <thead>
            <tr>
              <th style="padding: 8px 10px;">Student Name</th>
              <th style="padding: 8px 10px;">Strand & Section</th>
              <th style="padding: 8px 10px;">Teacher Adviser</th>
              <th style="padding: 8px 10px; text-align: center;">Rendered Hours</th>
              <th style="padding: 8px 10px; text-align: center;">Placement Status</th>
              <th style="padding: 8px 10px; text-align: center;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length ? filtered.map((student) => {
              const sName = student.name || 'Student Intern';
              const initials = sName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'ST';
              const rendered = Number(student.renderedHours) || 0;
              const required = Number(student.requiredHours) || 80;
              const progressPct = Math.min(100, Math.round((rendered / required) * 100));
              const gpaVal = student.gpa || student.finalGrade || '—';
              const stYear = resolveRecordSchoolYear(student.schoolYear, '2026-2027');

              return `
              <tr data-year="${sanitizeHTML(stYear).toLowerCase()}">
                <td>
                  <div class="table-user-name-cell" style="display: flex; align-items: center; gap: 10px;">
                    <div class="table-user-avatar" style="width: 32px; height: 32px; border-radius: 50%; background: #2563eb; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 13.5px; font-weight: 700; flex-shrink: 0;">${initials}</div>
                    <div>
                      <strong class="user-display-name" style="color: #0f172a; font-size: 15px; display: block;">${sanitizeHTML(sName)}</strong>
                      <small style="color: #64748b; font-size: 13.5px; display: block;">${sanitizeHTML(student.email || '')}</small>
                      <div style="font-size: 13px; color: #64748b; margin-top: 2px; font-weight: 500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family: monospace; color: #334155;">${sanitizeHTML(student.lrn || '—')}</span></div>
                    </div>
                  </div>
                </td>
                <td>${sanitizeHTML(student.strand || '—')} &bull; ${sanitizeHTML(student.section || '—')}</td>
                <td>${sanitizeHTML(student.teacherAdviser || '—')}</td>
                <td style="text-align: center;">
                  <div style="display: flex; flex-direction: column; align-items: center; gap: 3px;">
                    <span style="font-size: 14px; font-weight: 700; color: #1e293b;">${rendered} / ${required} hrs</span>
                    <div style="width: 90px; height: 6px; background: #e2e8f0; border-radius: 99px; overflow: hidden;">
                      <div style="width: ${progressPct}%; height: 100%; background: ${progressPct >= 100 ? '#10b981' : '#2563eb'}; border-radius: 99px;"></div>
                    </div>
                  </div>
                </td>
                <td style="text-align: center;">${renderStatusBadge((rendered >= required && required > 0 && rendered > 0) ? 'Completed' : (rendered > 0 ? 'Active' : 'Assigned'))}</td>
                <td style="text-align: center; white-space: nowrap; padding-right: 20px;">
                  <div style="display: inline-flex; align-items: center; gap: 6px;">
                    <button class="btn btn-secondary btn-small" type="button" title="${student.hasInfoSheet ? 'View Submitted Student Information Sheet' : 'View Student Information Sheet'}" onclick="window.viewStudentInfoSheet('${sanitizeHTML(student.dbId || student.id || student.name)}', '${sanitizeHTML(student.name)}', { lrn: '${sanitizeHTML(student.lrn || '')}', username: '${sanitizeHTML(student.username || '')}', email: '${sanitizeHTML(student.email || '')}' })" style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; font-size: 13.5px; ${student.hasInfoSheet ? 'border-color: #86efac; background: #f0fdf4; color: #166534;' : ''}">
                      ${faIcon(student.hasInfoSheet ? 'file-circle-check' : 'id-card', 'solid')} Info Sheet
                    </button>
                    <button class="btn btn-secondary btn-small" type="button" title="View Student Dossier" onclick="window.supervisorOpenDossier('${sanitizeHTML(student.id || student.dbId || '')}')" style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; font-size: 13.5px;">
                      ${faIcon('folder-open', 'solid')} Details
                    </button>
                    <button class="btn btn-secondary btn-small" type="button" title="View Attendance" onclick="window.supervisorFilterDtrForStudent('${sanitizeHTML(student.name)}')" style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; font-size: 13.5px;">
                      ${faIcon('clock', 'solid')} Attendance
                    </button>
                  </div>
                </td>
              </tr>
            `;}).join('') : `
              <tr>
                <td colspan="7" class="supervisor-empty-cell" style="padding: 36px 20px; text-align: center;">
                  ${supervisorState.students.length === 0 ? `
                    <div style="max-width: 460px; margin: 0 auto;">
                      <div style="width: 52px; height: 52px; border-radius: 50%; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; margin: 0 auto 12px auto; font-size: 24px;">
                        ${faIcon('users-slash', 'solid')}
                      </div>
                      <h4 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; color: #1e293b;">No student interns have been deployed to your company yet.</h4>
                      <p style="margin: 0 0 12px 0; font-size: 14.5px; color: #64748b; line-height: 1.5;">
                        Please wait for the school coordinator to deploy interns to your company. Once deployed, their profile dossier, contact information, and shift tracking will appear here automatically.
                      </p>
                      <span class="supervisor-badge supervisor-badge-info" style="font-size: 13.5px; padding: 4px 12px;">
                        ${faIcon('rotate', 'solid')} Real-Time School Sync Active
                      </span>
                    </div>
                  ` : `
                    <div style="padding: 16px;">
                      <p style="margin: 0; font-size: 14.5px; color: #64748b;">No students match the current search or filter criteria.</p>
                    </div>
                  `}
                </td>
              </tr>
            `}
          </tbody>
        </table>
      </div>
    </section>
  `;
  return renderSectionShell('Assigned Student', currentUser.config.sections?.['Assigned Student']?.intro || currentUser.config.sections?.['Assigned Student Interns']?.intro || '', content);
}

function renderDtrVerification(currentUser) {
  if (!currentUser || currentUser.role !== 'supervisor') return '';
  const selectedStudent = String(window.__supervisorSelectedDtrStudent || supervisorState.selectedDtrStudent || '').trim();
  const query = selectedStudent ? '' : String(window.__supervisorDtrSearch || supervisorState.dtrSearch || '').trim().toLowerCase();
  const statusFilter = window.__supervisorDtrStatus || supervisorState.dtrStatusFilter || 'all';
  const dtrYearFilter = String(window.__supervisorDtrYear || supervisorState.dtrYearFilter || 'all').trim();

  const scopedRecords = selectedStudent
    ? supervisorState.dtrRecords.filter((record) => {
        const recName = String(record.studentName || '').trim().toLowerCase();
        const selNorm = selectedStudent.toLowerCase();
        return recName === selNorm || recName.includes(selNorm);
      })
    : supervisorState.dtrRecords;

  const dtrYears = collectSchoolYearOptions(scopedRecords, r => [r.schoolYear, r.shiftDate]);

  const filtered = scopedRecords.filter((record) => {
    const matchesQuery = !query || String(record.studentName || '').toLowerCase().includes(query);
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'early_leave' ? Boolean(record.earlyLeave) : String(record.verificationStatus || '').toLowerCase() === statusFilter.toLowerCase());
    const matchesYear = matchesYearFilter(dtrYearFilter, record.schoolYear, record.shiftDate);
    return matchesQuery && matchesStatus && matchesYear;
  });

  const pendingCount = scopedRecords.filter((r) => String(r.verificationStatus || '').toLowerCase() === 'pending').length;

  const content = `
    <section class="supervisor-card">
      <div class="supervisor-card-header">
        <h4>${faIcon('clipboard-check', 'solid')} ${selectedStudent ? `Attendance — ${sanitizeHTML(selectedStudent)}` : 'Attendance DTR Verification'}</h4>
        <div class="supervisor-action-row">
          ${selectedStudent ? `
            <button class="btn btn-secondary" type="button" onclick="window.supervisorClearDtrStudent(true)" style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600;">
              ${faIcon('arrow-left', 'solid')} Back to Assigned Student
            </button>
          ` : ''}
          <button class="btn btn-accent" type="button" onclick="window.supervisorBatchApprove()" ${pendingCount === 0 ? 'disabled' : ''} style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600;">
            ${faIcon('check-double', 'solid')} Batch Approve All Clean Pending DTRs (${pendingCount})
          </button>
        </div>
      </div>
      <div class="supervisor-toolbar">
        ${selectedStudent ? '' : `
          <div class="supervisor-search-box">
            ${faIcon('magnifying-glass', 'solid')}
            <input id="supervisorDtrSearch" class="form-input" type="text" placeholder="Search by student name..." value="${sanitizeHTML(window.__supervisorDtrSearch || supervisorState.dtrSearch || '')}" />
          </div>
        `}
        <select id="supervisorDtrYear" class="form-input supervisor-select" title="Filter by School Year">
          ${renderYearOptionsHtml(dtrYears, dtrYearFilter, { allLabel: 'All Years', prefix: 'SY ' })}
        </select>
        <select id="supervisorDtrStatus" class="form-input supervisor-select">
          <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>All Verification Statuses</option>
          <option value="pending" ${statusFilter === 'pending' ? 'selected' : ''}>Pending Verification</option>
          <option value="early_leave" ${statusFilter === 'early_leave' ? 'selected' : ''}>Early Leave</option>
          <option value="approved" ${statusFilter === 'approved' ? 'selected' : ''}>Approved & Credited</option>
          <option value="flagged" ${statusFilter === 'flagged' ? 'selected' : ''}>Flagged / Returned</option>
        </select>
      </div>

      <div class="supervisor-table-wrap" style="overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%;">
        <table class="supervisor-table" style="width: 100%;">
          <thead>
            <tr>
              <th style="padding: 8px 10px;">Date</th>
              <th style="padding: 8px 10px;">Student Intern</th>
              <th style="padding: 8px 10px;">Time In</th>
              <th style="padding: 8px 10px;">Time Out</th>
              <th style="padding: 8px 10px; text-align: center;">Hours</th>
              <th style="padding: 8px 10px;">Geofence</th>
              <th style="padding: 8px 10px;">Shift Status</th>
              <th style="padding: 8px 10px;">Verification</th>
              <th style="padding: 8px 10px; text-align: center;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length ? filtered.map((record) => {
              const isPending = String(record.verificationStatus || '').toLowerCase() === 'pending';
              const isFlagged = String(record.verificationStatus || '').toLowerCase() === 'flagged';
              const isEarly = Boolean(record.earlyLeave);
              const recYear = resolveRecordSchoolYear(record.schoolYear, record.shiftDate);

              return `
              <tr data-year="${sanitizeHTML(recYear).toLowerCase()}">
                <td><strong>${sanitizeHTML(formatDate(record.shiftDate))}</strong></td>
                <td>
                  <strong style="color: #0f172a; font-size: 14.5px;">${sanitizeHTML(record.studentName)}</strong>
                  ${isEarly && record.earlyLeaveReason ? `<div style="margin-top:3px;font-size:12.5px;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:4px;padding:2px 6px;max-width:240px;white-space:normal;word-break:break-word;"><strong>Early Leave:</strong> ${sanitizeHTML(record.earlyLeaveReason)}</div>` : ''}
                </td>
                <td>${sanitizeHTML(record.timeIn || '—')}</td>
                <td>${sanitizeHTML(record.timeOut || '—')}</td>
                <td style="text-align: center;"><strong>${sanitizeHTML(String(record.hours || 0))}h</strong></td>
                <td>${renderGeofenceIndicator(record.geofenceAlert)}</td>
                <td>
                  <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start;">
                    ${renderStatusBadge(record.shiftStatus)}
                    ${isEarly ? '<span style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#b45309;border:1px solid #fde68a;">Early Leave</span>' : ''}
                  </div>
                </td>
                <td>${renderStatusBadge(record.verificationStatus)}</td>
                <td style="text-align: center; white-space: nowrap; padding-right: 20px;">
                  <div class="supervisor-action-row" style="justify-content: center; gap: 6px;">
                    ${isPending ? `
                      <button class="btn btn-primary btn-small" type="button" title="${isEarly ? 'Verify early leave & credit hours' : 'Approve DTR shift'}" onclick="window.supervisorApproveDtr('${sanitizeHTML(record.id)}')" style="display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; font-size: 13.5px;">
                        ${faIcon('circle-check', 'solid')} ${isEarly ? 'Verify Early Leave' : 'Approve'}
                      </button>
                      <button class="btn btn-secondary btn-small" type="button" title="Reject / Return with remarks" onclick="window.supervisorFlagDtr('${sanitizeHTML(record.id)}')" style="display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; font-size: 13.5px; color: #dc2626;">
                        ${faIcon('rotate-left', 'solid')} Reject / Return
                      </button>
                    ` : isFlagged ? `
                      <button class="btn btn-primary btn-small" type="button" onclick="window.supervisorApproveDtr('${sanitizeHTML(record.id)}')" style="display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; font-size: 13.5px;">
                        ${faIcon('circle-check', 'solid')} Re-Approve
                      </button>
                    ` : `
                      <span class="supervisor-muted" style="display: inline-flex; align-items: center; gap: 5px; color: #16a34a; font-weight: 600; font-size: 13.5px;">
                        ${faIcon('circle-check', 'solid')} Verified & Credited
                      </span>
                    `}
                  </div>
                </td>
              </tr>
            `;}).join('') : `
              <tr>
                <td colspan="9" class="supervisor-empty-cell" style="padding: 36px 20px; text-align: center;">
                  ${supervisorState.dtrRecords.length === 0 ? `
                    <div style="max-width: 460px; margin: 0 auto;">
                      <div style="width: 52px; height: 52px; border-radius: 50%; background: #ecfdf5; color: #10b981; display: flex; align-items: center; justify-content: center; margin: 0 auto 12px auto; font-size: 24px;">
                        ${faIcon('clipboard-check', 'solid')}
                      </div>
                      <h4 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; color: #1e293b;">No DTR records to verify at this time.</h4>
                      <p style="margin: 0; font-size: 14.5px; color: #64748b; line-height: 1.5;">
                        When your assigned student interns clock in and clock out for immersion shifts at your company, their time logs will appear here for verification.
                      </p>
                    </div>
                  ` : `
                    <div style="padding: 16px;">
                      <p style="margin: 0; font-size: 14.5px; color: #64748b;">No DTR records match the current search or filter criteria.</p>
                    </div>
                  `}
                </td>
              </tr>
            `}
          </tbody>
        </table>
      </div>
    </section>
  `;
  return renderSectionShell('Attendance DTR Verification', currentUser.config.sections?.['Attendance DTR Verification']?.intro || '', content);
}

function renderJournalsAccomplishments(currentUser) {
  if (!currentUser || currentUser.role !== 'supervisor') return '';
  const tab = supervisorState.journalTab || 'daily';
  const journalYearFilter = String(window.__supervisorJournalYear || supervisorState.journalYearFilter || 'all').trim();
  const journalYears = collectSchoolYearOptions(
    [...(supervisorState.journals || []), ...(supervisorState.milestones || [])],
    item => [item?.schoolYear, item?.entryDate, item?.reportingPeriod]
  );
  const filteredJournals = (supervisorState.journals || []).filter(j =>
    matchesYearFilter(journalYearFilter, j.schoolYear, j.entryDate)
  );
  const filteredMilestones = (supervisorState.milestones || []).filter(m =>
    matchesYearFilter(journalYearFilter, m.schoolYear, m.reportingPeriod)
  );

  const dailyTab = `
    <section class="supervisor-card">
      <div class="supervisor-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <h4>${faIcon('book-open', 'solid')} Daily Learning Journals</h4>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <select id="supervisorJournalYear" class="form-input supervisor-select" onchange="window.supervisorSetJournalYear && window.supervisorSetJournalYear(this.value)" title="Filter by School Year" style="min-width:140px; font-weight:600;">
            ${renderYearOptionsHtml(journalYears, journalYearFilter, { allLabel: 'All Years', prefix: 'SY ' })}
          </select>
          <span class="supervisor-badge supervisor-badge-primary">${filteredJournals.length} Entries</span>
        </div>
      </div>
      <div class="supervisor-journal-grid">
        ${filteredJournals.length ? filteredJournals.map((journal) => `
          <article class="supervisor-journal-card" style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
            <div class="supervisor-journal-head" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid #f1f5f9;">
              <div>
                <strong style="font-size: 15.5px; color: #0f172a;">${sanitizeHTML(journal.studentName)}</strong>
                <p class="supervisor-muted" style="margin: 2px 0 0 0; font-size: 13.5px;">Shift Date: ${sanitizeHTML(formatDate(journal.entryDate))}</p>
              </div>
              ${renderStatusBadge(journal.status === 'approved' ? 'Approved' : (journal.status === 'reviewed' || journal.guidanceRemarks ? 'Reviewed' : 'Pending'))}
            </div>
            <div class="supervisor-journal-body" style="display: flex; flex-direction: column; gap: 8px; font-size: 14.5px; color: #334155;">
              <p style="margin: 0;"><strong style="color: #0f172a;">${faIcon('list-check', 'solid')} Tasks Completed:</strong> ${sanitizeHTML(journal.tasksCompleted || '—')}</p>
              <p style="margin: 0;"><strong style="color: #0f172a;">${faIcon('wrench', 'solid')} Skills Applied:</strong> ${sanitizeHTML(journal.skillsApplied || '—')}</p>
              <p style="margin: 0;"><strong style="color: #0f172a;">${faIcon('lightbulb', 'solid')} Reflective Learning:</strong> ${sanitizeHTML(journal.reflectiveLearning || '—')}</p>
              ${journal.photoAttachment ? `
                <div class="supervisor-photo-attachment" style="margin-top: 6px;">
                  <button class="btn btn-secondary btn-small" type="button" onclick="window.supervisorViewPhoto('${sanitizeHTML(journal.photoAttachment)}', '${sanitizeHTML(journal.studentName)}')">
                    ${faIcon('image', 'solid')} View Workplace Photo
                  </button>
                </div>
              ` : ''}
            </div>
            <div class="supervisor-journal-remarks" style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #f1f5f9;">
              <label style="font-size: 13.5px; font-weight: 600; color: #475569; display: block; margin-bottom: 6px;">
                ${faIcon('comment-dots', 'solid')} Supervisor Guidance & Remarks (Optional)
              </label>
              <textarea id="journalRemarks-${sanitizeHTML(journal.id)}" class="form-input" rows="2" placeholder="Provide constructive guidance and recommendations..." style="margin-bottom: 8px; font-size: 14px;">${sanitizeHTML(journal.guidanceRemarks || '')}</textarea>
              <button class="btn btn-primary btn-small" type="button" onclick="window.supervisorSaveJournalRemarks('${sanitizeHTML(journal.id)}')">
                ${faIcon('paper-plane', 'solid')} Save Remarks
              </button>
            </div>
          </article>
        `).join('') : `
          <div style="padding: 40px 20px; text-align: center; background: #fafbfc; border-radius: 10px; border: 1px dashed #cbd5e1; grid-column: 1 / -1;">
            <div style="width: 48px; height: 48px; border-radius: 50%; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; margin: 0 auto 12px auto; font-size: 20px;">
              ${faIcon('book-open', 'solid')}
            </div>
            <h4 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; color: #1e293b;">No journal entries submitted by your interns yet.</h4>
            <p style="margin: 0; font-size: 14.5px; color: #64748b; line-height: 1.5;">
              When student interns submit daily accomplishment logs and reflective insights, their entries will appear here for review.
            </p>
          </div>
        `}
      </div>
    </section>
  `;

  const milestoneTab = `
    <section class="supervisor-card">
      <div class="supervisor-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <h4>${faIcon('file-lines', 'solid')} Milestone Accomplishment Reports</h4>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <select id="supervisorMilestoneYear" class="form-input supervisor-select" onchange="window.supervisorSetJournalYear && window.supervisorSetJournalYear(this.value)" title="Filter by School Year" style="min-width:140px; font-weight:600;">
            ${renderYearOptionsHtml(journalYears, journalYearFilter, { allLabel: 'All Years', prefix: 'SY ' })}
          </select>
          <span class="supervisor-badge supervisor-badge-primary">${filteredMilestones.length} Reports</span>
        </div>
      </div>
      <div class="supervisor-table-wrap">
        <table class="supervisor-table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Reporting Period</th>
              <th>Deliverables Accomplished</th>
              <th>Approval Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${filteredMilestones.length ? filteredMilestones.map((milestone) => `
              <tr>
                <td><strong>${sanitizeHTML(milestone.studentName)}</strong></td>
                <td>${sanitizeHTML(milestone.reportingPeriod)}</td>
                <td>${sanitizeHTML(milestone.deliverables || '—')}</td>
                <td>${renderStatusBadge(milestone.status)}</td>
                <td>
                  ${milestone.status === 'Pending Review' ? `
                    <button class="btn btn-primary btn-small" type="button" onclick="window.supervisorApproveMilestone('${sanitizeHTML(milestone.id)}')">${faIcon('circle-check', 'solid')} Approve</button>
                  ` : `<span class="supervisor-muted">${faIcon('circle-check', 'solid')} Approved</span>`}
                </td>
              </tr>
            `).join('') : `
              <tr>
                <td colspan="5" class="supervisor-empty-cell" style="padding: 36px 20px; text-align: center;">
                  <div style="max-width: 460px; margin: 0 auto;">
                    <div style="width: 48px; height: 48px; border-radius: 50%; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; margin: 0 auto 12px auto; font-size: 20px;">
                      ${faIcon('file-lines', 'solid')}
                    </div>
                    <h4 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; color: #1e293b;">No milestone reports submitted by your interns yet.</h4>
                    <p style="margin: 0; font-size: 14.5px; color: #64748b; line-height: 1.5;">
                      Milestone deliverable summaries submitted across work immersion periods will appear here.
                    </p>
                  </div>
                </td>
              </tr>
            `}
          </tbody>
        </table>
      </div>
    </section>
  `;

  const content = `
    <div class="supervisor-module-nav" role="tablist" aria-label="Accomplishment Report navigation" style="display: flex; gap: 8px; margin-bottom: 16px;">
      <button class="supervisor-module-nav-pill ${tab === 'daily' ? 'active' : ''}" type="button" onclick="window.supervisorSetJournalTab('daily')">
        ${faIcon('book-open', 'solid')} Daily Learning Journals
      </button>
      <button class="supervisor-module-nav-pill ${tab === 'milestones' ? 'active' : ''}" type="button" onclick="window.supervisorSetJournalTab('milestones')">
        ${faIcon('file-lines', 'solid')} Milestone Accomplishments
      </button>
    </div>
    ${tab === 'daily' ? dailyTab : milestoneTab}
  `;
  return renderSectionShell('Accomplishment Report', currentUser.config.sections?.['Accomplishment Report']?.intro || currentUser.config.sections?.['Journals & Accomplishments']?.intro || '', content);
}

function renderSupervisorProfile(currentUser) {
  const sheetHtml = renderSupervisorIdVerificationSheet(currentUser);
  const content = renderUnifiedProfilePage(currentUser, {
    includeThemeCard: false,
    extraHtml: `<div style="margin-top:4px;">${sheetHtml}</div>`
  });
  return renderSectionShell('Profile', currentUser.config?.sections?.Profile?.intro || '', content);
}

function renderSupervisorSettings(currentUser) {
  const sectionData = currentUser.config.sections?.Settings || {};
  const preferences = Array.isArray(sectionData.preferences) ? sectionData.preferences : [];

  const content = `
    <div style="display: flex; flex-direction: column; gap: 20px; width: 100%;">
      <!-- Theme Appearance Card -->
      ${renderThemeSettingsCard({ cardClass: 'supervisor-card' })}

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 20px;">
        <!-- Card 1: Change Password -->
        <article class="supervisor-card" style="padding: 22px;">
          <div class="supervisor-card-header" style="margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid #f1f5f9;">
            <h4 style="margin: 0; font-size: 16px; font-weight: 600; color: #1e293b; display: flex; align-items: center; gap: 8px;">
              ${faIcon('key', 'solid')} Change Password
            </h4>
          </div>
          <p style="margin: 0 0 16px 0; font-size: 14px; color: #64748b; line-height: 1.4;">Update your password used for portal sign-in.</p>
          <form class="supervisor-form" style="display: flex; flex-direction: column; gap: 14px;" onsubmit="event.preventDefault(); window.supervisorUpdatePassword(this);">
            <div style="display: flex; flex-direction: column; gap: 4px;">
              <label style="font-size: 14px; font-weight: 600; color: #334155;">Current Password</label>
              <input id="supCurrentPassword" type="password" autocomplete="off" placeholder="Enter current password" style="padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 15.5px; width: 100%; box-sizing: border-box;" />
            </div>
            <div style="display: flex; flex-direction: column; gap: 4px;">
              <label style="font-size: 14px; font-weight: 600; color: #334155;">New Password (Min 8 Characters)</label>
              <input id="supNewPassword" type="password" minlength="8" autocomplete="off" placeholder="Minimum 8 characters" style="padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 15.5px; width: 100%; box-sizing: border-box;" />
            </div>
            <div style="display: flex; flex-direction: column; gap: 4px;">
              <label style="font-size: 14px; font-weight: 600; color: #334155;">Confirm New Password</label>
              <input id="supConfirmPassword" type="password" minlength="8" autocomplete="off" placeholder="Re-enter new password" style="padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 15.5px; width: 100%; box-sizing: border-box;" />
            </div>
            <div style="margin-top: 4px;">
              <button class="btn btn-primary" type="submit" style="display: inline-flex; align-items: center; gap: 8px; padding: 9px 20px; font-size: 14.5px;">${faIcon('key', 'solid')} Update Password</button>
            </div>
          </form>
        </article>

        <!-- Card 2: Notification Preferences -->
        <article class="supervisor-card" style="padding: 22px;">
          <div class="supervisor-card-header" style="margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid #f1f5f9;">
            <h4 style="margin: 0; font-size: 16px; font-weight: 600; color: #1e293b; display: flex; align-items: center; gap: 8px;">
              ${faIcon('bell', 'solid')} Notification Preferences
            </h4>
          </div>
          <p style="margin: 0 0 16px 0; font-size: 14px; color: #64748b; line-height: 1.4;">Configure how and when you receive system notifications.</p>
          <div style="display: flex; flex-direction: column; gap: 12px;">
            ${preferences.map((pref, i) => `
              <label style="display: flex; align-items: center; justify-content: space-between; font-size: 14.5px; color: #334155; cursor: pointer; padding: 8px 12px; background: #f8fafc; border-radius: 6px; border: 1px solid #e2e8f0;">
                <span>${sanitizeHTML(pref.label || '')}</span>
                <input type="checkbox" id="supPref_${i}" ${pref.enabled ? 'checked' : ''} style="width: 18px; height: 18px; cursor: pointer; accent-color: #2563eb;" />
              </label>
            `).join('')}
          </div>
        </article>
      </div>
    </div>
  `;

  return renderSectionShell('Settings', sectionData.intro || '', content);
}

function renderSupervisorMoa(currentUser) {
  if (!currentUser || currentUser.role !== 'supervisor') return '';
  const sectionData = currentUser.config?.sections?.MOA || {};
  const welcome = currentUser.config?.sections?.['Dashboard Overview']?.welcome || {};
  const currentCompany = currentUser.companyAssignment || currentUser.company || welcome.company || 'Your Host Company';
  const allSubmissions = Array.isArray(supervisorState.moaSubmissions) ? supervisorState.moaSubmissions : [];
  const moaYearFilter = String(window.__supervisorMoaYear || supervisorState.moaYearFilter || 'all').trim();
  const moaYears = collectSchoolYearOptions(allSubmissions, s => [s.schoolYear, s.createdAt]);
  const submissions = allSubmissions.filter(s => matchesYearFilter(moaYearFilter, s.schoolYear, s.createdAt));

  const pendingCount = submissions.filter(s => String(s.status || '').toLowerCase() !== 'received').length;
  const receivedCount = submissions.filter(s => String(s.status || '').toLowerCase() === 'received').length;

  const content = `
    <section class="supervisor-grid" style="gap: 16px;">
      <div class="supervisor-kpi-grid">
        ${renderKpiCard('building', 'Assigned Company', sanitizeHTML(currentCompany), 'Your registered partner host establishment', 'primary')}
        ${renderKpiCard('clock', 'Pending Receipt', pendingCount, 'MOAs awaiting your confirmation', pendingCount > 0 ? 'warning' : 'success')}
        ${renderKpiCard('circle-check', 'Received MOAs', receivedCount, 'MOAs confirmed received', 'success')}
        ${renderKpiCard('file-contract', 'Total MOAs Sent', submissions.length, 'Total MOA records for your company', 'info')}
      </div>

      <article class="supervisor-card" style="grid-column: span 12; padding: 20px 24px;">
        <div class="supervisor-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
          <div>
            <h4 style="margin:0; font-size:16px; font-weight:700; color:#1e293b; display:flex; align-items:center; gap:8px;">
              <i class="fa-solid fa-file-contract" style="color:#2563eb;"></i> Memorandum of Agreement (MOA) Inbox — ${sanitizeHTML(currentCompany)}
            </h4>
            <p style="margin:4px 0 0 0; font-size:14px; color:#64748b;">
              Review MOA documents sent by Teachers or Teacher Monitors to your company and click <strong>Receive MOA</strong> to acknowledge receipt.
            </p>
          </div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <select id="supervisorMoaYear" class="form-input supervisor-select" onchange="window.supervisorSetMoaYear && window.supervisorSetMoaYear(this.value)" title="Filter by School Year" style="min-width:140px; font-weight:600;">
              ${renderYearOptionsHtml(moaYears, moaYearFilter, { allLabel: 'All Years', prefix: 'SY ' })}
            </select>
            <button class="btn btn-secondary btn-small" type="button" onclick="window.supervisorRefreshMoa()" style="display:inline-flex; align-items:center; gap:6px; padding:7px 14px; font-size:14px;">
              <i class="fa-solid fa-rotate" style="color:#2563eb;"></i> Refresh
            </button>
          </div>
        </div>

        <div class="supervisor-table-wrap" style="overflow-x:auto;">
          <table class="supervisor-table" style="width:100%; border-collapse:collapse;">
            <thead>
              <tr>
                <th>MOA Title &amp; Notes</th>
                <th>Sent By</th>
                <th>Attached File</th>
                <th>Date Sent</th>
                <th>Status</th>
                <th style="text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${submissions.map(sub => {
                const isReceived = String(sub.status || '').toLowerCase() === 'received';
                const sentDate = sub.createdAt ? new Date(sub.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
                const recDate = sub.receivedAt ? new Date(sub.receivedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
                const fileLink = sub.fileUrl ? getApiEndpoint(sub.fileUrl) : '';
                const senderRoleLabel = sub.senderRole === 'monitor' ? 'Teacher Monitor' : 'Teacher';

                return `
                  <tr>
                    <td>
                      <strong style="color:#0f172a; font-size:15px; display:block;">${sanitizeHTML(sub.title || 'Memorandum of Agreement (MOA)')}</strong>
                      ${sub.notes ? `<span style="font-size:13.5px; color:#64748b; display:block; margin-top:2px;">${sanitizeHTML(sub.notes)}</span>` : ''}
                      ${sub.supervisorRemarks ? `<span style="font-size:13.5px; color:#0f766e; display:block; margin-top:3px;"><strong>Your Remarks:</strong> ${sanitizeHTML(sub.supervisorRemarks)}</span>` : ''}
                    </td>
                    <td>
                      <strong style="font-size:14.5px; color:#1e293b; display:block;">${sanitizeHTML(sub.senderName || sub.senderUsername || '')}</strong>
                      <span style="font-size:13.5px; color:#64748b;">${sanitizeHTML(senderRoleLabel)}</span>
                    </td>
                    <td>
                      ${sub.fileName && fileLink ? `
                        <a href="${sanitizeHTML(fileLink)}" target="_blank" rel="noopener" class="btn btn-secondary btn-small" style="display:inline-flex; align-items:center; gap:5px; font-size:13.5px; padding:5px 10px; text-decoration:none;">
                          <i class="fa-solid fa-file-arrow-down" style="color:#2563eb;"></i> ${sanitizeHTML(sub.fileName)}
                        </a>
                      ` : '<span style="font-size:13.5px; color:#94a3b8;">No file attached</span>'}
                    </td>
                    <td style="font-size:14px; color:#475569; white-space:nowrap;">${sanitizeHTML(sentDate)}</td>
                    <td>
                      ${isReceived ? `
                        <div>
                          <span class="supervisor-badge supervisor-badge-success"><i class="fa-solid fa-circle-check"></i> Received</span>
                          <div style="font-size:13px; color:#64748b; margin-top:3px;">
                            ${sanitizeHTML(sub.receivedByName || sub.receivedByUsername || '')}${recDate ? ` &bull; ${sanitizeHTML(recDate)}` : ''}
                          </div>
                        </div>
                      ` : `
                        <span class="supervisor-badge supervisor-badge-warning"><i class="fa-solid fa-clock"></i> Pending Receipt</span>
                      `}
                    </td>
                    <td style="text-align:right; white-space:nowrap;">
                      ${!isReceived ? `
                        <button type="button" class="btn btn-primary btn-small" onclick="window.supervisorOpenReceiveMoaModal(${Number(sub.id)})" style="background:#0d9488; border-color:#0d9488; color:#ffffff; font-weight:700; padding:6px 14px; font-size:13.5px; display:inline-flex; align-items:center; gap:5px;">
                          <i class="fa-solid fa-file-signature"></i> Receive MOA
                        </button>
                      ` : `
                        <span style="font-size:13.5px; font-weight:600; color:#15803d;"><i class="fa-solid fa-check-double"></i> Acknowledged</span>
                      `}
                    </td>
                  </tr>
                `;
              }).join('')}
              ${submissions.length === 0 ? `
                <tr>
                  <td colspan="6" style="text-align:center; padding:32px; color:#64748b;">
                    <i class="fa-solid fa-file-contract" style="font-size:30px; color:#cbd5e1; display:block; margin-bottom:8px;"></i>
                    No MOAs have been sent to <strong>${sanitizeHTML(currentCompany)}</strong> yet.
                  </td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  `;

  return renderSectionShell('MOA', sectionData.intro || '', content);
}

export {
  renderSectionShell,
  renderKpiCard,
  renderStatusBadge,
  renderGeofenceIndicator,
  renderDashboardOverview,
  renderAssignedStudents,
  renderSupervisorMoa,
  renderDtrVerification,
  renderJournalsAccomplishments,
  renderSupervisorProfile,
  renderSupervisorSettings,
  getStudentById,
  getAppraisalForStudent,
  getDtrForStudent,
  getJournalsForStudent,
  getMilestonesForStudent
};

