export {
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
  getTeacherAdvisoryStudentNames,
  clearTeacherInMemoryCache
} from './teacher/teacherData.js?v=20261208_v16';

export {
  renderTeacherWorkspace,
  calcStudentDocsCompliance
} from './teacher/teacherWorkspace.js?v=20261208_v16';

export {
  renderTeacherPortfolioSection,
  renderTeacherActivityBankSection
} from './teacher/teacherPortfolio.js?v=20261208_v16';

export {
  handleTeacherAction,
  handleTeacherTableClick
} from './teacher/teacherActions.js?v=20261208_v16';
