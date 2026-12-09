import { sanitizeHTML, openModal, closeModal, showToast } from '../../../utils/security.js?v=20261209_v32';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import {
  getStudentEvaluations,
  getAttendanceRecords,
  getTeacherAdvisoryStudentNames,
  getTeacherAdvisoryStudentsWithAccounts
} from '../teacherData.js?v=20261210_v51';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';

export function renderTeacherEvaluationGrading(currentUser, sectionData) {
  const advisoryStudents = getTeacherAdvisoryStudentsWithAccounts(currentUser) || [];
  const evaluations = getStudentEvaluations() || {};

  let completedCount = 0;
  let supSealedCount = 0;
  let totalGradeSum = 0;
  let gradedCount = 0;

  advisoryStudents.forEach(name => {
    const ev = evaluations[name] || {};
    if (ev.teacherScore && Number(ev.teacherScore) > 0) completedCount++;
    if (ev.supervisorScore && Number(ev.supervisorScore) > 0) supSealedCount++;
    if (ev.finalGrade && Number(ev.finalGrade) > 0) {
      totalGradeSum += Number(ev.finalGrade);
      gradedCount++;
    }
  });

  const classAverage = gradedCount > 0 ? (totalGradeSum / gradedCount).toFixed(2) : '—';

  const content = `
    <div style="display:flex; flex-direction:column; gap:20px;">
      <!-- Metric Cards -->
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
        ${renderMetricCard({
          label: 'Teacher Evaluations',
          value: `${completedCount} / ${advisoryStudents.length}`,
          detail: '40% Academic Rating',
          tone: completedCount === advisoryStudents.length ? 'primary' : 'warning',
          icon: 'clipboard-check'
        })}
        ${renderMetricCard({
          label: 'Supervisor Ratings',
          value: `${supSealedCount} / ${advisoryStudents.length}`,
          detail: '60% Host Company Rating',
          tone: supSealedCount === advisoryStudents.length ? 'primary' : 'default',
          icon: 'building'
        })}
        ${renderMetricCard({
          label: 'Class Grade Average',
          value: classAverage !== '—' ? `${classAverage}%` : 'Pending',
          detail: 'Consolidated General Average',
          tone: classAverage !== '—' ? 'primary' : 'default',
          icon: 'award'
        })}
      </div>

      <!-- Main Grading Table Card -->
      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; flex-wrap:wrap; gap:12px;">
          <div>
            <h4 style="margin:0; font-size:16px; color:#0f172a; font-weight:700;">Student Performance Evaluation &amp; Grading</h4>
            <p style="margin:2px 0 0 0; font-size:12.5px; color:#64748b;">Consolidated grades: 60% Industry Supervisor evaluation and 40% Academic Teacher evaluation.</p>
          </div>
          <button type="button" class="btn btn-outline" onclick="if (window.selectSection) window.selectSection('Class Record');">
            <i class="fa-solid fa-table-list mr-1"></i> View Official Class Record
          </button>
        </div>

        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9; text-align:left;">
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Learner Trainee</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Strand &amp; Section</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Host Industry</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Supervisor (60%)</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Teacher (40%)</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">General Immersion Avg</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Status</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${advisoryStudents.map(studentName => {
                const p = studentProfiles[studentName] || {};
                const prof = p.profile || p;
                const avatarSrc = prof.photo || p.photo || avatarDataUri(studentName);
                const ev = evaluations[studentName] || {};
                const hasSup = ev.supervisorScore && Number(ev.supervisorScore) > 0;
                const hasTeach = ev.teacherScore && Number(ev.teacherScore) > 0;
                const supWeighted = hasSup ? ((Number(ev.supervisorScore) * 0.6).toFixed(2)) : '—';
                const teachWeighted = hasTeach ? (ev.teacherWeighted !== undefined ? Number(ev.teacherWeighted).toFixed(2) : (Number(ev.teacherScore) * 0.4).toFixed(2)) : '—';
                const finalGrade = ev.finalGrade ? Number(ev.finalGrade).toFixed(2) : (hasSup && hasTeach ? (Number(supWeighted) + Number(teachWeighted)).toFixed(2) : null);

                return `
                  <tr style="border-bottom:1px solid #e2e8f0;">
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      <div style="display:flex; align-items:center; gap:12px;">
                        <img 
                          src="${avatarSrc}" 
                          alt="${sanitizeHTML(studentName)}" 
                          style="width:44px; height:44px; min-width:44px; border-radius:50%; object-fit:cover; border:2px solid #2563eb; box-shadow:0 1px 4px rgba(37,99,235,0.12);" 
                          onerror="this.src='${avatarDataUri(studentName)}'" 
                        />
                        <div>
                          <strong style="font-size:13.5px; color:#0f172a; display:block; line-height:1.2;">${sanitizeHTML(studentName)}</strong>
                          <span style="font-size:11px; color:#64748b; display:block; margin-top:3px;">
                            LRN: <span style="font-family:monospace; font-weight:600; color:#1e293b;">${sanitizeHTML(prof.lrn || p.lrn || '—')}</span>
                          </span>
                        </div>
                      </div>
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      ${sanitizeHTML(p.strand || 'TVL')} &bull; ${sanitizeHTML(p.section || 'Grade 12')}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; font-size:12.5px;">
                      ${sanitizeHTML(p.hostCompany || 'Not Assigned')}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">
                      ${hasSup ? `
                        <strong style="color:#059669;">${supWeighted} pts</strong>
                        <span style="font-size:10.5px; color:#64748b; display:block;">(${ev.supervisorScore}%)</span>
                      ` : `
                        <span class="badge badge-warning" style="font-size:11px;">Pending</span>
                      `}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">
                      ${hasTeach ? `
                        <strong style="color:#2563eb;">${teachWeighted} pts</strong>
                        <span style="font-size:10.5px; color:#64748b; display:block;">(${Number(ev.teacherScore).toFixed(1)}%)</span>
                      ` : `
                        <span class="badge badge-warning" style="font-size:11px;">Pending</span>
                      `}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">
                      ${finalGrade ? `
                        <span class="badge badge-primary" style="font-size:13px; font-weight:700; padding:5px 10px;">
                          ${finalGrade}%
                        </span>
                      ` : `
                        <span style="color:#94a3b8; font-style:italic;">Awaiting Ratings</span>
                      `}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">
                      <span class="badge ${finalGrade ? 'badge-success' : 'badge-warning'}">
                        ${finalGrade ? 'Graded' : 'Incomplete'}
                      </span>
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">
                      <button type="button" class="btn ${hasTeach ? 'btn-outline' : 'btn-primary'} btn-small" onclick="window.openTeacherEvaluationModal('${sanitizeHTML(studentName)}')" style="font-size:11.5px; padding:4px 10px;">
                        <i class="fa-solid fa-pen-to-square mr-1"></i> ${hasTeach ? 'Re-Evaluate' : 'Evaluate'}
                      </button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  return renderSectionShell('Immersion Evaluation & Grading', sectionData?.intro || '', content);
}

export function renderTeacherClassRecord(currentUser, sectionData) {
  const advisoryStudents = getTeacherAdvisoryStudentsWithAccounts(currentUser) || [];
  const evaluations = getStudentEvaluations() || {};

  const content = `
    <div style="display:flex; flex-direction:column; gap:20px;">
      <div style="background:#fff; border:1px solid #cbd5e1; border-radius:12px; padding:24px; box-shadow:0 2px 6px rgba(0,0,0,0.04);">
        <!-- Official Header -->
        <div style="text-align:center; border-bottom:2px solid #1e3a8a; padding-bottom:16px; margin-bottom:20px;">
          <p style="text-transform:uppercase; font-size:11px; color:#64748b; margin:0 0 2px 0;">Republic of the Philippines &bull; Department of Education &bull; Region X</p>
          <h3 style="margin:0 0 4px 0; font-size:18px; color:#1e3a8a; font-weight:800;">TAGOLOAN SENIOR HIGH SCHOOL</h3>
          <h4 style="margin:0 0 2px 0; font-size:16px; color:#0f172a; font-weight:700;">OFFICIAL WORK IMMERSION CLASS RECORD</h4>
          <p style="margin:0; font-size:12.5px; color:#475569;">Senior High School Technical-Vocational-Livelihood &amp; Academic Tracks &bull; School Year 2026-2027</p>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; flex-wrap:wrap; gap:8px;">
          <div style="font-size:13px; color:#334155;">
            Assigned Section: <strong>Grade 12 TVL-ICT (Section A)</strong> &bull; Total Trainees: <strong>${advisoryStudents.length}</strong>
          </div>
          <button type="button" class="btn btn-primary btn-small" onclick="window.print()">
            <i class="fa-solid fa-print mr-1"></i> Print / Save Class Record
          </button>
        </div>

        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
            <thead>
              <tr style="background:#f1f5f9; text-align:left;">
                <th style="padding:8px 10px; border:1px solid #94a3b8; width:40px; text-align:center;">#</th>
                <th style="padding:8px 10px; border:1px solid #94a3b8;">Learner Name</th>
                <th style="padding:8px 10px; border:1px solid #94a3b8;">Track &amp; Strand</th>
                <th style="padding:8px 10px; border:1px solid #94a3b8;">Partner Industry</th>
                <th style="padding:8px 10px; border:1px solid #94a3b8; text-align:center;">Supervisor (60%)</th>
                <th style="padding:8px 10px; border:1px solid #94a3b8; text-align:center;">Teacher (40%)</th>
                <th style="padding:8px 10px; border:1px solid #94a3b8; text-align:center;">General Average</th>
                <th style="padding:8px 10px; border:1px solid #94a3b8; text-align:center;">Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${advisoryStudents.map((studentName, idx) => {
                const p = studentProfiles[studentName] || {};
                const prof = p.profile || p;
                const avatarSrc = prof.photo || p.photo || avatarDataUri(studentName);
                const ev = evaluations[studentName] || {};
                const hasSup = ev.supervisorScore && Number(ev.supervisorScore) > 0;
                const hasTeach = ev.teacherScore && Number(ev.teacherScore) > 0;
                const supWeighted = hasSup ? ((Number(ev.supervisorScore) * 0.6).toFixed(2)) : '—';
                const teachWeighted = hasTeach ? (ev.teacherWeighted !== undefined ? Number(ev.teacherWeighted).toFixed(2) : (Number(ev.teacherScore) * 0.4).toFixed(2)) : '—';
                const finalGrade = ev.finalGrade ? Number(ev.finalGrade).toFixed(2) : (hasSup && hasTeach ? (Number(supWeighted) + Number(teachWeighted)).toFixed(2) : null);
                const isPassed = finalGrade && Number(finalGrade) >= 75;

                return `
                  <tr>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1; text-align:center; font-weight:700;">${idx + 1}</td>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1; font-weight:600; color:#0f172a;">
                      <div style="display:flex; align-items:center; gap:10px;">
                        <img 
                          src="${avatarSrc}" 
                          alt="${sanitizeHTML(studentName)}" 
                          style="width:34px; height:34px; min-width:34px; border-radius:50%; object-fit:cover; border:1.5px solid #cbd5e1;" 
                          onerror="this.src='${avatarDataUri(studentName)}'" 
                        />
                        <div>
                          <span style="font-weight:700; color:#0f172a; font-size:13px; display:block;">${sanitizeHTML(studentName)}</span>
                          <div style="font-size:11px; color:#64748b; margin-top:2px; font-weight:500; white-space:nowrap; display:inline-block;">LRN:&nbsp;<span style="font-family:monospace; color:#334155;">${sanitizeHTML(prof.lrn || p.lrn || '—')}</span></div>
                        </div>
                      </div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1;">${sanitizeHTML(p.strand || prof.strand || '—')}</td>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1;">${sanitizeHTML(p.hostCompany || prof.company || 'Not assigned')}</td>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1; text-align:center;">${supWeighted}</td>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1; text-align:center;">${teachWeighted}</td>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1; text-align:center; font-weight:700; color:#1e3a8a;">
                      ${finalGrade ? `${finalGrade}%` : '—'}
                    </td>
                    <td style="padding:8px 10px; border:1px solid #cbd5e1; text-align:center; font-weight:600; color:${isPassed ? '#15803d' : '#b45309'};">
                      ${finalGrade ? (isPassed ? 'PASSED' : 'REMEDIAL') : 'INCOMPLETE'}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="display:flex; justify-content:space-between; margin-top:36px; padding-top:20px; border-top:1px dashed #cbd5e1;">
          <div style="text-align:center; width:30%;">
            <p style="border-top:1px solid #1e293b; padding-top:4px; font-weight:700; font-size:12.5px; margin:0;">
              ${sanitizeHTML(currentUser?.displayName || 'Work Immersion Teacher')}
            </p>
            <span style="font-size:11px; color:#64748b;">Work Immersion Teacher Adviser</span>
          </div>
          <div style="text-align:center; width:30%;">
            <p style="border-top:1px solid #1e293b; padding-top:4px; font-weight:700; font-size:12.5px; margin:0;">
              Principal / Track Head
            </p>
            <span style="font-size:11px; color:#64748b;">Senior High School Principal</span>
          </div>
        </div>
      </div>
    </div>
  `;

  return renderSectionShell('Class Record', sectionData?.intro || '', content);
}
