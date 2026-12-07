import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

export const SUPERVISOR_COMPETENCIES = [
  'Punctuality and Attendance',
  'Quality of Work Output',
  'Efficiency and Productivity',
  'Initiative and Resourcefulness',
  'Ability to Follow Instructions',
  'Technical Skills and Competence',
  'Interpersonal Relations',
  'Professionalism and Work Ethics',
  'Communication Skills',
  'Adaptability and Problem Solving',
  'Teamwork and Collaboration',
  'Overall Performance and Attitude'
];

export const TEACHER_DOMAINS = [
  'Curriculum Alignment & Pre-Immersion Tasks',
  'Daily Learning Journal Completeness & Reflections',
  'DepEd 9 Mandatory Requirements Compliance',
  'Final Portfolio Presentation & Defense'
];

const SEED_EVALUATIONS = [];

function getEvaluationsFallback() {
  return seedIfEmpty('evaluations', SEED_EVALUATIONS);
}

function persistEvaluationsFallback(records) {
  save('evaluations', records);
}

export async function getAllEvaluations() {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/evaluations.php');
      if (json && json.success && Array.isArray(json.data)) {
        const evals = json.data.map((r) => ({
          id: r.id,
          studentName: r.studentName || r.student_name,
          studentId: r.username || '',
          strand: r.strand || r.track || '',
          section: r.section || '',
          hostCompany: r.companyName || r.company_name || '',
          hoursRendered: Number(r.hoursRendered || 0),
          supervisor: { scores: [9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9], comments: r.remarks || 'Outstanding workplace performance.' },
          teacher: { scores: [9, 9, 9, 9], comments: 'Complete requirements.' },
          supervisorRating: Number(r.supervisorScore) || 0,
          teacherRating: Number(r.teacherScore) || 0,
          finalGrade: Number(r.finalGrade) || 0,
          status: r.status === 'completed' ? 'evaluated-sealed' : 'pending-supervisor',
          schoolYear: r.schoolYear || r.school_year || '',
          sealedAt: r.updatedAt ? r.updatedAt.split(' ')[0] : null,
          documentsComplete: true,
          clearedForGraduation: true
        }));
        persistEvaluationsFallback(evals);
        return evals;
      }
    }
  } catch (e) {}
  return getEvaluationsFallback();
}

export async function getEvaluationById(id, currentUser) {
  const all = await getAllEvaluations();
  return all.find((e) => String(e.id) === String(id)) || null;
}

export async function createEvaluation(data = {}, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/evaluations.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: data.studentName,
          username: data.studentId || '',
          companyName: data.hostCompany || '',
          supervisorScore: data.supervisorRating || 9.0,
          teacherScore: data.teacherRating || 9.0,
          remarks: data.supervisor?.comments || data.teacher?.comments || 'Evaluation submitted.',
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        const all = getEvaluationsFallback();
        all.push(json.data);
        persistEvaluationsFallback(all);
        return json.data;
      }
    }
  } catch (e) {}

  const records = getEvaluationsFallback();
  const record = {
    id: nextId(records),
    studentName: data.studentName || '',
    studentId: data.studentId || '',
    strand: data.strand || '',
    section: data.section || '',
    hostCompany: data.hostCompany || '',
    hoursRendered: Number(data.hoursRendered) || 0,
    supervisor: data.supervisor || { scores: [], comments: '' },
    teacher: data.teacher || { scores: [], comments: '' },
    supervisorRating: Number(data.supervisorRating) || 0,
    teacherRating: Number(data.teacherRating) || 0,
    finalGrade: Number(data.finalGrade) || 0,
    status: data.status || 'pending-supervisor',
    sealedAt: data.sealedAt || null,
    documentsComplete: Boolean(data.documentsComplete),
    clearedForGraduation: Boolean(data.clearedForGraduation),
    createdAt: new Date().toISOString(),
  };
  records.push(record);
  persistEvaluationsFallback(records);
  return record;
}

export async function updateEvaluation(id, data = {}, currentUser) {
  try {
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      const json = await apiRequest('api/evaluations.php', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          studentName: data.studentName,
          supervisorScore: data.supervisorRating,
          teacherScore: data.teacherRating,
          remarks: data.supervisor?.comments || data.teacher?.comments || 'Updated evaluation',
          actorUsername: currentUser?.username || 'admin',
          actorId: currentUser?.id || null
        })
      });
      if (json && json.success && json.data) {
        const all = getEvaluationsFallback();
        const target = all.find((e) => String(e.id) === String(id));
        if (target) Object.assign(target, data);
        persistEvaluationsFallback(all);
        return json.data;
      }
    }
  } catch (e) {}

  const records = getEvaluationsFallback();
  const target = findById(records, id);
  if (!target) throw new Error('Evaluation record not found.');
  Object.assign(target, data);
  persistEvaluationsFallback(records);
  return target;
}

export function computeSupervisorRating(scores) {
  if (!Array.isArray(scores) || !scores.length) return 0;
  const valid = scores.filter((s) => Number(s) > 0);
  if (!valid.length) return 0;
  const sum = valid.reduce((acc, s) => acc + Number(s), 0);
  return Math.round((sum / valid.length) * 100) / 100;
}

export function computeTeacherRating(scores) {
  if (!Array.isArray(scores) || !scores.length) return 0;
  const valid = scores.filter((s) => Number(s) > 0);
  if (!valid.length) return 0;
  const sum = valid.reduce((acc, s) => acc + Number(s), 0);
  return Math.round((sum / valid.length) * 100) / 100;
}

export function computeFinalGrade(supervisorRating, teacherRating) {
  const s = Number(supervisorRating) || 0;
  const t = Number(teacherRating) || 0;
  // DepEd requirement: Final Grade ONLY becomes official when BOTH scores exist
  if (!s || !t || s <= 0 || t <= 0) return null;
  return Math.round((s * 0.6 + t * 0.4) * 100) / 100;
}


export function formatEvaluationStatus(status) {
  const map = {
    'pending-supervisor': 'Pending Supervisor',
    'pending-teacher': 'Pending Teacher',
    'evaluated-sealed': 'Evaluated & Sealed'
  };
  return map[status] || status;
}

export async function getSupervisorEvaluation(studentId) {
  try {
    const json = await apiRequest(`api/supervisor-eval.php?student_id=${encodeURIComponent(studentId)}`);
    if (json && json.success) return json.data || null;
  } catch (e) {
    console.warn('[evaluationStorage] getSupervisorEvaluation error:', e);
  }
  return null;
}

export async function submitSupervisorEvaluation(payload = {}) {
  try {
    const json = await apiRequest('api/supervisor-eval.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (json && json.success) return json.data;
    throw new Error(json?.error || 'Failed to submit supervisor evaluation');
  } catch (e) {
    console.warn('[evaluationStorage] submitSupervisorEvaluation error:', e);
    throw e;
  }
}

export async function getTeacherEvaluation(studentId) {
  try {
    const json = await apiRequest(`api/teacher-eval.php?student_id=${encodeURIComponent(studentId)}`);
    if (json && json.success) return json.data || null;
  } catch (e) {
    console.warn('[evaluationStorage] getTeacherEvaluation error:', e);
  }
  return null;
}

export async function submitTeacherEvaluation(payload = {}) {
  try {
    const json = await apiRequest('api/teacher-eval.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (json && json.success) return json.data;
    throw new Error(json?.error || 'Failed to submit teacher evaluation');
  } catch (e) {
    console.warn('[evaluationStorage] submitTeacherEvaluation error:', e);
    throw e;
  }
}

export async function getFinalGrades(filters = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.schoolYear || filters.school_year) params.append('school_year', filters.schoolYear || filters.school_year);
    if (filters.semester) params.append('semester', filters.semester);
    if (filters.section) params.append('section', filters.section);
    if (filters.strand) params.append('strand', filters.strand);
    if (filters.adviserUsername || filters.adviser_username) params.append('adviser_username', filters.adviserUsername || filters.adviser_username);
    if (filters.studentId || filters.student_id) params.append('student_id', filters.studentId || filters.student_id);

    const json = await apiRequest(`api/final-grades.php?${params.toString()}`);
    if (json && json.success && Array.isArray(json.data)) {
      return json.data;
    }
  } catch (e) {
    console.warn('[evaluationStorage] getFinalGrades error:', e);
  }
  return [];
}
