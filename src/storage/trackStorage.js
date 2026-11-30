import { apiRequest } from './apiClient.js';
import { load, save, seedIfEmpty, nextId, findById } from './localStore.js';

const SEED_TRACKS = [];

function getTracks() {
  return load('tracks') || [];
}

function persistTracks(tracks) {
  save('tracks', tracks);
}

export async function getAllTracks() {
  try {
    const json = await apiRequest('api/tracks.php');
    if (json.success && Array.isArray(json.data)) {
      persistTracks(json.data);
      return json.data;
    }
  } catch (e) {}
  return getTracks();
}

export async function getTrackById(id, currentUser) {
  try {
    const json = await apiRequest(`api/tracks.php?id=${encodeURIComponent(id)}`);
    if (json.success && json.data) return json.data;
  } catch (e) {}
  return findById(getTracks(), id);
}

export async function createTrack(data = {}, currentUser) {
  const payload = {
    name: data.name || 'New Track',
    description: data.description || '',
    trackHead: data.trackHead || '',
    availableSlots: Number(data.availableSlots) || 0,
    status: (data.status || 'active').toLowerCase(),
  };

  try {
    const json = await apiRequest('api/tracks.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (json.success && json.data) {
      const tracks = getTracks();
      tracks.push(json.data);
      persistTracks(tracks);
      return json.data;
    }
  } catch (e) {}

  const tracks = getTracks();
  const record = {
    id: nextId(tracks),
    ...payload,
    studentCount: 0,
    avgGrade: 0,
    completionRate: 0,
    atRiskCount: 0,
    createdAt: new Date().toISOString(),
  };
  tracks.push(record);
  persistTracks(tracks);
  return record;
}
