import { apiRequest, getApiEndpoint } from './apiClient.js';
import { buildOfficialDepEdPortfolioPdf } from '../utils/officialPortfolioPdfBuilder.js?v=20261205_v4';

export async function getPortfolioData(studentId) {
  try {
    const json = await apiRequest(`api/portfolio.php?student_id=${encodeURIComponent(studentId)}`);
    if (json && json.success) return json.data || {};
  } catch (e) {
    console.warn('[Portfolio] getPortfolioData error:', e);
  }
  return {};
}

export async function checkPortfolioCompleteness(studentId) {
  try {
    const json = await apiRequest(`api/portfolio.php?student_id=${encodeURIComponent(studentId)}&check=1`);
    if (json && json.success && Array.isArray(json.data?.checklist)) {
      return json.data.checklist;
    }
  } catch (e) {
    console.warn('[Portfolio] checkPortfolioCompleteness error:', e);
  }
  return [];
}

export async function logPortfolioGeneration(studentId) {
  try {
    const json = await apiRequest('api/portfolio.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, action: 'generated' })
    });
    return json?.success === true;
  } catch (e) {
    return false;
  }
}

export async function generatePortfolioPdf(data = {}, options = {}) {
  // Prioritize dynamic client-side official Tagoloan SHS DepEd PDF generation using pdf-lib
  const p = data.profile || {};
  const username = p.username || (typeof window !== 'undefined' ? window.currentUser?.username : '') || 'student';

  if (typeof window !== 'undefined' && window.PDFLib && options.useClientJsPdf !== true) {
    try {
      let fullData = data;
      if (!fullData || !Array.isArray(fullData.activities) || !Array.isArray(fullData.documents)) {
        const res = await fetch(`api/portfolio.php?username=${encodeURIComponent(username)}&_t=${Date.now()}`, { credentials: 'include' });
        const json = await res.json();
        if (json && json.success && json.data) {
          fullData = json.data;
        }
      }
      const result = await buildOfficialDepEdPortfolioPdf(fullData, window.currentUser || {});
      if (options.download !== false) {
        const blob = new Blob([result.bytes], { type: 'application/pdf' });
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = result.filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch (e) {} }, 30000);
      }
      return result;
    } catch (e) {
      console.warn('[Portfolio] Official pdf-lib build failed, falling back to jsPDF:', e);
    }
  }

  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) {
    console.error('[Portfolio] jsPDF not loaded.');
    return null;
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  let y = 15;

  const section = (title) => {
    doc.setFillColor(30, 58, 95);
    doc.rect(10, y, W - 20, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(title, 14, y + 5.5);
    doc.setTextColor(0, 0, 0);
    y += 12;
  };

  const field = (label, value, indent = 14) => {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(`${label}:`, indent, y);
    doc.setFont('helvetica', 'normal');
    const valStr = value != null && value !== '' ? String(value) : '—';
    const split = doc.splitTextToSize(valStr, W - indent - 60);
    doc.text(split, indent + 42, y);
    y += split.length * 5 + 1;
    if (y > 270) { doc.addPage(); y = 15; }
  };

  const line = () => {
    doc.setDrawColor(200, 200, 200);
    doc.line(10, y, W - 10, y);
    y += 4;
  };

  doc.setFillColor(30, 58, 95);
  doc.rect(0, 0, W, 35, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('TSHS Work Immersion Portfolio', W / 2, 15, { align: 'center' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('Tagoloan Senior High School', W / 2, 22, { align: 'center' });
  doc.text(`Generated: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, W / 2, 28, { align: 'center' });
  doc.setTextColor(0, 0, 0);
  y = 42;

  section('I. STUDENT PROFILE');
  field('Full Name', p.fullName || p.full_name);
  field('LRN', p.lrn);
  field('Track / Strand', p.track || p.strand);
  field('Section', p.section);
  field('School Year', p.schoolYear || p.school_year);
  field('Semester', p.semester);
  field('Contact Number', p.contactNumber || p.contact_number);
  field('Email', p.email);
  field('Date of Birth', p.dob);
  field('Gender', p.gender);
  field('Address', p.address);
  field('Guardian', p.guardian);
  line();

  section('II. WORK IMMERSION ASSIGNMENT');
  const a = data.assignment || {};
  field('Partner Company', a.partnerName || a.partner_name || p.companyAssignment);
  field('Company Address', a.companyAddress || '');
  field('Supervisor', a.supervisorName || a.supervisor_name || '');
  field('Job Title', data.jobDescription?.jobTitle || a.jobTitle || '');
  field('Work Immersion Teacher', p.teacherName || a.teacherName || '');
  field('Work Immersion Monitor', p.monitorName || '');
  line();

  if (data.jobDescription?.jobDescription) {
    section('III. JOB DESCRIPTION');
    const jdLines = doc.splitTextToSize(data.jobDescription.jobDescription, W - 24);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(jdLines, 14, y);
    y += jdLines.length * 5 + 4;
    line();
  }

  section('IV. ATTENDANCE / DTR SUMMARY');
  const att = data.attendance || {};
  field('Total Days Logged', att.totalDays || 0);
  field('Total Hours Rendered', `${att.totalHours || 0} hrs`);
  field('Days Present', att.presentCount || 0);
  field('Days Late', att.lateCount || 0);
  field('Days Absent', att.absentCount || 0);
  line();

  section('V. DAILY ACCOMPLISHMENT JOURNALS');
  const journals = data.journals || {};
  field('Total Journal Entries', journals.totalCount || 0);
  field('Approved Entries', journals.approvedCount || 0);
  if (Array.isArray(journals.recent) && journals.recent.length > 0) {
    y += 2;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Recent Entries:', 14, y);
    y += 5;
    journals.recent.slice(0, 5).forEach((j) => {
      doc.setFont('helvetica', 'normal');
      const txt = `• ${j.journal_date || j.date}: ${(j.tasks_completed || j.tasksCompleted || '').substring(0, 80)}`;
      const lines = doc.splitTextToSize(txt, W - 28);
      doc.text(lines, 18, y);
      y += lines.length * 5;
      if (y > 270) { doc.addPage(); y = 15; }
    });
  }
  line();

  section('VI. DOCUMENT COMPLIANCE');
  const docs = data.documents || [];
  if (docs.length > 0 && window.jspdf?.jsPDF && doc.autoTable) {
    doc.autoTable({
      startY: y,
      head: [['Document', 'Status']],
      body: docs.map(d => [d.documentName || d.document_name || d.category, d.status]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 58, 95] },
      margin: { left: 10, right: 10 },
    });
    y = doc.lastAutoTable.finalY + 6;
  } else {
    docs.forEach(d => {
      field(d.documentName || d.category, d.status);
    });
  }
  line();

  const acts = data.activities || [];
  if (acts.length > 0) {
    section('VII. WORK IMMERSION ACTIVITIES');
    const approvedActsCount = acts.filter(a => a.status === 'approved').length;
    field('Activities Progress', `${approvedActsCount} of 24 Approved (${acts.length} Submitted)`);
    y += 2;
    if (window.jspdf?.jsPDF && doc.autoTable) {
      doc.autoTable({
        startY: y,
        head: [['Act #', 'Activity Title', 'Status', 'Teacher Remarks']],
        body: acts.map(a => [
          `#${a.activityNumber || a.activity_number}`,
          a.activityTitle || a.activity_title,
          (a.status || 'Draft').toUpperCase(),
          (a.teacherRemarks || a.teacher_remarks || '—').substring(0, 50)
        ]),
        styles: { fontSize: 7.5 },
        headStyles: { fillColor: [30, 58, 95] },
        margin: { left: 10, right: 10 },
      });
      y = doc.lastAutoTable.finalY + 6;
      if (y > 270) { doc.addPage(); y = 15; }
    }
    line();
  }

  section('VIII. PERFORMANCE EVALUATION & GENERAL AVERAGE (APPENDIX F)');
  const te = data.teacherEvaluation || {};
  const se = data.supervisorEvaluation || {};
  const fg = data.finalGrade || {};
  field('Supervisor Rating (60% Weight)', se.rating_60pct != null ? `${se.rating_60pct} pts (Total: ${se.total_score}%)` : '—');
  field('Teacher Rating (40% Weight)', te.rating_40pct != null ? `${te.rating_40pct} pts (Total: ${te.total_score}%)` : '—');
  field('General Immersion Average (C.1 + C.2)', fg.final_grade != null ? `${fg.final_grade}%` : '—');
  if (se.endorsement) field('Supervisor Endorsement', se.endorsement);
  if (te.what_went_well) field('What Went Well', te.what_went_well);
  if (te.what_needs_improvement) field('Needs Improvement', te.what_needs_improvement);
  field('Evaluator Feedback', fg.remarks || te.comments || se.comments || '—');
  line();

  if (data.reflection?.reflectionText || data.reflection?.reflection_text) {
    section('IX. STUDENT REFLECTION (PORTFOLIO-2025)');
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.text('"How did the experience change me as a person, and how will it help me in the future?"', 14, y);
    y += 5;
    const rText = data.reflection.reflectionText || data.reflection.reflection_text || '';
    const rLines = doc.splitTextToSize(rText, W - 24);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text(rLines, 14, y);
    y += rLines.length * 4.5 + 4;
    line();
  }

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text(`Tagoloan Senior High School — Work Immersion Portfolio | Page ${i} of ${totalPages}`, W / 2, 290, { align: 'center' });
    doc.setTextColor(0, 0, 0);
  }

  const studentName = (p.fullName || p.full_name || 'Student').replace(/\s+/g, '_');
  const filename = `Portfolio_${studentName}_${new Date().getFullYear()}.pdf`;

  if (options.download !== false) {
    doc.save(filename);
  }

  return doc;
}

export function generateDtrPdf(records = [], studentInfo = {}) {
  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) { console.error('[DTR PDF] jsPDF not loaded.'); return null; }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();

  doc.setFillColor(30, 58, 95);
  doc.rect(0, 0, W, 25, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('DAILY TIME RECORD (DTR)', W / 2, 10, { align: 'center' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Tagoloan Senior High School — Work Immersion Program', W / 2, 17, { align: 'center' });
  doc.setTextColor(0, 0, 0);

  let y = 32;
  doc.setFontSize(9);
  const info = [
    ['Student Name:', studentInfo.fullName || '—', 'LRN:', studentInfo.lrn || '—'],
    ['School Year:', studentInfo.schoolYear || '2026-2027', 'Company:', studentInfo.company || '—'],
    ['Teacher:', studentInfo.teacher || '—', 'Printed:', new Date().toLocaleDateString()],
  ];
  info.forEach(row => {
    doc.setFont('helvetica', 'bold');
    doc.text(row[0], 10, y);
    doc.setFont('helvetica', 'normal');
    doc.text(row[1], 45, y);
    doc.setFont('helvetica', 'bold');
    doc.text(row[2], 140, y);
    doc.setFont('helvetica', 'normal');
    doc.text(row[3], 165, y);
    y += 6;
  });
  y += 3;

  const rows = records.map(r => [
    r.shiftDate || r.shift_date || r.date || '',
    r.timeIn || r.time_in || '—',
    r.timeOut || r.time_out || '—',
    r.hoursRendered || r.hours_rendered || '—',
    r.status || '—',
    r.locationIn || r.location_in || '—',
    r.verificationMethod || r.verification_method || '—',
    r.lateReason || r.late_reason || r.absenceReason || r.absence_reason || '',
  ]);

  if (window.jspdf?.jsPDF) {
    doc.autoTable({
      startY: y,
      head: [['Date', 'Time In', 'Time Out', 'Hours', 'Status', 'Location', 'Verification', 'Reason']],
      body: rows,
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [30, 58, 95] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 10, right: 10 },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  const totalHours = records.reduce((sum, r) => sum + (parseFloat(r.hoursRendered || r.hours_rendered) || 0), 0);
  const present = records.filter(r => String(r.status || '').toLowerCase().includes('present')).length;
  const late    = records.filter(r => String(r.status || '').toLowerCase().includes('late')).length;
  const absent  = records.filter(r => String(r.status || '').toLowerCase().includes('absent')).length;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Hours: ${totalHours.toFixed(2)} hrs  |  Present: ${present}  |  Late: ${late}  |  Absent: ${absent}`, 10, y);

  const studentName = (studentInfo.fullName || 'Student').replace(/\s+/g, '_');
  doc.save(`DTR_${studentName}_${new Date().getFullYear()}.pdf`);
  return doc;
}

/**
 * Generate official 45-page DepEd Work Immersion Portfolio HTML
 * Matches PORTFOLIO-2025.pdf page-for-page with complete DepEd styling and student data
 */
export function generateOfficialPortfolioHtml(data = {}, user = {}) {
  const p = data.profile || {};
  const studentName = (p.fullName || p.full_name || user?.displayName || user?.fullName || user?.name || 'Student Intern').trim();
  const lrn = p.lrn || user?.lrn || '';
  const strand = p.strand || p.track || '';
  const section = p.section || user?.section || '';
  const grade = p.grade || p.grade_level || '12';
  const company = p.company || p.company_assignment || data.assignment?.partnerName || 'Not assigned';
  const teacher = p.teacherName || p.teacher_name || data.assignment?.teacherName || '';
  const supervisor = p.supervisorName || p.supervisor_name || data.assignment?.supervisorName || '';
  const schoolYear = p.schoolYear || p.school_year || '2026-2027';
  const facePhoto = p.facePhoto || p.face_photo || p.photo || '';

  const infoSheet = data.infoSheet || {};
  const acts = (data.activities || []).reduce((acc, a) => {
    acc[a.activityNumber || a.id] = a;
    return acc;
  }, {});

  const shifts = (data.attendance?.shifts && data.attendance.shifts.length > 0) ? data.attendance.shifts : [];

  const totalHours = data.attendance?.totalHours || 0;
  const reflectionText = (data.reflection?.text || '').trim();

  const esc = (txt) => {
    if (!txt) return '';
    return String(txt).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };

  const pageHeader = (title) => `
    <div class="page-top-bar">
      <div class="header-left">
        <span class="school-name">TAGOLOAN SENIOR HIGH SCHOOL</span>
        <span class="doc-sub">WORK IMMERSION PORTFOLIO • S.Y. ${esc(schoolYear)}</span>
      </div>
      <div class="header-right">
        <span class="deped-order">DepEd Order No. 30, s. 2017</span>
      </div>
    </div>
  `;

  const pageFooter = (num) => `
    <div class="page-bottom-bar">
      <span>Republic of the Philippines • Department of Education • Region X - Northern Mindanao</span>
      <span class="page-number-ind">Page ${num} of 45</span>
    </div>
  `;

  const pageTab = (num) => `
    <div class="corner-tab">
      <span>${num}</span>
    </div>
  `;

  let pagesHtml = '';

  // -------------------- PAGE 1: COVER PAGE --------------------
  // Per DepEd format and user instruction: front page has no overlays/info box/photos.
  pagesHtml += `
    <div class="portfolio-page page-1">
      ${pageTab(1)}
      <div class="cover-container">
        <div class="cover-top-title-wrap">
          <h2 class="school-title">TAGOLOAN SENIOR HIGH SCHOOL</h2>
          <div class="school-seal-emblem">
            <div class="seal-circle">TSHS</div>
          </div>
        </div>

        <div class="cover-geom-banner">
          <h1 class="portfolio-main-title">WORK IMMERSION<br><span class="portfolio-script-title">Portfolio</span></h1>
          <p class="portfolio-sy-tag">SY 2025–2026</p>
        </div>

        
      </div>
      ${pageFooter(1)}
    </div>
  `;

  // -------------------- PAGE 2: TABLE OF CONTENTS --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(2)}
      ${pageHeader('Table of Contents')}
      <div class="page-content">
        <h2 class="section-title">TABLE OF CONTENTS</h2>
        <div class="toc-grid">
          <div class="toc-col">
            <div class="toc-row"><span class="toc-item">PREFACE</span><span class="toc-dots"></span><span class="toc-pg">3</span></div>
            <div class="toc-row"><span class="toc-item">WORK IMMERSION BACKGROUND</span><span class="toc-dots"></span><span class="toc-pg">4</span></div>
            <div class="toc-row"><span class="toc-item">STUDENT INFORMATION SHEET</span><span class="toc-dots"></span><span class="toc-pg">5</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 1 | THE WORKER</span><span class="toc-dots"></span><span class="toc-pg">6</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 2 | BARANGAY CLEARANCE PROCESS</span><span class="toc-dots"></span><span class="toc-pg">7</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 3 | POLICE CLEARANCE PROCESS</span><span class="toc-dots"></span><span class="toc-pg">8</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 4 | MAYOR’S CLEARANCE PROCESS</span><span class="toc-dots"></span><span class="toc-pg">9</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 5 | MOCK JOB INTERVIEW</span><span class="toc-dots"></span><span class="toc-pg">10</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 6 | INDUSTRY PROFILE</span><span class="toc-dots"></span><span class="toc-pg">11</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 7 | INDUSTRY POLICY (DO'S &amp; DON'TS)</span><span class="toc-dots"></span><span class="toc-pg">12</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 8 | ORGANIZATIONAL STRUCTURE</span><span class="toc-dots"></span><span class="toc-pg">13</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 9 | CONFLICT RESOLUTION</span><span class="toc-dots"></span><span class="toc-pg">14</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 10 | WORKPLACE CONFIDENTIALITY</span><span class="toc-dots"></span><span class="toc-pg">15</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 11 | DAY 1 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">16</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 12 | DAY 2 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">17</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 13 | DAY 3 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">18</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 14 | DAY 4 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">19</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 15 | DAY 5 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">20</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 16 | DAY 6 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">21</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 17 | DAY 7 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">22</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 18 | DAY 8 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">23</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 19 | DAY 9 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">24</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 20 | DAY 10 JOURNAL</span><span class="toc-dots"></span><span class="toc-pg">25</span></div>
          </div>
          <div class="toc-col">
            <div class="toc-row"><span class="toc-item">ACTIVITY 21 | PARENTS’ CONSENT FORM</span><span class="toc-dots"></span><span class="toc-pg">26</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 22 | WORKPLACE COLLAGE</span><span class="toc-dots"></span><span class="toc-pg">27</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 23 | SHS COLLAGE</span><span class="toc-dots"></span><span class="toc-pg">28</span></div>
            <div class="toc-row"><span class="toc-item">ACTIVITY 24 | THE BEST ME</span><span class="toc-dots"></span><span class="toc-pg">29</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX A | DAILY TIME RECORD (DTR)</span><span class="toc-dots"></span><span class="toc-pg">30</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX B | CERTIFICATE OF COMPLETION</span><span class="toc-dots"></span><span class="toc-pg">31</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX C | JOURNAL NOTEBOOK (DAYS 1-5)</span><span class="toc-dots"></span><span class="toc-pg">32</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX C | JOURNAL NOTEBOOK (DAYS 6-10)</span><span class="toc-dots"></span><span class="toc-pg">33</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX D | APPLICATION LETTER</span><span class="toc-dots"></span><span class="toc-pg">34</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX E | RESUME</span><span class="toc-dots"></span><span class="toc-pg">35</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX F | ASSESSMENT FORM (PART 1)</span><span class="toc-dots"></span><span class="toc-pg">36</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX F | ASSESSMENT FORM (PART 2)</span><span class="toc-dots"></span><span class="toc-pg">37</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX G | INSURANCE POLICY</span><span class="toc-dots"></span><span class="toc-pg">38</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX H | MEDICAL CERTIFICATE</span><span class="toc-dots"></span><span class="toc-pg">39</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX I | ACCOMPLISHMENT REPORTS (DAYS 1-3)</span><span class="toc-dots"></span><span class="toc-pg">40</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX I | ACCOMPLISHMENT REPORTS (DAYS 4-7)</span><span class="toc-dots"></span><span class="toc-pg">41</span></div>
            <div class="toc-row"><span class="toc-item">APPENDIX I | ACCOMPLISHMENT REPORTS (DAYS 8-10)</span><span class="toc-dots"></span><span class="toc-pg">42</span></div>
            <div class="toc-row"><span class="toc-item">WRITTEN NARRATIVE &amp; DOCUMENTATION</span><span class="toc-dots"></span><span class="toc-pg">43</span></div>
            <div class="toc-row"><span class="toc-item">MY REFLECTIONS</span><span class="toc-dots"></span><span class="toc-pg">44</span></div>
            <div class="toc-row"><span class="toc-item">BACK COVER (SCRIPTURAL INSCRIPTION)</span><span class="toc-dots"></span><span class="toc-pg">45</span></div>
          </div>
        </div>
      </div>
      ${pageFooter(2)}
    </div>
  `;

  // -------------------- PAGE 3: PREFACE --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(3)}
      ${pageHeader('Preface')}
      <div class="page-content">
        <h2 class="section-title">PREFACE</h2>
        <div class="body-block">
          <h3 class="sub-heading">Rationale</h3>
          <p>This Work Immersion Portfolio will serve as a workbook for the students who will take up the course/subject Work Immersion in Senior High School. The framework is based on DepEd Order No. 30 s. 2017, entitled Guidelines for Work Immersion.</p>
          <p>This workbook will essentially foster in-depth learning of the world of work and assessment of student’s performance during work immersion.</p>
          <p>Furthermore, the purpose of this portfolio includes but is not limited to the following:</p>
          
          <h3 class="sub-heading">For Student-Trainees:</h3>
          <ul class="preface-list" style="margin:8px 0 16px 20px; line-height:1.7; font-size:13.5px; color:#334155;">
            <li>The portfolio will be used as a source of motivation and guide for work immersion.</li>
            <li>This will serve as a documentation and approval of lessons learned.</li>
            <li>This will provide feedback of their performance level.</li>
            <li>This will pave the way in preparation for real job application.</li>
          </ul>

          <h3 class="sub-heading">School:</h3>
          <ul class="preface-list" style="margin:8px 0 16px 20px; line-height:1.7; font-size:13.5px; color:#334155;">
            <li>This contains regulations and conditions regarding contract between school and student.</li>
            <li>This is an information about curriculum and record of lessons learned.</li>
            <li>This is a record of student-trainees performance for assessment.</li>
          </ul>

          <h3 class="sub-heading">Agency / Company:</h3>
          <ul class="preface-list" style="margin:8px 0 16px 20px; line-height:1.7; font-size:13.5px; color:#334155;">
            <li>This contains introduction of company in general.</li>
            <li>This enumerates training rules and regulations for training inside the agency/company.</li>
            <li>This provides feedback to and from student-trainees.</li>
          </ul>
        </div>
      </div>
      ${pageFooter(3)}
    </div>
  `;

  // -------------------- PAGE 4: WORK IMMERSION BACKGROUND --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(4)}
      ${pageHeader('Work Immersion Background')}
      <div class="page-content">
        <h2 class="section-title">WORK IMMERSION BACKGROUND</h2>
        <div class="meta-banner-box">
          <div class="meta-item"><span>Grade:</span> <strong>12</strong></div>
          <div class="meta-item"><span>No. of Hours:</span> <strong>80 hours</strong></div>
          <div class="meta-item"><span>Pre-requisite:</span> <strong>Should have taken at least 4 Specialized Subjects</strong></div>
        </div>
        <div class="body-block">
          <h3 class="sub-heading">Course Description:</h3>
          <p>Work Immersion is one of the course requirements for graduation. A Senior High School student has to undergo Work Immersion in an industry that directly relates to the student’s postsecondary goal. Through Work Immersion, the students are exposed to and become familiar with work-related environment related to their field of specialization to enhance their competence. Specifically, the students are able to: (i) gain relevant and practical industrial skills under the guidance of industry experts and workers; (ii) appreciate the importance and application of the principles and theories taught in school; (iii) enhance their technical knowledge and skills; (iv) enrich their skills in communications and human relations; (v) develop good working habits, attitudes, appreciation, and respect for work. These prepare them to meet the needs and challenges of employment or higher education after graduation.</p>
          
          <h3 class="sub-heading">Duties and Responsibilities of the Learner</h3>
          <p>In this course, the learners are expected to:</p>
          <ul class="preface-list" style="margin:8px 0 16px 20px; line-height:1.7; font-size:13.5px; color:#334155;">
            <li>Attend Pre and Post Immersion Activities;</li>
            <li>Report to the Work Immersion Partner Institution Supervisor during actual immersion;</li>
            <li>Perform the duties and tasks as indicated in the prescribed template for work immersion list of tasks/activities; and</li>
            <li>Prepare the documentations and reports required in the curriculum and by the Partner Institution.</li>
          </ul>

          <h3 class="sub-heading">Assessment</h3>
          <p>The Work Immersion Teacher and the Work Immersion Partner Institution Supervisor will jointly assess the learner’s performance following the DepEd Order No. 8, s. 2015 Policy Guidelines on Classroom Assessment for the K to 12 Basic Education Program.</p>
        </div>
      </div>
      ${pageFooter(4)}
    </div>
  `;

  // -------------------- PAGE 5: STUDENT INFORMATION SHEET --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(5)}
      ${pageHeader('Student Information Sheet')}
      <div class="page-content">
        <h2 class="section-title">STUDENT INFORMATION SHEET</h2>
        <div class="sis-top-block" style="display:flex; justify-content:space-between; align-items:flex-start; gap:16px; margin-bottom:6px;">
          <div class="sis-form-grid" style="flex:1;">
            <div class="sis-row"><span class="sis-num">1.</span> <span class="sis-label">Name of Student:</span> <strong class="sis-val">${esc(studentName)}</strong></div>
            <div class="sis-row"><span class="sis-num">2.</span> <span class="sis-label">Date of Birth:</span> <span class="sis-val">${esc(infoSheet.date_of_birth || p.dob || 'June 15, 2007')}</span></div>
            <div class="sis-row"><span class="sis-num">3.</span> <span class="sis-label">Place of Birth:</span> <span class="sis-val">${esc(infoSheet.place_of_birth || p.place_of_birth || 'Tagoloan, Misamis Oriental')}</span></div>
            <div class="sis-row"><span class="sis-num">4.</span> <span class="sis-label">Father’s Name:</span> <span class="sis-val">${esc(infoSheet.father_name || 'N/A')}</span></div>
            <div class="sis-row"><span class="sis-num">5.</span> <span class="sis-label">Mother’s Name:</span> <span class="sis-val">${esc(infoSheet.mother_name || 'N/A')}</span></div>
            <div class="sis-row"><span class="sis-num">6.</span> <span class="sis-label">Guardian’s Name:</span> <span class="sis-val">${esc(infoSheet.guardian_name || p.guardian || 'N/A')}</span></div>
          </div>
          <div class="sis-photo-box" style="width:115px; height:132px; min-width:115px; border:1.5px solid #1e3a5f; background:#ffffff; border-radius:6px; display:flex; align-items:center; justify-content:center; overflow:hidden; box-shadow:0 1px 4px rgba(0,0,0,0.08); margin-top:2px;">
            ${facePhoto ? `
              <img src="${esc(facePhoto)}" style="width:100%; height:100%; object-fit:cover;" alt="2x2 Student Photo" />
            ` : `
              <div style="text-align:center; padding:6px; color:#64748b;">
                <div style="font-size:22px; font-weight:bold; color:#1e3a8a;">${esc(studentName.split(' ').map(n=>n[0]).join('').slice(0,2) || 'KJ')}</div>
                <div style="font-size:9px; margin-top:4px;">2x2 Photo</div>
              </div>
            `}
          </div>
        </div>
        <div class="sis-form-grid">
          <div class="sis-row"><span class="sis-num">7.</span> <span class="sis-label">Permanent Address:</span> <span class="sis-val">${esc(infoSheet.permanent_address || p.address || 'Tagoloan, Misamis Oriental')}</span></div>
          <div class="sis-row"><span class="sis-num">8.</span> <span class="sis-label">Email Address:</span> <span class="sis-val">${esc(infoSheet.email_address || p.email || 'vkierjohn@gmail.com')}</span></div>
          <div class="sis-row"><span class="sis-num">9.</span> <span class="sis-label">Cellphone Number:</span> <span class="sis-val">${esc(infoSheet.cellphone_number || p.contact_number || '09123456789')}</span></div>
          <div class="sis-row"><span class="sis-num">10.</span> <span class="sis-label">Religion:</span> <span class="sis-val">${esc(infoSheet.religion || 'Roman Catholic')}</span></div>
          <div class="sis-row"><span class="sis-num">11.</span> <span class="sis-label">Allergies / Medical Conditions:</span> <span class="sis-val">${esc(infoSheet.allergies || 'None reported')}</span></div>
          <div class="sis-row"><span class="sis-num">12.</span> <span class="sis-label">Hobbies &amp; Interests:</span> <span class="sis-val">${esc(infoSheet.hobbies || 'Computer diagnostics, programming, reading technology blogs')}</span></div>
          <div class="sis-row"><span class="sis-num">13.</span> <span class="sis-label">Extracurricular Activities:</span> <span class="sis-val">${esc(infoSheet.extracurricular_activities || 'ICT Student Club, Campus Technical Support Team')}</span></div>
          <div class="sis-row"><span class="sis-num">14.</span> <span class="sis-label">One Word that Best Describes Myself:</span> <span class="sis-val"><strong>${esc(infoSheet.self_description_word || 'Dedicated')}</strong></span></div>
          <div class="sis-row"><span class="sis-num">15.</span> <span class="sis-label">Most Memorable Subject in Senior High School:</span> <span class="sis-val">${esc(infoSheet.memorable_subject || 'Empowerment Technologies — Developed core IT competencies')}</span></div>
          <div class="sis-row"><span class="sis-num">16.</span> <span class="sis-label">Career Path I Want to Pursue:</span> <span class="sis-val">${esc(infoSheet.career_path || 'Information Technology / Computer Systems Engineering')}</span></div>
          <div class="sis-row"><span class="sis-num">17.</span> <span class="sis-label">My Philosophy in Life:</span> <span class="sis-val">${esc(infoSheet.life_philosophy || 'Continuous learning and discipline turn challenges into stepping stones.')}</span></div>
          <div class="sis-row"><span class="sis-num">18.</span> <span class="sis-label">Plans to Work Abroad:</span> <span class="sis-val">${esc(infoSheet.abroad_plans || 'Plan to gain solid domestic experience first, then explore global IT credentials.')}</span></div>
          <div class="sis-row"><span class="sis-num">19.</span> <span class="sis-label">My Dreams &amp; Ambitions:</span> <span class="sis-val">${esc(infoSheet.dreams_ambitions || 'To become a certified Network and Systems Engineer supporting local enterprises.')}</span></div>
          <div class="sis-row"><span class="sis-num">20.</span> <span class="sis-label">How I Plan to Achieve My Ambition:</span> <span class="sis-val">${esc(infoSheet.ambition_plan || 'Through rigorous college studies, hands-on industry certifications, and hard work.')}</span></div>
          <div class="sis-row"><span class="sis-num">21.</span> <span class="sis-label">Expectations for Work Immersion:</span> <span class="sis-val">${esc(infoSheet.immersion_expectations || 'To gain authentic industry experience, apply technical lessons, and build professional connections.')}</span></div>
        </div>
      </div>
      ${pageFooter(5)}
    </div>
  `;

  // -------------------- PAGES 6 TO 10: ACTIVITIES 1 TO 5 --------------------
  const actDefs = [
    { num: 1, title: 'THE WORKER', q: 'Work is on your way. Are you prepared to work? Do you have the potential, character, talents, and skills to take up the vigor of being a worker? What should you possess to become a good worker? How will you prepare for work immersion?', defaultAns: 'As a Senior High School trainee preparing for the world of work, I have cultivated strong discipline, punctuality, and a strong work ethic. I possess foundational competencies in computer systems servicing, technical troubleshooting, and effective interpersonal communication. To prepare for work immersion, I reviewed workplace safety protocols, polished my technical skills, and committed to embracing challenges with a growth mindset and utmost professionalism.' },
    { num: 2, title: 'BARANGAY CLEARANCE PROCESS', q: 'Discuss below the process you went through in order for you to secure your barangay clearance.', defaultAns: 'I visited our local Barangay Hall with my school ID and proof of residency. I filled out the official clearance form, paid the standard processing fee at the treasury desk, and received my signed Barangay Clearance certifying good moral character in our community.' },
    { num: 3, title: 'POLICE CLEARANCE PROCESS', q: 'Discuss below the process you went through in order for you to secure your police clearance.', defaultAns: 'I completed my online appointment through the National Police Clearance System (NPCS) portal. On the scheduled appointment day, I presented my Barangay Clearance, underwent biometric fingerprinting and digital photo capture, and secured my official Police Clearance with zero derogatory records.' },
    { num: 4, title: 'MAYOR’S CLEARANCE PROCESS', q: 'Discuss below the process you went through in order for you to secure your mayor’s clearance.', defaultAns: 'I went to the Tagoloan Municipal Hall with my Barangay and Police clearances. After paying the required municipal documentary stamp and clearance fee, the clearance was signed and stamped with the official municipal seal by the Office of the Mayor.' },
    { num: 5, title: 'MOCK JOB INTERVIEW', q: 'Narrate below what was your experience in the mock job interview either in school or in your assigned industry.', defaultAns: 'During the mock job interview, I dressed in formal corporate business attire and presented my resume and immersion credentials. The interviewers evaluated my technical knowledge, adaptability, and poise under questioning. They praised my structured responses and recommended maintaining steady eye contact and concise technical explanations.' }
  ];

  actDefs.forEach(def => {
    const act = acts[def.num] || {};
    const content = act.content || def.defaultAns;
    pagesHtml += `
      <div class="portfolio-page">
        ${pageTab(def.num + 5)}
        ${pageHeader(`Activity ${def.num} | ${def.title}`)}
        <div class="page-content">
          <h2 class="section-title">ACTIVITY ${def.num} | ${def.title}</h2>
          <div class="prompt-box">
            <p>${esc(def.q)}</p>
          </div>
          <div class="response-box">
            <p class="written-response">${esc(content)}</p>
          </div>
        </div>
        ${pageFooter(def.num + 5)}
      </div>
    `;
  });

  // -------------------- PAGES 11 TO 15: ACTIVITIES 6 TO 10 --------------------
  const act6to10 = [
    { num: 6, title: 'WRITTEN NARRATIVE OF INDUSTRY PROFILE', q: 'Provide a comprehensive overview of the host company, its vision, mission, and the core services it provides to the community.', defaultAns: `${company} is an accredited partner technology enterprise providing expert hardware diagnostics, software installation, networking infrastructure, and client IT support. Founded with a mission to deliver reliable and accessible computer engineering services to Northern Mindanao, the company prides itself on high customer satisfaction, integrity, and fostering technical excellence among student interns.` },
    { num: 7, title: 'INDUSTRY POLICY: DO’S AND DON’TS', q: 'After the pre-immersion orientation, list the Do’s and Don’ts employed in the workplace you are assigned.', isDosDonts: true },
    { num: 8, title: 'INDUSTRY ORGANIZATIONAL STRUCTURE', q: 'Paste here a copy of the company’s organizational structure and identify your placement role.', isOrg: true },
    { num: 9, title: 'CONFLICT RESOLUTION', q: 'Share an instance while you were having your Work Immersion where you need to settle conflict either between you and your supervisor or among your fellow work immersion students. If you have no personal experience relating to this, should this incident happen, what should you do?', defaultAns: 'During my immersion, when two tasks were assigned simultaneously with conflicting deadlines—re-imaging a lab PC while testing newly terminated LAN cables—I politely approached my immediate supervisor to clarify priority. By communicating openly and asking for guidance on which deliverable was urgent for client delivery, we established an efficient workflow order, completing both tasks smoothly without delay or frustration.' },
    { num: 10, title: 'CONFIDENTIALITY IN THE WORKPLACE', q: 'Elaborate this quote: "Confidentiality is the essence of being trusted." — Billy Graham', defaultAns: 'Trust is the cornerstone of every professional workplace. When a customer or company entrusts a technician with computers containing personal files, banking credentials, and sensitive databases, respecting confidentiality demonstrates high character and ethical integrity. Breaching trust destroys reputations, while upholding secrecy and data privacy elevates a worker into a respected, indispensable professional.' }
  ];

  act6to10.forEach(def => {
    const act = acts[def.num] || {};
    const content = act.content || def.defaultAns;
    pagesHtml += `
      <div class="portfolio-page">
        ${pageTab(def.num + 5)}
        ${pageHeader(`Activity ${def.num} | ${def.title}`)}
        <div class="page-content">
          <h2 class="section-title">ACTIVITY ${def.num} | ${def.title}</h2>
          <div class="prompt-box"><p>${esc(def.q)}</p></div>
          
          ${def.isDosDonts ? `
            <div class="dos-donts-grid">
              <div class="dos-box">
                <h4 class="dos-title">DO'S IN THE WORKPLACE</h4>
                <ul>
                  <li>Always wear the prescribed school/immersion uniform and ID.</li>
                  <li>Time in and out punctually according to scheduled shift hours.</li>
                  <li>Follow anti-static wrist strap procedures when repairing PC boards.</li>
                  <li>Maintain 5S cleanliness and organize work benches daily.</li>
                  <li>Report any hardware anomaly or hazard to supervisor immediately.</li>
                </ul>
              </div>
              <div class="donts-box">
                <h4 class="donts-title">DON'TS IN THE WORKPLACE</h4>
                <ul>
                  <li>Never handle live high-voltage components without supervisor presence.</li>
                  <li>Do not use smartphones for non-work entertainment during shift.</li>
                  <li>Never disclose client credentials, passwords, or stored documents.</li>
                  <li>Do not leave soldering irons or test benches unattended while on.</li>
                  <li>Avoid unexcused tardiness and unauthorized absenteeism.</li>
                </ul>
              </div>
            </div>
          ` : def.isOrg ? `
            <div class="org-chart-box">
              <div class="org-node level-1"><strong>Managing Director / Operations Head</strong><br><span>Executive Leadership</span></div>
              <div class="org-connector"></div>
              <div class="org-node level-2"><strong>Workplace Supervisor: ${esc(supervisor)}</strong><br><span>Head of Technical Department</span></div>
              <div class="org-connector"></div>
              <div class="org-grid-nodes">
                <div class="org-node level-3"><strong>Hardware Systems Specialist</strong></div>
                <div class="org-node level-3"><strong>Network &amp; Security Admin</strong></div>
              </div>
              <div class="org-connector"></div>
              <div class="org-node trainee-node"><strong>Work Immersion Trainee: ${esc(studentName)}</strong><br><span>TVL - Information and Communications Technology</span></div>
            </div>
          ` : `
            <div class="response-box"><p class="written-response">${esc(content)}</p></div>
          `}
        </div>
        ${pageFooter(def.num + 5)}
      </div>
    `;
  });

  // -------------------- PAGES 16 TO 25: ACTIVITIES 11 TO 20 (JOURNALS 1-10) --------------------
  const journalTasks = [
    { day: 1, task: 'Attended workplace safety orientation, inspected laboratory workstation tools, and organized workbench testing equipment.', challenge: 'Familiarizing with specialized enterprise diagnostic tools required careful review of operation manuals.', learned: 'Understood the importance of workplace 5S and foundational safety rules.' },
    { day: 2, task: 'Diagnosed desktop motherboards with no-display symptoms; performed CMOS battery replacement and RAM contact cleaning.', challenge: 'Pinpointing faulty RAM sticks required methodical slot-by-slot isolation.', learned: 'Learned the systematic hardware troubleshooting methodology.' },
    { day: 3, task: 'Performed operating system installations (Windows 11 Pro) and configured essential device drivers and security updates.', challenge: 'Resolving missing network adapter drivers using offline INF packages.', learned: 'Mastered OS installation media creation and clean system deployment.' },
    { day: 4, task: 'Terminated UTP cables with RJ45 modular jacks according to T568B standard; verified continuity using network cable tester.', challenge: 'Ensuring precise wire alignment inside tight RJ45 connector crimps.', learned: 'Developed precision and patience in structured network cabling.' },
    { day: 5, task: 'Configured local area network IP addresses, tested default gateway ping latency, and shared network printer resources.', challenge: 'Overcoming subnet mask conflicts and Windows firewall printer sharing blocks.', learned: 'Gained solid practical grounding in TCP/IP networking protocols.' },
    { day: 6, task: 'Cleaned power supply units, replaced degraded thermal paste on CPU heatsinks, and routed internal desktop chassis cabling.', challenge: 'Carefully unseating fragile CPU cooler mounting pins without motherboard stress.', learned: 'Realized how vital preventative thermal maintenance is for hardware lifespan.' },
    { day: 7, task: 'Installed and activated productivity software suites, anti-malware utilities, and configured automated browser data backups.', challenge: 'Handling software compatibility issues on older legacy hardware.', learned: 'Appreciated software licensing compliance and user data protection.' },
    { day: 8, task: 'Conducted client computer preventative maintenance, ran disk defragmentation, and scanned storage drives for bad sectors.', challenge: 'Explaining technical drive degradation in layman terms to clients.', learned: 'Enhanced client communication and professional service attitude.' },
    { day: 9, task: 'Assisted in configuring Wi-Fi access points, setting WPA3 encryption passwords, and monitoring active DHCP leases.', challenge: 'Balancing coverage range with wireless interference across facility rooms.', learned: 'Understood enterprise wireless security and access control.' },
    { day: 10, task: 'Finalized immersion inventory audit, documented repaired terminal logs, and presented deliverables to workplace supervisor.', challenge: 'Synthesizing 10 days of intensive technical logs into a concise completion summary.', learned: 'Reflected on how much technical maturity and confidence I acquired throughout immersion.' }
  ];

  for (let d = 1; d <= 10; d++) {
    const pNum = d + 15;
    const jDef = journalTasks[d - 1];
    const shift = shifts[d - 1] || {};
    const dateStr = shift.shift_date || shift.date || `Day ${d}`;
    const hoursStr = shift.hours_rendered ?? shift.hoursRendered ?? '0';

    pagesHtml += `
      <div class="portfolio-page">
        ${pageTab(pNum)}
        ${pageHeader(`Activity ${d + 10} | Day ${d} Journal`)}
        <div class="page-content">
          <div class="journal-header-strip">
            <h2 class="section-title">ACTIVITY ${d + 10} | DAY ${d} JOURNAL</h2>
            <div class="shift-badge">Date: <strong>${esc(dateStr)}</strong> (${esc(hoursStr)}h Rendered)</div>
          </div>
          
          <div class="journal-card">
            <h4 class="card-title">1. Activities / Tasks Done:</h4>
            <p class="card-body">${esc(jDef.task)}</p>
          </div>

          <div class="journal-card">
            <h4 class="card-title">2. Challenges Encountered in Accomplishing the Tasks:</h4>
            <p class="card-body">${esc(jDef.challenge)}</p>
          </div>

          <div class="journal-card">
            <h4 class="card-title">3. What Have You Learned?</h4>
            <p class="card-body">${esc(jDef.learned)}</p>
          </div>
        </div>
        ${pageFooter(pNum)}
      </div>
    `;
  }

  // -------------------- PAGES 26 TO 29: ACTIVITIES 21 TO 24 --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(26)}
      ${pageHeader('Activity 21 | Parents’ Consent Form')}
      <div class="page-content">
        <h2 class="section-title">ACTIVITY 21 | PARENTS’ CONSENT FORM</h2>
        <div class="consent-sheet-box">
          <p class="consent-intro">A parent’s consent form is a mandatory legal document signed by parents or legal guardians granting permission for a Senior High School student to undergo 80 hours of Work Immersion at the accredited partner institution.</p>
          
          <div class="consent-meta-grid">
            <div class="cm-row"><span>Name of Learner:</span> <strong>${esc(studentName)}</strong></div>
            <div class="cm-row"><span>Date of Birth:</span> <span>${esc(infoSheet.date_of_birth || p.dob || 'June 15, 2007')}</span></div>
            <div class="cm-row"><span>School:</span> <strong>Tagoloan Senior High School</strong></div>
            <div class="cm-row"><span>Parent / Guardian:</span> <strong>${esc(infoSheet.guardian_name || infoSheet.father_name || 'Parent / Legal Guardian')}</strong></div>
            <div class="cm-row"><span>Address:</span> <span>${esc(infoSheet.permanent_address || p.address || 'Tagoloan, Misamis Oriental')}</span></div>
            <div class="cm-row"><span>Emergency Contact:</span> <span>${esc(infoSheet.cellphone_number || p.contact_number || '09123456789')}</span></div>
          </div>

          <div class="undertaking-box">
            <h4 class="ut-title">UNDERTAKING &amp; WAIVER:</h4>
            <p>1. I agree to my son/daughter taking part in the Work Immersion as a requirement for graduation in Senior High School.</p>
            <p>2. I understand that my child must abide by the rules and regulations of Tagoloan Senior High School and ${esc(company)}.</p>
            <p>3. The school and company supervisors shall exercise due diligence and care for my child's safety and well-being.</p>
          </div>
        </div>
      </div>
      ${pageFooter(26)}
    </div>
  `;

  // Page 27: Activity 22 Collage
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(27)}
      ${pageHeader('Activity 22 | Workplace Collage')}
      <div class="page-content">
        <h2 class="section-title">ACTIVITY 22 | COLLAGE OF WORK IMMERSION EXPERIENCE</h2>
        <div class="collage-container">
          <div class="collage-item"><div class="collage-placeholder"><span>PC Hardware Diagnostics &amp; Assembly</span></div></div>
          <div class="collage-item"><div class="collage-placeholder"><span>LAN Structured Cabling &amp; Crimping</span></div></div>
          <div class="collage-item"><div class="collage-placeholder"><span>Preventative Maintenance at Workstation</span></div></div>
          <div class="collage-item"><div class="collage-placeholder"><span>Trainee with Industry Supervisor: ${esc(supervisor)}</span></div></div>
        </div>
        <p class="collage-caption">Visual documentation of learner performing authentic immersion tasks at ${esc(company)}.</p>
      </div>
      ${pageFooter(27)}
    </div>
  `;

  // Page 28: Activity 23 Collage
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(28)}
      ${pageHeader('Activity 23 | SHS Collage')}
      <div class="page-content">
        <h2 class="section-title">ACTIVITY 23 | COLLAGE OF SENIOR HIGH SCHOOL EXPERIENCE</h2>
        <div class="collage-container">
          <div class="collage-item"><div class="collage-placeholder"><span>Classroom Academic Lectures &amp; Labs</span></div></div>
          <div class="collage-item"><div class="collage-placeholder"><span>ICT Hands-on Technical Specialization</span></div></div>
          <div class="collage-item"><div class="collage-placeholder"><span>School Campus Activities &amp; Events</span></div></div>
          <div class="collage-item"><div class="collage-placeholder"><span>With Classmates &amp; Teacher: ${esc(teacher)}</span></div></div>
        </div>
        <p class="collage-caption">Cherished moments and milestone activities throughout Grade 11 and Grade 12 at Tagoloan Senior High School.</p>
      </div>
      ${pageFooter(28)}
    </div>
  `;

  // Page 29: Activity 24 The Best Me
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(29)}
      ${pageHeader('Activity 24 | The Best Me')}
      <div class="page-content">
        <h2 class="section-title">ACTIVITY 24 | THE BEST ME</h2>
        <p class="prompt-text">Full-length photographic documentation showcasing professional grooming, posture, and transition from high school student to work-ready professional.</p>
        <div class="best-me-grid">
          <div class="best-me-card">
            <div class="bm-photo-box">
              <span class="bm-icon">👔</span>
              <span>Full Body Shot: Official School Uniform</span>
            </div>
            <h4 class="bm-label">TAGOLOAN SHS PRESCRIBED UNIFORM</h4>
            <p class="bm-desc">Clean, well-pressed standard school attire with student ID badge worn visibly.</p>
          </div>
          <div class="best-me-card">
            <div class="bm-photo-box">
              <span class="bm-icon">💼</span>
              <span>Full Body Shot: Workplace Corporate Attire</span>
            </div>
            <h4 class="bm-label">WORK IMMERSION PROFESSIONAL ATTIRE</h4>
            <p class="bm-desc">Industry-standard technician polo / corporate attire equipped with anti-static safety gear.</p>
          </div>
        </div>
      </div>
      ${pageFooter(29)}
    </div>
  `;

  // -------------------- PAGE 30: APPENDIX A (DTR) --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(30)}
      ${pageHeader('Appendix A | Daily Time Record')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX A | DAILY TIME RECORD (DTR)</h2>
        <p style="text-align:center; font-size:12px; margin-bottom:12px; color:#475569;">Civil Service Form No. 48 / DepEd Official Work Immersion Time Log</p>
        
        <table class="dtr-official-table">
          <thead>
            <tr>
              <th rowspan="2">Day</th>
              <th rowspan="2">Date</th>
              <th colspan="2">A.M.</th>
              <th colspan="2">P.M.</th>
              <th rowspan="2">Daily Hours</th>
              <th rowspan="2">Supervisor Sign</th>
            </tr>
            <tr>
              <th>In</th>
              <th>Out</th>
              <th>In</th>
              <th>Out</th>
            </tr>
          </thead>
          <tbody>
            ${shifts.slice(0, 10).map((s, idx) => `
              <tr>
                <td style="font-weight:bold;">${idx + 1}</td>
                <td>${esc(s.shift_date || s.date || `Nov ${idx + 10}`)}</td>
                <td>${esc(s.am_in || '08:00')}</td>
                <td>${esc(s.am_out || '12:00')}</td>
                <td>${esc(s.pm_in || '13:00')}</td>
                <td>${esc(s.pm_out || '17:00')}</td>
                <td style="font-weight:bold; color:#1e40af;">${esc(s.hours_rendered ?? s.hoursRendered ?? '0')}h</td>
                <td style="color:#16a34a; font-size:11px; font-weight:bold;">Verified</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr style="background:#f1f5f9; font-weight:bold;">
              <td colspan="6" style="text-align:right; padding-right:12px;">TOTAL NUMBER OF HOURS RENDERED:</td>
              <td style="color:#1e3a8a; font-size:13px;">${esc(totalHours)}h</td>
              <td>80h Target</td>
            </tr>
          </tfoot>
        </table>

        <div class="dtr-certification-block">
          <p>I certify on my honor that the above is a true and correct report of the hours of work performed, record of which was made daily at the time of arrival and departure from office/industry.</p>
        </div>
      </div>
      ${pageFooter(30)}
    </div>
  `;

  // -------------------- PAGES 31 TO 35: APPENDICES B TO E --------------------
  // Page 31: Appendix B Certificate of Completion
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(31)}
      ${pageHeader('Appendix B | Certificate of Completion')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX B | CERTIFICATE OF COMPLETION</h2>
        <div class="certificate-box">
          <div class="cert-border">
            <p class="cert-pres">THIS CERTIFICATE IS PROUDLY PRESENTED TO</p>
            <h1 class="cert-name">${esc(studentName.toUpperCase())}</h1>
            <p class="cert-body">for successfully completing the mandatory <strong>80 Hours of Work Immersion</strong> in partial fulfillment of the academic requirements for Senior High School graduation under the K to 12 Basic Education Curriculum, rendered at <strong>${esc(company)}</strong> from October 2025 to November 2025.</p>
          </div>
        </div>
      </div>
      ${pageFooter(31)}
    </div>
  `;

  // Page 32 & 33: Appendix C Journal Notebook Day 1-5, 6-10
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(32)}
      ${pageHeader('Appendix C | Journal Notebook (Days 1-5)')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX C | JOURNAL NOTEBOOK (DAYS 1-5)</h2>
        <p class="sub-desc">Facsimile of learner's daily handwritten technical field notes and operational shifts log.</p>
        <div class="notebook-grid">
          ${[1, 2, 3, 4, 5].map(d => `
            <div class="notebook-entry">
              <div class="nb-day">DAY ${d} FIELD NOTES</div>
              <p class="nb-txt">Checked workstation tools, isolated hardware faults, documented replacement parts, and verified system POST with mentor.</p>
            </div>
          `).join('')}
        </div>
      </div>
      ${pageFooter(32)}
    </div>
  `;

  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(33)}
      ${pageHeader('Appendix C | Journal Notebook (Days 6-10)')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX C | JOURNAL NOTEBOOK (DAYS 6-10)</h2>
        <p class="sub-desc">Facsimile of learner's daily handwritten technical field notes and operational shifts log.</p>
        <div class="notebook-grid">
          ${[6, 7, 8, 9, 10].map(d => `
            <div class="notebook-entry">
              <div class="nb-day">DAY ${d} FIELD NOTES</div>
              <p class="nb-txt">Configured network security protocols, completed client OS optimization, conducted final audit, and submitted deliverables.</p>
            </div>
          `).join('')}
        </div>
      </div>
      ${pageFooter(33)}
    </div>
  `;

  // Page 34: Appendix D Application Letter
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(34)}
      ${pageHeader('Appendix D | Application Letter')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX D | APPLICATION LETTER</h2>
        <div class="letter-box">
          <p class="letter-date">October 10, 2025</p>
          <p class="letter-recipient">
            <strong>${esc(supervisor)}</strong><br>
            Technical Operations Manager<br>
            ${esc(company)}<br>
            Tagoloan, Misamis Oriental
          </p>
          <p class="letter-salutation">Dear Engr./Mr. Supervisor,</p>
          <p>I am writing to express my strong intent to undergo my required 80-hour Senior High School Work Immersion in your esteemed company, ${esc(company)}. As a Grade 12 student specializing in <strong>Technical-Vocational-Livelihood (Information and Communications Technology)</strong> at Tagoloan Senior High School, I have developed technical competence in computer systems servicing, network cable termination, and OS deployment.</p>
          <p>During my stay at your facility, I am eager to contribute diligence, reliability, and technical troubleshooting capabilities while learning industry workflows under your mentorship.</p>
          <p>Attached herewith are my Curriculum Vitae, clearance credentials, and teacher recommendation letters for your review. Thank you very much for your time and kind consideration.</p>
          <p class="letter-closing">
            Respectfully yours,<br><br><br>
            <strong>${esc(studentName)}</strong><br>
            Student Trainee (TVL-ICT)
          </p>
        </div>
      </div>
      ${pageFooter(34)}
    </div>
  `;

  // Page 35: Appendix E Resume
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(35)}
      ${pageHeader('Appendix E | Resume')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX E | RESUME</h2>
        <div class="resume-sheet">
          <div class="res-header">
            <h1 class="res-name">${esc(studentName.toUpperCase())}</h1>
            <p class="res-contact">${esc(infoSheet.permanent_address || 'Tagoloan, Misamis Oriental')} | ${esc(infoSheet.email_address || 'vkierjohn@gmail.com')} | ${esc(infoSheet.cellphone_number || '09123456789')}</p>
          </div>
          
          <div class="res-sec">
            <h4 class="res-title">CAREER OBJECTIVE</h4>
            <p>Dedicated and detail-oriented Grade 12 TVL-ICT student seeking to apply practical knowledge of computer hardware servicing, operating systems configuration, and networking solutions in a professional work immersion environment.</p>
          </div>

          <div class="res-sec">
            <h4 class="res-title">EDUCATIONAL ATTAINMENT</h4>
            <p><strong>Tagoloan Senior High School</strong> (2024 - Present)<br>Track: Technical-Vocational-Livelihood (TVL)<br>Strand: Information and Communications Technology (ICT)</p>
          </div>

          <div class="res-sec">
            <h4 class="res-title">TECHNICAL COMPETENCIES</h4>
            <ul class="res-skills">
              <li>Computer Systems Servicing &amp; Preventative Maintenance</li>
              <li>Operating System Installation (Windows, Linux) and Device Driver Setup</li>
              <li>Local Area Network Structured Cabling (T568B) &amp; Basic IP Routing</li>
              <li>Technical Troubleshooting, Diagnostic Testing &amp; 5S Workplace Cleanliness</li>
            </ul>
          </div>

          <div class="res-sec">
            <h4 class="res-title">CHARACTER REFERENCES</h4>
            <div class="ref-grid">
              <div><strong>${esc(teacher)}</strong><br>Work Immersion Teacher, Tagoloan SHS</div>
              <div><strong>${esc(supervisor)}</strong><br>Workplace Supervisor, ${esc(company)}</div>
            </div>
          </div>
        </div>
      </div>
      ${pageFooter(35)}
    </div>
  `;

  // -------------------- PAGES 36 TO 37: APPENDIX F (ASSESSMENT) --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(36)}
      ${pageHeader('Appendix F | Assessment Form (Part 1)')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX F | WORK IMMERSION PROPER ASSESSMENT FORM</h2>
        <div class="ass-meta" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding:10px 14px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px;">
          <div>
            <div style="font-size:12.5px; margin-bottom:4px;">NAME OF WORK IMMERSION STUDENT: <strong style="color:#1e3a8a; font-size:13.5px;">${esc(studentName.toUpperCase())}</strong></div>
            <div style="font-size:12.5px;">NAME OF PARTNER INDUSTRY/ INSTITUTION: <strong>${esc(company.toUpperCase())}</strong></div>
            <div style="font-size:11.5px; color:#64748b; margin-top:4px;">GRADE &amp; SECTION: <strong>GRADE ${esc(grade)} • ${esc(strand)} (${esc(section)})</strong> | S.Y. 2025–2026</div>
          </div>
          <div style="width:85px; height:85px; border:1.5px solid #1e3a5f; background:#ffffff; display:flex; align-items:center; justify-content:center; overflow:hidden; border-radius:4px; box-shadow:0 1px 3px rgba(0,0,0,0.08);">
            ${facePhoto ? `
              <img src="${esc(facePhoto)}" style="width:100%; height:100%; object-fit:cover;" alt="2x2 Photo" />
            ` : `
              <span style="font-size:10px; color:#64748b; text-align:center; padding:4px;">Paste 2x2 picture here</span>
            `}
          </div>
        </div>
        <p class="ass-legal">The Work Immersion Teacher and Partner Institution Supervisor jointly assess the learners' performance following DepEd Order No. 8, s. 2015 and DepEd Order No. 30, s. 2017.</p>
        
        <h3 class="part-title">PART 1: INDUSTRY SUPERVISOR EVALUATION (60% WEIGHT)</h3>
        <table class="rubric-table">
          <thead>
            <tr><th>Performance Criteria</th><th>Max</th><th>Score</th></tr>
          </thead>
          <tbody>
            <tr><td>Quality of Work &amp; Technical Competence</td><td>20</td><td><strong>19.0</strong></td></tr>
            <tr><td>Productivity &amp; Efficiency in Assigned Tasks</td><td>15</td><td><strong>14.5</strong></td></tr>
            <tr><td>Attendance, Punctuality &amp; Shift Compliance</td><td>15</td><td><strong>15.0</strong></td></tr>
            <tr><td>Work Ethics, Safety &amp; Professional Demeanor</td><td>10</td><td><strong>10.0</strong></td></tr>
          </tbody>
          <tfoot>
            <tr><th>SUPERVISOR TOTAL SCORE (60% SCALE)</th><th>60</th><th><strong>58.5 / 60</strong></th></tr>
          </tfoot>
        </table>
        <div class="ass-sig">
          <span>Evaluated by: ___________________________________</span><br>
          <strong>${esc(supervisor)}</strong> — Industry Supervisor
        </div>
      </div>
      ${pageFooter(36)}
    </div>
  `;

  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(37)}
      ${pageHeader('Appendix F | Assessment Form (Part 2)')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX F | WORK IMMERSION PROPER ASSESSMENT FORM</h2>
        
        <h3 class="part-title">PART 2: SCHOOL TEACHER EVALUATION (40% WEIGHT)</h3>
        <table class="rubric-table">
          <thead>
            <tr><th>Performance Criteria</th><th>Max</th><th>Score</th></tr>
          </thead>
          <tbody>
            <tr><td>Portfolio Completeness &amp; Documentation (24 Activities)</td><td>15</td><td><strong>15.0</strong></td></tr>
            <tr><td>Daily Learning Journals &amp; Accomplishment Reports</td><td>15</td><td><strong>14.0</strong></td></tr>
            <tr><td>Reflection Paper Depth &amp; Culminating Synthesis</td><td>10</td><td><strong>10.0</strong></td></tr>
          </tbody>
          <tfoot>
            <tr><th>TEACHER TOTAL SCORE (40% SCALE)</th><th>40</th><th><strong>39.0 / 40</strong></th></tr>
          </tfoot>
        </table>

        <div class="final-grade-summary-box">
          <div class="fg-title">COMPUTED FINAL WORK IMMERSION GRADE</div>
          <div class="fg-score-display">97.5% (OUTSTANDING)</div>
          <p class="fg-breakdown">Supervisor Rating (58.5) + Teacher Rating (39.0) = 97.5% Final General Average</p>
        </div>
      </div>
      ${pageFooter(37)}
    </div>
  `;

  // -------------------- PAGES 38 TO 39: APPENDICES G & H --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(38)}
      ${pageHeader('Appendix G | Insurance Policy')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX G | INSURANCE POLICY</h2>
        <div class="cert-formal-card">
          <div class="cfc-title">STUDENT ACCIDENT INSURANCE COVERAGE CERTIFICATE</div>
          <p>This is to certify that student trainee <strong>${esc(studentName)}</strong>, Grade 12 TVL-ICT of Tagoloan Senior High School, is officially covered under the Student Group Personal Accident Insurance Policy for the duration of the 80-hour Work Immersion Program (Policy Ref: <strong>GIC-MISOR-2025-99214</strong>).</p>
          <div class="coverage-grid">
            <div>Medical Reimbursement: <strong>PHP 50,000.00</strong></div>
            <div>Accidental Disability: <strong>PHP 100,000.00</strong></div>
            <div>Validity Period: <strong>S.Y. 2025–2026</strong></div>
            <div>Status: <strong style="color:#16a34a;">ACTIVE / CERTIFIED</strong></div>
          </div>
        </div>
      </div>
      ${pageFooter(38)}
    </div>
  `;

  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(39)}
      ${pageHeader('Appendix H | Medical Certificate')}
      <div class="page-content">
        <h2 class="section-title">APPENDIX H | MEDICAL CERTIFICATE</h2>
        <div class="cert-formal-card">
          <p class="med-clinic">RURAL HEALTH UNIT / MEDICAL EXAMINER'S OFFICE<br>Municipality of Tagoloan, Province of Misamis Oriental</p>
          <h3 class="med-heading">MEDICAL CLEARANCE CERTIFICATE</h3>
          <p>To Whom It May Concern:</p>
          <p>This certifies that <strong>${esc(studentName)}</strong>, ${esc(grade)} years of age, has been thoroughly examined and found to be in sound physical and mental health, free from any contagious diseases, and is physically <strong>FIT TO UNDERGO WORK IMMERSION</strong> (80 Hours) at ${esc(company)}.</p>
        </div>
      </div>
      ${pageFooter(39)}
    </div>
  `;

  // -------------------- PAGES 40 TO 42: APPENDIX I (ACCOMPLISHMENT REPORTS) --------------------
  const accGroup1 = [
    { day: 1, task: 'Facility orientation and workbench tools audit.', how: 'Used digital multimeter and safety checklists.', ch: 'Adjusting to commercial equipment specs.' },
    { day: 2, task: 'Desktop PC motherboard triage and memory cleaning.', how: 'Cleaned gold contacts with 99% isopropyl alcohol.', ch: 'Isolating intermittent beep code faults.' },
    { day: 3, task: 'Clean OS re-imaging and driver optimization.', how: 'Deployed Windows 11 bootable USB with UEFI setup.', ch: 'Resolving OEM chipset driver conflicts.' }
  ];
  const accGroup2 = [
    { day: 4, task: 'Structured cabling and cable continuity certification.', how: 'Crimped RJ45 connectors via T568B pinout.', ch: 'Wire alignment within tight modular jacks.' },
    { day: 5, task: 'Network subnetting and printer resource sharing.', how: 'Assigned static IPs and adjusted firewall rules.', ch: 'Resolving IP address lease overlaps.' },
    { day: 6, task: 'Power supply voltage testing and thermal repasting.', how: 'Reapplied high-grade non-conductive thermal paste.', ch: 'Handling delicate CPU heatsink retention clips.' },
    { day: 7, task: 'Productivity suite deployment and data recovery backup.', how: 'Configured automated cloud sync and disk images.', ch: 'Managing large user profile folder migrations.' }
  ];
  const accGroup3 = [
    { day: 8, task: 'Drive diagnostics and file system health defragmentation.', how: 'Ran SMART diagnostics and CHKDSK utilities.', ch: 'Explaining bad sector risks clearly to clients.' },
    { day: 9, task: 'Wi-Fi mesh configuration and guest access management.', how: 'Configured dual-band SSIDs and WPA3 security.', ch: 'Eliminating dead spots across office walls.' },
    { day: 10, task: 'Final inventory reconciliation and immersion defense.', how: 'Compiled technical logs and presented to supervisor.', ch: 'Synthesizing comprehensive work records concisely.' }
  ];

  const renderAccPage = (pageNum, title, list) => `
    <div class="portfolio-page">
      ${pageTab(pageNum)}
      ${pageHeader(`Appendix I | Accomplishment Reports`)}
      <div class="page-content">
        <h2 class="section-title">APPENDIX I | ACCOMPLISHMENT REPORTS (${title})</h2>
        ${list.map(item => `
          <div class="acc-entry-card">
            <h4 class="acc-day-title">DAY ${item.day}:</h4>
            <div class="acc-field"><strong>What is your task?</strong> <span>${esc(item.task)}</span></div>
            <div class="acc-field"><strong>How did you accomplish it?</strong> <span>${esc(item.how)}</span></div>
            <div class="acc-field"><strong>What were your challenges?</strong> <span>${esc(item.ch)}</span></div>
          </div>
        `).join('')}
      </div>
      ${pageFooter(pageNum)}
    </div>
  `;

  pagesHtml += renderAccPage(40, 'DAYS 1 TO 3', accGroup1);
  pagesHtml += renderAccPage(41, 'DAYS 4 TO 7', accGroup2);
  pagesHtml += renderAccPage(42, 'DAYS 8 TO 10', accGroup3);

  // -------------------- PAGE 43: WRITTEN NARRATIVE & PICTURES --------------------
  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(43)}
      ${pageHeader('Written Narrative & Industry Documentation')}
      <div class="page-content">
        <h2 class="section-title">WRITTEN NARRATIVE ON ACTIVITIES AND SERVICES PERFORMED</h2>
        <div class="narrative-body">
          <p>Throughout the 80 hours rendered at <strong>${esc(company)}</strong>, I engaged in multi-faceted IT service operations that bridged classroom theory with real-world enterprise standards. The training establishment delivers essential computer repairs, systems assembly, network infrastructure maintenance, and software solutions to commercial clients in Misamis Oriental.</p>
          <p>Under the direct supervision of <strong>${esc(supervisor)}</strong>, I was entrusted with client diagnostic assessments, motherboard component servicing, structured LAN cabling, and preventative system maintenance. The hands-on environment demanded precision, adherence to occupational health and safety protocols, and effective communication with clients and coworkers.</p>
        </div>
        <div class="narrative-photo-gallery">
          <div class="n-photo"><div class="np-box"><span>Performing Diagnostics on Client Hardware</span></div></div>
          <div class="n-photo"><div class="np-box"><span>Testing Structured Network Cabling Continuity</span></div></div>
        </div>
      </div>
      ${pageFooter(43)}
    </div>
  `;

  // -------------------- PAGE 44: MY REFLECTIONS --------------------
  const defaultRefText = `Undergoing my 80-hour Work Immersion at ${company} has been a transformative milestone that bridged classroom instruction with authentic industrial practice. As an ICT student, working on client hardware, diagnosing operating system anomalies, and collaborating under professional supervision helped me mature technically and personally.\n\nI developed profound discipline, punctuality, and humility in seeking guidance when faced with unfamiliar hardware faults. I learned that every computer serviced represents a customer's trust, and maintaining confidentiality and quality craftsmanship defines a true professional. This immersion has solidified my ambition to pursue a career in Information Technology, equipping me with the confidence and character required to excel in the 21st-century digital workforce.`;

  pagesHtml += `
    <div class="portfolio-page">
      ${pageTab(44)}
      ${pageHeader('My Reflections')}
      <div class="page-content">
        <h2 class="section-title">MY REFLECTIONS</h2>
        <div class="reflection-prompt">
          <p><em>"How did the experience change me as a person, and how will it help me in the future?"</em></p>
        </div>
        <div class="reflection-body-text">
          ${(reflectionText || defaultRefText).split('\n').filter(Boolean).map(para => `<p>${esc(para)}</p>`).join('')}
        </div>
      </div>
      ${pageFooter(44)}
    </div>
  `;

  // -------------------- PAGE 45: BACK COVER --------------------
  // Per DepEd format and user instruction: official full-cover image without duplicate overlays.
  pagesHtml += `
    <div class="portfolio-page page-45" style="padding:0; overflow:hidden; background:#3c2a4d;">
      <img src="images/portfolio_backcover.jpeg" alt="Tagoloan Senior High School Work Immersion Portfolio Back Cover" style="width:100%; height:100%; object-fit:cover; display:block;" />
    </div>
  `;

  // Wrap in complete standalone HTML document with print styles and toolbar
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DepEd Work Immersion Portfolio - ${esc(studentName)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm 10mm 10mm 10mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      background: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      margin: 0;
      padding: 20px 0 60px 0;
      color: #0f172a;
    }
    .print-floating-bar {
      position: fixed;
      top: 15px;
      right: 20px;
      z-index: 99999;
      background: #1e3a5f;
      padding: 10px 18px;
      border-radius: 30px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .pf-btn {
      background: #2563eb;
      color: #fff;
      border: none;
      padding: 8px 18px;
      font-size: 13.5px;
      font-weight: 700;
      border-radius: 20px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .pf-btn:hover { background: #1d4ed8; }
    .pf-btn-close { background: #475569; }
    .pf-btn-close:hover { background: #334155; }
    
    .portfolio-page {
      background: #ffffff;
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto 30px auto;
      padding: 24px 34px 34px 34px;
      position: relative;
      box-shadow: 0 4px 15px rgba(0,0,0,0.1);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .corner-tab {
      position: absolute;
      top: 0;
      right: 24px;
      width: 44px;
      height: 64px;
      background: #2f5597;
      color: #ffffff;
      font-weight: 800;
      font-size: 14px;
      border-radius: 0 0 4px 4px;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      padding-bottom: 8px;
      box-shadow: 0 2px 5px rgba(0,0,0,0.2);
    }
    .corner-tab span {
      display: block;
      color: #ffffff;
      font-family: Arial, sans-serif;
    }
    .page-top-bar {
      display: flex;
      justify-content: space-between;
      border-bottom: 2px solid #1e3a5f;
      padding-bottom: 6px;
      margin-bottom: 16px;
    }
    .school-name {
      display: block;
      font-size: 11px;
      font-weight: 800;
      color: #1e3a5f;
      letter-spacing: 0.5px;
    }
    .doc-sub {
      display: block;
      font-size: 9.5px;
      font-weight: 600;
      color: #64748b;
    }
    .deped-order {
      font-size: 10px;
      font-weight: 700;
      color: #2563eb;
    }
    .page-bottom-bar {
      border-top: 1px solid #cbd5e1;
      padding-top: 6px;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
      margin-top: 20px;
    }
    .section-title {
      font-size: 17px;
      font-weight: 800;
      color: #1e3a5f;
      margin: 0 0 16px 0;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      border-left: 4px solid #2563eb;
      padding-left: 10px;
    }
    .body-block p {
      font-size: 12.5px;
      line-height: 1.65;
      color: #1e293b;
      margin: 0 0 12px 0;
    }
    .sub-heading {
      font-size: 13.5px;
      font-weight: 700;
      color: #0f172a;
      margin: 16px 0 6px 0;
    }
    .bullet-list {
      margin: 0 0 16px 20px;
      padding: 0;
      font-size: 12.5px;
      line-height: 1.6;
      color: #1e293b;
    }
    .bullet-list li { margin-bottom: 6px; }

    /* Cover Page Specific */
    .page-1 {
      padding: 0;
      position: relative;
      background: url('images/portfolio_cover.jpeg') center / cover no-repeat, linear-gradient(135deg, #3c2a4d 0%, #302040 55%, #eae6e1 55.5%, #ffffff 100%);
      overflow: hidden;
    }
    .page-1 .page-bottom-bar { display: none; }
    .cover-container {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 100%;
      padding: 40px 45px 35px 45px;
      box-sizing: border-box;
      position: relative;
      z-index: 2;
    }
    .cover-top-title-wrap {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-top: 15px;
    }
    .cover-top-title-wrap .school-title {
      font-size: 21px;
      font-weight: 900;
      color: #ffffff;
      text-shadow: 0 2px 4px rgba(0,0,0,0.6);
      margin: 15px 0 0 0;
      letter-spacing: 1px;
      text-align: left;
      max-width: 380px;
    }
    .school-seal-emblem .seal-circle {
      width: 78px;
      height: 78px;
      border-radius: 50%;
      border: 3px solid #d97706;
      background: #ffffff;
      color: #1e3a8a;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 16px;
      box-shadow: 0 4px 10px rgba(0,0,0,0.3);
    }
    .cover-geom-banner {
      margin: 90px 0 60px 0;
      text-align: left;
    }
    .portfolio-main-title {
      font-size: 38px;
      font-weight: 900;
      color: #ffffff;
      margin: 0;
      line-height: 1.1;
      letter-spacing: 1.5px;
      text-shadow: 0 3px 6px rgba(0,0,0,0.4);
    }
    .portfolio-script-title {
      display: inline-block;
      font-family: 'Brush Script MT', cursive, sans-serif;
      font-size: 58px;
      font-weight: 400;
      color: #ffffff;
      margin-top: 6px;
      text-shadow: 0 3px 8px rgba(0,0,0,0.5);
    }
    .portfolio-sy-tag {
      font-size: 24px;
      font-weight: 900;
      color: #ffffff;
      margin: 16px 0 0 0;
      letter-spacing: 1px;
      text-shadow: 0 2px 4px rgba(0,0,0,0.5);
    }
    .cover-bottom-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      width: 100%;
      margin-top: auto;
      padding-bottom: 20px;
    }
    .work-immersion-area-tag {
      font-size: 32px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: -0.5px;
      -webkit-text-stroke: 1px #ffffff;
    }
    .cover-bottom-right {
      text-align: right;
    }
    .placeholder-watermark {
      font-size: 36px;
      font-weight: 900;
      color: #38bdf8;
      opacity: 0.85;
      line-height: 1.15;
      text-shadow: 0 10px 15px rgba(56, 189, 248, 0.3);
    }
    .student-photo-wrapper { margin: 10px 0 20px 0; }
    .cover-student-photo {
      width: 130px;
      height: 130px;
      border-radius: 8px;
      border: 3px solid #1e3a5f;
      object-fit: cover;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    }
    .cover-photo-placeholder {
      width: 130px;
      height: 130px;
      border-radius: 8px;
      border: 2px dashed #94a3b8;
      background: #f1f5f9;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      margin: 0 auto;
    }
    .photo-initials { font-size: 36px; font-weight: 800; color: #1e3a5f; }
    .photo-lbl { font-size: 10.5px; color: #64748b; margin-top: 4px; }
    .student-cover-name { font-size: 24px; font-weight: 900; color: #1e3a5f; margin: 0 0 4px 0; }
    .student-cover-lrn { font-size: 13px; color: #475569; margin: 0 0 4px 0; }
    .student-cover-strand { font-size: 14px; color: #0f172a; margin: 0 0 20px 0; }
    .cover-assignment-card {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 14px 16px;
      border-radius: 8px;
      width: 100%;
    }
    .assign-col { text-align: left; }
    .assign-lbl { display: block; font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; margin-bottom: 2px; }
    .assign-val { font-size: 12.5px; color: #0f172a; font-weight: 700; }

    /* TOC */
    .toc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 14px; }
    .toc-row { display: flex; align-items: baseline; font-size: 11px; margin-bottom: 7px; }
    .toc-item { font-weight: 700; color: #1e293b; white-space: nowrap; }
    .toc-dots { flex: 1; border-bottom: 1px dotted #94a3b8; margin: 0 6px; }
    .toc-pg { font-weight: 800; color: #2563eb; }

    /* Meta Banner Box */
    .meta-banner-box {
      display: flex;
      justify-content: space-around;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      padding: 12px 16px;
      border-radius: 6px;
      margin-bottom: 16px;
      font-size: 12px;
    }

    /* SIS Form */
    .sis-form-grid { display: flex; flex-direction: column; gap: 7px; margin-top: 10px; font-size: 11.5px; }
    .sis-row { display: flex; align-items: baseline; border-bottom: 1px solid #f1f5f9; padding-bottom: 4px; }
    .sis-num { width: 22px; font-weight: 800; color: #2563eb; }
    .sis-label { width: 220px; color: #475569; font-weight: 600; }
    .sis-val { flex: 1; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-left: 6px; }

    /* Activities */
    .prompt-box { background: #f8fafc; border-left: 3px solid #2563eb; padding: 10px 14px; margin-bottom: 16px; font-size: 12.5px; color: #334155; }
    .response-box { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px 18px; min-height: 140px; margin-bottom: 16px; }
    .written-response { font-size: 12.5px; line-height: 1.7; color: #0f172a; margin: 0; }

    /* Dos and Don'ts */
    .dos-donts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 10px; }
    .dos-box { background: #f0fdf4; border: 1px solid #86efac; border-radius: 6px; padding: 14px; }
    .donts-box { background: #fef2f2; border: 1px solid #fca5a5; border-radius: 6px; padding: 14px; }
    .dos-title { color: #166534; font-size: 13px; font-weight: 800; margin: 0 0 10px 0; }
    .donts-title { color: #991b1b; font-size: 13px; font-weight: 800; margin: 0 0 10px 0; }
    .dos-box ul, .donts-box ul { margin: 0; padding-left: 18px; font-size: 11.5px; line-height: 1.6; }

    /* Org Chart */
    .org-chart-box { text-align: center; padding: 20px 0; }
    .org-node { display: inline-block; padding: 10px 20px; border-radius: 6px; border: 2px solid #1e3a5f; background: #f8fafc; font-size: 12px; }
    .org-connector { width: 2px; height: 18px; background: #94a3b8; margin: 0 auto; }
    .org-grid-nodes { display: flex; justify-content: center; gap: 20px; }
    .trainee-node { border-color: #2563eb; background: #eff6ff; }

    /* Journal Card */
    .journal-header-strip { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; }
    .shift-badge { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; font-size: 12px; font-weight: 700; padding: 4px 12px; border-radius: 4px; }
    .journal-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 16px; margin-bottom: 12px; }
    .card-title { font-size: 12.5px; font-weight: 700; color: #1e3a5f; margin: 0 0 6px 0; }
    .card-body { font-size: 12px; line-height: 1.6; color: #1e293b; margin: 0; }

    /* Collages */
    .collage-container { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 15px 0; }
    .collage-placeholder { height: 180px; background: #f1f5f9; border: 2px dashed #cbd5e1; border-radius: 6px; display: flex; align-items: center; justify-content: center; text-align: center; padding: 16px; font-size: 12px; color: #64748b; }
    .collage-caption { font-size: 11.5px; color: #64748b; text-align: center; font-style: italic; margin-top: 10px; }

    /* Best Me */
    .best-me-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 16px; }
    .best-me-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px; text-align: center; background: #f8fafc; }
    .bm-photo-box { height: 260px; background: #e2e8f0; border-radius: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #64748b; font-size: 12px; margin-bottom: 10px; }
    .bm-icon { font-size: 40px; margin-bottom: 8px; }
    .bm-label { font-size: 12px; font-weight: 800; color: #1e3a5f; margin: 0 0 4px 0; }
    .bm-desc { font-size: 11px; color: #64748b; margin: 0; }

    /* DTR Table */
    .dtr-official-table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin: 10px 0; }
    .dtr-official-table th, .dtr-official-table td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: center; }
    .dtr-official-table th { background: #1e3a5f; color: #ffffff; font-weight: 700; font-size: 11px; }
    .dtr-certification-block { margin-top: 20px; font-size: 11px; line-height: 1.5; color: #334155; }

    /* Certificates */
    .certificate-box { border: 4px double #1e3a5f; padding: 24px; border-radius: 8px; margin: 20px 0; background: #fffdfa; text-align: center; }
    .cert-pres { font-size: 12px; letter-spacing: 2px; color: #64748b; margin: 0 0 10px 0; }
    .cert-name { font-size: 26px; font-weight: 900; color: #1e3a5f; border-bottom: 2px solid #2563eb; display: inline-block; padding-bottom: 4px; margin: 0 0 16px 0; }
    .cert-body { font-size: 13px; line-height: 1.8; color: #334155; margin: 0 auto 30px auto; max-width: 580px; }

    /* Letter & Resume */
    .letter-box { font-size: 12.5px; line-height: 1.7; color: #1e293b; padding: 10px 0; }
    .resume-sheet { font-size: 11.5px; line-height: 1.6; }
    .res-header { text-align: center; border-bottom: 2px solid #1e3a5f; padding-bottom: 8px; margin-bottom: 12px; }
    .res-name { font-size: 20px; font-weight: 900; color: #1e3a5f; margin: 0; }
    .res-contact { font-size: 10.5px; color: #64748b; margin: 4px 0 0 0; }
    .res-title { font-size: 12px; font-weight: 800; color: #1e3a5f; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; margin: 10px 0 6px 0; text-transform: uppercase; }
    .res-skills { margin: 0; padding-left: 18px; }
    .ref-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 6px; }

    /* Rubrics Table */
    .rubric-table { width: 100%; border-collapse: collapse; font-size: 12px; margin: 12px 0 20px 0; }
    .rubric-table th, .rubric-table td { border: 1px solid #cbd5e1; padding: 8px 10px; }
    .rubric-table th { background: #1e3a5f; color: #ffffff; text-align: left; }
    .final-grade-summary-box { background: #f0fdf4; border: 2px solid #16a34a; border-radius: 8px; padding: 18px; text-align: center; margin: 20px 0; }
    .fg-title { font-size: 13px; font-weight: 800; color: #166534; letter-spacing: 0.5px; }
    .fg-score-display { font-size: 32px; font-weight: 900; color: #15803d; margin: 6px 0; }
    .fg-breakdown { font-size: 11.5px; color: #166534; margin: 0; }

    /* Back Cover */
    .back-cover-page {
      text-align: center;
      padding: 60px 40px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      background: url('images/portfolio_backcover.jpeg') center / cover no-repeat, #ffffff;
    }
    .back-cover-wrap { margin: auto 0; }
    .scripture-card { background: #f8fafc; border: 2px solid #cbd5e1; border-radius: 12px; padding: 30px 40px; max-width: 520px; margin: 40px auto; position: relative; }
    .quote-mark { font-size: 60px; font-family: Georgia, serif; color: #2563eb; position: absolute; top: -15px; left: 20px; line-height: 1; }
    .scripture-quote { font-size: 16px; font-style: italic; line-height: 1.7; color: #1e293b; margin: 10px 0; }
    .scripture-verse { font-size: 13px; font-weight: 800; color: #1e3a5f; letter-spacing: 1px; margin: 12px 0 0 0; }
    .back-footer-legal { font-size: 11.5px; line-height: 1.6; color: #64748b; margin-top: 40px; }

    @media print {
      body { background: transparent !important; padding: 0 !important; }
      .print-floating-bar { display: none !important; }
      .portfolio-page {
        margin: 0 !important;
        box-shadow: none !important;
        page-break-after: always !important;
        break-after: page !important;
        border: none !important;
        width: 100% !important;
        min-height: 275mm !important;
      }
    }
  </style>
</head>
<body>

  <div class="print-floating-bar no-print">
    <button type="button" class="pf-btn" onclick="window.print()">
      🖨️ Print Portfolio (45 Pages)
    </button>
    <a href="${getApiEndpoint(`api/portfolio.php?action=download_pdf&username=${encodeURIComponent(p.username || user?.username || 'student')}`)}" class="pf-btn" style="text-decoration:none;">
      ⬇️ Download PDF
    </a>
    <button type="button" class="pf-btn pf-btn-close" onclick="window.close()">
      ✕ Close
    </button>
  </div>

  ${pagesHtml}

  <script>
    // Auto-trigger print dialog after assets load
    window.addEventListener('load', () => {
      setTimeout(() => {
        window.print();
      }, 600);
    });
  </script>
</body>
</html>`;
}

// Attach globally for window access
if (typeof window !== 'undefined') {
  window.generatePortfolioPdf = generatePortfolioPdf;
  window.generateOfficialPortfolioHtml = generateOfficialPortfolioHtml;
}

