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
  dtrSearch: '',
  selectedDtrStudent: '',
  dtrStatusFilter: 'all',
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
  supervisorState.dtrSearch = '';
  supervisorState.selectedDtrStudent = '';
  supervisorState.dtrStatusFilter = 'all';
  supervisorState.journalTab = 'daily';
  supervisorState.appraisalStudentId = null;
}
