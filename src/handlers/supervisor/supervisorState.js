export const supervisorState = {
  students: [],
  dtrRecords: [],
  journals: [],
  milestones: [],
  appraisals: [],
  moaSubmissions: [],
  activity: [],
  studentSearch: '',
  studentPlacementFilter: 'all',
  studentYearFilter: 'all',
  dtrSearch: '',
  selectedDtrStudent: '',
  dtrStatusFilter: 'all',
  dtrYearFilter: 'all',
  journalYearFilter: 'all',
  appraisalYearFilter: 'all',
  moaYearFilter: 'all',
  journalTab: 'daily',
  appraisalStudentId: null
};

export function resetSupervisorState() {
  supervisorState.students = [];
  supervisorState.dtrRecords = [];
  supervisorState.journals = [];
  supervisorState.milestones = [];
  supervisorState.appraisals = [];
  supervisorState.moaSubmissions = [];
  supervisorState.activity = [];
  supervisorState.studentSearch = '';
  supervisorState.studentPlacementFilter = 'all';
  supervisorState.studentYearFilter = 'all';
  supervisorState.dtrSearch = '';
  supervisorState.selectedDtrStudent = '';
  supervisorState.dtrStatusFilter = 'all';
  supervisorState.dtrYearFilter = 'all';
  supervisorState.journalYearFilter = 'all';
  supervisorState.appraisalYearFilter = 'all';
  supervisorState.moaYearFilter = 'all';
  supervisorState.journalTab = 'daily';
  supervisorState.appraisalStudentId = null;
}
