import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_FILES = [];

function getFiles() {
  return seedIfEmpty('files', SEED_FILES);
}

function persistFiles(files) {
  save('files', files);
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Unable to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function saveFile(file, userId, category, documentName, studentDbId = null) {
  if (!(file instanceof File)) {
    throw new Error('Invalid file selected.');
  }

  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', String(userId));
    if (studentDbId) formData.append('studentDbId', String(studentDbId));
    formData.append('category', category);
    formData.append('documentName', documentName);

    const json = await apiRequest('api/files.php', {
      method: 'POST',
      body: formData
    });
    if (json.success && json.data) {
      const files = getFiles();
      files.unshift(json.data);
      persistFiles(files);
      return json.data.id;
    }
    if (json.error) throw new Error(json.error);
  } catch (e) {
    if (e.message && !e.message.includes('fetch')) throw e;
  }

  const files = getFiles();
  const fileData = await readFileAsDataURL(file);
  const record = {
    id: nextId(files),
    userId: String(userId),
    category,
    documentName,
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type || 'application/octet-stream',
    fileData: fileData.length <= 2000000 ? fileData : null,
    status: 'Pending',
    remarks: 'Saved locally. Will sync when connection returns.',
    created_at: new Date().toISOString(),
    file_path: '',
    syncStatus: 'pending'
  };
  files.unshift(record);
  persistFiles(files);

  try {
    const { saveImage } = await import('./offlineDB.js');
    await saveImage(`doc_${record.id}_${Date.now()}`, fileData, {
      fileName: file.name,
      userId: String(userId),
      documentName,
      category
    });
  } catch (idbErr) {}

  return record.id;
}

export async function getFilesByUser(userId) {
  const id = String(userId || '').toLowerCase();
  try {
    const json = await apiRequest(`api/files.php?userId=${encodeURIComponent(userId)}&_t=${Date.now()}`);
    if (json.success && Array.isArray(json.data)) return json.data;
  } catch (e) {}
  return getFiles().filter((file) => String(file.userId).toLowerCase() === id);
}

export async function getFileById(fileId) {
  try {
    const json = await apiRequest(`api/files.php?id=${encodeURIComponent(fileId)}`);
    if (json.success && json.data) return json.data;
  } catch (e) {}
  return findById(getFiles(), fileId);
}

export async function getAllFiles() {
  try {
    const json = await apiRequest('api/files.php');
    if (json.success && Array.isArray(json.data)) {
      persistFiles(json.data);
      return json.data;
    }
  } catch (e) {}
  return getFiles();
}

export async function getFilesByCategory(category, userId = null) {
  try {
    let url = `api/files.php?category=${encodeURIComponent(category)}`;
    if (userId) url += `&userId=${encodeURIComponent(userId)}`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) return json.data;
  } catch (e) {}
  let results = getFiles().filter((file) => file.category === category);
  if (userId) {
    const id = String(userId).toLowerCase();
    results = results.filter((file) => String(file.userId).toLowerCase() === id);
  }
  return results;
}

export async function getFilesByStatus(status) {
  try {
    const json = await apiRequest(`api/files.php?status=${encodeURIComponent(status.toLowerCase())}`);
    if (json.success && Array.isArray(json.data)) return json.data;
  } catch (e) {}
  return getFiles().filter((file) => String(file.status).toLowerCase() === String(status).toLowerCase());
}

export async function deleteFile(fileId) {
  try {
    const json = await apiRequest(`api/files.php?id=${encodeURIComponent(fileId)}`, {
      method: 'DELETE'
    });
    if (json.success) {
      const files = getFiles().filter((file) => String(file.id) !== String(fileId));
      persistFiles(files);
      return true;
    }
  } catch (e) {}

  const files = getFiles().filter((file) => String(file.id) !== String(fileId));
  persistFiles(files);
  return true;
}

export async function updateFileStatus(fileId, status, remarks = '') {
  try {
    const body = remarks
      ? `status=${encodeURIComponent(status.toLowerCase())}&remarks=${encodeURIComponent(remarks)}`
      : `status=${encodeURIComponent(status.toLowerCase())}`;
    const json = await apiRequest(`api/files.php?id=${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    if (json.success && json.data) {
      const files = getFiles();
      const idx = files.findIndex((f) => String(f.id) === String(fileId));
      if (idx !== -1) files[idx] = json.data;
      persistFiles(files);
      return true;
    }
  } catch (e) {}

  const files = getFiles();
  const target = findById(files, fileId);
  if (!target) throw new Error('File not found.');
  target.status = status;
  if (remarks) target.remarks = remarks;
  persistFiles(files);
  return true;
}

export function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export function getFileIcon(fileType) {
  const fa = (name) => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
  if (!fileType) return fa('paperclip');
  if (fileType.startsWith('image/')) return fa('file-image');
  if (fileType === 'application/pdf') return fa('file-pdf');
  if (fileType.includes('word')) return fa('file-word');
  if (fileType.includes('excel') || fileType.includes('spreadsheet')) return fa('file-excel');
  return fa('paperclip');
}
