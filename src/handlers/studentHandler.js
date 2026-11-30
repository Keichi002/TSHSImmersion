import { openModal } from '../utils/security.js?v=20260921_v2';
import {
  checkStudentInfoSheetStatus,
  openStudentInfoSheetModal,
  viewStudentInfoSheet,
  showNeedHelpModal
} from './student/studentInfoSheet.js?v=20261128_v4';
import { renderStudentWorkspace } from './student/studentWorkspace.js?v=20261129_v6';
import {
  studentState,
  resetStudentState,
  loadStudentState,
  saveStudentState,
  syncStudentDataFromDatabase,
  getStudentStorageKey
} from './student/studentState.js?v=20261123_v6';
import {
  checkStudentCompliance
} from './student/studentHelpers.js?v=20261128_v11';
import { checkStudentLateStatus } from './student/studentActions.js?v=20261128_v11';


const STUDENT_ACTION_MAP = {
  'Manage Documents': 'Requirements & Documents',
  'Log Attendance': 'Attendance',
  'Submit Report': 'Reports',
  'View Progress': 'Progress',
  'Announcements': 'Announcements',
  'Notifications': 'Notifications',
  'Certificate': 'Certificate',
  'Settings': 'Settings',
  'Evaluation': 'Evaluations',
  'Evaluations': 'Evaluations'
};

export function handleStudentAction(action, currentUser) {
  const section = STUDENT_ACTION_MAP[action];
  if (section && window.navigateStudentSection) {
    window.navigateStudentSection(section);
    return;
  }

  if (action === 'Need Help') {
    showNeedHelpModal(currentUser);
    return;
  }

  openModal(action, '<p class="p-4 text-slate-500">Coming soon.</p>');
}

export {
  renderStudentWorkspace,
  checkStudentInfoSheetStatus,
  openStudentInfoSheetModal,
  viewStudentInfoSheet,
  showNeedHelpModal,
  studentState,
  resetStudentState,
  loadStudentState,
  saveStudentState,
  syncStudentDataFromDatabase,
  getStudentStorageKey,
  checkStudentCompliance,
  checkStudentLateStatus
};
