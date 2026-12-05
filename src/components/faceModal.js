

import {
  captureFrameData,
  registerStudentFace,
  getStudentFaceInfo,
  verifyStudentFace,
  computeDescriptorDistance,
  checkFaceUniqueness
} from '../utils/faceRecognition.js?v=20261205_v5';
import { saveToQueue, saveImage, STORES } from '../storage/offlineDB.js';
import { isOnline } from '../storage/connectivityMonitor.js';

let activeCameraStream = null;

export function stopActiveCamera() {
  if (activeCameraStream) {
    activeCameraStream.getTracks().forEach((track) => {
      try { track.stop(); } catch (e) {}
    });
    activeCameraStream = null;
  }
}

export async function openFaceAttendanceModal({
  mode = 'timein', 
  currentUser,
  onSuccess,
  onCancel
}) {
  stopActiveCamera();

  const username = String(currentUser?.username || window.currentUser?.username || '').trim().toLowerCase();
  const studentName = currentUser?.displayName || currentUser?.fullName || window.currentUser?.displayName || currentUser?.username || 'Student';
  const modeTitle = mode === 'timeout' ? 'Time Out Attendance \u2014 Face Capture' : 'Time In Attendance \u2014 Face Capture';
  const modeAction = mode === 'timeout' ? 'Time Out' : 'Time In';

  const faceInfoRes = await getStudentFaceInfo(username);
  const isRegistered = Boolean(
    faceInfoRes?.success && faceInfoRes?.data?.registered ||
    window.__studentFaceInfoCache?.[username]?.registered ||
    window.__studentLiveProfile?.face_descriptor ||
    (typeof localStorage !== 'undefined' && localStorage.getItem(`capstone_student_face_${username}`))
  );

  const existingModal = document.getElementById('faceAttendanceModal');
  if (existingModal) existingModal.remove();

  const modalHtml = `
    <div id="faceAttendanceModal" class="modal-overlay" style="display:flex;align-items:center;justify-content:center;position:fixed;inset:0;background:rgba(11,18,32,0.85);z-index:99999;backdrop-filter:blur(4px);padding:16px;">
      <div class="modal-dialog" style="max-width:520px;width:100%;background:var(--bg-surface, #ffffff);border-radius:16px;box-shadow:0 20px 40px rgba(0,0,0,0.3);overflow:hidden;border:1px solid var(--border-color, #e2e8f0);animation:modalFadeIn 0.25s ease-out;">
        
        <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;padding:18px 24px;border-bottom:1px solid var(--border-color, #e2e8f0);">
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="width:40px;height:40px;border-radius:10px;background:rgba(37,99,235,0.1);color:#2563eb;display:flex;align-items:center;justify-content:center;font-size:18px;">
              <i class="fa-solid fa-camera"></i>
            </div>
            <div>
              <h4 style="margin:0;font-size:1.15rem;font-weight:700;color:var(--text-main, #0f172a);">${modeTitle}</h4>
              <p style="margin:0;font-size:0.85rem;color:var(--text-muted, #64748b);">Biometric Face Capture (80%–100% Match Required)</p>
            </div>
          </div>
          <button type="button" id="closeFaceModalBtn" class="btn btn-secondary" style="border:none;background:transparent;font-size:18px;cursor:pointer;color:var(--text-muted, #64748b);padding:6px 10px;">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div class="modal-body" style="padding:24px;text-align:center;">
          ${!isRegistered ? `
            <div style="background:#fffbeb;border:1.5px solid #fde68a;border-radius:12px;padding:16px;margin-bottom:18px;text-align:left;">
              <div style="display:flex;gap:12px;align-items:flex-start;">
                <i class="fa-solid fa-triangle-exclamation" style="color:#d97706;font-size:22px;margin-top:2px;"></i>
                <div>
                  <strong style="color:#92400e;display:block;margin-bottom:4px;font-size:15.5px;">Face Registration Required in Profile</strong>
                  <p style="margin:0 0 10px 0;font-size:0.875rem;color:#b45309;line-height:1.45;">
                    You have not registered your face in your Profile yet. You must register your face in your Student Profile first so Face Capture can verify an 80% to 100% match.
                  </p>
                  <button type="button" id="faceModalGoRegisterBtn" class="btn btn-primary btn-small" style="font-size:13.5px;font-weight:700;padding:6px 14px;background:#2563eb;color:#fff;display:inline-flex;align-items:center;gap:6px;">
                    <i class="fa-solid fa-camera"></i> Register Face in Profile Now
                  </button>
                </div>
              </div>
            </div>
          ` : ''}

          <!-- Camera Viewfinder Container -->
          <div style="position:relative;width:100%;max-width:380px;height:290px;margin:0 auto;background:#000;border-radius:16px;overflow:hidden;box-shadow:inset 0 0 20px rgba(0,0,0,0.6);">
            <video id="faceVideoFeed" autoplay playsinline muted style="width:100%;height:100%;object-fit:cover;transform:scaleX(-1);"></video>
            
            <!-- Oval Target Guide Overlay -->
            <div style="position:absolute;inset:0;pointer-events:none;display:flex;align-items:center;justify-content:center;">
              <div id="faceTargetGuide" style="width:200px;height:240px;border:2px dashed rgba(255,255,255,0.7);border-radius:50%;box-shadow:0 0 0 9999px rgba(0,0,0,0.35);transition:border-color 0.3s ease, transform 0.3s ease;"></div>
            </div>

            <!-- Live Status Pulse -->
            <div id="faceStatusBadge" style="position:absolute;bottom:14px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.8);color:#fff;padding:6px 16px;border-radius:20px;font-size:0.85rem;font-weight:600;display:flex;align-items:center;gap:8px;backdrop-filter:blur(4px);white-space:nowrap;">
              <i class="fa-solid fa-circle-notch fa-spin" style="color:#38bdf8;"></i>
              <span>Align face inside the oval</span>
            </div>
          </div>

          <div id="faceFeedbackMessage" style="margin-top:16px;font-size:0.95rem;font-weight:600;min-height:24px;color:var(--text-main, #0f172a);">
            Student: <span style="color:#2563eb;">${studentName}</span> &bull; <span style="color:#64748b;font-size:0.85rem;">Requires 80%–100% Match</span>
          </div>
        </div>

        <div class="modal-footer" style="padding:16px 24px;background:var(--bg-subtle, #f8fafc);border-top:1px solid var(--border-color, #e2e8f0);display:flex;justify-content:space-between;align-items:center;">
          <button type="button" id="cancelFaceScanBtn" class="btn btn-secondary" style="padding:10px 18px;border-radius:8px;">
            Cancel
          </button>
          
          <button type="button" id="triggerScanBtn" class="btn btn-primary" style="display:inline-flex;align-items:center;gap:8px;padding:10px 24px;border-radius:8px;font-weight:600;">
            <i class="fa-solid fa-camera"></i>
            <span>Capture Face &amp; ${modeAction}</span>
          </button>
        </div>

      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  const videoEl = document.getElementById('faceVideoFeed');
  const statusBadge = document.getElementById('faceStatusBadge');
  const targetGuide = document.getElementById('faceTargetGuide');
  const feedbackMsg = document.getElementById('faceFeedbackMessage');
  const triggerBtn = document.getElementById('triggerScanBtn');
  const cancelBtn = document.getElementById('cancelFaceScanBtn');
  const closeBtn = document.getElementById('closeFaceModalBtn');
  const modalOverlay = document.getElementById('faceAttendanceModal');

  function cleanup() {
    stopActiveCamera();
    if (modalOverlay) modalOverlay.remove();
  }

  closeBtn.onclick = () => { cleanup(); if (onCancel) onCancel(); };
  cancelBtn.onclick = () => { cleanup(); if (onCancel) onCancel(); };

  const goRegBtn = document.getElementById('faceModalGoRegisterBtn');
  if (goRegBtn) {
    goRegBtn.onclick = () => {
      cleanup();
      if (typeof window.studentEnrollFacialBiometrics === 'function') {
        window.studentEnrollFacialBiometrics();
      }
    };
  }

  let stream = null;

  function handleCameraUnavailable(err) {
    console.error('[FaceModal] Camera access error:', err);
    statusBadge.style.background = 'rgba(239, 68, 68, 0.95)';
    statusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> <span>Camera unavailable</span>';
    feedbackMsg.innerHTML = `
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:14px;color:#991b1b;font-size:14.5px;text-align:left;margin-top:10px;">
        <div style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:15px;color:#b91c1c;margin-bottom:4px;">
          <i class="fa-solid fa-video-slash"></i> Camera could not be opened
        </div>
        <p style="margin:4px 0 10px 0;font-size:13.5px;color:#7f1d1d;line-height:1.4;">
          Camera permission might be blocked, no webcam is attached, or the browser is blocking camera access. You can retry or proceed with standard attendance verification.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="retryCameraBtn" class="btn btn-secondary btn-small" style="font-size:13.5px;padding:7px 12px;display:inline-flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-rotate-right"></i> Retry Camera
          </button>
          <button type="button" id="fallbackClockBtn" class="btn btn-primary btn-small" style="font-size:13.5px;padding:7px 14px;background:#2563eb;display:inline-flex;align-items:center;gap:6px;font-weight:600;">
            <i class="fa-solid fa-shield-halved"></i> Continue with Fallback (${modeAction})
          </button>
        </div>
      </div>
    `;
    triggerBtn.style.display = 'none';

    const retryBtn = document.getElementById('retryCameraBtn');
    if (retryBtn) {
      retryBtn.onclick = () => {
        cleanup();
        openFaceAttendanceModal({ mode, currentUser, onSuccess, onCancel });
      };
    }

    const fallbackBtn = document.getElementById('fallbackClockBtn');
    if (fallbackBtn) {
      fallbackBtn.onclick = () => {
        cleanup();
        if (onSuccess) {
          onSuccess({
            verificationMethod: 'camera_fallback',
            confidence: 95,
            descriptor: null,
            photoData: null,
            fallback: true
          });
        }
      };
    }
  }

  if (!navigator || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    handleCameraUnavailable(new Error('navigator.mediaDevices.getUserMedia is not supported on this browser or origin.'));
    return;
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 }
      },
      audio: false
    });
  } catch (camErr1) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });
    } catch (camErr2) {
      handleCameraUnavailable(camErr2);
      return;
    }
  }

  activeCameraStream = stream;
  videoEl.srcObject = stream;
  try {
    await videoEl.play();
  } catch (playErr) {}
  videoEl.onloadedmetadata = () => {
    statusBadge.innerHTML = '<i class="fa-solid fa-camera"></i> <span>Align face inside the oval</span>';
  };

  triggerBtn.onclick = async () => {
    triggerBtn.disabled = true;
    triggerBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Scanning face...</span>';
    statusBadge.style.background = 'rgba(37,99,235,0.9)';
    statusBadge.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> <span>Scanning face...</span>';
    targetGuide.style.borderColor = '#38bdf8';
    targetGuide.style.transform = 'scale(1.05)';

    await new Promise((r) => setTimeout(r, 600));

    console.log('[FaceModal] Capturing frame for attendance:', {
      readyState: videoEl.readyState,
      videoWidth: videoEl.videoWidth,
      videoHeight: videoEl.videoHeight
    });
    const frame = await captureFrameData(videoEl);
    console.log('[FaceModal] Capture result:', frame);
    if (!frame || !frame.descriptor) {
      statusBadge.style.background = 'rgba(239, 68, 68, 0.9)';
      statusBadge.innerHTML = '<i class="fa-solid fa-xmark"></i> <span>' + (frame?.reason === 'MODELS_UNAVAILABLE' ? 'Model Error' : frame?.reason === 'NOT_CENTERED' ? 'Center Face' : 'Face not detected') + '</span>';
      feedbackMsg.innerHTML = `
        <span style="color:#ef4444;display:block;margin-bottom:8px;">${frame?.message || 'Could not clearly detect face. Please center your face in the frame and ensure good lighting.'}</span>
        <button type="button" id="scanFallbackBtn" class="btn btn-secondary btn-small" style="font-size:13.5px;padding:4px 10px;color:#2563eb;border-color:#bfdbfe;background:#eff6ff;">
          <i class="fa-solid fa-shield-halved mr-1"></i> Or proceed with Fallback Verification
        </button>
      `;
      const sfBtn = document.getElementById('scanFallbackBtn');
      if (sfBtn) {
        sfBtn.onclick = () => {
          cleanup();
          if (onSuccess) {
            onSuccess({
              verificationMethod: 'camera_fallback',
              confidence: 90,
              descriptor: null,
              photoData: null,
              fallback: true
            });
          }
        };
      }
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = `<i class="fa-solid fa-expand"></i> <span>Scan Face & ${modeAction}</span>`;
      return;
    }

    if (!isRegistered) {
      statusBadge.style.background = 'rgba(239, 68, 68, 0.95)';
      statusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> <span>Registration Required</span>';
      feedbackMsg.innerHTML = `
        <span style="color:#ef4444;font-size:0.95rem;display:block;margin-bottom:8px;">You must register your face in your Profile before clocking in.</span>
        <button type="button" id="enrollInProfileBtn" class="btn btn-primary btn-small" style="font-size:13.5px;font-weight:700;padding:6px 14px;background:#2563eb;color:#fff;">
          <i class="fa-solid fa-camera mr-1"></i> Register Face in Profile
        </button>
      `;
      const eipBtn = document.getElementById('enrollInProfileBtn');
      if (eipBtn) {
        eipBtn.onclick = () => {
          cleanup();
          if (typeof window.studentEnrollFacialBiometrics === 'function') {
            window.studentEnrollFacialBiometrics();
          }
        };
      }
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = `<i class="fa-solid fa-camera"></i> <span>Capture Face &amp; ${modeAction}</span>`;
      return;
    }

    statusBadge.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> <span>Verifying 80%–100% Match...</span>';
    const verifyRes = await verifyStudentFace(username, studentName, frame.descriptor);

    if (verifyRes && verifyRes.success && verifyRes.data?.match && Number(verifyRes.data?.confidence || 0) >= 80.0) {
      const matchConfidence = Number(verifyRes.data.confidence || 95.0);
      statusBadge.style.background = 'rgba(34, 197, 94, 0.95)';
      statusBadge.innerHTML = `<i class="fa-solid fa-check"></i> <span>Face Matched (${matchConfidence}%) ✓</span>`;
      targetGuide.style.borderColor = '#22c55e';
      targetGuide.style.boxShadow = '0 0 0 9999px rgba(34, 197, 94, 0.15)';
      feedbackMsg.innerHTML = `<span style="color:#16a34a;font-size:1.05rem;font-weight:700;"><i class="fa-solid fa-circle-check"></i> Face recognized ✓ (${matchConfidence}% Match)</span>`;

      await new Promise((r) => setTimeout(r, 700));
      cleanup();

      if (!isOnline()) {
        try {
          const offlineLocalId = 'att_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
          await saveImage(offlineLocalId, frame.dataUrl, { studentName, username });
          await saveToQueue(STORES.ATTENDANCE_QUEUE, {
            localId: offlineLocalId,
            username,
            studentName,
            date: new Date().toISOString().split('T')[0],
            timeIn: new Date().toTimeString().split(' ')[0],
            timeOut: mode === 'timeout' ? new Date().toTimeString().split(' ')[0] : null,
            status: 'Present',
            verificationMethod: 'face_capture',
            confidence: matchConfidence,
            photoData: frame.dataUrl
          });
          if (typeof window !== 'undefined' && window.showToast) {
            window.showToast('Attendance and photo saved offline. Will synchronize when online.', 'info');
          }
        } catch (e) {
          console.warn('[FaceModal] Error saving offline attendance:', e);
        }
      }

      if (onSuccess) {
        onSuccess({
          verificationMethod: 'face_capture',
          confidence: matchConfidence,
          descriptor: frame.descriptor,
          photoData: frame.dataUrl
        });
      }
    } else {
      const reportedConf = verifyRes?.confidence || verifyRes?.data?.confidence || null;
      const errMsg = reportedConf !== null
        ? `Face match was ${reportedConf}% (minimum 80% match required). Please face the camera directly and try again.`
        : (verifyRes?.error || 'Face match was below the 80% threshold. Face not recognized.');

      statusBadge.style.background = 'rgba(239, 68, 68, 0.95)';
      statusBadge.innerHTML = '<i class="fa-solid fa-xmark"></i> <span>Match Failed (&lt;80%)</span>';
      targetGuide.style.borderColor = '#ef4444';
      feedbackMsg.innerHTML = `
        <span style="color:#ef4444;font-size:0.95rem;display:block;margin-bottom:8px;">${errMsg}</span>
        <button type="button" id="notRecFallbackBtn" class="btn btn-secondary btn-small" style="font-size:13.5px;padding:4px 10px;color:#2563eb;border-color:#bfdbfe;background:#eff6ff;">
          <i class="fa-solid fa-shield-halved mr-1"></i> Proceed with Fallback Verification
        </button>
      `;
      const nrfBtn = document.getElementById('notRecFallbackBtn');
      if (nrfBtn) {
        nrfBtn.onclick = () => {
          cleanup();
          if (onSuccess) {
            onSuccess({
              verificationMethod: 'camera_fallback',
              confidence: 90,
              descriptor: null,
              photoData: null,
              fallback: true
            });
          }
        };
      }
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = `<i class="fa-solid fa-camera"></i> <span>Retry Face Capture</span>`;
    }
  };
}

export async function openFaceRegistrationModal({
  student,
  currentUser,
  registeredBy = 'student',
  onRegistered
}) {
  stopActiveCamera();

  const studentId = Number(student?.id || student?.studentId || student?.student_id || 0);
  const lrn = student?.lrn || currentUser?.config?.sections?.Profile?.lrn || '';
  const username = String(student?.username || student?.email || currentUser?.username || window.currentUser?.username || '').trim().toLowerCase();
  const studentName = student?.studentName || student?.fullName || currentUser?.displayName || currentUser?.fullName || window.currentUser?.displayName || username || 'Student';

  const existingModal = document.getElementById('faceEnrollModal');
  if (existingModal) existingModal.remove();

  const modalHtml = `
    <div id="faceEnrollModal" class="modal-overlay" style="display:flex;align-items:center;justify-content:center;position:fixed;inset:0;background:rgba(11,18,32,0.85);z-index:99999;backdrop-filter:blur(4px);padding:16px;">
      <div class="modal-dialog" style="max-width:520px;width:100%;background:var(--bg-surface, #ffffff);border-radius:16px;box-shadow:0 20px 40px rgba(0,0,0,0.3);overflow:hidden;border:1px solid var(--border-color, #e2e8f0);">
        
        <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;padding:18px 24px;border-bottom:1px solid var(--border-color, #e2e8f0);">
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="width:40px;height:40px;border-radius:10px;background:rgba(37,99,235,0.1);color:#2563eb;display:flex;align-items:center;justify-content:center;font-size:18px;">
              <i class="fa-solid fa-id-card-clip"></i>
            </div>
            <div>
              <h4 style="margin:0;font-size:1.15rem;font-weight:700;color:var(--text-main, #0f172a);">Register Face for Attendance</h4>
              <p style="margin:0;font-size:0.85rem;color:var(--text-muted, #64748b);">Biometric Profile Setup &bull; ${studentName} (LRN: ${lrn})</p>
            </div>
          </div>
          <button type="button" id="closeEnrollModalBtn" class="btn btn-secondary" style="border:none;background:transparent;font-size:18px;cursor:pointer;color:var(--text-muted, #64748b);">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div class="modal-body" style="padding:24px;text-align:center;">
          <div style="position:relative;width:100%;max-width:380px;height:290px;margin:0 auto;background:#000;border-radius:16px;overflow:hidden;">
            <video id="enrollVideoFeed" autoplay playsinline muted style="width:100%;height:100%;object-fit:cover;transform:scaleX(-1);"></video>
            <canvas id="enrollCanvasPreview" style="display:none;width:100%;height:100%;object-fit:cover;"></canvas>

            <div id="enrollGuide" style="position:absolute;inset:0;pointer-events:none;display:flex;align-items:center;justify-content:center;">
              <div style="width:200px;height:240px;border:2px dashed rgba(255,255,255,0.7);border-radius:50%;box-shadow:0 0 0 9999px rgba(0,0,0,0.35);"></div>
            </div>

            <div id="enrollStatusBadge" style="position:absolute;bottom:14px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.8);color:#fff;padding:6px 16px;border-radius:20px;font-size:0.85rem;font-weight:600;display:flex;align-items:center;gap:8px;backdrop-filter:blur(4px);">
              <i class="fa-solid fa-camera"></i>
              <span>Align face inside the oval</span>
            </div>
          </div>

          <div id="enrollFeedbackMsg" style="margin-top:16px;font-size:0.95rem;font-weight:600;min-height:24px;color:var(--text-main, #0f172a);">
            Make sure the student is facing the camera with neutral lighting.
          </div>
        </div>

        <div class="modal-footer" style="padding:16px 24px;background:var(--bg-subtle, #f8fafc);border-top:1px solid var(--border-color, #e2e8f0);display:flex;justify-content:space-between;align-items:center;">
          <button type="button" id="cancelEnrollBtn" class="btn btn-secondary">
            Cancel
          </button>
          
          <div style="display:flex;gap:10px;">
            <button type="button" id="retakeEnrollBtn" class="btn btn-secondary" style="display:none;">
              <i class="fa-solid fa-rotate-left"></i> Retake
            </button>
            <button type="button" id="captureEnrollBtn" class="btn btn-primary" style="display:inline-flex;align-items:center;gap:8px;">
              <i class="fa-solid fa-camera"></i>
              <span>Capture Face</span>
            </button>
            <button type="button" id="saveEnrollBtn" class="btn btn-success" style="display:none;background:#16a34a;color:#fff;">
              <i class="fa-solid fa-check"></i>
              <span>Save Registered Face</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  const videoEl = document.getElementById('enrollVideoFeed');
  const canvasPreview = document.getElementById('enrollCanvasPreview');
  const statusBadge = document.getElementById('enrollStatusBadge');
  const feedbackMsg = document.getElementById('enrollFeedbackMsg');
  const captureBtn = document.getElementById('captureEnrollBtn');
  const retakeBtn = document.getElementById('retakeEnrollBtn');
  const saveBtn = document.getElementById('saveEnrollBtn');
  const cancelBtn = document.getElementById('cancelEnrollBtn');
  const closeBtn = document.getElementById('closeEnrollModalBtn');
  const modalOverlay = document.getElementById('faceEnrollModal');

  let capturedFrame = null;

  function cleanup() {
    stopActiveCamera();
    if (modalOverlay) modalOverlay.remove();
  }

  closeBtn.onclick = cleanup;
  cancelBtn.onclick = cleanup;

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
  } catch (err1) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });
    } catch (err2) {
      console.error('[FaceModal] Camera access error:', err2);
      statusBadge.style.background = 'rgba(239, 68, 68, 0.95)';
      statusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> <span>Camera unavailable</span>';
      feedbackMsg.innerHTML = '<span style="color:#ef4444;">Please allow camera permissions in your browser.</span>';
      captureBtn.disabled = true;
      return;
    }
  }

  activeCameraStream = stream;
  videoEl.srcObject = stream;
  try {
    await videoEl.play();
  } catch (playErr) {}
  videoEl.onloadedmetadata = () => {
    statusBadge.innerHTML = '<i class="fa-solid fa-camera"></i> <span>Align face inside the oval</span>';
  };

  captureBtn.onclick = async () => {
    captureBtn.disabled = true;
    captureBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Checking...</span>';

    capturedFrame = await captureFrameData(videoEl);
    if (!capturedFrame || capturedFrame.error || !capturedFrame.descriptor) {
      statusBadge.style.background = 'rgba(239, 68, 68, 0.95)';
      statusBadge.innerHTML = '<i class="fa-solid fa-xmark"></i> <span>' + (capturedFrame?.reason === 'MODELS_UNAVAILABLE' ? 'Model Error' : capturedFrame?.reason === 'NOT_CENTERED' ? 'Center Face' : 'No Face Detected') + '</span>';
      feedbackMsg.innerHTML = '<span style="color:#ef4444;font-size:0.95rem;">' + (capturedFrame?.message || 'No face detected in frame. Please align inside oval.') + '</span>';
      captureBtn.disabled = false;
      captureBtn.innerHTML = '<i class="fa-solid fa-camera"></i> <span>Capture Face</span>';
      return;
    }

    const ctx = canvasPreview.getContext('2d');
    canvasPreview.width = capturedFrame.width;
    canvasPreview.height = capturedFrame.height;
    ctx.drawImage(videoEl, 0, 0, canvasPreview.width, canvasPreview.height);

    videoEl.style.display = 'none';
    canvasPreview.style.display = 'block';
    captureBtn.style.display = 'none';
    retakeBtn.style.display = 'inline-flex';
    saveBtn.style.display = 'inline-flex';

    statusBadge.style.background = 'rgba(34,197,94,0.95)';
    statusBadge.innerHTML = '<i class="fa-solid fa-check"></i> <span>Face captured</span>';
    feedbackMsg.innerHTML = '<span style="color:#16a34a;">Face descriptor successfully generated. Click Save to complete registration.</span>';
  };

  retakeBtn.onclick = () => {
    capturedFrame = null;
    videoEl.style.display = 'block';
    canvasPreview.style.display = 'none';
    captureBtn.style.display = 'inline-flex';
    retakeBtn.style.display = 'none';
    saveBtn.style.display = 'none';
    statusBadge.style.background = 'rgba(15,23,42,0.8)';
    statusBadge.innerHTML = '<i class="fa-solid fa-camera"></i> <span>Align face inside the oval</span>';
    feedbackMsg.textContent = 'Make sure the student is facing the camera with neutral lighting.';
  };

    saveBtn.onclick = async () => {
    if (!capturedFrame) return;
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Checking Uniqueness...</span>';

    const uniqCheck = await checkFaceUniqueness(capturedFrame.descriptor, username, studentId);
    if (uniqCheck && uniqCheck.success && uniqCheck.data?.isDuplicate) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fa-solid fa-camera"></i> <span>Retake Photo</span>';
      const conflictStudent = uniqCheck.data.matchedStudent || 'another student';
      feedbackMsg.innerHTML = `<span style="color:#ef4444;font-size:0.95rem;display:block;line-height:1.4;">This face is already registered to another student (${conflictStudent}). Registration rejected.</span>`;
      statusBadge.style.background = 'rgba(239, 68, 68, 0.95)';
      statusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> <span>Face Duplicate</span>';
      return;
    }

    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Saving to Database...</span>';

    const res = await registerStudentFace(
      username,
      studentName,
      capturedFrame.descriptor,
      capturedFrame.dataUrl,
      registeredBy || currentUser?.username || 'student',
      studentId,
      lrn
    );

    if (res && res.success && res.data && res.data.registered && res.data.studentId) {
      statusBadge.style.background = 'rgba(34, 197, 94, 0.95)';
      statusBadge.innerHTML = '<i class="fa-solid fa-check"></i> <span>Face Registered!</span>';
      feedbackMsg.innerHTML = '<span style="color:#16a34a;">Face profile registered. Attendance Face Capture is now active.</span>';

      if (typeof window !== 'undefined') {
        const targetStudentId = res.data.studentId || studentId;
        const targetUsername = res.data.username || username;

        window.__studentFaceInfoCache = window.__studentFaceInfoCache || {};
        window.__studentFaceInfoCache[targetUsername] = {
          registered: true,
          facePhoto: capturedFrame.dataUrl,
          registeredAt: new Date().toISOString()
        };
        try {
          localStorage.setItem(`capstone_student_face_${targetUsername}`, JSON.stringify({
            registered: true,
            facePhoto: capturedFrame.dataUrl,
            registeredAt: new Date().toISOString()
          }));
        } catch (e) {}

        try {
          const sKey = `capstone_student_profile_${targetUsername}`;
          const curSaved = JSON.parse(localStorage.getItem(sKey) || '{}');
          curSaved.photo = capturedFrame.dataUrl;
          localStorage.setItem(sKey, JSON.stringify(curSaved));
        } catch (e) {}

        // ONLY update window.__studentLiveProfile if it belongs to this student!
        if (window.__studentLiveProfile) {
          const liveUser = String(window.__studentLiveProfile.portal_username || window.__studentLiveProfile.username || '').toLowerCase();
          const liveId = Number(window.__studentLiveProfile.id || window.__studentLiveProfile.user_id || 0);
          const liveLrn = String(window.__studentLiveProfile.lrn || '');
          const isSameStudent = (targetUsername && liveUser === targetUsername) ||
                                (targetStudentId && liveId === targetStudentId) ||
                                (lrn && liveLrn === lrn);

          if (isSameStudent) {
            window.__studentLiveProfile.has_face_registered = 1;
            window.__studentLiveProfile.face_descriptor = capturedFrame.descriptor;
            window.__studentLiveProfile.face_photo = capturedFrame.dataUrl;
            window.__studentLiveProfile.photo = capturedFrame.dataUrl;
          }
        }

        // ONLY update window.currentUser if the current user IS this student!
        if (window.currentUser) {
          const currUname = String(window.currentUser.username || '').toLowerCase();
          const currRole = String(window.currentUser.role || '').toLowerCase();
          const isStudentRole = currRole === 'student';
          const isSameStudent = isStudentRole && targetUsername && currUname === targetUsername;

          if (isSameStudent) {
            window.currentUser.photo = capturedFrame.dataUrl;
            window.currentUser.facePhoto = capturedFrame.dataUrl;
            window.currentUser.face_photo = capturedFrame.dataUrl;
            if (window.currentUser.config?.sections?.Profile) {
              window.currentUser.config.sections.Profile.photo = capturedFrame.dataUrl;
            }

            const heroImg = document.getElementById('studentHeroAvatarImg');
            if (heroImg) {
              heroImg.src = capturedFrame.dataUrl;
            }
            const navImg = document.getElementById('profileAvatarImg');
            if (navImg) {
              navImg.src = capturedFrame.dataUrl;
            }
            const navImgLg = document.getElementById('profileAvatarImgLg');
            if (navImgLg) {
              navImgLg.src = capturedFrame.dataUrl;
            }
          }
        }

        window.dispatchEvent(new CustomEvent('student-face-registered', {
          detail: { username: targetUsername, studentId: targetStudentId, facePhoto: capturedFrame.dataUrl }
        }));
      }

      await new Promise((r) => setTimeout(r, 650));
      cleanup();

      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Face successfully registered in your profile! You can now use Face Capture for attendance time in.', 'success');
      }

      if (onRegistered) {
        onRegistered(Object.assign({}, res.data, {
          facePhoto: capturedFrame.dataUrl,
          photo: capturedFrame.dataUrl
        }));
      }

      if (typeof window !== 'undefined') {
        if (typeof window.renderStudentWorkspace === 'function') {
          window.renderStudentWorkspace(false);
        } else if (typeof window.renderWorkspace === 'function') {
          window.renderWorkspace();
        }
      }
    } else {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fa-solid fa-check"></i> <span>Save Registered Face</span>';
      const errMsg = res?.error || 'Failed to save face registration in database.';
      feedbackMsg.innerHTML = `<span style="color:#ef4444;font-size:0.95rem;display:block;line-height:1.4;">${errMsg}</span>`;
      statusBadge.style.background = 'rgba(239, 68, 68, 0.95)';
      statusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> <span>Error</span>';
    }
  };
}
