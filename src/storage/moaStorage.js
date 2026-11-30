import { apiRequest } from './apiClient.js';

function getActorParams(currentUser = null) {
  let actor = currentUser;
  if (!actor && typeof window !== 'undefined') {
    actor = window.__teacherActiveUser || window.__supervisorCtx || window.__capstoneCurrentUser || window.currentUser || null;
  }
  if (!actor && typeof sessionStorage !== 'undefined') {
    try {
      actor = JSON.parse(sessionStorage.getItem('user') || 'null');
    } catch (e) {}
  }
  return {
    actorUsername: actor?.username || '',
    actorRole: actor?.role || '',
    actorId: actor?.id || ''
  };
}

export async function getMoaSubmissions(currentUser = null) {
  const { actorUsername, actorRole, actorId } = getActorParams(currentUser);
  const qs = new URLSearchParams({ action: 'submissions', _t: String(Date.now()) });
  if (actorUsername) qs.set('actorUsername', actorUsername);
  if (actorRole) qs.set('actorRole', actorRole);
  if (actorId) qs.set('actorId', String(actorId));

  try {
    const json = await apiRequest(`api/moa.php?${qs.toString()}`);
    if (json && json.success && json.data) {
      return json.data;
    }
    if (json && json.error) {
      throw new Error(json.error);
    }
  } catch (e) {
    console.warn('[moaStorage] getMoaSubmissions error:', e);
    throw e;
  }
  return {
    submissions: [],
    availableCompanies: [],
    assignedCompanies: [],
    monitorMeta: { isMonitor: false, canSend: false, sentCount: 0 }
  };
}

export async function sendMoaSubmission(formDataOrObject, currentUser = null) {
  const { actorUsername, actorRole, actorId } = getActorParams(currentUser);
  const qs = new URLSearchParams({ action: 'send_moa' });
  if (actorUsername) qs.set('actorUsername', actorUsername);
  if (actorRole) qs.set('actorRole', actorRole);
  if (actorId) qs.set('actorId', String(actorId));

  const isFormData = typeof FormData !== 'undefined' && formDataOrObject instanceof FormData;
  let body;
  const headers = {};
  if (isFormData) {
    if (actorUsername && !formDataOrObject.has('actorUsername')) formDataOrObject.append('actorUsername', actorUsername);
    if (actorRole && !formDataOrObject.has('actorRole')) formDataOrObject.append('actorRole', actorRole);
    if (actorId && !formDataOrObject.has('actorId')) formDataOrObject.append('actorId', String(actorId));
    body = formDataOrObject;
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({
      ...(formDataOrObject || {}),
      actorUsername,
      actorRole,
      actorId
    });
  }

  const json = await apiRequest(`api/moa.php?${qs.toString()}`, {
    method: 'POST',
    headers,
    body
  });
  if (json && json.success && json.data) {
    return json.data;
  }
  throw new Error(json?.error || 'Failed to send MOA.');
}

export async function receiveMoaSubmission(submissionId, remarks = '', currentUser = null) {
  const { actorUsername, actorRole, actorId } = getActorParams(currentUser);
  const qs = new URLSearchParams({ action: 'receive_moa' });
  if (actorUsername) qs.set('actorUsername', actorUsername);
  if (actorRole) qs.set('actorRole', actorRole);
  if (actorId) qs.set('actorId', String(actorId));

  const json = await apiRequest(`api/moa.php?${qs.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      submissionId,
      submission_id: submissionId,
      remarks,
      actorUsername,
      actorRole,
      actorId
    })
  });
  if (json && json.success && json.data) {
    return json.data;
  }
  throw new Error(json?.error || 'Failed to receive MOA.');
}

export async function getMoaSignatories(partnerId) {
  try {
    const json = await apiRequest(`api/moa.php?partner_id=${encodeURIComponent(partnerId)}`);
    if (json && json.success && Array.isArray(json.data)) {
      return json.data;
    }
  } catch (e) {
    console.warn('[moaStorage] getMoaSignatories error:', e);
  }
  return [];
}

export async function getMoaSignatoryById(id) {
  try {
    const json = await apiRequest(`api/moa.php?id=${encodeURIComponent(id)}`);
    if (json && json.success) return json.data;
  } catch (e) {
    console.warn('[moaStorage] getMoaSignatoryById error:', e);
  }
  return null;
}

export async function saveMoaSignatory(formDataOrObject) {
  try {
    const isFormData = formDataOrObject instanceof FormData;
    const options = {
      method: 'POST',
      body: isFormData ? formDataOrObject : JSON.stringify(formDataOrObject)
    };
    if (!isFormData) {
      options.headers = { 'Content-Type': 'application/json' };
    }
    const json = await apiRequest('api/moa.php', options);
    if (json && json.success) return json.data;
    throw new Error(json?.error || 'Failed to save MOA signatory');
  } catch (e) {
    console.warn('[moaStorage] saveMoaSignatory error:', e);
    throw e;
  }
}

export async function deleteMoaSignatory(id) {
  try {
    const json = await apiRequest(`api/moa.php?id=${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    return json?.success === true;
  } catch (e) {
    console.warn('[moaStorage] deleteMoaSignatory error:', e);
    return false;
  }
}
