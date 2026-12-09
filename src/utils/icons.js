const FA_ICON_MAP = {
  dashboard: 'gauge-high',
  users: 'users',
  students: 'user-graduate',
  teachers: 'chalkboard-user',
  industries: 'building',
  partners: 'handshake',
  assignment: 'list-check',
  announcements: 'bullhorn',
  reports: 'file-lines',
  monitoring: 'chart-line',
  audit: 'clipboard-list',
  settings: 'gear',
  documents: 'file-lines',
  evaluations: 'pen-to-square',
  moa: 'file-contract',
  attendance: 'chart-column',
  calendar: 'calendar-days',
  clock: 'clock',
  box: 'box',
  bell: 'bell',
  lock: 'lock',
  factory: 'industry',
  pending: 'hourglass-half',
  reassign: 'rotate',
  assigned: 'user-check',
  active: 'circle-check',
  target: 'bullseye',
  scheduled: 'calendar-check',
  star: 'star',
  export: 'file-export',
  progress: 'chart-line',
  brain: 'brain',
  warning: 'triangle-exclamation',
  admin: 'user-shield',
  coordinator: 'user-tie',
  slots: 'location-dot',
  compass: 'compass',
  published: 'circle-check',
  login: 'right-to-bracket',
  'people-outline': 'users',
  'checkmark-circle-outline': 'circle-check',
  'document-text-outline': 'file-lines',
  'clipboard-outline': 'clipboard-list',
  'stats-chart-outline': 'chart-column',
  'school-outline': 'school',
  'calendar-outline': 'calendar-days',
  'document-outline': 'file',
  'alert-circle-outline': 'circle-exclamation',
  internship: 'laptop-code',
  'dtr-check': 'clipboard-check',
  journal: 'book-open',
  appraisal: 'clipboard-user',
  dossier: 'folder-open',
  filter: 'filter',
  search: 'magnifying-glass',
  approve: 'circle-check',
  flag: 'flag',
  geofence: 'map-location-dot',
  endorse: 'handshake',
  seal: 'stamp',
  hours: 'hourglass-end',
  cohorts: 'people-group',
  ontime: 'user-clock',
  whole: '100',
  fleur: 'spa',
};

const NAV_ICON_MAP = {
  Dashboard: 'gauge-high',
  Profile: 'user',
  'Requirements & Documents': 'folder-open',
  Requirements: 'list-check',
  Documents: 'folder-open',
  Attendance: 'clock',
  Reports: 'file-lines',
  Progress: 'chart-line',
  Evaluations: 'star',
  Announcements: 'bullhorn',
  Settings: 'gear',
  'Help / Guidelines': 'circle-question',
  'Help': 'circle-question',
  'Guidelines': 'circle-question',
  'User Management': 'users-gear',
  'User Accounts': 'users-gear',
  'Supervisor ID Verification': 'id-card',
  'Academic Setup': 'school',
  'Host Company Change Requests': 'arrows-rotate',
  'Partner Industry Management': 'building',
  'Partner Industries & MOA': 'building',
  'DTR & Accomplishment Reports': 'clipboard-check',
  'Performance Evaluation': 'star',
  'Reports & Analytics': 'chart-pie',
  'System Announcements': 'bullhorn',
  'Audit Logs & Maintenance': 'clipboard-list',
  'Student Assignment': 'user-check',
  'Announcement Management': 'bullhorn',
  'System Monitoring': 'chart-line',
  'Audit Logs': 'clipboard-list',
  'Student Management': 'users',
  'Document Management': 'folder-open',
  'Attendance Monitoring': 'clock',
  'Daily Accomplishment Reports': 'book',
  'Student Evaluation': 'star',
  'Document Compliance & Review': 'file-circle-check',
  'DTR & Attendance Monitoring': 'clipboard-check',
  'Daily Learning Journals': 'book-open',
  'Daily Learning Journal': 'book-open',
  'Accomplishment Reports': 'file-invoice',
  'Submitted Accomplishment report': 'file-invoice',
  'Submitted Accomplishment Reports': 'file-invoice',
  'Activity Bank': 'layer-group',
  'Immersion Evaluation & Grading': 'award',
  'Evaluation and Feedback': 'award',
  'Evaluation & Feedback': 'award',
  MOA: 'file-contract',
  'Class Record': 'table-list',
  'Digital Portfolio Progress & Clearance': 'id-card',
  'Digital Portfolio': 'id-card',
  Monitoring: 'chart-line',
  'Assigned Students': 'users-viewfinder',
  'Assigned Student': 'users-viewfinder',
  'Assigned Student Interns': 'users-viewfinder',
  Notifications: 'bell',
  Trainees: 'users',
  Validation: 'clipboard-check',
  Rating: 'star-half-stroke',
  Feedback: 'comment-dots',
  'Dashboard Overview': 'gauge-high',
  'Attendance DTR Verification': 'clipboard-check',
  'Accomplishment Report': 'book-open',
  'Journals & Accomplishments': 'book-open',
  'Supervisor Appraisals': 'star',
  'Supervisor Evaluations': 'star',
};

const NOTIFICATION_ICON_MAP = {
  success: 'circle-check',
  warning: 'clock',
  info: 'bullhorn',
  error: 'circle-xmark',
  approved: 'circle-check',
  reminder: 'clock',
  announcement: 'bullhorn',
};

export function faIcon(name, style = 'solid', className = '') {
  const iconName = FA_ICON_MAP[name] || name;
  const classes = [`fa-${style}`, `fa-${iconName}`, className].filter(Boolean).join(' ');
  return `<i class="${classes}" aria-hidden="true"></i>`;
}

export function resolveIconKey(key) {
  if (!key) return 'gauge-high';
  if (FA_ICON_MAP[key]) return FA_ICON_MAP[key];
  if (/^fa-/.test(key)) return key.replace(/^fa-/, '');
  return key;
}

export function adminIcon(key, className = '') {
  return faIcon(resolveIconKey(key), 'solid', className);
}

export function navIcon(section, className = 'nav-fa-icon') {
  const icon = NAV_ICON_MAP[section] || 'circle';
  return faIcon(icon, 'solid', className);
}

export function notificationIcon(toneOrKey, className = '') {
  const icon = NOTIFICATION_ICON_MAP[toneOrKey] || FA_ICON_MAP[toneOrKey] || 'bell';
  return faIcon(icon, 'solid', className);
}

export function fileTypeIcon(fileType, className = 'file-type-icon') {
  if (fileType && fileType.startsWith('image/')) return faIcon('image', 'solid', className);
  if (fileType === 'application/pdf') return faIcon('file-pdf', 'solid', className);
  if (fileType && fileType.includes('word')) return faIcon('file-word', 'solid', className);
  if (fileType && (fileType.includes('excel') || fileType.includes('spreadsheet'))) {
    return faIcon('file-excel', 'solid', className);
  }
  return faIcon('paperclip', 'solid', className);
}

export function statusIcon(type = 'success', className = '') {
  if (type === 'success' || type === 'done') return faIcon('circle-check', 'solid', className);
  if (type === 'error') return faIcon('circle-xmark', 'solid', className);
  if (type === 'warning') return faIcon('triangle-exclamation', 'solid', className);
  return faIcon('circle-info', 'solid', className);
}

export function avatarDataUri(name, size = 160) {
  const initials = String(name || '?')
    .trim()
    .split(/\s+/)
    .map((word) => word[0] || '')
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" fill="#e3ebf4"/>` +
    `<circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.42}" fill="#1e3a5f"/>` +
    `<text x="50%" y="55%" font-family="Arial, Helvetica, sans-serif" font-size="${size * 0.34}" font-weight="600" fill="#ffffff" text-anchor="middle" dominant-baseline="middle">${initials}</text>` +
    `</svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}
