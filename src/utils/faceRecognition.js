

import { getApiEndpoint } from '../storage/apiClient.js?v=20260921_v2';

let modelsLoadingPromise = null;
let modelsLoaded = false;
let modelLoadError = null;

const MODEL_PATH = 'models';

export async function loadFaceApiModels() {
  if (modelsLoaded) return true;
  if (modelsLoadingPromise) return modelsLoadingPromise;

  modelsLoadingPromise = (async () => {
    if (typeof window === 'undefined' || !window.faceapi) {
      console.error('[FaceRecognition] face-api.js library not loaded on this page.');
      modelLoadError = 'LIBRARY_MISSING';
      return false;
    }

    try {
      await Promise.all([
        window.faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_PATH),
        window.faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_PATH),
        window.faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_PATH)
      ]);
      modelsLoaded = true;
      modelLoadError = null;
      console.log('[FaceRecognition] Models loaded successfully.');
      return true;
    } catch (e) {
      console.error('[FaceRecognition] Failed to load models from', MODEL_PATH, e);
      modelLoadError = 'MODEL_LOAD_FAILED';
      return false;
    }
  })();

  return modelsLoadingPromise;
}

if (typeof window !== 'undefined') {
  setTimeout(() => { loadFaceApiModels().catch(() => {}); }, 500);
}

export function computeDescriptorDistance(d1, d2) {
  if (!Array.isArray(d1) || !Array.isArray(d2)) return 1.0;
  const len = Math.min(d1.length, d2.length);
  if (len === 0) return 1.0;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const diff = Number(d1[i]) - Number(d2[i]);
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Maps Euclidean distance between face descriptors into a 0% - 100% confidence scale,
 * where matching faces (distance <= threshold, default 0.50) scale from 80.0% to 100.0%.
 * Any face with distance > threshold evaluates to < 80.0% (mismatch).
 */
export function computeMatchPercentage(distance, threshold = 0.50) {
  const d = Number(distance);
  let val = 0;
  if (!isNaN(d) && d >= 0) {
    if (d <= threshold) {
      const score = 80.0 + ((threshold - d) / threshold) * 20.0;
      val = Math.min(100.0, Math.max(80.0, Math.round(score * 10) / 10));
    } else {
      const score = 80.0 - ((d - threshold) / threshold) * 80.0;
      val = Math.max(0.0, Math.round(score * 10) / 10);
    }
  }
  const num = new Number(val);
  num.percentage = val;
  num.isMatch = val >= 80.0;
  return num;
}

export { getApiEndpoint };

async function safeJsonFetch(url, options = {}) {
  const finalUrl = getApiEndpoint(url);
  const attempts = [
    options,
    { ...options, credentials: 'omit' }
  ];

  let lastErr = null;
  for (let i = 0; i < attempts.length; i++) {
    try {
      const res = await fetch(finalUrl, attempts[i]);
      const rawText = await res.text();

      try {
        const parsed = JSON.parse(rawText);
        if (!res.ok && parsed && parsed.error) {
          return { success: false, error: parsed.error, ...parsed };
        }
        return parsed;
      } catch (parseError) {
        if (rawText.trim().startsWith('<')) {
          return {
            success: false,
            error: `Server returned an unexpected response (HTTP ${res.status}). Please try again.`
          };
        }
        return { success: false, error: rawText || 'Invalid JSON response from server.' };
      }
    } catch (netErr) {
      lastErr = netErr;
      if (i < attempts.length - 1) {
        await new Promise((r) => setTimeout(r, 450));
      }
    }
  }

  return {
    success: false,
    error: (lastErr && lastErr.message && lastErr.message !== 'Failed to fetch')
      ? lastErr.message
      : 'Network error while connecting to face recognition server. Please check your connection and try again.'
  };
}

export function waitForVideoReady(videoEl) {
  return new Promise((resolve) => {
    if (!videoEl) return resolve(false);
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      return resolve(true);
    }
    const onReady = () => {
      videoEl.removeEventListener('loadeddata', onReady);
      videoEl.removeEventListener('playing', onReady);
      resolve(videoEl.videoWidth > 0);
    };
    videoEl.addEventListener('loadeddata', onReady);
    videoEl.addEventListener('playing', onReady);
    setTimeout(() => resolve(videoEl.videoWidth > 0), 2500);
  });
}

export async function extractFaceDescriptorFromCanvas(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return null;

  if (typeof window === 'undefined' || !window.faceapi || !(modelsLoaded || await loadFaceApiModels())) {
    return {
      error: true,
      reason: 'MODELS_UNAVAILABLE',
      message: 'Face recognition could not start. Please reload the page or contact your coordinator — do not proceed with an unverified registration.'
    };
  }

  try {
    const options = new window.faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 });

    const allDetections = await window.faceapi.detectAllFaces(canvas, options);
    if (Array.isArray(allDetections) && allDetections.length > 1) {
      return {
        error: true,
        reason: 'MULTIPLE_FACES',
        message: 'Multiple faces detected. Please ensure only one person is in the camera frame.'
      };
    }

    const detection = await window.faceapi
      .detectSingleFace(canvas, options)
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!detection) {
      return {
        error: true,
        reason: 'NO_FACE',
        message: 'No face detected in frame. Please align your face inside the oval.'
      };
    }

    const box = detection.detection.box;
    const faceCenterX = box.x + box.width / 2;
    const faceCenterY = box.y + box.height / 2;
    const frameCenterX = canvas.width / 2;
    const frameCenterY = canvas.height / 2;

    const xOffset = Math.abs(faceCenterX - frameCenterX) / canvas.width;
    const yOffset = Math.abs(faceCenterY - frameCenterY) / canvas.height;

    if (xOffset > 0.30 || yOffset > 0.34) {
      return {
        error: true,
        reason: 'NOT_CENTERED',
        message: 'Please center your face inside the oval guide.'
      };
    }

    if (box.width < canvas.width * 0.14 || box.height < canvas.height * 0.14) {
      return {
        error: true,
        reason: 'TOO_FAR',
        message: 'Please move slightly closer to the camera.'
      };
    }

    if (detection.detection.score < 0.45) {
      return {
        error: true,
        reason: 'LOW_CONFIDENCE',
        message: 'Face detection quality is low. Please improve lighting and look directly at camera.'
      };
    }

    const descriptorArray = Array.from(detection.descriptor);
    return {
      descriptor: descriptorArray,
      box: box,
      confidence: detection.detection.score
    };
  } catch (apiErr) {
    console.error('[FaceRecognition] face-api detection error:', apiErr);
    return {
      error: true,
      reason: 'DETECTION_FAILED',
      message: 'Face detection failed: ' + (apiErr.message || 'Unknown neural error')
    };
  }
}

export async function captureFrameData(videoEl) {
  if (!videoEl) {
    return { error: true, reason: 'NO_VIDEO', message: 'Camera feed element not found.' };
  }

  const isReady = await waitForVideoReady(videoEl);
  if (!isReady || !videoEl.videoWidth || !videoEl.videoHeight) {
    return { error: true, reason: 'CAMERA_NOT_READY', message: 'Camera feed initializing. Please wait a moment.' };
  }

  const srcW = videoEl.videoWidth;
  const srcH = videoEl.videoHeight;
  const detectMax = 640;
  const detectScale = Math.min(1, detectMax / Math.max(srcW, srcH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(srcW * detectScale));
  canvas.height = Math.max(1, Math.round(srcH * detectScale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

  const result = await extractFaceDescriptorFromCanvas(canvas);

  if (!result || result.error) {
    return {
      error: true,
      reason: result?.reason || 'NO_FACE',
      message: result?.message || 'No face detected in frame. Please face the camera.',
      width: canvas.width,
      height: canvas.height
    };
  }

  const thumbMax = 400;
  const thumbScale = Math.min(1, thumbMax / Math.max(canvas.width, canvas.height));
  let dataUrl = '';
  if (thumbScale < 1) {
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(canvas.width * thumbScale));
    thumbCanvas.height = Math.max(1, Math.round(canvas.height * thumbScale));
    thumbCanvas.getContext('2d').drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
    dataUrl = thumbCanvas.toDataURL('image/jpeg', 0.75);
  } else {
    dataUrl = canvas.toDataURL('image/jpeg', 0.75);
  }

  return {
    descriptor: result.descriptor,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    box: result.box
  };
}

export async function registerStudentFace(username, studentName, descriptor, photoDataUrl, registeredBy = 'student', studentId = 0, lrn = '') {
  return safeJsonFetch('api/face.php?action=register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      studentName,
      faceDescriptor: descriptor,
      facePhoto: photoDataUrl || null,
      registeredBy,
      studentId: studentId || 0,
      student_id: studentId || 0,
      lrn: lrn || ''
    })
  });
}

export async function getStudentFaceInfo(username, studentId = 0, lrn = '') {
  const params = new URLSearchParams();
  if (username) params.set('username', username);
  if (studentId) params.set('student_id', studentId);
  if (lrn) params.set('lrn', lrn);
  return safeJsonFetch(`api/face.php?${params.toString()}`);
}

export async function verifyStudentFace(username, studentName, scannedDescriptor, studentId = 0, lrn = '') {
  return safeJsonFetch('api/face.php?action=verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      studentName,
      faceDescriptor: scannedDescriptor,
      studentId: studentId || 0,
      student_id: studentId || 0,
      lrn: lrn || ''
    })
  });
}

export async function checkFaceUniqueness(descriptor, currentUsername = '', studentId = 0) {
  return safeJsonFetch('api/face.php?action=check_uniqueness', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: currentUsername,
      faceDescriptor: descriptor,
      studentId: studentId || 0,
      student_id: studentId || 0
    })
  });
}

