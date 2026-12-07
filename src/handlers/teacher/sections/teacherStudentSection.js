import { sanitizeHTML, openModal, closeModal, showToast } from '../../../utils/security.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import {
  getStudentEvaluations,
  getTeacherAdvisoryStudentNames,
  isDummyStudent,
  getAttendanceRecords
} from '../teacherData.js?v=20261207_v18';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherStudentManagement(currentUser, sectionData) {
  const students = getTeacherAdvisoryStudentNames(currentUser);
  const evaluations = getStudentEvaluations();
  const attendance = getAttendanceRecords(currentUser);
  const activeView = window.__teacherStudentView || 'list';

  const tabs = [
    { id: 'list', label: 'My Students' },
    { id: 'assign', label: 'Assign / Transfer' },
    { id: 'job', label: 'Job Descriptions' },
    { id: 'accounts', label: 'Student Accounts' }
  ];

  const tabsHtml = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
      ${tabs.map(t => `
        <button type="button" onclick="window.teacherSetStudentView('${t.id}')"
          style="padding:8px 16px;border-radius:20px;border:1.5px solid ${activeView === t.id ? '#2563eb' : '#e2e8f0'};
            background:${activeView === t.id ? '#2563eb' : '#fff'};
            color:${activeView === t.id ? '#fff' : '#374151'};
            font-weight:${activeView === t.id ? '700' : '500'};font-size:13px;cursor:pointer;">
          ${sanitizeHTML(t.label)}
        </button>
      `).join('')}
    </div>
  `;

  const getStudentHours = (name) => {
    const records = attendance.filter(r => (r.studentName || '').toLowerCase() === name.toLowerCase() && (r.verified || r.teacherStatus === 'verified'));
    return records.reduce((sum, r) => sum + (Number(r.hoursRendered || r.hours) || 0), 0);
  };

  const renderStudentList = () => {
    if (!students.length) return `<div style="text-align:center;padding:40px;color:#94a3b8;">No students assigned to your advisory yet.</div>`;
    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;">
        ${students.map(name => {
          const p = studentProfiles[name] || {};
          const prof = p.profile || {};
          const ev = evaluations[name] || {};
          const hours = getStudentHours(name);
          const pct = Math.min(100, Math.round((hours / 80) * 100));
          const hasEval = ev.teacherScore && Number(ev.teacherScore) > 0;
          const avatarSrc = prof.photo || avatarDataUri(name);
          const hasAccount = !!(p.portalAccount?.active || prof.userId || prof.portalUsername || prof.portal_username);
          return `
            <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:18px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
              <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
                <img src="${avatarSrc}" alt="${sanitizeHTML(name)}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;border:2px solid #e2e8f0;" onerror="this.src='${avatarDataUri(name)}'" />
                <div>
                  <strong style="font-size:14px;color:#0f172a;display:block;">${sanitizeHTML(name)}</strong>
                  <span style="font-size:12px;color:#64748b;">${sanitizeHTML(prof.track || '—')} &bull; ${sanitizeHTML(prof.section || '—')}</span>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:#374151;margin-bottom:12px;">
                <div style="display:flex;justify-content:space-between;">
                  <span>LRN</span><strong>${sanitizeHTML(prof.lrn || '—')}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;">
                  <span>Host Company</span><strong>${sanitizeHTML(prof.company || '—')}</strong>
                </div>
                <div style="display:flex;justify-content:space-between;">
                  <span>School Year</span><strong>${sanitizeHTML(prof.schoolYear || '—')}</strong>
                </div>
              </div>
              <div style="margin-bottom:10px;">
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                  <span style="color:#64748b;">Hours Progress</span>
                  <span style="font-weight:700;color:${pct >= 100 ? '#10b981' : '#2563eb'};">${hours.toFixed(0)} / 80 hrs</span>
                </div>
                <div style="height:6px;background:#f1f5f9;border-radius:99px;overflow:hidden;">
                  <div style="height:100%;width:${pct}%;background:${pct >= 100 ? '#10b981' : '#2563eb'};border-radius:99px;transition:width 0.3s;"></div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-top:8px;">
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <span style="background:#f0fdf4;color:#15803d;border:1px solid #bbf7d0;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:4px;">
                    <i class="fa-solid fa-id-card"></i> Official Roster
                  </span>
                  ${hasEval ? `<span style="background:#ecfdf5;color:#10b981;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;">Evaluated</span>` : `<span style="background:#fefce8;color:#92400e;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;">Needs Eval</span>`}
                  ${pct >= 100 ? `<span style="background:#ecfdf5;color:#10b981;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;">Hours Complete</span>` : ''}
                </div>
                ${hasAccount ? (!prof.company || prof.company === '—' || prof.company === 'Not assigned' ? `
                  <button type="button" class="btn btn-primary btn-small" onclick="window.openTeacherAssignCompanyModal('${sanitizeHTML(name)}')" style="font-size:11px;padding:3px 8px;background:#0284c7;border-color:#0284c7;color:#fff;display:inline-flex;align-items:center;gap:4px;">
                    <i class="fa-solid fa-building"></i> Deploy
                  </button>
                ` : '') : `
                  <button type="button" class="btn btn-primary btn-small" onclick="window.createStudentAccount('${sanitizeHTML(name)}')" style="font-size:11px;padding:3px 8px;background:#10b981;border-color:#10b981;color:#fff;display:inline-flex;align-items:center;gap:4px;font-weight:700;">
                    <i class="fa-solid fa-user-plus"></i> + Account
                  </button>
                `}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  };

  const renderAssignTransfer = () => `
    <div style="display:flex;flex-direction:column;gap:12px;">
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:16px;">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
          <i class="fa-solid fa-building-circle-check" style="color:#2563eb;font-size:16px;"></i>
          <strong style="color:#1d4ed8;font-size:14px;">DepEd Work Immersion Industry Placement & Capacity</strong>
        </div>
        <p style="color:#1e40af;font-size:13px;margin:0;">
          Assign cleared student interns to compatible host partner industries based on strand specialization and partner capacity limits. Students must have approved pre-immersion clearance documents prior to placement.
        </p>
      </div>
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student Intern</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Assigned Host Company</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Strand / Section</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Placement Status</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${students.map(name => {
              const p = studentProfiles[name] || {};
              const prof = p.profile || {};
              const hasAccount = !!(p.portalAccount?.active || prof.userId || prof.portalUsername || prof.portal_username);
              const isAssigned = !!(prof.company && prof.company !== 'Not assigned');
              return `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">
                    <div>${sanitizeHTML(name)}</div>
                    <span style="font-size:10.5px;color:#15803d;font-weight:600;"><i class="fa-solid fa-check"></i> Official Record</span>
                  </td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;">
                    <strong>${sanitizeHTML(prof.company || 'Not assigned')}</strong>
                    ${(prof.supervisorName || prof.supervisor_name) ? `
                      <div style="font-size:11px;color:#15803d;margin-top:3px;display:flex;align-items:center;gap:4px;">
                        <i class="fa-solid fa-user-tie"></i> <span>${sanitizeHTML(prof.supervisorName || prof.supervisor_name)}</span>
                      </div>
                    ` : ''}
                    ${(prof.monitorName || prof.monitor_name) ? `
                      <div style="font-size:11px;color:#2563eb;margin-top:3px;display:flex;align-items:center;gap:4px;">
                        <i class="fa-solid fa-chalkboard-user"></i> <span>Monitor: ${sanitizeHTML(prof.monitorName || prof.monitor_name)}</span>
                      </div>
                    ` : ''}
                  </td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(prof.track || '—')} &bull; ${sanitizeHTML(prof.section || '—')}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                    ${isAssigned ? '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Deployed</span>' : '<span style="background:#fef2f2;color:#ef4444;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Awaiting Placement</span>'}
                  </td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                    ${hasAccount ? `
                      <button type="button" class="btn btn-primary btn-small" onclick="window.openTeacherAssignCompanyModal('${sanitizeHTML(name)}')" style="font-size:11.5px;padding:4px 10px;background:#0284c7;border-color:#0284c7;color:#fff;display:inline-flex;align-items:center;gap:5px;">
                        <i class="fa-solid fa-building"></i> ${isAssigned ? 'Reassign' : 'Deploy'}
                      </button>
                    ` : `
                      <button type="button" class="btn btn-primary btn-small" onclick="window.createStudentAccount('${sanitizeHTML(name)}')" style="font-size:11.5px;padding:4px 10px;background:#10b981;border-color:#10b981;color:#fff;display:inline-flex;align-items:center;gap:5px;font-weight:700;">
                        <i class="fa-solid fa-user-plus"></i> + Account
                      </button>
                    `}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const renderJobDescriptions = () => {
    const studentsWithJob = students.filter(name => {
      const p = studentProfiles[name]?.profile || {};
      return p.jobTitle || p.job_title || p.jobDescription;
    });
    return studentsWithJob.length ? `
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${studentsWithJob.map(name => {
          const p = studentProfiles[name]?.profile || {};
          return `
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;">
              <strong style="font-size:14px;color:#0f172a;">${sanitizeHTML(name)}</strong>
              <p style="margin:4px 0;font-size:13px;color:#2563eb;font-weight:600;">${sanitizeHTML(p.jobTitle || p.job_title || 'No title listed')}</p>
              <p style="margin:0;font-size:13px;color:#374151;">${sanitizeHTML(p.jobDescription || 'No job description on file.')}</p>
              <p style="margin:6px 0 0;font-size:12px;color:#64748b;">Company: ${sanitizeHTML(p.company || '—')}</p>
            </div>
          `;
        }).join('')}
      </div>
    ` : `<div style="text-align:center;padding:32px;color:#94a3b8;">No job descriptions on file yet. Students must submit their job descriptions through their portal.</div>`;
  };

  const renderStudentAccounts = () => {
    return `
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Username</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;">Email</th>
              <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Portal Access</th>
            </tr>
          </thead>
          <tbody>
            ${students.map(name => {
              const pData = studentProfiles[name] || {};
              const prof = pData.profile || {};
              const hasAccount = Boolean((pData.portalAccount && pData.portalAccount.active) || prof.userId);
              return `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;">${sanitizeHTML(name)}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(hasAccount ? (pData.portalAccount?.username || (prof.email ? prof.email.split('@')[0] : '—')) : '—')}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(prof.email || '—')}</td>
                  <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                    ${hasAccount
                      ? '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Active</span>'
                      : '<span style="background:#fef3c7;color:#b45309;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">No Account</span>'}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  let viewContent = '';
  if (activeView === 'list') viewContent = renderStudentList();
  else if (activeView === 'assign') viewContent = renderAssignTransfer();
  else if (activeView === 'job') viewContent = renderJobDescriptions();
  else viewContent = renderStudentAccounts();

  const assignedCount = students.filter(n => studentProfiles[n]?.profile?.company).length;
  const evalCount = students.filter(n => { const ev = evaluations[n]; return ev && Number(ev.teacherScore) > 0; }).length;

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        ${renderMetricCard({ label: 'Total Students', value: String(students.length), detail: 'In your advisory', icon: 'users', tone: 'primary' })}
        ${renderMetricCard({ label: 'Deployed', value: String(assignedCount), detail: 'At host companies', icon: 'building', tone: 'success' })}
        ${renderMetricCard({ label: 'Not Assigned', value: String(students.length - assignedCount), detail: 'Need placement', icon: 'location-dot', tone: students.length - assignedCount > 0 ? 'warning' : 'default' })}
        ${renderMetricCard({ label: 'Evaluated', value: String(evalCount), detail: 'Teacher grade recorded', icon: 'star', tone: 'info' })}
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:-10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary" onclick="window.showTeacherBulkImport()" style="background:#10b981;border-color:#10b981;color:#fff;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
          <i class="fa-solid fa-file-excel"></i> Upload Excel Roster
        </button>
        <button type="button" class="btn btn-primary" onclick="window.showTeacherCreateStudent()">
          <i class="fa-solid fa-user-plus"></i> Add Student to Roster
        </button>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">Student Management</strong>
        ${tabsHtml}
        ${viewContent}
      </div>
    </div>
  `;

  if (typeof window !== 'undefined') {
    window.__teacherStudentView = window.__teacherStudentView || 'list';
    window.teacherSetStudentView = function (view) {
      window.__teacherStudentView = view;
      if (window.renderWorkspace) window.renderWorkspace();
    };
  }

  return renderSectionShell('Student Management', sectionData?.intro || '', content);
}

export function renderTeacherStudentPortalAccounts(currentUser, sectionData) {
  const students = getTeacherAdvisoryStudentNames(currentUser);

  let liveUsers = [];
  try {
    liveUsers = JSON.parse(localStorage.getItem('capstone_users') || '[]').filter(u =>
      String(u.role).toLowerCase() === 'student'
    );
  } catch (e) {}

  const content = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:16px;">
        <strong style="color:#1d4ed8;display:block;margin-bottom:6px;"><i class="fa-solid fa-circle-info"></i> Portal Account Management</strong>
        <p style="color:#1e40af;font-size:13px;margin:0;">Student portal accounts are created and managed by the Administrator. Contact the Administrator to create, reset, or deactivate student accounts. You can view account status below.</p>
      </div>

      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <strong style="font-size:15px;color:#0f172a;display:block;margin-bottom:12px;">Student Portal Accounts</strong>
        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9;text-align:left;">
                <th style="padding:10px 12px;border:1px solid #e2e8f0;">Student Name</th>
                <th style="padding:10px 12px;border:1px solid #e2e8f0;">Email / Username</th>
                <th style="padding:10px 12px;border:1px solid #e2e8f0;">Strand</th>
                <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Account Status</th>
                <th style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${students.map(name => {
                const pData = studentProfiles[name] || {};
                const prof = pData.profile || {};
                const liveUser = liveUsers.find(u => (u.fullName || u.full_name || '').toLowerCase() === name.toLowerCase());
                const hasAccount = Boolean(liveUser || (pData.portalAccount && pData.portalAccount.active) || prof.userId);
                const email = liveUser?.email || prof.email || '—';
                const gpaVal = prof.gpa || prof.finalGrade || pData.evaluation?.finalGrade || '—';
                return `
                  <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:10px 12px;border:1px solid #e2e8f0;font-weight:600;color:#0f172a;">
                      <div>${sanitizeHTML(name)}</div>
                      <div style="font-size:11px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(prof.lrn || '—')}</span></div>
                    </td>
                    <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(email)}</td>
                    <td style="padding:10px 12px;border:1px solid #e2e8f0;">${sanitizeHTML(prof.track || '—')}</td>
                    <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                      ${hasAccount
                        ? '<span style="background:#ecfdf5;color:#10b981;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">Active</span>'
                        : '<span style="background:#fef3c7;color:#b45309;font-weight:700;padding:2px 10px;border-radius:99px;font-size:11px;">No Account</span>'}
                    </td>
                    <td style="padding:10px 12px;border:1px solid #e2e8f0;text-align:center;">
                      ${!hasAccount
                        ? `<button type="button" class="btn btn-primary btn-small" onclick="window.createStudentAccount('${sanitizeHTML(name)}')" style="font-size:11px;padding:3px 8px;background:#10b981;border-color:#10b981;color:#fff;display:inline-flex;align-items:center;gap:4px;font-weight:700;"><i class="fa-solid fa-user-plus"></i> + Account</button>`
                        : `<span style="font-size:11px;color:#10b981;font-weight:600;"><i class="fa-solid fa-check"></i> Ready</span>`}
                    </td>
                  </tr>
                `;
              }).join('')}
              ${students.length === 0 ? '<tr><td colspan="6" style="padding:32px;text-align:center;color:#94a3b8;">No students in your advisory.</td></tr>' : ''}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  return renderSectionShell('Student Portal Accounts', sectionData?.intro || '', content);
}
