import { openModal, closeModal, sanitizeHTML, showToast, confirmAction } from '../../../utils/security.js?v=20261209_v32';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import { createFileUploadHTML } from '../../../components/fileUpload.js?v=20260921_v2';
import { updateFileStatus } from '../../../storage/fileStorage.js?v=20260921_v2';
import { createUser, deleteUser } from '../../../storage/userStorage.js?v=20261209_v33';
import { validateTeacherStudentPayload } from '../../../utils/validation.js?v=20260921_v2';
import { renderThemeSettingsCard } from '../../../utils/theme.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { getAllAnnouncements, createAnnouncement, getAnnouncementsForRole, getAnnouncementNotificationsForRole, getSentAnnouncements, getInboxAnnouncements } from '../../../storage/announcementStorage.js?v=20261210_v56';
import { addFlaggedAttendanceNotification, getFlaggedAttendanceCache } from '../../../storage/flaggedAttendanceStorage.js?v=20260921_v2';
import { getApiEndpoint } from '../../../storage/apiClient.js?v=20260921_v2';
import { isOnline } from '../../../storage/connectivityMonitor.js?v=20260921_v2';
import { saveToQueue, getQueue, STORES } from '../../../storage/offlineDB.js?v=20260921_v2';
import {
  getTeacherFiles,
  isDummyStudent,
  formatCoordinateLocation,
  formatAttendanceDate,
  formatAttendanceTime,
  getDocumentTypes,
  saveDocumentType,
  getStudentEvaluations,
  saveStudentEvaluation,
  getTransferRequests,
  saveTransferRequest,
  getAttendanceRecords,
  saveAttendanceRecord,
  getTeacherJournals,
  saveTeacherJournal,
  getTeacherAccomplishments,
  saveTeacherAccomplishment,
  getTeacherNotificationPreferences,
  getTeacherReadNotificationIds,
  setTeacherNotificationReadState,
  getTeacherLiveNotifications,
  syncTeacherDataFromDatabase,
  getTeacherAdvisoryStudentNames
} from '../teacherData.js?v=20261210_v59';

const TEACHER_EVAL_CRITERIA_A = [
  { key: 'nature_of_business', label: 'Nature of the business', desc: 'Written narrative of industry profile' },
  { key: 'products_services', label: 'Description of the products / services', desc: 'Written narrative on activities and services performed by the industry with corresponding pictures' },
  { key: 'target_clientele', label: 'Target clientele', desc: "Pictures of the industry's clients/customers (please blur sensitive details)" },
  { key: 'organizational_structure', label: 'Organizational structure', desc: 'Industry organizational chart' },
  { key: 'company_rules', label: 'Company rules and regulations', desc: "Company handbook or list of rules and regulations (Do's and Don'ts)" }
];

const TEACHER_EVAL_CRITERIA_B = [
  { key: 'safety_quality', label: 'Safety and industry protocols', desc: 'Observing safety rules and quality standards in the workplace' },
  { key: 'dtr_compliance', label: 'Daily Time Record (DTR) & attendance compliance', desc: 'Punctuality, rendered duty hours and daily log verification' },
  { key: 'daily_journal', label: 'Daily Learning Journal & documentation', desc: 'Reflective learning journals, insights, and milestone accomplishment write-ups' },
  { key: 'hands_on_performance', label: 'Hands-on task performance & productivity', desc: 'Technical execution, problem-solving abilities, speed, and output quality' },
  { key: 'punctuality', label: 'Punctuality & work discipline', desc: 'Timeliness, reliability, and adherence to company shift schedule' },
  { key: 'grooming', label: 'Grooming & personal appearance', desc: 'Adherence to industry dress code, uniform, PPE, and personal hygiene' },
  { key: 'behavior', label: 'Work ethics & interpersonal relations', desc: 'Professional communication, teamwork, respectful attitude, and workplace decorum' }
];

const ALL_TEACHER_CRITERIA = [...TEACHER_EVAL_CRITERIA_A, ...TEACHER_EVAL_CRITERIA_B];

const SCORE_LABELS = {
  10: 'Excellent',
  9: 'Very Good',
  8: 'Good',
  7: 'Fair',
  6: 'Poor'
};

export function initTeacherEvaluationActions() {
  if (typeof window.openTeacherEvaluationModal === 'function') {
    return;
  }
}
initTeacherEvaluationActions();

