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
  getTeacherAdvisoryStudentNames
} from './teacher/teacherPortfolio.js?v=20261208_v3';

export {
  renderTeacherWorkspace,
  calcStudentDocsCompliance
} from './teacher/teacherPortfolio.js?v=20261208_v3';

export {
  renderTeacherPortfolioSection,
  renderTeacherActivityBankSection
} from './teacher/teacherPortfolio.js?v=20261208_v3';

export {
  handleTeacherAction,
  handleTeacherTableClick
} from './teacher/teacherActions.js?v=20261207_v25';
