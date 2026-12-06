export const supervisorState = {
  students: [],
  dtrRecords: [],
  journals: [],
  appraisals: [],
  moaSubmissions: [],
  activity: [],
  studentSearch: '',
  studentPlacementFilter: 'all',
  dtrSearch: '',
  selectedDtrStudent: '',
  dtrStatusFilter: 'all',
  appraisalStudentId: null
};

export function resetSupervisorState() {
  supervisorState.students = [];
  supervisorState.dtrRecords = [];
  supervisorState.journals = [];
  supervisorState.appraisals = [];
  supervisorState.moaSubmissions = [];
  supervisorState.activity = [];
  supervisorState.studentSearch = '';
  supervisorState.studentPlacementFilter = 'all';
  supervisorState.dtrSearch = '';
  supervisorState.selectedDtrStudent = '';
  supervisorState.dtrStatusFilter = 'all';
  supervisorState.appraisalStudentId = null;
}
