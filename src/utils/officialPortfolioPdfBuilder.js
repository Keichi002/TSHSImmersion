import { getApiEndpoint } from '../storage/apiClient.js?v=20260921_v2';

const MAX_UPLOADED_PDF_PAGES = 6;

function cleanPdfText(value, maxLen = null) {
  if (value === null || value === undefined) return '';
  let s = String(value)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (maxLen && s.length > maxLen) {
    s = s.slice(0, Math.max(1, maxLen - 3)).trimEnd() + '...';
  }
  return s;
}

function parseActivityContent(act) {
  if (!act) return { narrative: '' };
  const raw = act.content ?? act.db_record?.content ?? '';
  if (!raw) return { narrative: '' };
  if (typeof raw === 'object') return raw;
  const trimmed = String(raw).trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {}
  }
  return { narrative: trimmed };
}

function parseMediaUrls(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter(Boolean).map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter(Boolean).map(String);
    } catch (e) {}
    return raw.split(',').map(s => s.trim()).filter(Boolean);
  }
  return [];
}

function drawWrappedText(page, text, opts = {}) {
  const {
    x = 115,
    y = 650,
    maxWidth = 420,
    font,
    size = 9.5,
    lineHeight = 13.5,
    maxLines = 20,
    color
  } = opts;

  const cleaned = cleanPdfText(text);
  if (!cleaned || !font) return y;

  const paragraphs = cleaned.split('\n');
  const lines = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      let width = 0;
      try {
        width = font.widthOfTextAtSize(candidate, size);
      } catch (e) {
        width = candidate.length * size * 0.52;
      }
      if (width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  let curY = y;
  const capped = lines.slice(0, maxLines);
  for (let i = 0; i < capped.length; i++) {
    let line = capped[i];
    if (i === capped.length - 1 && lines.length > maxLines && line.length > 4) {
      line = line.slice(0, Math.max(1, line.length - 3)) + '...';
    }
    if (line) {
      page.drawText(line, { x, y: curY, size, font, color });
    }
    curY -= lineHeight;
  }
  return curY;
}

function drawCenteredText(page, text, cx, y, font, size, color, maxWidth = null) {
  let cleaned = cleanPdfText(text);
  if (!cleaned) return;
  let actualSize = size;
  if (maxWidth) {
    while (actualSize > 6.5 && font.widthOfTextAtSize(cleaned, actualSize) > maxWidth) {
      actualSize -= 0.5;
    }
    while (cleaned.length > 4 && font.widthOfTextAtSize(cleaned, actualSize) > maxWidth) {
      cleaned = cleaned.slice(0, -4).trimEnd() + '...';
    }
  }
  const tw = font.widthOfTextAtSize(cleaned, actualSize);
  page.drawText(cleaned, { x: cx - tw / 2, y, size: actualSize, font, color });
}

function drawFittedImage(page, embeddedImage, box, opts = {}) {
  const { borderColor = null, borderWidth = 1, fillBg = null, padding = 0 } = opts;
  const { rgb } = window.PDFLib;
  if (fillBg) {
    page.drawRectangle({
      x: box.x,
      y: box.y,
      width: box.w,
      height: box.h,
      color: fillBg
    });
  }
  const innerW = Math.max(10, box.w - padding * 2);
  const innerH = Math.max(10, box.h - padding * 2);
  const dims = embeddedImage.scale(1);
  const scale = Math.min(innerW / dims.width, innerH / dims.height);
  const drawW = dims.width * scale;
  const drawH = dims.height * scale;
  const drawX = box.x + (box.w - drawW) / 2;
  const drawY = box.y + (box.h - drawH) / 2;

  page.drawImage(embeddedImage, { x: drawX, y: drawY, width: drawW, height: drawH });

  if (borderColor) {
    page.drawRectangle({
      x: box.x,
      y: box.y,
      width: box.w,
      height: box.h,
      borderColor,
      borderWidth,
      color: undefined
    });
  }
  return { x: drawX, y: drawY, w: drawW, h: drawH };
}

function isPngBytes(bytes) {
  return bytes && bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
}

function isJpegBytes(bytes) {
  return bytes && bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
}

function isPdfBytes(bytes) {
  if (!bytes || bytes.length < 5) return false;
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2D;
}

function base64ToUint8Array(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function convertImageBytesViaCanvas(bytes, mime = 'image/png') {
  return new Promise((resolve) => {
    try {
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const maxDim = 1600;
          let w = img.naturalWidth || img.width || 600;
          let h = img.naturalHeight || img.height || 600;
          if (w > maxDim || h > maxDim) {
            const s = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * s);
            h = Math.round(h * s);
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
          URL.revokeObjectURL(url);
          resolve(base64ToUint8Array(dataUrl.split(',')[1]));
        } catch (err) {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch (e) {
      resolve(null);
    }
  });
}

async function fetchResourceBytes(source) {
  if (!source || typeof source !== 'string') return null;
  const trimmed = source.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:')) {
    const parts = trimmed.split(',');
    if (parts.length < 2) return null;
    try {
      const mimeMatch = parts[0].match(/^data:([^;]+)/i);
      return {
        bytes: base64ToUint8Array(parts[1]),
        contentType: mimeMatch ? mimeMatch[1].toLowerCase() : ''
      };
    } catch (e) {
      return null;
    }
  }

  try {
    const isWebAsset = trimmed.startsWith('images/') || trimmed.startsWith('templates/');
    const url = (trimmed.startsWith('http://') || trimmed.startsWith('https://') || isWebAsset)
      ? trimmed
      : getApiEndpoint(trimmed);
    const res = await fetch(url, isWebAsset ? {} : { credentials: 'include' });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength === 0) return null;
    return {
      bytes: new Uint8Array(buf),
      contentType: (res.headers.get('content-type') || '').toLowerCase()
    };
  } catch (e) {
    return null;
  }
}

async function embedImageSource(pdfDoc, source) {
  const fetched = await fetchResourceBytes(source);
  if (!fetched || !fetched.bytes) return null;
  const { bytes, contentType } = fetched;
  try {
    if (isPngBytes(bytes)) {
      return await pdfDoc.embedPng(bytes);
    }
    if (isJpegBytes(bytes)) {
      return await pdfDoc.embedJpg(bytes);
    }
  } catch (e) {}

  const convertedJpg = await convertImageBytesViaCanvas(bytes, contentType || 'image/png');
  if (convertedJpg && isJpegBytes(convertedJpg)) {
    try {
      return await pdfDoc.embedJpg(convertedJpg);
    } catch (e) {}
  }
  return null;
}

function findMatchingDocument(documents, matchers) {
  if (!Array.isArray(documents) || documents.length === 0) return null;
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const candidates = documents.filter(d => {
    const haystack = norm(`${d.documentName || d.document_name || ''} ${d.fileName || d.file_name || ''} ${d.category || ''}`);
    return matchers.some(m => haystack.includes(norm(m)));
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const aApp = String(a.status || '').toLowerCase() === 'approved' ? 1 : 0;
    const bApp = String(b.status || '').toLowerCase() === 'approved' ? 1 : 0;
    if (bApp !== aApp) return bApp - aApp;
    return (Number(b.id) || 0) - (Number(a.id) || 0);
  });
  return candidates[0];
}

async function fetchDocumentResource(docRecord) {
  if (!docRecord) return null;
  const urls = [];
  if (docRecord.dataUrl) urls.push(docRecord.dataUrl);
  if (typeof docRecord.file_path === 'string' && docRecord.file_path.startsWith('data:')) urls.push(docRecord.file_path);
  if (docRecord.downloadUrl) urls.push(docRecord.downloadUrl);
  if (docRecord.relativePath) urls.push(docRecord.relativePath);
  if (docRecord.id) urls.push(`api/portfolio.php?action=get_file&id=${encodeURIComponent(docRecord.id)}`);
  for (const url of urls) {
    const res = await fetchResourceBytes(url);
    if (res && res.bytes && res.bytes.length > 0) return res;
  }
  return null;
}

function formatTimeShort(t) {
  if (!t) return '';
  const s = String(t).trim();
  if (!s || s === '00:00:00' || s === '00:00') return '';
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return s.slice(0, 5);
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function formatMonthRange(shifts) {
  const months = new Set();
  const monthNames = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  for (const s of shifts) {
    const ds = String(s.shift_date || s.date || '');
    const m = ds.match(/^(\d{4})-(\d{2})/);
    if (m) {
      const mIdx = parseInt(m[2], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        months.add(`${monthNames[mIdx]} ${m[1]}`);
      }
    }
  }
  const arr = Array.from(months);
  if (arr.length === 0) return '';
  return arr.join(' - ');
}

function computeAgeFromDob(dobStr) {
  if (!dobStr) return '';
  const parsed = new Date(dobStr);
  if (Number.isNaN(parsed.getTime())) return '';
  const now = new Date();
  let age = now.getFullYear() - parsed.getFullYear();
  const m = now.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < parsed.getDate())) age--;
  return age > 0 && age < 100 ? String(age) : '';
}

function drawDocumentAttachmentBadge(page, docRecord, box, fonts, colors) {
  const docName = cleanPdfText(docRecord.documentName || docRecord.document_name || 'Uploaded Document');
  const fileName = cleanPdfText(docRecord.fileName || docRecord.file_name || '');
  const status = cleanPdfText(docRecord.status || 'Submitted').toUpperCase();

  page.drawRectangle({
    x: box.x,
    y: box.y,
    width: box.w,
    height: box.h,
    color: colors.lightBg,
    borderColor: colors.navy,
    borderWidth: 1
  });
  drawCenteredText(page, docName.toUpperCase(), box.x + box.w / 2, box.y + box.h / 2 + 16, fonts.bold, 11, colors.navy, box.w - 24);
  if (fileName) {
    drawCenteredText(page, `File: ${fileName}`, box.x + box.w / 2, box.y + box.h / 2 - 2, fonts.regular, 9, colors.slate, box.w - 24);
  }
  drawCenteredText(page, `Status: ${status}`, box.x + box.w / 2, box.y + box.h / 2 - 18, fonts.bold, 8.5, colors.green, box.w - 24);
}

/**
 * Embeds an uploaded PDF or image document into targetPage (inline box)
 * and/or appends extra/full pages into outDoc immediately after targetPage.
 * Returns { embedded: boolean, extraPagesAdded: number }.
 */
async function embedOrMergeUploadedDocument(outDoc, targetPage, docRecord, opts = {}) {
  const {
    box = { x: 70, y: 55, w: 455, h: 615 },
    sectionLabel = "",
    fonts,
    colors
  } = opts;

  if (!docRecord || !targetPage) return { embedded: false, extraPagesAdded: 0 };
  const resource = await fetchDocumentResource(docRecord);
  if (!resource || !resource.bytes) return { embedded: false, extraPagesAdded: 0 };

  const { PDFDocument, rgb } = window.PDFLib;
  const { bytes, contentType } = resource;
  const docTitle = cleanPdfText(sectionLabel || docRecord.documentName || docRecord.document_name || "Attached Document");
  const fileName = cleanPdfText(docRecord.fileName || docRecord.file_name || "");
  const isPdf = isPdfBytes(bytes) || contentType.includes("pdf") || fileName.toLowerCase().endsWith(".pdf");

  if (isPdf) {
    try {
      const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const totalSrcPages = srcDoc.getPageCount();
      if (totalSrcPages <= 0) return { embedded: false, extraPagesAdded: 0 };

      // Embed Page 1 directly onto targetPage inside box (strictly never add extra pages)
      const [embeddedFirst] = await outDoc.embedPages([srcDoc.getPage(0)]);
      const dims = embeddedFirst.scale(1);
      const pad = 6;
      const innerW = Math.max(20, box.w - pad * 2);
      const innerH = Math.max(20, box.h - pad * 2);
      const scale = Math.min(innerW / dims.width, innerH / dims.height);
      const drawW = dims.width * scale;
      const drawH = dims.height * scale;
      const drawX = box.x + (box.w - drawW) / 2;
      const drawY = box.y + (box.h - drawH) / 2;

      targetPage.drawRectangle({
        x: box.x,
        y: box.y,
        width: box.w,
        height: box.h,
        color: rgb(1, 1, 1),
        borderColor: colors.border,
        borderWidth: 0.9
      });
      targetPage.drawPage(embeddedFirst, { x: drawX, y: drawY, width: drawW, height: drawH });

      const pageNote = `Embedded official document: ${fileName || docTitle}`;
      drawCenteredText(targetPage, pageNote, box.x + box.w / 2, Math.max(18, box.y - 11), fonts.italic, 7.5, colors.muted, box.w);

      return { embedded: true, extraPagesAdded: 0 };
    } catch (pdfErr) {
      console.warn("[Portfolio PDF] Failed to parse uploaded PDF:", docTitle, pdfErr);
      drawDocumentAttachmentBadge(targetPage, docRecord, box, fonts, colors);
      return { embedded: true, extraPagesAdded: 0 };
    }
  }

  // Image document
  let embeddedImg = null;
  try {
    if (isPngBytes(bytes)) {
      embeddedImg = await outDoc.embedPng(bytes);
    } else if (isJpegBytes(bytes)) {
      embeddedImg = await outDoc.embedJpg(bytes);
    } else {
      const converted = await convertImageBytesViaCanvas(bytes, contentType || "image/png");
      if (converted && isJpegBytes(converted)) {
        embeddedImg = await outDoc.embedJpg(converted);
      }
    }
  } catch (imgErr) {
    console.warn("[Portfolio PDF] Failed to embed uploaded image:", docTitle, imgErr);
  }

  if (!embeddedImg) {
    drawDocumentAttachmentBadge(targetPage, docRecord, box, fonts, colors);
    return { embedded: true, extraPagesAdded: 0 };
  }

  drawFittedImage(targetPage, embeddedImg, box, {
    fillBg: rgb(1, 1, 1),
    borderColor: colors.border,
    borderWidth: 0.9,
    padding: 6
  });
  drawCenteredText(targetPage, `Embedded official document: ${fileName || docTitle}`, box.x + box.w / 2, Math.max(18, box.y - 11), fonts.italic, 7.5, colors.muted, box.w);
  return { embedded: true, extraPagesAdded: 0 };
}

/**
 * Generates the official Tagoloan Senior High School Work Immersion Portfolio PDF
 * based on storage/templates/PORTFOLIO-2025.pdf with live student data and merged uploaded documents.
 *
 * @param {object} data Live response from api/portfolio.php
 * @param {object} user Current logged-in user object
 * @param {function} onProgress Optional callback(message)
 * @returns {Promise<{ bytes: Uint8Array, filename: string, pageCount: number, mergedDocsCount: number }>}
 */
export async function buildOfficialDepEdPortfolioPdf(data = {}, user = {}, onProgress = null) {
  const report = (msg) => {
    if (typeof onProgress === 'function') {
      try { onProgress(msg); } catch (e) {}
    }
  };

  if (!window.PDFLib) {
    throw new Error('PDF generator library (pdf-lib) is not loaded. Please refresh the page.');
  }

  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;

  report('Loading official Tagoloan SHS portfolio template...');
  let templateRes = await fetch('templates/PORTFOLIO-2025.pdf');
  if (!templateRes.ok) {
    const fallbackTemplateUrl = getApiEndpoint('api/portfolio.php?action=get_template');
    templateRes = await fetch(fallbackTemplateUrl, { credentials: 'include' });
  }
  if (!templateRes.ok) {
    throw new Error(`Could not load official portfolio template (HTTP ${templateRes.status}).`);
  }
  const templateBytes = new Uint8Array(await templateRes.arrayBuffer());
  const templateDoc = await PDFDocument.load(templateBytes, { ignoreEncryption: true });

  const outDoc = await PDFDocument.create();
  const fonts = {
    regular: await outDoc.embedFont(StandardFonts.Helvetica),
    bold: await outDoc.embedFont(StandardFonts.HelveticaBold),
    italic: await outDoc.embedFont(StandardFonts.HelveticaOblique),
    times: await outDoc.embedFont(StandardFonts.TimesRoman),
    timesBold: await outDoc.embedFont(StandardFonts.TimesRomanBold)
  };
  const colors = {
    navy: rgb(0.118, 0.227, 0.373),     // #1e3a5f
    blue: rgb(0.118, 0.227, 0.541),     // #1e3a8a
    ink: rgb(0.118, 0.161, 0.231),      // #1e293b
    slate: rgb(0.278, 0.333, 0.412),    // #475569
    muted: rgb(0.392, 0.455, 0.545),    // #64748b
    border: rgb(0.796, 0.835, 0.882),   // #cbd5e1
    lightBg: rgb(0.973, 0.98, 0.988),   // #f8fafc
    green: rgb(0.086, 0.40, 0.204),     // #166534
    red: rgb(0.60, 0.106, 0.106),       // #991b1b
    gold: rgb(0.851, 0.467, 0.024),     // #d97706
    white: rgb(1, 1, 1)
  };

  // Extract normalized student data
  const profile = data.profile || {};
  const infoSheet = data.infoSheet || {};
  const assignment = data.assignment || {};
  const documents = Array.isArray(data.documents) ? data.documents : [];
  const activitiesList = Array.isArray(data.activities) ? data.activities : [];
  const activitiesByNum = {};
  activitiesList.forEach((a, idx) => {
    const num = Number(a.activityNumber || a.activity_number || idx + 1);
    activitiesByNum[num] = a;
  });

  const journalReports = Array.isArray(data.accomplishments?.reports) ? data.accomplishments.reports : [];
  const attendance = data.attendance || {};
  const shifts = Array.isArray(attendance.shifts) ? attendance.shifts : [];
  const totalHours = Number(attendance.totalHours ?? data.summary?.hoursCompleted ?? 0) || 0;
  const reflectionText = cleanPdfText(data.reflection?.text || '');
  const supEval = data.supervisorEvaluation || null;
  const teaEval = data.teacherEvaluation || null;
  const finalGrade = data.finalGrade || null;

  const fullName = cleanPdfText(profile.fullName || profile.full_name || user?.displayName || user?.fullName || 'Student Learner');
  const fullNameUpper = fullName.toUpperCase();
  const lrn = cleanPdfText(profile.lrn || user?.lrn || '');
  const strand = cleanPdfText(profile.strand || profile.track || user?.strand || user?.track || 'TVL - ICT');
  const section = cleanPdfText(profile.section || user?.section || '');
  const strandSection = section ? `${strand} - ${section}` : strand;
  const company = cleanPdfText(profile.company || profile.company_assignment || assignment.partnerName || user?.companyAssignment || user?.company || 'Host Partner Industry');
  const companyAddress = cleanPdfText(assignment.companyAddress || 'Tagoloan, Misamis Oriental');
  const industrySector = cleanPdfText(assignment.industrySector || '');
  const teacher = cleanPdfText(profile.teacherName || assignment.teacherName || 'Work Immersion Teacher');
  const monitor = cleanPdfText(profile.monitorName || assignment.monitorName || teacher);
  const supervisor = cleanPdfText(profile.supervisorName || assignment.supervisorName || assignment.contactPerson || 'Workplace Supervisor');
  const schoolYear = cleanPdfText(profile.schoolYear || profile.school_year || '2025-2026');
  const initials = fullName.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'ST';

  // Resolve student photo once (checking profile photo, face photo, user photo with graceful fallback)
  report('Loading student profile photo...');
  let studentPhotoImg = null;
  const photoCandidates = [
    profile.photo,
    profile.facePhoto,
    profile.face_photo,
    user?.photo,
    user?.facePhoto
  ].filter(Boolean);
  for (const pSrc of photoCandidates) {
    try {
      studentPhotoImg = await embedImageSource(outDoc, pSrc);
      if (studentPhotoImg) break;
    } catch (e) {}
  }

  // Match uploaded Requirements & Documents files (with comprehensive DepEd document name matching)
  const docMap = {
    barangay: findMatchingDocument(documents, ['barangay clearance', 'barangay']),
    police: findMatchingDocument(documents, ['police clearance', 'police']),
    mayor: findMatchingDocument(documents, ['mayor clearance', "mayor's clearance", 'mayors clearance', 'mayor']),
    parentConsent: findMatchingDocument(documents, ['parent consent', "parent's consent", 'parents consent', 'consent waiver', 'waiver', 'consent']),
    certificate: findMatchingDocument(documents, ['certificate of completion', 'completion certificate', 'completion', 'certificate']),
    applicationLetter: findMatchingDocument(documents, ['application letter', 'cover letter', 'application']),
    resume: findMatchingDocument(documents, ['resume', 'curriculum vitae', 'cv', 'biodata']),
    insurance: findMatchingDocument(documents, ['insurance policy', 'insurance coverage', 'insurance']),
    medical: findMatchingDocument(documents, ['medical certificate', 'medical clearance', 'health certificate', 'medical']),
    industryAssignment: findMatchingDocument(documents, ['industry assignment', 'endorsement letter', 'endorsement', 'assignment'])
  };

  // Helper to get Day d journal data (merges accomplishment_journals + Activity 10+d)
  const getDayJournal = (dayNum) => {
    const actNum = 10 + dayNum;
    const act = activitiesByNum[actNum] || {};
    const actParsed = parseActivityContent(act);
    const jRow = journalReports.find(r => Number(r.dayNumber) === dayNum) || journalReports[dayNum - 1] || {};
    const shRow = shifts[dayNum - 1] || {};

    return {
      date: cleanPdfText(jRow.date || actParsed.journalDate || shRow.shift_date || shRow.date || ''),
      hours: cleanPdfText(jRow.hoursRendered || actParsed.hoursRendered || shRow.hours_rendered || ''),
      tasks: cleanPdfText(jRow.tasksCompleted || actParsed.tasks || actParsed.narrative || ''),
      howAccomplished: cleanPdfText(jRow.solutionsApplied || jRow.skillsLearned || actParsed.learnings || ''),
      challenges: cleanPdfText(jRow.problemsEncountered || actParsed.challenges || ''),
      learned: cleanPdfText(jRow.reflection || jRow.skillsLearned || actParsed.learnings || ''),
      supervisorRemarks: cleanPdfText(jRow.supervisorRemarks || ''),
      photos: [
        ...(Array.isArray(jRow.photoAttachments) ? jRow.photoAttachments : []),
        ...parseMediaUrls(act.mediaUrls || act.media_urls)
      ]
    };
  };

  // Collect all workplace photos for Activity 22 collage
  const allJournalPhotos = [];
  for (let d = 1; d <= 10; d++) {
    const dj = getDayJournal(d);
    dj.photos.forEach(p => { if (p && !allJournalPhotos.includes(p)) allJournalPhotos.push(p); });
  }

  outDoc.setTitle(`DepEd Work Immersion Portfolio - ${fullName}`);
  outDoc.setAuthor(fullName);
  outDoc.setSubject(`Tagoloan Senior High School Work Immersion Portfolio (${schoolYear})`);
  outDoc.setCreator('TSHS Work Immersion Portal');

  let cleanCoverImg = null;
  try {
    cleanCoverImg = await embedImageSource(outDoc, 'images/portfolio_cover.jpeg');
  } catch (e) {}

  const totalTemplatePages = templateDoc.getPageCount();
  const sectionStartPages = {}; // templatePageNum (1..45) -> actual 1-based output page number
  let mergedDocsCount = 0;

  for (let tIdx = 0; tIdx < totalTemplatePages; tIdx++) {
    const pageNum = tIdx + 1;
    if (pageNum === 1 || pageNum === 5 || pageNum === 16 || pageNum === 30 || pageNum === 36 || pageNum === 40) {
      report(`Populating portfolio section ${pageNum} of ${totalTemplatePages}...`);
    }

    const [page] = await outDoc.copyPages(templateDoc, [tIdx]);
    outDoc.addPage(page);
    sectionStartPages[pageNum] = outDoc.getPageCount();

    const { width, height } = page.getSize();

    // ==================== PAGE 1: COVER PAGE ====================
    if (pageNum === 1) {
      if (cleanCoverImg) {
        page.drawImage(cleanCoverImg, { x: 0, y: 0, width, height });
      }
    }

    // ==================== PAGE 5: STUDENT INFORMATION SHEET ====================
    else if (pageNum === 5) {
      // Cover the blue rounded-square photo box cleanly on top-right
      const sisPhotoBox = { x: 428, y: 540, w: 148, h: 148 };
      page.drawRectangle({
        x: sisPhotoBox.x - 4,
        y: sisPhotoBox.y - 4,
        width: sisPhotoBox.w + 8,
        height: sisPhotoBox.h + 8,
        color: colors.white
      });
      if (studentPhotoImg) {
        drawFittedImage(page, studentPhotoImg, sisPhotoBox, {
          fillBg: colors.white,
          borderColor: colors.navy,
          borderWidth: 1.5,
          padding: 2
        });
      } else {
        page.drawRectangle({
          x: sisPhotoBox.x,
          y: sisPhotoBox.y,
          width: sisPhotoBox.w,
          height: sisPhotoBox.h,
          color: colors.lightBg,
          borderColor: colors.border,
          borderWidth: 1.2
        });
        drawCenteredText(page, initials, sisPhotoBox.x + sisPhotoBox.w / 2, sisPhotoBox.y + sisPhotoBox.h / 2 + 4, fonts.bold, 28, colors.navy);
        drawCenteredText(page, '2x2 Photo', sisPhotoBox.x + sisPhotoBox.w / 2, sisPhotoBox.y + 18, fonts.regular, 8.5, colors.muted);
      }

      const sisText = (val, x, y, maxChars = 48) => {
        const s = cleanPdfText(val, maxChars);
        if (!s) return;
        page.drawText(s, { x, y, size: 9.5, font: fonts.bold, color: colors.blue });
      };

      // Top 6 rows (stop left of photo box)
      sisText(infoSheet.name || fullName, 152, 674.5, 42);
      sisText(infoSheet.date_of_birth || profile.dob || '', 190, 648.5, 36);
      sisText(infoSheet.place_of_birth || profile.place_of_birth || '', 194, 622.5, 36);
      sisText(infoSheet.father_name || '', 198, 596.5, 35);
      sisText(infoSheet.mother_name || '', 202, 570.5, 34);
      sisText(infoSheet.guardian_name || profile.guardian || '', 246, 544.5, 28);

      // Full-width rows 7-12
      sisText(infoSheet.permanent_address || profile.address || '', 222, 519.5, 58);
      sisText(infoSheet.email_address || profile.email || '', 198, 493.5, 60);
      sisText(infoSheet.cellphone_number || profile.contact_number || '', 216, 467.5, 52);
      sisText(infoSheet.religion || '', 164, 441.5, 58);
      sisText(infoSheet.allergies || 'None', 164, 415.5, 58);
      sisText(infoSheet.hobbies || '', 164, 390.0, 60);

      // 2-line reflection questions 13-21
      const sisMulti = (val, yFirstLine) => {
        const s = cleanPdfText(val);
        if (!s) return;
        drawWrappedText(page, s, {
          x: 118,
          y: yFirstLine,
          maxWidth: 446,
          font: fonts.regular,
          size: 9,
          lineHeight: 13.0,
          maxLines: 2,
          color: colors.ink
        });
      };

      sisMulti(infoSheet.extracurricular_activities, 350);
      sisMulti(infoSheet.self_description_word, 311);
      sisMulti(infoSheet.memorable_subject, 272.5);
      sisMulti(infoSheet.career_path, 234);
      sisMulti(infoSheet.life_philosophy, 195);
      sisMulti(infoSheet.abroad_plans, 156);
      sisMulti(infoSheet.dreams_ambitions, 117.5);
      sisMulti(infoSheet.ambition_plan, 79);
      sisMulti(infoSheet.immersion_expectations, 40.5);
    }

    // ==================== PAGE 6: ACTIVITY 1 (THE WORKER) ====================
    else if (pageNum === 6) {
      const act1 = parseActivityContent(activitiesByNum[1]);
      const txt = act1.narrative || '';
      if (txt) {
        drawWrappedText(page, txt, { x: 115, y: 605, maxWidth: 430, font: fonts.regular, size: 10, lineHeight: 15, maxLines: 32, color: colors.ink });
      }
    }

    // ==================== PAGE 7: ACTIVITY 2 (BARANGAY CLEARANCE) ====================
    else if (pageNum === 7) {
      const act2 = parseActivityContent(activitiesByNum[2]);
      const afterY = act2.narrative
        ? drawWrappedText(page, act2.narrative, { x: 112, y: 632, maxWidth: 446, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: 10, color: colors.ink })
        : 625;
      // Cover legacy small rounded box and receipt area so the uploaded clearance fills a larger box
      page.drawRectangle({ x: 96, y: 20, width: 472, height: 390, color: colors.white });

      if (docMap.barangay) {
        const boxTop = Math.min(afterY - 14, 488);
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.barangay, {
          mode: 'inline_plus_overflow',
          box: { x: 84, y: 36, w: 476, h: Math.max(360, boxTop - 36) },
          sectionLabel: 'Activity 2 | Barangay Clearance',
          fonts,
          colors
        });
        if (res.embedded) mergedDocsCount++;
      }
    }

    // ==================== PAGE 8: ACTIVITY 3 (POLICE CLEARANCE) ====================
    else if (pageNum === 8) {
      const act3 = parseActivityContent(activitiesByNum[3]);
      const afterY = act3.narrative
        ? drawWrappedText(page, act3.narrative, { x: 112, y: 632, maxWidth: 446, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: 10, color: colors.ink })
        : 625;
      // Cover legacy small rounded box and receipt area so the uploaded clearance fills a larger box
      page.drawRectangle({ x: 96, y: 20, width: 472, height: 390, color: colors.white });

      if (docMap.police) {
        const boxTop = Math.min(afterY - 14, 488);
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.police, {
          mode: 'inline_plus_overflow',
          box: { x: 84, y: 36, w: 476, h: Math.max(360, boxTop - 36) },
          sectionLabel: 'Activity 3 | Police Clearance',
          fonts,
          colors
        });
        if (res.embedded) mergedDocsCount++;
      }
    }

    // ==================== PAGE 9: ACTIVITY 4 (MAYOR'S CLEARANCE) ====================
    else if (pageNum === 9) {
      const act4 = parseActivityContent(activitiesByNum[4]);
      const afterY = act4.narrative
        ? drawWrappedText(page, act4.narrative, { x: 112, y: 632, maxWidth: 446, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: 10, color: colors.ink })
        : 625;

      if (docMap.mayor) {
        const boxTop = Math.min(afterY - 14, 510);
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.mayor, {
          mode: 'inline_plus_overflow',
          box: { x: 84, y: 36, w: 476, h: Math.max(380, boxTop - 36) },
          sectionLabel: "Activity 4 | Mayor's Clearance",
          fonts,
          colors
        });
        if (res.embedded) mergedDocsCount++;
      }
    }

    // ==================== PAGE 10: ACTIVITY 5 (MOCK JOB INTERVIEW) ====================
    else if (pageNum === 10) {
      const act5 = parseActivityContent(activitiesByNum[5]);
      if (act5.narrative) {
        drawWrappedText(page, act5.narrative, { x: 115, y: 635, maxWidth: 430, font: fonts.regular, size: 10, lineHeight: 15, maxLines: 34, color: colors.ink });
      }
    }

    // ==================== PAGE 11: ACTIVITY 6 (INDUSTRY PROFILE) ====================
    else if (pageNum === 11) {
      const act6 = parseActivityContent(activitiesByNum[6]);
      const txt = act6.narrative || (company ? `${company}${industrySector ? ` (${industrySector})` : ''} located at ${companyAddress}. Supervised by ${supervisor}.` : '');
      if (txt) {
        drawWrappedText(page, txt, { x: 115, y: 669, maxWidth: 446, font: fonts.regular, size: 9.5, lineHeight: 17.6, maxLines: 32, color: colors.ink });
      }
    }

    // ==================== PAGE 12: ACTIVITY 7 (INDUSTRY POLICY DO'S & DON'TS) ====================
    else if (pageNum === 12) {
      const act7 = parseActivityContent(activitiesByNum[7]);
      if (act7.dos || act7.donts) {
        page.drawText("DO'S IN THE WORKPLACE", { x: 115, y: 625, size: 10.5, font: fonts.bold, color: colors.green });
        const afterDos = drawWrappedText(page, act7.dos || '—', { x: 115, y: 607, maxWidth: 430, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: 14, color: colors.ink });
        const dontsY = Math.min(afterDos - 14, 410);
        page.drawText("DON'TS IN THE WORKPLACE", { x: 115, y: dontsY, size: 10.5, font: fonts.bold, color: colors.red });
        const afterDonts = drawWrappedText(page, act7.donts || '—', { x: 115, y: dontsY - 18, maxWidth: 430, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: 14, color: colors.ink });
        if (act7.narrative && afterDonts > 90) {
          page.drawText('Personal Understanding:', { x: 115, y: afterDonts - 12, size: 9.5, font: fonts.bold, color: colors.navy });
          drawWrappedText(page, act7.narrative, { x: 115, y: afterDonts - 28, maxWidth: 430, font: fonts.regular, size: 9, lineHeight: 13, maxLines: 6, color: colors.slate });
        }
      } else if (act7.narrative) {
        drawWrappedText(page, act7.narrative, { x: 115, y: 625, maxWidth: 430, font: fonts.regular, size: 10, lineHeight: 15, maxLines: 34, color: colors.ink });
      }
    }

    // ==================== PAGE 13: ACTIVITY 8 (INDUSTRY ORG STRUCTURE) ====================
    else if (pageNum === 13) {
      const act8Raw = activitiesByNum[8];
      const act8 = parseActivityContent(act8Raw);
      const act8Media = parseMediaUrls(act8Raw?.mediaUrls || act8Raw?.media_urls);
      let drewChart = false;
      if (act8Media.length > 0) {
        const chartImg = await embedImageSource(outDoc, act8Media[0]);
        if (chartImg) {
          drawFittedImage(page, chartImg, { x: 84, y: 200, w: 476, h: 455 }, { fillBg: colors.white, borderColor: colors.border, borderWidth: 1, padding: 6 });
          drewChart = true;
        }
      }
      if (!drewChart) {
        // Draw clean host company organizational hierarchy box
        const boxes = [
          { label: company.toUpperCase(), sub: industrySector || 'Host Partner Institution', y: 585, fill: colors.navy, txtColor: colors.white, subColor: rgb(0.84, 0.90, 1) },
          { label: supervisor, sub: 'Industry / Workplace Supervisor', y: 495, fill: colors.lightBg, txtColor: colors.navy, subColor: colors.slate },
          { label: teacher, sub: 'Work Immersion Teacher-Adviser', y: 405, fill: colors.lightBg, txtColor: colors.navy, subColor: colors.slate },
          { label: fullNameUpper, sub: `Work Immersion Student Intern (${strandSection})`, y: 315, fill: rgb(0.93, 0.96, 1), txtColor: colors.blue, subColor: colors.slate }
        ];
        boxes.forEach((b, idx) => {
          page.drawRectangle({ x: 108, y: b.y, width: 420, height: 62, color: b.fill, borderColor: colors.navy, borderWidth: 1.1 });
          drawCenteredText(page, b.label, 318, b.y + 36, fonts.bold, 11, b.txtColor, 396);
          drawCenteredText(page, b.sub, 318, b.y + 16, fonts.regular, 9, b.subColor, 396);
          if (idx < boxes.length - 1) {
            page.drawLine({ start: { x: 318, y: b.y }, end: { x: 318, y: boxes[idx + 1].y + 62 }, thickness: 1.3, color: colors.navy });
          }
        });
      }
      if (act8.narrative) {
        drawWrappedText(page, act8.narrative, { x: 84, y: 185, maxWidth: 476, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: 10, color: colors.ink });
      }
      // Industry assignment rendered inside designated activity section
    }

    // ==================== PAGE 14: ACTIVITY 9 (CONFLICT RESOLUTION) ====================
    else if (pageNum === 14) {
      const act9 = parseActivityContent(activitiesByNum[9]);
      if (act9.narrative) {
        drawWrappedText(page, act9.narrative, { x: 115, y: 600, maxWidth: 430, font: fonts.regular, size: 10, lineHeight: 15, maxLines: 32, color: colors.ink });
      }
    }

    // ==================== PAGE 15: ACTIVITY 10 (CONFIDENTIALITY) ====================
    else if (pageNum === 15) {
      const act10 = parseActivityContent(activitiesByNum[10]);
      if (act10.narrative) {
        drawWrappedText(page, act10.narrative, { x: 115, y: 605, maxWidth: 430, font: fonts.regular, size: 10, lineHeight: 15, maxLines: 32, color: colors.ink });
      }
    }

    // ==================== PAGES 16-25: ACTIVITIES 11-20 (DAY 1-10 JOURNALS) ====================
    else if (pageNum >= 16 && pageNum <= 25) {
      const dayNum = pageNum - 15;
      const dj = getDayJournal(dayNum);

      // Cover the cramped 3 default prompts at y=595..668 so each prompt gets a generous boxed section
      page.drawRectangle({ x: 86, y: 585, width: 482, height: 86, color: colors.white });

      const metaLabel = [
        dj.date ? `Date: ${dj.date}` : `Day ${dayNum}`,
        dj.hours ? `Hours Rendered: ${dj.hours}h` : ''
      ].filter(Boolean).join('   |   ');
      page.drawText(cleanPdfText(metaLabel), { x: 88, y: 662, size: 9.5, font: fonts.bold, color: colors.blue });

      const journalSections = [
        {
          title: 'Activities / Tasks Done:',
          body: dj.tasks || 'No journal entry recorded for this day.',
          hasText: Boolean(dj.tasks),
          headY: 638,
          boxY: 458,
          boxH: 172,
          maxLines: 10
        },
        {
          title: 'Challenges encountered in accomplishing the activities/tasks?',
          body: dj.challenges || 'None reported.',
          hasText: Boolean(dj.challenges),
          headY: 434,
          boxY: 262,
          boxH: 164,
          maxLines: 9
        },
        {
          title: 'What have you learned?',
          body: dj.learned || '—',
          hasText: Boolean(dj.learned),
          headY: 238,
          boxY: 66,
          boxH: 164,
          maxLines: 9
        }
      ];

      journalSections.forEach(sec => {
        page.drawText(sec.title, { x: 88, y: sec.headY, size: 10, font: fonts.bold, color: colors.navy });
        page.drawRectangle({
          x: 88,
          y: sec.boxY,
          width: 474,
          height: sec.boxH,
          color: colors.lightBg,
          borderColor: colors.border,
          borderWidth: 0.9
        });
        drawWrappedText(page, sec.body, {
          x: 98,
          y: sec.boxY + sec.boxH - 18,
          maxWidth: 454,
          font: fonts.regular,
          size: 9.5,
          lineHeight: 14.5,
          maxLines: sec.maxLines,
          color: sec.hasText ? colors.ink : colors.muted
        });
      });

      // Signature verification strip removed per template specification
    }

    // ==================== PAGE 26: ACTIVITY 21 (PARENTS' CONSENT FORM) ====================
    else if (pageNum === 26) {
      const act21 = parseActivityContent(activitiesByNum[21]);
      const pName = cleanPdfText(act21.parentName || infoSheet.guardian_name || infoSheet.father_name || infoSheet.mother_name || profile.guardian || '');
      const pAddr = cleanPdfText(act21.parentAddress || infoSheet.permanent_address || profile.address || '');
      const pContact = cleanPdfText(act21.parentContact || infoSheet.cellphone_number || profile.guardian_contact || profile.contact_number || '');
      const dob = cleanPdfText(infoSheet.date_of_birth || profile.dob || '');
      const med = cleanPdfText(act21.medical || infoSheet.allergies || 'None');
      const hasAllergy = med && !['none', 'n/a', 'no', 'none reported'].includes(med.toLowerCase());

      page.drawText(cleanPdfText(fullName, 45), { x: 262, y: 596, size: 9.5, font: fonts.bold, color: colors.blue });
      if (dob) page.drawText(cleanPdfText(dob, 36), { x: 262, y: 580, size: 9.5, font: fonts.bold, color: colors.blue });
      page.drawText('Tagoloan Senior High School', { x: 262, y: 564, size: 9.5, font: fonts.bold, color: colors.blue });

      if (pName) page.drawText(cleanPdfText(pName, 45), { x: 262, y: 530, size: 9.5, font: fonts.bold, color: colors.blue });
      if (pAddr) page.drawText(cleanPdfText(pAddr, 52), { x: 262, y: 507, size: 9, font: fonts.bold, color: colors.blue });
      if (pContact) page.drawText(cleanPdfText(pContact, 36), { x: 262, y: 489, size: 9.5, font: fonts.bold, color: colors.blue });

      // Allergy Yes / No checkmarks
      page.drawText('X', { x: hasAllergy ? 193.5 : 296.5, y: 409, size: 10, font: fonts.bold, color: colors.blue });
      if (hasAllergy) {
        page.drawText(cleanPdfText(med, 64), { x: 126, y: 378, size: 9, font: fonts.regular, color: colors.ink });
      }

      // Blank out signature areas
      page.drawRectangle({ x: 110, y: 44, width: 475, height: 75, color: colors.white });

      // Embed Parent Consent Form cleanly inside enlarged Activity 21 box
      if (docMap.parentConsent) {
        page.drawRectangle({ x: 96, y: 32, width: 492, height: 616, color: colors.white });
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.parentConsent, {
          box: { x: 64, y: 38, w: 490, h: 604 },
          sectionLabel: "Activity 21 | Parent's Consent Form",
          fonts,
          colors
        });
        if (res.embedded) mergedDocsCount++;
      }
    }

    // ==================== PAGE 27: ACTIVITY 22 (WORKPLACE COLLAGE) ====================
    else if (pageNum === 27) {
      const act22Raw = activitiesByNum[22];
      const act22 = parseActivityContent(act22Raw);
      const photoUrls = [...parseMediaUrls(act22Raw?.mediaUrls || act22Raw?.media_urls), ...allJournalPhotos].slice(0, 4);
      const gridBoxes = [
        { x: 78, y: 406, w: 236, h: 256 },
        { x: 328, y: 406, w: 236, h: 256 },
        { x: 78, y: 136, w: 236, h: 256 },
        { x: 328, y: 136, w: 236, h: 256 }
      ];
      let drawnPhotos = 0;
      for (let i = 0; i < photoUrls.length && i < 4; i++) {
        const img = await embedImageSource(outDoc, photoUrls[i]);
        if (img) {
          drawFittedImage(page, img, gridBoxes[drawnPhotos], { fillBg: colors.white, borderColor: colors.border, borderWidth: 1, padding: 4 });
          drawnPhotos++;
        }
      }
      if (act22.narrative) {
        drawWrappedText(page, act22.narrative, { x: 78, y: drawnPhotos > 0 ? 118 : 620, maxWidth: 486, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: drawnPhotos > 0 ? 5 : 24, color: colors.ink });
      }
    }

    // ==================== PAGE 28: ACTIVITY 23 (SHS COLLAGE) ====================
    else if (pageNum === 28) {
      const act23Raw = activitiesByNum[23];
      const act23 = parseActivityContent(act23Raw);
      const photoUrls = parseMediaUrls(act23Raw?.mediaUrls || act23Raw?.media_urls).slice(0, 4);
      const gridBoxes = [
        { x: 78, y: 406, w: 236, h: 256 },
        { x: 328, y: 406, w: 236, h: 256 },
        { x: 78, y: 136, w: 236, h: 256 },
        { x: 328, y: 136, w: 236, h: 256 }
      ];
      let drawnPhotos = 0;
      for (let i = 0; i < photoUrls.length && i < 4; i++) {
        const img = await embedImageSource(outDoc, photoUrls[i]);
        if (img) {
          drawFittedImage(page, img, gridBoxes[drawnPhotos], { fillBg: colors.white, borderColor: colors.border, borderWidth: 1, padding: 4 });
          drawnPhotos++;
        }
      }
      if (act23.narrative) {
        drawWrappedText(page, act23.narrative, { x: 78, y: drawnPhotos > 0 ? 118 : 610, maxWidth: 486, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: drawnPhotos > 0 ? 5 : 24, color: colors.ink });
      }
    }

    // ==================== PAGE 29: ACTIVITY 24 (THE BEST ME) ====================
    else if (pageNum === 29) {
      const act24Raw = activitiesByNum[24];
      const act24 = parseActivityContent(act24Raw);
      const media = parseMediaUrls(act24Raw?.mediaUrls || act24Raw?.media_urls);
      const schoolPhotoUrl = act24.photoSchool || media[0] || '';
      const workPhotoUrl = act24.photoWork || media[1] || '';

      const leftBox = { x: 78, y: 196, w: 236, h: 405 };
      const rightBox = { x: 328, y: 196, w: 236, h: 405 };

      const imgLeft = schoolPhotoUrl ? await embedImageSource(outDoc, schoolPhotoUrl) : studentPhotoImg;
      const imgRight = workPhotoUrl ? await embedImageSource(outDoc, workPhotoUrl) : null;

      if (imgLeft) {
        drawFittedImage(page, imgLeft, leftBox, { fillBg: colors.white, borderColor: colors.border, borderWidth: 1, padding: 5 });
      }
      if (imgRight) {
        drawFittedImage(page, imgRight, rightBox, { fillBg: colors.white, borderColor: colors.border, borderWidth: 1, padding: 5 });
      }
      if (act24.narrative) {
        drawWrappedText(page, act24.narrative, { x: 78, y: 174, maxWidth: 486, font: fonts.regular, size: 9.5, lineHeight: 14, maxLines: 9, color: colors.ink });
      }
    }

    // ==================== PAGE 30: APPENDIX A (DAILY TIME RECORD) ====================
    else if (pageNum === 30) {
      const monthLabel1 = formatMonthRange(shifts.slice(0, 8)) || schoolYear;
      const monthLabel2 = formatMonthRange(shifts.slice(8, 16)) || monthLabel1;

      page.drawText(cleanPdfText(monthLabel1, 30), { x: 328, y: 650, size: 9.5, font: fonts.bold, color: colors.blue });
      page.drawText(cleanPdfText(monthLabel2, 30), { x: 328, y: 447.5, size: 9.5, font: fonts.bold, color: colors.blue });

      const drawDtrBlock = (subset, startY, rowStep) => {
        for (let i = 0; i < 8; i++) {
          const s = subset[i];
          const rowY = startY - i * rowStep;
          // Cover pre-printed day number (24..31 or 1..8) cleanly with white rectangle inside DATE cell
          page.drawRectangle({ x: 140, y: rowY - 2.5, width: 38, height: 10.5, color: colors.white });
          if (!s) continue;

          const rawDate = String(s.shift_date || s.date || '');
          const dateShort = rawDate.length >= 10 ? `${rawDate.slice(5, 7)}/${rawDate.slice(8, 10)}` : cleanPdfText(rawDate, 7);
          const amIn = formatTimeShort(s.am_time_in || (s.time_in && parseInt(String(s.time_in).slice(0, 2), 10) < 12 ? s.time_in : ''));
          const amOut = formatTimeShort(s.am_time_out || '');
          const pmIn = formatTimeShort(s.pm_time_in || (s.time_in && parseInt(String(s.time_in).slice(0, 2), 10) >= 12 ? s.time_in : ''));
          const pmOut = formatTimeShort(s.pm_time_out || s.time_out || '');
          const hrsVal = Number(s.hours_rendered ?? s.hours ?? 0);
          const hrsStr = hrsVal > 0 ? `${hrsVal.toFixed(1)}` : '0.0';
          const isVerified = String(s.supervisor_status || '').toLowerCase() === 'approved' || String(s.status || '').toLowerCase() === 'present' || String(s.status || '').toLowerCase() === 'approved';
          const sigMark = isVerified ? 'Verified' : cleanPdfText(s.status || '', 8);

          drawCenteredText(page, dateShort, 159, rowY, fonts.bold, 7.8, colors.ink, 36);
          if (amIn) drawCenteredText(page, amIn, 200, rowY, fonts.regular, 7.6, colors.ink, 36);
          if (amOut) drawCenteredText(page, amOut, 242, rowY, fonts.regular, 7.6, colors.ink, 36);
          if (amIn || amOut) drawCenteredText(page, sigMark, 304, rowY, fonts.italic, 7.2, colors.green, 72);
          if (pmIn) drawCenteredText(page, pmIn, 365, rowY, fonts.regular, 7.6, colors.ink, 36);
          if (pmOut) drawCenteredText(page, pmOut, 407, rowY, fonts.regular, 7.6, colors.ink, 36);
          if (pmIn || pmOut) drawCenteredText(page, sigMark, 469, rowY, fonts.italic, 7.2, colors.green, 72);
          drawCenteredText(page, hrsStr, 534, rowY, fonts.bold, 7.8, colors.blue, 44);
        }
      };

      drawDtrBlock(shifts.slice(0, 8), 588.5, 12.15);
      drawDtrBlock(shifts.slice(8, 16), 386.0, 12.15);

      // Total hours summary line
      page.drawRectangle({ x: 350, y: 266, width: 215, height: 18, color: colors.lightBg, borderColor: colors.navy, borderWidth: 0.8 });
      drawCenteredText(page, `TOTAL HOURS RENDERED: ${totalHours.toFixed(2)} / 80.00 hrs`, 457.5, 272, fonts.bold, 8.5, colors.navy, 205);

      // Blank out signature areas
      page.drawRectangle({ x: 110, y: 138, width: 480, height: 84, color: colors.white });
    }

    // ==================== PAGE 31: APPENDIX B (CERTIFICATE OF COMPLETION) ====================
    else if (pageNum === 31) {
      let drewCert = false;
      if (docMap.certificate) {
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.certificate, {
          mode: 'inline_plus_overflow',
          box: { x: 48, y: 36, w: 500, h: 644 },
          sectionLabel: 'Appendix B | Certificate of Completion',
          fonts,
          colors
        });
        if (res.embedded) {
          drewCert = true;
          mergedDocsCount++;
        }
      }

      if (!drewCert) {
        // Generate formal Tagoloan SHS Certificate of Completion populated with real student data
        page.drawRectangle({ x: 56, y: 120, width: 484, height: 530, color: colors.white, borderColor: colors.navy, borderWidth: 2.5 });
        page.drawRectangle({ x: 64, y: 128, width: 468, height: 514, color: undefined, borderColor: colors.gold, borderWidth: 1.2 });

        drawCenteredText(page, 'REPUBLIC OF THE PHILIPPINES', width / 2, 608, fonts.regular, 9.5, colors.slate);
        drawCenteredText(page, 'DEPARTMENT OF EDUCATION - REGION X', width / 2, 592, fonts.bold, 10, colors.navy);
        drawCenteredText(page, 'TAGOLOAN SENIOR HIGH SCHOOL', width / 2, 572, fonts.timesBold, 14, colors.navy);
        drawCenteredText(page, 'CERTIFICATE OF COMPLETION', width / 2, 524, fonts.timesBold, 21, colors.blue);
        drawCenteredText(page, 'THIS CERTIFICATE IS PROUDLY PRESENTED TO', width / 2, 484, fonts.regular, 10.5, colors.slate);
        drawCenteredText(page, fullNameUpper, width / 2, 442, fonts.timesBold, 21, colors.navy, 430);
        page.drawLine({ start: { x: 120, y: 432 }, end: { x: 475, y: 432 }, thickness: 1, color: colors.gold });

        const certBody = `for successfully completing the mandatory ${Math.max(80, Math.round(totalHours))} Hours of Senior High School Work Immersion in ${strandSection}, rendered with commendable diligence, professionalism, and competence at ${company} (${companyAddress}) during School Year ${schoolYear}.`;
        drawWrappedText(page, certBody, { x: 102, y: 400, maxWidth: 392, font: fonts.regular, size: 11, lineHeight: 17, maxLines: 7, color: colors.ink });

        // Signatures removed per template specification
      }
    }

    // ==================== PAGES 32-33: APPENDIX C (JOURNAL NOTEBOOK) ====================
    else if (pageNum === 32 || pageNum === 33) {
      const startDay = pageNum === 32 ? 1 : 6;
      let yCur = 668;
      for (let d = startDay; d < startDay + 5; d++) {
        const dj = getDayJournal(d);
        page.drawRectangle({ x: 76, y: yCur - 106, width: 484, height: 118, color: colors.lightBg, borderColor: colors.border, borderWidth: 0.8 });
        const headerLine = `DAY ${d}${dj.date ? ` — ${dj.date}` : ''}${dj.hours ? ` (${dj.hours} hrs)` : ''}`;
        page.drawText(cleanPdfText(headerLine), { x: 88, y: yCur - 5, size: 9.5, font: fonts.bold, color: colors.blue });
        drawWrappedText(page, `Tasks: ${dj.tasks || 'No entry recorded.'}`, { x: 88, y: yCur - 21, maxWidth: 460, font: fonts.regular, size: 8.5, lineHeight: 12, maxLines: 4, color: colors.ink });
        if (dj.learned || dj.howAccomplished) {
          drawWrappedText(page, `Learnings / Skills: ${dj.learned || dj.howAccomplished}`, { x: 88, y: yCur - 71, maxWidth: 460, font: fonts.italic, size: 8, lineHeight: 11, maxLines: 2, color: colors.slate });
        }
        page.drawText(cleanPdfText(`Supervisor: ${supervisor}${dj.supervisorRemarks ? ` | Remarks: ${dj.supervisorRemarks}` : ''}`, 96), { x: 88, y: yCur - 98, size: 7.5, font: fonts.bold, color: colors.green });
        yCur -= 126;
      }
    }

    // ==================== PAGE 34: APPENDIX D (APPLICATION LETTER) ====================
    else if (pageNum === 34) {
      let drewDoc = false;
      if (docMap.applicationLetter) {
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.applicationLetter, {
          mode: 'inline_plus_overflow',
          box: { x: 48, y: 36, w: 500, h: 644 },
          sectionLabel: 'Appendix D | Application Letter',
          fonts,
          colors
        });
        if (res.embedded) {
          drewDoc = true;
          mergedDocsCount++;
        }
      }
      if (!drewDoc) {
        drawCenteredText(page, 'No Application Letter uploaded yet in Requirements & Documents.', width / 2, 420, fonts.italic, 10, colors.muted);
      }
    }

    // ==================== PAGE 35: APPENDIX E (RESUME) ====================
    else if (pageNum === 35) {
      let drewDoc = false;
      if (docMap.resume) {
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.resume, {
          mode: 'inline_plus_overflow',
          box: { x: 48, y: 36, w: 500, h: 644 },
          sectionLabel: 'Appendix E | Resume',
          fonts,
          colors
        });
        if (res.embedded) {
          drewDoc = true;
          mergedDocsCount++;
        }
      }
      if (!drewDoc) {
        drawCenteredText(page, 'No Resume uploaded yet in Requirements & Documents.', width / 2, 420, fonts.italic, 10, colors.muted);
      }
    }

    // ==================== PAGE 36: APPENDIX F (ASSESSMENT FORM PART 1) ====================
    else if (pageNum === 36) {
      // Student name
      page.drawText(cleanPdfText(fullNameUpper, 42), { x: 312, y: 670.5, size: 10, font: fonts.bold, color: colors.blue });

      // Cover hardcoded "TAGOLOAN SENIOR HIGH SCHOOL" on Partner Industry line & draw real Host Partner Industry
      page.drawRectangle({ x: 341, y: 646, width: 235, height: 18, color: colors.white });
      page.drawText(cleanPdfText(company.toUpperCase(), 38), { x: 344, y: 650.5, size: 10, font: fonts.bold, color: colors.blue });

      // 2x2 Photo inside the green "Paste 2x2 picture here" box
      const evalPhotoBox = { x: 432, y: 498, w: 145, h: 145 };
      if (studentPhotoImg) {
        drawFittedImage(page, studentPhotoImg, evalPhotoBox, {
          fillBg: colors.white,
          borderColor: colors.navy,
          borderWidth: 1.5,
          padding: 3
        });
      }

      // First 5 competency scores: Supervisor (60%) col x=446, Teacher (40%) col x=518
      const part1Rows = [
        { key: 'nature_of_business', y: 174 },
        { key: 'products_services', y: 141 },
        { key: 'target_clientele', y: 92 },
        { key: 'organizational_structure', y: 65 },
        { key: 'company_rules', y: 30 }
      ];
      part1Rows.forEach(r => {
        const sv = supEval && supEval[r.key] != null ? String(supEval[r.key]) : '';
        const tv = teaEval && teaEval[r.key] != null ? String(teaEval[r.key]) : '';
        if (sv) drawCenteredText(page, sv, 447, r.y, fonts.bold, 10.5, colors.blue);
        if (tv) drawCenteredText(page, tv, 518, r.y, fonts.bold, 10.5, colors.blue);
      });
    }

    // ==================== PAGE 37: APPENDIX F (ASSESSMENT FORM PART 2) ====================
    else if (pageNum === 37) {
      const part2Rows = [
        { key: 'safety_quality', y: 668 },
        { key: 'dtr_compliance', y: 616 },
        { key: 'daily_journal', y: 596 },
        { key: 'hands_on_performance', y: 572 },
        { key: 'punctuality', y: 554 },
        { key: 'grooming', y: 541 },
        { key: 'behavior', y: 528 }
      ];
      part2Rows.forEach(r => {
        const sv = supEval && supEval[r.key] != null ? String(supEval[r.key]) : '';
        const tv = teaEval && teaEval[r.key] != null ? String(teaEval[r.key]) : '';
        if (sv) drawCenteredText(page, sv, 447, r.y, fonts.bold, 10, colors.blue);
        if (tv) drawCenteredText(page, tv, 518, r.y, fonts.bold, 10, colors.blue);
      });

      const supRaw = supEval ? (supEval.raw_score ?? supEval.total_score ?? null) : null;
      const teaRaw = teaEval ? (teaEval.raw_score ?? teaEval.total_score ?? null) : null;
      const supAvg = supEval ? (supEval.average_pct ?? (supRaw != null ? (Number(supRaw) <= 120 && Number(supRaw) > 0 && supEval.raw_score != null ? (Number(supRaw) / 120) * 100 : Number(supRaw)) : null)) : null;
      const teaAvg = teaEval ? (teaEval.average_pct ?? (teaRaw != null ? (Number(teaRaw) <= 120 && Number(teaRaw) > 0 && teaEval.raw_score != null ? (Number(teaRaw) / 120) * 100 : Number(teaRaw)) : null)) : null;
      const sup60 = supEval?.rating_60pct != null ? Number(supEval.rating_60pct) : (supAvg != null ? Number(supAvg) * 0.6 : null);
      const tea40 = teaEval?.rating_40pct != null ? Number(teaEval.rating_40pct) : (teaAvg != null ? Number(teaAvg) * 0.4 : null);
      const genAvg = finalGrade?.final_grade != null
        ? Number(finalGrade.final_grade)
        : (sup60 != null && tea40 != null ? sup60 + tea40 : null);

      // A. Total Raw Score
      if (supRaw != null) page.drawText(String(Number(supRaw).toFixed(0)), { x: 443, y: 515, size: 9.5, font: fonts.bold, color: colors.blue });
      if (teaRaw != null) page.drawText(String(Number(teaRaw).toFixed(0)), { x: 505, y: 515, size: 9.5, font: fonts.bold, color: colors.blue });

      // B. Average
      if (supAvg != null) drawCenteredText(page, `${Number(supAvg).toFixed(1)}%`, 447, 476, fonts.bold, 9.5, colors.blue);
      if (teaAvg != null) drawCenteredText(page, `${Number(teaAvg).toFixed(1)}%`, 518, 476, fonts.bold, 9.5, colors.blue);

      // C. Percentage (60% / 40%)
      if (sup60 != null) drawCenteredText(page, `${Number(sup60).toFixed(2)}%`, 447, 449, fonts.bold, 9.5, colors.blue);
      if (tea40 != null) drawCenteredText(page, `${Number(tea40).toFixed(2)}%`, 518, 449, fonts.bold, 9.5, colors.blue);

      // D. General Work Immersion Average
      if (genAvg != null) {
        page.drawText(`${Number(genAvg).toFixed(2)}%`, { x: 474, y: 416, size: 11, font: fonts.bold, color: colors.blue });
      }

      // Remarks Table (Supervisor row y=322..276, Teacher-Monitor row y=264..218)
      const supWell = cleanPdfText(supEval?.what_went_well || '');
      const supImp = cleanPdfText(supEval?.what_needs_improvement || '');
      const supFb = cleanPdfText(supEval?.feedback_overall || supEval?.comments || supEval?.endorsement || '');

      if (supWell) drawWrappedText(page, supWell, { x: 234, y: 320, maxWidth: 114, font: fonts.regular, size: 7.5, lineHeight: 9.5, maxLines: 5, color: colors.ink });
      if (supImp) drawWrappedText(page, supImp, { x: 356, y: 320, maxWidth: 114, font: fonts.regular, size: 7.5, lineHeight: 9.5, maxLines: 5, color: colors.ink });
      if (supFb) drawWrappedText(page, supFb, { x: 478, y: 320, maxWidth: 74, font: fonts.regular, size: 7.5, lineHeight: 9.5, maxLines: 5, color: colors.ink });

      const teaWell = cleanPdfText(teaEval?.what_went_well || '');
      const teaImp = cleanPdfText(teaEval?.what_needs_improvement || '');
      const teaFb = cleanPdfText(teaEval?.feedback_overall || teaEval?.comments || finalGrade?.remarks || '');

      if (teaWell) drawWrappedText(page, teaWell, { x: 234, y: 263, maxWidth: 114, font: fonts.regular, size: 7.5, lineHeight: 9.5, maxLines: 5, color: colors.ink });
      if (teaImp) drawWrappedText(page, teaImp, { x: 356, y: 263, maxWidth: 114, font: fonts.regular, size: 7.5, lineHeight: 9.5, maxLines: 5, color: colors.ink });
      if (teaFb) drawWrappedText(page, teaFb, { x: 478, y: 263, maxWidth: 74, font: fonts.regular, size: 7.5, lineHeight: 9.5, maxLines: 5, color: colors.ink });

      // Blank out signature areas
      page.drawRectangle({ x: 200, y: 95, width: 300, height: 105, color: colors.white });
    }

    // ==================== PAGE 38: APPENDIX G (INSURANCE POLICY) ====================
    else if (pageNum === 38) {
      let drewDoc = false;
      if (docMap.insurance) {
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.insurance, {
          mode: 'inline_plus_overflow',
          box: { x: 48, y: 36, w: 500, h: 644 },
          sectionLabel: 'Appendix G | Insurance Policy',
          fonts,
          colors
        });
        if (res.embedded) {
          drewDoc = true;
          mergedDocsCount++;
        }
      }
      if (!drewDoc) {
        page.drawRectangle({ x: 76, y: 270, width: 444, height: 340, color: colors.lightBg, borderColor: colors.navy, borderWidth: 1.5 });
        drawCenteredText(page, 'STUDENT GROUP ACCIDENT INSURANCE COVERAGE', width / 2, 570, fonts.bold, 12, colors.blue);
        drawCenteredText(page, 'Tagoloan Senior High School — DepEd Work Immersion Program', width / 2, 550, fonts.regular, 9, colors.slate);
        page.drawText(`Insured Learner:  ${fullNameUpper}`, { x: 102, y: 498, size: 10, font: fonts.bold, color: colors.ink });
        page.drawText(`Track / Strand:   ${strandSection}`, { x: 102, y: 472, size: 10, font: fonts.regular, color: colors.ink });
        page.drawText(`Host Industry:    ${company}`, { x: 102, y: 446, size: 10, font: fonts.regular, color: colors.ink });
        page.drawText(`School Year:      ${schoolYear}`, { x: 102, y: 420, size: 10, font: fonts.regular, color: colors.ink });
        page.drawText('Note: School-procured DepEd learner protection coverage.', { x: 102, y: 368, size: 9, font: fonts.italic, color: colors.muted });
      }
    }

    // ==================== PAGE 39: APPENDIX H (MEDICAL CERTIFICATE) ====================
    else if (pageNum === 39) {
      const dob = cleanPdfText(infoSheet.date_of_birth || profile.dob || '');
      const age = cleanPdfText(infoSheet.age || profile.age || computeAgeFromDob(dob));
      page.drawText(cleanPdfText(fullNameUpper, 38), { x: 120, y: 454, size: 9.5, font: fonts.bold, color: colors.blue });
      if (age) page.drawText(age, { x: 432, y: 454, size: 9.5, font: fonts.bold, color: colors.blue });
      if (dob) page.drawText(cleanPdfText(dob, 24), { x: 242, y: 440, size: 9.5, font: fonts.bold, color: colors.blue });

      // Append the student's actual uploaded Medical Certificate right after Page 39
      if (docMap.medical) {
        const res = await embedOrMergeUploadedDocument(outDoc, page, docMap.medical, {
          mode: 'append_pages',
          sectionLabel: 'Appendix H | Medical Certificate',
          fonts,
          colors
        });
        if (res.embedded) mergedDocsCount++;
      }
    }

    // ==================== PAGES 40-42: APPENDIX I (ACCOMPLISHMENT REPORTS) ====================
    else if (pageNum === 40 || pageNum === 41 || pageNum === 42) {
      const daySlots = pageNum === 40
        ? [
            { day: 1, taskY: 626, howY: 584, chalY: 542 },
            { day: 2, taskY: 413, howY: 371, chalY: 329 },
            { day: 3, taskY: 214, howY: 172, chalY: 130 }
          ]
        : pageNum === 41
        ? [
            { day: 4, taskY: 678, howY: 636, chalY: 594 },
            { day: 5, taskY: 500, howY: 458, chalY: 416 },
            { day: 6, taskY: 323, howY: 281, chalY: 239 },
            { day: 7, taskY: 146, howY: 104, chalY: 62 }
          ]
        : [
            { day: 8, taskY: 678, howY: 636, chalY: 594 },
            { day: 9, taskY: 500, howY: 458, chalY: 416 },
            { day: 10, taskY: 323, howY: 281, chalY: 239 }
          ];

      daySlots.forEach(slot => {
        const dj = getDayJournal(slot.day);
        if (dj.date) {
          page.drawText(`(${dj.date})`, { x: 164, y: slot.taskY + 20, size: 8, font: fonts.bold, color: colors.muted });
        }
        if (dj.tasks) {
          drawWrappedText(page, dj.tasks, { x: 214, y: slot.taskY, maxWidth: 344, font: fonts.regular, size: 8.5, lineHeight: 13.5, maxLines: 2, color: colors.ink });
        }
        if (dj.howAccomplished) {
          drawWrappedText(page, dj.howAccomplished, { x: 244, y: slot.howY, maxWidth: 314, font: fonts.regular, size: 8.5, lineHeight: 13.5, maxLines: 2, color: colors.ink });
        }
        if (dj.challenges) {
          drawWrappedText(page, dj.challenges, { x: 386, y: slot.chalY, maxWidth: 172, font: fonts.regular, size: 8, lineHeight: 13.5, maxLines: 2, color: colors.ink });
        }
      });

      if (pageNum === 42) {
        // Blank out signature area
        page.drawRectangle({ x: 190, y: 100, width: 330, height: 60, color: colors.white });
      }
    }

    // ==================== PAGE 43: WRITTEN NARRATIVE & DOCUMENTATION ====================
    else if (pageNum === 43) {
      const act6 = parseActivityContent(activitiesByNum[6]);
      const act22 = parseActivityContent(activitiesByNum[22]);
      const compiledDays = [];
      for (let d = 1; d <= 10; d++) {
        const dj = getDayJournal(d);
        if (dj.tasks) compiledDays.push(`Day ${d}${dj.date ? ` (${dj.date})` : ''}: ${dj.tasks}`);
      }
      const narrativeBody = act22.narrative || act6.narrative || compiledDays.join('\n') || '';
      if (narrativeBody) {
        drawWrappedText(page, narrativeBody, { x: 115, y: 651, maxWidth: 446, font: fonts.regular, size: 9.2, lineHeight: 17.6, maxLines: 29, color: colors.ink });
      }
      // Blank out signature area
      page.drawRectangle({ x: 190, y: 35, width: 330, height: 60, color: colors.white });
    }

    // ==================== PAGE 44: MY REFLECTIONS ====================
    else if (pageNum === 44) {
      page.drawRectangle({ x: 84, y: 56, width: 474, height: 574, color: colors.lightBg, borderColor: colors.border, borderWidth: 0.9 });
      if (reflectionText) {
        drawWrappedText(page, reflectionText, { x: 98, y: 612, maxWidth: 446, font: fonts.regular, size: 10, lineHeight: 15.5, maxLines: 34, color: colors.ink });
      } else {
        drawCenteredText(page, 'No reflection essay submitted yet.', width / 2, 360, fonts.italic, 10, colors.muted);
      }
      // Signoff removed per template specification
    }
  }

  // ==================== UPDATE PAGE 2: DYNAMIC TABLE OF CONTENTS PAGE NUMBERS ====================
  const tocPageIdx = (sectionStartPages[2] || 2) - 1;
  const tocPage = outDoc.getPage(tocPageIdx);
  if (tocPage) {
    const tocMap = [
      [3, 651.2], [4, 638.5], [5, 625.4],
      [6, 612.4], [7, 599.7], [8, 586.7], [9, 573.7], [10, 560.9],
      [11, 547.9], [12, 534.9], [13, 522.0], [14, 509.1], [15, 496.1],
      [16, 483.4], [17, 470.4], [18, 457.4], [19, 444.6], [20, 431.6],
      [21, 418.6], [22, 405.9], [23, 392.9], [24, 379.9], [25, 367.1],
      [26, 354.1], [27, 341.1], [28, 328.1], [29, 315.4],
      [30, 302.4], [31, 289.4], [32, 276.6], [33, 263.6], [34, 250.6],
      [35, 237.8], [36, 224.8], [38, 211.8], [39, 199.1], [40, 186.1],
      [44, 173.1]
    ];
    tocMap.forEach(([tplPage, yPos]) => {
      const actualPage = sectionStartPages[tplPage];
      if (actualPage) {
        tocPage.drawRectangle({
          x: 508,
          y: yPos - 2.5,
          width: 34,
          height: 11,
          color: colors.white
        });
        drawCenteredText(tocPage, String(actualPage), 524, yPos, fonts.bold, 9, colors.navy);
      }
    });
  }

  report('Finalizing official DepEd Portfolio PDF...');
  const finalBytes = await outDoc.save();
  const safeName = fullName.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_|_$/g, '') || 'Student';

  return {
    bytes: finalBytes,
    filename: `DepEd_Work_Immersion_Portfolio_${safeName}.pdf`,
    pageCount: outDoc.getPageCount(),
    mergedDocsCount
  };
}
