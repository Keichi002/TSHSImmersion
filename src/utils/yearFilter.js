/**
 * Shared School Year / Year extraction, normalization, option building, and matching utility.
 * Ensures uniform "Filter by Year" behavior across Admin, Adviser (Teacher), and Supervisor portals.
 */

export const STANDARD_SCHOOL_YEARS = ['2026-2027', '2025-2026', '2024-2025'];

function escapeOptionText(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Derive DepEd School Year ('YYYY-YYYY', June-May cycle) from a date string or year value.
 * Returns '' if no valid year can be parsed.
 */
export function deriveSchoolYearFromDate(rawValue) {
  if (rawValue === null || rawValue === undefined) return '';
  const str = String(rawValue).trim();
  if (!str || str === '—' || str === '-' || str.toLowerCase() === 'n/a') return '';

  const syMatch = str.match(/(20\d{2})\s*[-–]\s*(20\d{2})/);
  if (syMatch) {
    return `${syMatch[1]}-${syMatch[2]}`;
  }

  const isoMatch = str.match(/^(20\d{2})[-/](\d{1,2})(?:[-/]\d{1,2})?/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (year >= 2000 && month >= 1 && month <= 12) {
      return month >= 6 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
    }
  }

  if (/^20\d{2}$/.test(str)) {
    const y = Number(str);
    return `${y}-${y + 1}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = parsed.getMonth() + 1;
    if (y >= 2000 && y <= 2099) {
      return m >= 6 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
    }
  }

  const anyYear = str.match(/\b(20\d{2})\b/);
  if (anyYear) {
    const y = Number(anyYear[1]);
    return `${y}-${y + 1}`;
  }

  return '';
}

/**
 * Resolve canonical 'YYYY-YYYY' school year from ordered candidate values (explicit schoolYear first, then date fields).
 */
export function resolveRecordSchoolYear(...candidates) {
  for (const cand of candidates) {
    if (cand === null || cand === undefined) continue;
    const raw = String(cand).trim();
    if (!raw) continue;
    const lower = raw.toLowerCase();
    if (lower === 'all' || lower === 'mixed' || raw === '—' || raw === '-') continue;
    const syMatch = raw.match(/^(20\d{2})\s*[-–]\s*(20\d{2})$/);
    if (syMatch) return `${syMatch[1]}-${syMatch[2]}`;
    const derived = deriveSchoolYearFromDate(raw);
    if (derived) return derived;
  }
  return '';
}

/**
 * Check whether candidate school-year/date fields match the selected filter value.
 */
export function matchesYearFilter(selectedYear, ...candidates) {
  const filter = String(selectedYear || 'all').trim().toLowerCase();
  if (!filter || filter === 'all' || filter === 'all years' || filter === 'all school years') {
    return true;
  }

  const resolvedSy = resolveRecordSchoolYear(...candidates).toLowerCase();
  if (!resolvedSy) return false;
  if (resolvedSy === filter) return true;

  if (/^20\d{2}$/.test(filter)) {
    if (resolvedSy.startsWith(`${filter}-`)) return true;
    for (const cand of candidates) {
      if (cand && String(cand).includes(filter)) return true;
    }
  }

  return false;
}

/**
 * Collect unique school year strings from items merged with STANDARD_SCHOOL_YEARS, sorted newest first.
 */
export function collectSchoolYearOptions(items = [], extractCandidates = null) {
  const set = new Set(STANDARD_SCHOOL_YEARS);
  if (Array.isArray(items)) {
    items.forEach((item) => {
      const cands = typeof extractCandidates === 'function'
        ? extractCandidates(item)
        : [
            item?.schoolYear,
            item?.school_year,
            item?.shiftDate,
            item?.date,
            item?.entryDate,
            item?.dateSigned,
            item?.dateSubmitted,
            item?.createdAt,
            item?.created_at,
            item?.updatedAt,
            item?.updated_at
          ];
      const list = Array.isArray(cands) ? cands : [cands];
      const sy = resolveRecordSchoolYear(...list);
      if (sy) set.add(sy);
    });
  }
  return Array.from(set).sort().reverse();
}

/**
 * Render <option> tags for a Year / School Year select dropdown.
 */
export function renderYearOptionsHtml(years = STANDARD_SCHOOL_YEARS, selectedValue = 'all', { allLabel = 'All Years', prefix = 'SY ' } = {}) {
  const safeCurrent = String(selectedValue || 'all').trim().toLowerCase();
  const normalizedYears = Array.from(new Set([...(Array.isArray(years) ? years : []), ...STANDARD_SCHOOL_YEARS]))
    .map(y => String(y || '').trim())
    .filter(Boolean)
    .sort()
    .reverse();

  if (safeCurrent && safeCurrent !== 'all' && !normalizedYears.some(y => y.toLowerCase() === safeCurrent)) {
    normalizedYears.push(String(selectedValue).trim());
    normalizedYears.sort().reverse();
  }

  return [
    `<option value="all" ${safeCurrent === 'all' ? 'selected' : ''}>${escapeOptionText(allLabel)}</option>`,
    ...normalizedYears.map((sy) => {
      const isSelected = safeCurrent === sy.toLowerCase();
      return `<option value="${escapeOptionText(sy)}" ${isSelected ? 'selected' : ''}>${escapeOptionText(`${prefix}${sy}`)}</option>`;
    })
  ].join('');
}
