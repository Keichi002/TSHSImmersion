import { openFaceRegistrationModal } from '../../components/faceModal.js?v=20261205_v5';
import { showToast } from '../../utils/security.js?v=20261209_v32';
import { syncTeacherDataFromDatabase } from './teacherData.js?v=20261209_v46';

import './actions/teacherAttendanceActions.js?v=20261209_v43';
import './actions/teacherStudentActions.js?v=20261209_v43';
import './actions/teacherDocumentActions.js?v=20261207_v19';
import './actions/teacherJournalActions.js?v=20261209_v43';
import './actions/teacherEvaluationActions.js?v=20261209_v43';
import './actions/teacherTransferReportActions.js?v=20261209_v43';
import './actions/teacherProfileAnnouncementActions.js?v=20261207_v25';

export function handleTeacherAction(action, currentUser, currentSection) {
  const actionMap = {
    'Monitor Students': 'Student Management',
    'Review Documents': 'Document Compliance & Review',
    'Validate DTR': 'DTR & Attendance Monitoring',
    'Grade Assessment': 'DepEd Final Immersion Evaluation & Grading',
    'View Reports': 'Reports',
    'Add Student': 'Student Management',
    'Add Document': 'Document Compliance & Review'
  };
  return actionMap[action] || null;
}

export function handleTeacherTableClick(name, action, currentSection) {
  if (currentSection === 'Student Management' || currentSection === 'Students') {
    if (window.openTeacherStudentDossier) window.openTeacherStudentDossier(name);
  } else if (currentSection === 'Document Compliance & Review' || currentSection === 'Documents') {
    if (window.openTeacherStudentDocs) window.openTeacherStudentDocs(name);
  } else if (currentSection === 'DTR & Attendance Monitoring' || currentSection === 'Monitoring') {
    if (window.navigateToSection) window.navigateToSection('DTR & Attendance Monitoring');
  } else if (currentSection === 'DepEd Final Immersion Evaluation & Grading' || currentSection === 'Assessment') {
    if (window.openTeacherEvaluationModal) window.openTeacherEvaluationModal(name);
  } else if (currentSection === 'Reports') {
    if (window.exportTeacherReport) window.exportTeacherReport();
  }
}

window.openTeacherFaceEnroll = function(studentName, lrn, email, studentId) {
  openFaceRegistrationModal({
    student: {
      id: studentId || 0,
      studentId: studentId || 0,
      fullName: studentName,
      studentName: studentName,
      lrn: lrn,
      email: email,
      username: email || studentName.toLowerCase().replace(/\s+/g, '.')
    },
    currentUser: window.__capstoneCurrentUser || { username: 'teacher1', role: 'teacher' },
    registeredBy: 'teacher',
    onRegistered: () => {
      showToast(`Face registration complete for ${studentName}.`, 'success');
      if (typeof syncTeacherDataFromDatabase === 'function') {
        syncTeacherDataFromDatabase();
      }
      if (window.__capstoneRenderWorkspace) {
        window.__capstoneRenderWorkspace();
      }
    }
  });
};
