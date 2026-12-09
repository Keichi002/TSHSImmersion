import { openModal, closeModal, showToast, sanitizeHTML } from '../../utils/security.js?v=20261209_v32';
import { openFaceRegistrationModal } from '../../components/faceModal.js?v=20260921_v2';
import { getStudentFaceInfo } from '../../utils/faceRecognition.js?v=20260921_v2';
import { isOnline } from '../../storage/connectivityMonitor.js?v=20260921_v2';
import { saveToQueue, STORES } from '../../storage/offlineDB.js?v=20260921_v2';
import { studentState } from './studentState.js?v=20261209_v1';
import { getStudentRenderedHours } from './studentHelpers.js?v=20261209_v29';

function showNeedHelpModal(currentUser) {
  openModal('Request Support', `
    <form id="studentSupportForm" class="space-y-4">
      <p class="text-sm text-slate-600">Let your coordinator know what you need help with.</p>
      <div class="form-group">
        <label class="text-xs font-medium">Topic</label>
        <select id="studentSupportTopic" class="w-full mt-1 p-2 border rounded" required>
          <option value="">Select a topic</option>
          <option>Document clarification</option>
          <option>Attendance concern</option>
          <option>Report submission issue</option>
          <option>Workplace guidance</option>
        </select>
      </div>
      <div class="form-group">
        <label class="text-xs font-medium">Message</label>
        <textarea id="studentSupportMessage" rows="4" class="w-full mt-1 p-2 border rounded" required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Request</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('studentSupportForm');
    if (!form) return;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const topic = document.getElementById('studentSupportTopic')?.value?.trim();
      const message = document.getElementById('studentSupportMessage')?.value?.trim();
      if (!topic || !message) {
        showToast('Please complete both fields before sending your request.', 'error');
        return;
      }
      showToast(`Support request sent to ${currentUser?.displayName || 'your coordinator'}.`, 'success');
      closeModal();
    });
  }, 100);
}



export async function checkStudentInfoSheetStatus(user = null) {
  const activeUser = user || window.currentUser;
  if (!activeUser || activeUser.role !== 'student') return false;

  const username = activeUser.username || '';
  const cached = sessionStorage.getItem(`__studentInfoSheetComplete_${username}`);
  if (cached === 'true') {
    window.__studentInfoSheetComplete = true;
  } else if (cached === 'false') {
    window.__studentInfoSheetComplete = false;
  }

  try {
    const profile = activeUser.config?.sections?.Profile || {};
    const params = new URLSearchParams();
    if (username) {
      params.set('username', username);
      params.set('actorUsername', username);
    }
    if (activeUser.role) params.set('actorRole', activeUser.role);
    if (activeUser.id || activeUser.userId) {
      const uid = String(activeUser.id || activeUser.userId);
      params.set('userId', uid);
      params.set('actorId', uid);
    }
    if (activeUser.lrn || profile.lrn) params.set('lrn', String(activeUser.lrn || profile.lrn));
    const displayName = activeUser.fullName || activeUser.displayName || profile.fullName || '';
    if (displayName) params.set('studentName', displayName);
    const email = activeUser.email || profile.email || '';
    if (email) params.set('email', email);
    const qStr = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`api/student-info-sheet.php${qStr}`, {
      method: 'GET',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' }
    });
    if (res.ok) {
      const result = await res.json();
      const isComplete = Boolean(result?.success && result?.data?.exists);
      window.__studentInfoSheetComplete = isComplete;
      window.__studentInfoSheetData = result?.data?.sheet || null;
      window.__studentInfoSheetPrefill = result?.data?.prefill || null;
      if (username) {
        sessionStorage.setItem(`__studentInfoSheetComplete_${username}`, isComplete ? 'true' : 'false');
      }
      return isComplete;
    }
  } catch (err) {
    console.warn('[StudentInfoSheet] Status check network error:', err);
  }
  return window.__studentInfoSheetComplete || false;
}
window.checkStudentInfoSheetStatus = checkStudentInfoSheetStatus;



export async function openStudentInfoSheetModal(targetSection = null) {
  if (targetSection) {
    window.__pendingGatedSection = targetSection;
  }

  const activeUser = window.currentUser || {};
  const currentUsername = String(activeUser.username || '').trim().toLowerCase();

  if (activeUser.role === 'student' && (!window.__studentInfoSheetData || !window.__studentInfoSheetPrefill)) {
    await checkStudentInfoSheetStatus(activeUser);
  }

  const profile = activeUser.config?.sections?.Profile || {};
  const liveProf = window.__studentLiveProfile || {};
  let localProf = {};
  try {
    if (activeUser.username) {
      localProf = JSON.parse(localStorage.getItem(`capstone_student_profile_${activeUser.username}`) || '{}') || {};
    }
  } catch (e) {}
  const prefill = window.__studentInfoSheetPrefill || {};
  const sheet = window.__studentInfoSheetData || {};

  const cleanSisVal = (v) => {
    const s = String(v ?? '').trim();
    if (!s) return '';
    if (['not provided', 'not set', 'n/a', 'na', 'none', 'null', '-', '—', 'unassigned', 'not assigned'].includes(s.toLowerCase())) {
      return '';
    }
    return s;
  };

  const firstClean = (...vals) => {
    for (const v of vals) {
      const c = cleanSisVal(v);
      if (c) return c;
    }
    return '';
  };

  const joinParts = (f, m, l, s) => {
    const parts = [cleanSisVal(f), cleanSisVal(m), cleanSisVal(l), cleanSisVal(s === 'None' ? '' : s)].filter(Boolean);
    return parts.join(' ');
  };

  const pickFullestName = (...candidates) => {
    let best = '';
    let bestScore = -1;
    for (const raw of candidates) {
      const c = cleanSisVal(raw);
      if (!c || c.includes('@')) continue;
      if (currentUsername && c.toLowerCase() === currentUsername) continue;
      const words = c.split(/\s+/).filter(Boolean);
      const score = words.length * 100 + c.length;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best || firstClean(...candidates);
  };

  const normalizeSexVal = (raw) => {
    const s = cleanSisVal(raw).toLowerCase();
    if (s === 'm' || s === 'male') return 'Male';
    if (s === 'f' || s === 'female') return 'Female';
    return '';
  };

  const normalizeCivilVal = (raw) => {
    const s = cleanSisVal(raw).toLowerCase();
    if (s === 'single') return 'Single';
    if (s === 'married') return 'Married';
    if (s === 'widowed') return 'Widowed';
    if (s === 'separated') return 'Separated';
    return '';
  };

  const computeAgeFromDobVal = (dobStr) => {
    const clean = cleanSisVal(dobStr);
    if (!clean) return '';
    const parsed = new Date(clean);
    if (isNaN(parsed.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - parsed.getFullYear();
    const mDiff = today.getMonth() - parsed.getMonth();
    if (mDiff < 0 || (mDiff === 0 && today.getDate() < parsed.getDate())) age -= 1;
    return (age >= 10 && age <= 99) ? String(age) : '';
  };

  const parseSisNameParts = (rawFull) => {
    const clean = cleanSisVal(rawFull);
    if (!clean) return { firstName: '', middleName: '', lastName: '', suffix: '' };
    const suffixList = ['jr', 'sr', 'ii', 'iii', 'iv', 'v', 'vi'];
    let firstName = '';
    let middleName = '';
    let lastName = '';
    let suffix = '';
    if (clean.includes(',')) {
      const [lastPart, restRaw = ''] = clean.split(',', 2);
      lastName = lastPart.trim();
      const rest = restRaw.trim().split(/\s+/).filter(Boolean);
      if (rest.length > 1 && suffixList.includes(rest[rest.length - 1].toLowerCase().replace(/\.$/, ''))) {
        suffix = rest.pop();
      }
      if (rest.length === 1) {
        firstName = rest[0];
      } else if (rest.length >= 2) {
        middleName = rest.pop();
        firstName = rest.join(' ');
      }
    } else {
      const parts = clean.split(/\s+/).filter(Boolean);
      if (parts.length > 1 && suffixList.includes(parts[parts.length - 1].toLowerCase().replace(/\.$/, ''))) {
        suffix = parts.pop();
      }
      if (parts.length === 1) {
        firstName = parts[0];
      } else if (parts.length === 2) {
        firstName = parts[0];
        lastName = parts[1];
      } else if (parts.length === 3) {
        firstName = parts[0];
        middleName = parts[1];
        lastName = parts[2];
      } else if (parts.length > 3) {
        firstName = parts.slice(0, parts.length - 2).join(' ');
        middleName = parts[parts.length - 2];
        lastName = parts[parts.length - 1];
      }
    }
    return { firstName, middleName, lastName, suffix };
  };

  const nameVal = pickFullestName(
    sheet.name,
    prefill.name,
    joinParts(liveProf.first_name || liveProf.firstName, liveProf.middle_name || liveProf.middleName, liveProf.last_name || liveProf.lastName, liveProf.suffix),
    liveProf.full_name || liveProf.fullName,
    joinParts(activeUser.firstName || activeUser.first_name, activeUser.middleName || activeUser.middle_name, activeUser.lastName || activeUser.last_name, activeUser.suffix),
    activeUser.fullName || activeUser.full_name,
    joinParts(profile.firstName, profile.middleName, profile.lastName, profile.suffix),
    profile.fullName || profile.name,
    joinParts(localProf.firstName, localProf.middleName, localProf.lastName, localProf.suffix),
    localProf.fullName || localProf.name,
    activeUser.displayName
  );
  const parsedFallbackName = parseSisNameParts(nameVal);
  const firstNameVal = firstClean(
    prefill.first_name,
    liveProf.first_name,
    liveProf.firstName,
    activeUser.firstName,
    activeUser.first_name,
    profile.firstName,
    localProf.firstName,
    parsedFallbackName.firstName
  );
  const middleNameVal = firstClean(
    prefill.middle_name,
    liveProf.middle_name,
    liveProf.middleName,
    activeUser.middleName,
    activeUser.middle_name,
    profile.middleName,
    localProf.middleName,
    parsedFallbackName.middleName
  );
  const lastNameVal = firstClean(
    prefill.last_name,
    liveProf.last_name,
    liveProf.lastName,
    activeUser.lastName,
    activeUser.last_name,
    profile.lastName,
    localProf.lastName,
    parsedFallbackName.lastName
  );
  const suffixVal = firstClean(
    prefill.suffix,
    liveProf.suffix,
    activeUser.suffix,
    profile.suffix,
    localProf.suffix,
    parsedFallbackName.suffix
  );

  const expectedRegisteredName = {
    firstName: firstClean(prefill.registered_first_name, prefill.first_name, firstNameVal),
    middleName: firstClean(prefill.registered_middle_name, prefill.middle_name, middleNameVal),
    lastName: firstClean(prefill.registered_last_name, prefill.last_name, lastNameVal),
    suffix: firstClean(prefill.registered_suffix, prefill.suffix, suffixVal),
    fullName: firstClean(prefill.registered_full_name, prefill.name, nameVal)
  };
  const dobVal = firstClean(sheet.date_of_birth, prefill.date_of_birth, liveProf.dob, profile.dob, localProf.dob, activeUser.dob);
  const ageVal = firstClean(sheet.age, prefill.age, liveProf.age, profile.age, localProf.age, activeUser.age, computeAgeFromDobVal(dobVal));
  const sexVal = normalizeSexVal(firstClean(sheet.sex, prefill.sex, liveProf.gender, liveProf.sex, profile.sex, profile.gender, localProf.sex, localProf.gender, activeUser.gender, activeUser.sex));
  const civilVal = normalizeCivilVal(firstClean(sheet.civil_status, prefill.civil_status, liveProf.civil_status, profile.civil_status, localProf.civil_status, activeUser.civil_status));
  const pobVal = firstClean(sheet.place_of_birth, prefill.place_of_birth, liveProf.place_of_birth, profile.place_of_birth, localProf.place_of_birth, activeUser.place_of_birth);
  const fatherVal = firstClean(sheet.father_name);
  const motherVal = firstClean(sheet.mother_name);
  const guardianVal = firstClean(sheet.guardian_name, prefill.guardian_name, liveProf.guardian, profile.guardian, localProf.guardian, activeUser.guardian);
  const addressVal = firstClean(sheet.permanent_address, prefill.permanent_address, liveProf.address, profile.address, localProf.address, activeUser.address);
  const emailVal = firstClean(sheet.email_address, prefill.email_address, liveProf.email, profile.email, localProf.email, activeUser.email);
  const rawPhoneCand = firstClean(sheet.cellphone_number, prefill.cellphone_number, liveProf.contact_number, liveProf.contact, profile.contact, profile.phone, localProf.phone, localProf.contact, activeUser.contactNumber, activeUser.contact_number, activeUser.contact);
  const phoneVal = (rawPhoneCand && !rawPhoneCand.includes('@')) ? rawPhoneCand : '';
  const religionVal = firstClean(sheet.religion);
  const allergiesVal = firstClean(sheet.allergies);
  const hobbiesVal = firstClean(sheet.hobbies);
  const extracurricularVal = firstClean(sheet.extracurricular_activities);
  const selfDescVal = firstClean(sheet.self_description_word);
  const memorableSubVal = firstClean(sheet.memorable_subject);
  const careerPathVal = firstClean(sheet.career_path);
  const lifePhilosophyVal = firstClean(sheet.life_philosophy);
  const abroadPlansVal = firstClean(sheet.abroad_plans);
  const dreamsAmbitionsVal = firstClean(sheet.dreams_ambitions);
  const ambitionPlanVal = firstClean(sheet.ambition_plan);
  const immersionExpectationsVal = firstClean(sheet.immersion_expectations);

  const isAlreadySubmitted = Boolean(window.__studentInfoSheetComplete);

  const formHtml = `
    <form id="studentInfoSheetForm" style="display:flex; flex-direction:column; gap:16px; max-height:75vh; overflow-y:auto; padding:4px 6px;">
      <!-- Header Banner -->
      <div style="background:linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%); color:#ffffff; padding:16px 20px; border-radius:10px; border-left:5px solid #60a5fa;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
          <div>
            <span style="font-size:13px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#93c5fd; display:block; margin-bottom:2px;">Senior High School Work Immersion Program</span>
            <h3 style="margin:0; font-size:18px; font-weight:700; color:#ffffff; letter-spacing:-0.01em;">STUDENT INFORMATION SHEET</h3>
          </div>
          ${isAlreadySubmitted ? '<span class="badge" style="background:#10b981; color:#fff; font-size:13px; font-weight:700; padding:4px 10px; border-radius:999px;"><i class="fa-solid fa-circle-check"></i> Completed</span>' : '<span class="badge" style="background:#3b82f6; color:#fff; font-size:13px; font-weight:700; padding:4px 10px; border-radius:999px;"><i class="fa-solid fa-clipboard-user"></i> Student Onboarding</span>'}
        </div>
        <p style="margin:6px 0 0 0; font-size:14px; color:#dbeafe; line-height:1.45;">
          ${isAlreadySubmitted ? 'You have submitted your official information sheet. You can review or update any responses below at any time.' : 'Please complete all items below accurately for your official internship onboarding record.'}
        </p>
      </div>

      <!-- Section I: Personal & Family Background -->
      <div style="border:1px solid #e2e8f0; border-radius:10px; padding:16px; background:#ffffff;">
        <h4 style="margin:0 0 14px 0; font-size:15.5px; font-weight:700; color:#1e293b; display:flex; align-items:center; gap:8px; border-bottom:1px solid #f1f5f9; padding-bottom:8px;">
          <i class="fa-solid fa-user-tag" style="color:#2563eb;"></i> I. Personal &amp; Family Information
        </h4>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:14px;">
          <!-- 1. Separated Student Name Fields (Verified against registered account) -->
          <div>
            <label for="sis_first_name" style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              First Name <span style="color:#ef4444;">*</span>
            </label>
            <input type="text" id="sis_first_name" name="first_name" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters and spaces only (no numbers allowed)" value="${sanitizeHTML(firstNameVal)}" placeholder="First Name" required style="width:100%;" />
          </div>

          <div>
            <label for="sis_last_name" style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Last Name <span style="color:#ef4444;">*</span>
            </label>
            <input type="text" id="sis_last_name" name="last_name" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters and spaces only (no numbers allowed)" value="${sanitizeHTML(lastNameVal)}" placeholder="Last Name" required style="width:100%;" />
          </div>

          <div>
            <label for="sis_middle_name" style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Middle Name <span style="font-weight:400; color:#64748b;">(Optional)</span>
            </label>
            <input type="text" id="sis_middle_name" name="middle_name" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters and spaces only (no numbers allowed)" value="${sanitizeHTML(middleNameVal)}" placeholder="Middle Name" style="width:100%;" />
          </div>

          <div>
            <label for="sis_suffix" style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Suffix <span style="font-weight:400; color:#64748b;">(Optional)</span>
            </label>
            <input type="text" id="sis_suffix" name="suffix" list="sisSuffixOptions" class="form-input" pattern="[A-Za-z0-9\.\s]*" value="${sanitizeHTML(suffixVal)}" placeholder="e.g. Jr., III" style="width:100%;" />
            <datalist id="sisSuffixOptions">
              <option value="Jr."></option>
              <option value="Sr."></option>
              <option value="II"></option>
              <option value="III"></option>
              <option value="IV"></option>
            </datalist>
          </div>

          <div id="sis_name_mismatch_msg" style="grid-column: 1 / -1; display:none; padding:10px 12px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; font-size:13.5px; font-weight:600;"></div>

          <!-- 2. Date of Birth (Interactive Wheel Drum Picker) -->
          <div style="position: relative;" id="sis_dob_container">
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Date of Birth
            </label>
            <div style="position: relative; display: flex; align-items: center;">
              <input type="text" id="sis_date_of_birth" class="form-input" value="${sanitizeHTML(dobVal)}" placeholder="Select Date of Birth" readonly style="width:100%; cursor:pointer; background:#ffffff; padding-right:38px; font-weight:500;" />
              <span id="sis_dob_icon" style="position: absolute; right: 12px; color: #64748b; cursor: pointer;">
                <i class="fa-regular fa-calendar" style="font-size: 16px;"></i>
              </span>
            </div>

            <!-- 3-Column Drum/Wheel Date Picker Popover Matching Target UI -->
            <div id="sis_dob_popover" class="wheel-date-picker-popover" style="display: none; position: absolute; top: calc(100% + 6px); left: 0; z-index: 1050; width: 100%; min-width: 290px; max-width: 320px; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 14px; box-shadow: 0 12px 28px -4px rgba(0,0,0,0.18), 0 4px 10px -2px rgba(0,0,0,0.08); padding: 12px 14px 10px; box-sizing: border-box;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid #f1f5f9;">
                <span style="font-size: 13.5px; font-weight: 600; color: #64748b; letter-spacing: 0.3px;">Select Date of Birth</span>
                <div style="display: flex; gap: 8px;">
                  <button type="button" id="sis_dob_clear" style="border: none; background: transparent; color: #94a3b8; font-size: 13.5px; font-weight: 500; cursor: pointer; padding: 2px 6px;">Clear</button>
                  <button type="button" id="sis_dob_done" class="btn btn-primary" style="padding: 3px 12px; font-size: 13.5px; font-weight: 600; border-radius: 6px;">Done</button>
                </div>
              </div>

              <!-- Drum Body with 3 columns -->
              <div class="wheel-picker-body" style="position: relative; height: 132px; display: flex; justify-content: space-between; overflow: hidden; background: #ffffff; border-radius: 8px; user-select: none;">
                <!-- 3 horizontal divider pairs matching the reference image -->
                <div style="position: absolute; top: 44px; left: 0; right: 0; height: 44px; pointer-events: none; display: flex; justify-content: space-between; padding: 0 4px; box-sizing: border-box; z-index: 2;">
                  <div style="flex: 1; margin: 0 6px; border-top: 1.5px solid #475569; border-bottom: 1.5px solid #475569;"></div>
                  <div style="flex: 1; margin: 0 6px; border-top: 1.5px solid #475569; border-bottom: 1.5px solid #475569;"></div>
                  <div style="flex: 1; margin: 0 6px; border-top: 1.5px solid #475569; border-bottom: 1.5px solid #475569;"></div>
                </div>

                <!-- Month Column (e.g. Apr, May, Jun) -->
                <div id="sis_wheel_month" class="wheel-column" style="flex: 1; height: 132px; overflow-y: scroll; scroll-snap-type: y mandatory; padding: 44px 0; box-sizing: border-box; z-index: 1;"></div>

                <!-- Day Column (e.g. 24, 25, 26) -->
                <div id="sis_wheel_day" class="wheel-column" style="flex: 1; height: 132px; overflow-y: scroll; scroll-snap-type: y mandatory; padding: 44px 0; box-sizing: border-box; z-index: 1;"></div>

                <!-- Year Column (e.g. 2021, 2022, 2023) -->
                <div id="sis_wheel_year" class="wheel-column" style="flex: 1; height: 132px; overflow-y: scroll; scroll-snap-type: y mandatory; padding: 44px 0; box-sizing: border-box; z-index: 1;"></div>
              </div>
            </div>
          </div>

          <!-- 3. Age -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Age
            </label>
            <input type="number" id="sis_age" class="form-input" min="10" max="99" value="${sanitizeHTML(String(ageVal || ''))}" placeholder="e.g. 18" style="width:100%;" />
          </div>

          <!-- 4. Sex -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Sex
            </label>
            <select id="sis_sex" class="form-input" style="width:100%;">
              <option value="">Select Sex</option>
              <option value="Male" ${sexVal === 'Male' ? 'selected' : ''}>Male</option>
              <option value="Female" ${sexVal === 'Female' ? 'selected' : ''}>Female</option>
            </select>
          </div>

          <!-- 5. Civil Status -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Civil Status
            </label>
            <select id="sis_civil_status" class="form-input" style="width:100%;">
              <option value="">Select Civil Status</option>
              <option value="Single" ${civilVal === 'Single' ? 'selected' : ''}>Single</option>
              <option value="Married" ${civilVal === 'Married' ? 'selected' : ''}>Married</option>
              <option value="Widowed" ${civilVal === 'Widowed' ? 'selected' : ''}>Widowed</option>
              <option value="Separated" ${civilVal === 'Separated' ? 'selected' : ''}>Separated</option>
            </select>
          </div>

          <!-- 6. Place of Birth -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Place of Birth
            </label>
            <input type="text" id="sis_place_of_birth" class="form-input" value="${sanitizeHTML(pobVal)}" placeholder="City / Municipality, Province" style="width:100%;" />
          </div>

          <!-- 4. Father's Name -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Father's Name
            </label>
            <input type="text" id="sis_father_name" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters and spaces only (no numbers allowed)" value="${sanitizeHTML(fatherVal)}" placeholder="Full Name of Father" style="width:100%;" />
          </div>

          <!-- 5. Mother's Name -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Mother's Name
            </label>
            <input type="text" id="sis_mother_name" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters and spaces only (no numbers allowed)" value="${sanitizeHTML(motherVal)}" placeholder="Full Maiden Name of Mother" style="width:100%;" />
          </div>

          <!-- 6. Guardian's Name (if any) -->
          <div style="grid-column: 1 / -1;">
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Guardian's Name (if any)
            </label>
            <input type="text" id="sis_guardian_name" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters and spaces only (no numbers allowed)" value="${sanitizeHTML(guardianVal)}" placeholder="Full Name of Legal Guardian (if applicable)" style="width:100%;" />
          </div>

          <!-- 7. Permanent Address -->
          <div style="grid-column: 1 / -1;">
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Permanent Address
            </label>
            <input type="text" id="sis_permanent_address" class="form-input" value="${sanitizeHTML(addressVal)}" placeholder="House / Purok / Street, Barangay, Municipality/City, Province" style="width:100%;" />
          </div>

          <!-- 8. E-mail Address -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              E-mail Address
            </label>
            <input type="email" id="sis_email_address" class="form-input" value="${sanitizeHTML(emailVal)}" placeholder="student@example.com" style="width:100%;" />
          </div>

          <!-- 9. Cellphone Number -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Cellphone Number
            </label>
            <input type="tel" id="sis_cellphone_number" class="form-input" data-type="phone" inputmode="numeric" maxlength="11" pattern="[0-9]{11}" title="11-digit mobile number (numbers only)" value="${sanitizeHTML(phoneVal)}" placeholder="e.g. 09123456789" style="width:100%;" />
          </div>

          <!-- 10. Religion -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Religion
            </label>
            <input type="text" id="sis_religion" class="form-input" data-type="name" pattern="[A-Za-zÀ-ÿ\s\.\-\']*" title="Letters only" value="${sanitizeHTML(religionVal)}" placeholder="e.g. Roman Catholic, Christian, Islam" style="width:100%;" />
          </div>

          <!-- 11. Allergies -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Allergies
            </label>
            <input type="text" id="sis_allergies" class="form-input" value="${sanitizeHTML(allergiesVal)}" placeholder="None, or specify food/drug allergies" style="width:100%;" />
          </div>

          <!-- 12. Hobbies -->
          <div style="grid-column: 1 / -1;">
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Hobbies
            </label>
            <input type="text" id="sis_hobbies" class="form-input" value="${sanitizeHTML(hobbiesVal)}" placeholder="e.g. Programming, Reading, Badminton, Digital Art" style="width:100%;" />
          </div>
        </div>
      </div>

      <!-- Section II: Reflection, Ambitions & Immersion Preparedness -->
      <div style="border:1px solid #e2e8f0; border-radius:10px; padding:16px; background:#ffffff;">
        <h4 style="margin:0 0 14px 0; font-size:15.5px; font-weight:700; color:#1e293b; display:flex; align-items:center; gap:8px; border-bottom:1px solid #f1f5f9; padding-bottom:8px;">
          <i class="fa-solid fa-lightbulb" style="color:#d97706;"></i> II. Reflections, Career Path &amp; Immersion Preparedness
        </h4>

        <div style="display:flex; flex-direction:column; gap:14px;">
          <!-- 13. Extra-curricular Activities in School -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Extra-curricular Activities in School
            </label>
            <textarea id="sis_extracurricular_activities" class="form-input" rows="2" placeholder="Clubs, school organizations, scouting, sports, competitions, or leadership roles..." style="width:100%; resize:vertical;">${sanitizeHTML(extracurricularVal)}</textarea>
          </div>

          <!-- 14. One word or object that describes yourself -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              One word or object that describes yourself
            </label>
            <textarea id="sis_self_description_word" class="form-input" rows="2" placeholder="State the word or object and briefly explain how it symbolizes you..." style="width:100%; resize:vertical;">${sanitizeHTML(selfDescVal)}</textarea>
          </div>

          <!-- 15. What is your most memorable subject/class? Why? -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              What is your most memorable subject/class? Why?
            </label>
            <textarea id="sis_memorable_subject" class="form-input" rows="2" placeholder="Name the subject or topic and what made it memorable to you..." style="width:100%; resize:vertical;">${sanitizeHTML(memorableSubVal)}</textarea>
          </div>

          <!-- 16. What is your career path? -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              What is your career path?
            </label>
            <textarea id="sis_career_path" class="form-input" rows="2" placeholder="Your chosen profession, college course, technical specialization, or entrepreneurship goals..." style="width:100%; resize:vertical;">${sanitizeHTML(careerPathVal)}</textarea>
          </div>

          <!-- 17. What is your philosophy in life? -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              What is your philosophy in life?
            </label>
            <textarea id="sis_life_philosophy" class="form-input" rows="2" placeholder="Your personal guiding principle, motto, or values you uphold..." style="width:100%; resize:vertical;">${sanitizeHTML(lifePhilosophyVal)}</textarea>
          </div>

          <!-- 18. Do you have plans to go abroad? If yes, where and why? -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              Do you have plans to go abroad? If yes, where and why?
            </label>
            <textarea id="sis_abroad_plans" class="form-input" rows="2" placeholder="State your plans, preferred country, purpose, or if you prefer to build your career locally..." style="width:100%; resize:vertical;">${sanitizeHTML(abroadPlansVal)}</textarea>
          </div>

          <!-- 19. What are your dreams and ambitions? -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              What are your dreams and ambitions?
            </label>
            <textarea id="sis_dreams_ambitions" class="form-input" rows="2" placeholder="Your highest aspirations for your life, family, and community..." style="width:100%; resize:vertical;">${sanitizeHTML(dreamsAmbitionsVal)}</textarea>
          </div>

          <!-- 20. How do you plan to achieve your ambitions and goals in life? -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              How do you plan to achieve your ambitions and goals in life?
            </label>
            <textarea id="sis_ambition_plan" class="form-input" rows="2" placeholder="Concrete steps, habits, study plans, discipline, and milestones you will follow..." style="width:100%; resize:vertical;">${sanitizeHTML(ambitionPlanVal)}</textarea>
          </div>

          <!-- 21. What are your expectations and apprehensions for work immersion? -->
          <div>
            <label style="font-size:14px; font-weight:600; color:#334155; display:block; margin-bottom:4px;">
              What are your expectations and apprehensions for work immersion?
            </label>
            <textarea id="sis_immersion_expectations" class="form-input" rows="2" placeholder="What skills you hope to learn, experience at the partner company, and any fears or concerns you have..." style="width:100%; resize:vertical;">${sanitizeHTML(immersionExpectationsVal)}</textarea>
          </div>
        </div>
      </div>

      <!-- Action Footer -->
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; border-top:1px solid #e2e8f0; padding-top:14px;">
        <div style="font-size:13.5px; color:#64748b;">
          ${!isAlreadySubmitted ? '<span style="color:#d97706; font-weight:600;"><i class="fa-solid fa-lock"></i> 4 immersion sections will unlock immediately upon submission.</span>' : '<span style="color:#059669; font-weight:600;"><i class="fa-solid fa-lock-open"></i> All immersion sections are unlocked.</span>'}
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
          <button type="submit" class="btn btn-primary" id="sisSubmitBtn" style="display:inline-flex; align-items:center; gap:8px;">
            <i class="fa-solid fa-paper-plane"></i> ${isAlreadySubmitted ? 'Save Changes' : 'Submit Information Sheet'}
          </button>
        </div>
      </div>
    </form>
  `;

  openModal('Student Information Sheet', formHtml);

  setTimeout(() => {
    const form = document.getElementById('studentInfoSheetForm');
    if (!form) return;

    
    
    
    function initWheelDatePicker() {
      const container = document.getElementById('sis_dob_container');
      const input = document.getElementById('sis_date_of_birth');
      const icon = document.getElementById('sis_dob_icon');
      const popover = document.getElementById('sis_dob_popover');
      const clearBtn = document.getElementById('sis_dob_clear');
      const doneBtn = document.getElementById('sis_dob_done');
      const monthCol = document.getElementById('sis_wheel_month');
      const dayCol = document.getElementById('sis_wheel_day');
      const yearCol = document.getElementById('sis_wheel_year');

      if (!container || !input || !popover || !monthCol || !dayCol || !yearCol) return;

      const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const currentYear = new Date().getFullYear();
      const startYear = 1970;
      const endYear = currentYear;
      const YEARS = [];
      for (let y = startYear; y <= endYear; y++) {
        YEARS.push(y);
      }

      
      let selMonth = 4; 
      let selDay = 25;
      let selYear = 2008;

      const rawVal = input.value?.trim();
      if (rawVal) {
        const isoMatch = rawVal.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
        const parts = rawVal.match(/([a-zA-Z]+)\s+(\d{1,2}),?\s+(\d{4})/);
        if (isoMatch) {
          selYear = parseInt(isoMatch[1], 10);
          selMonth = Math.max(0, Math.min(11, parseInt(isoMatch[2], 10) - 1));
          selDay = parseInt(isoMatch[3], 10);
        } else if (parts) {
          const mIdx = MONTHS.findIndex(m => m.toLowerCase() === parts[1].slice(0, 3).toLowerCase());
          if (mIdx !== -1) selMonth = mIdx;
          selDay = parseInt(parts[2], 10) || selDay;
          selYear = parseInt(parts[3], 10) || selYear;
        } else {
          const parsed = new Date(rawVal);
          if (!isNaN(parsed.getTime())) {
            selYear = parsed.getFullYear();
            selMonth = parsed.getMonth();
            selDay = parsed.getDate();
          }
        }
      }

      const ROW_H = 44;

      function getDaysInMonth(year, month) {
        return new Date(year, month + 1, 0).getDate();
      }

      function renderMonths() {
        monthCol.innerHTML = MONTHS.map((m, idx) => `
          <div class="wheel-item ${idx === selMonth ? 'active' : ''}" data-idx="${idx}">${m}</div>
        `).join('');
      }

      function renderDays() {
        const maxDays = getDaysInMonth(selYear, selMonth);
        if (selDay > maxDays) selDay = maxDays;
        let html = '';
        for (let d = 1; d <= maxDays; d++) {
          html += `<div class="wheel-item ${d === selDay ? 'active' : ''}" data-val="${d}">${d}</div>`;
        }
        dayCol.innerHTML = html;
      }

      function renderYears() {
        yearCol.innerHTML = YEARS.map((y) => `
          <div class="wheel-item ${y === selYear ? 'active' : ''}" data-val="${y}">${y}</div>
        `).join('');
      }

      function updateActiveClasses() {
        monthCol.querySelectorAll('.wheel-item').forEach((el, i) => {
          el.classList.toggle('active', i === selMonth);
        });
        dayCol.querySelectorAll('.wheel-item').forEach((el) => {
          const v = parseInt(el.getAttribute('data-val'), 10);
          el.classList.toggle('active', v === selDay);
        });
        yearCol.querySelectorAll('.wheel-item').forEach((el) => {
          const v = parseInt(el.getAttribute('data-val'), 10);
          el.classList.toggle('active', v === selYear);
        });
      }

      function updateInput() {
        input.value = `${MONTHS[selMonth]} ${selDay}, ${selYear}`;
        const ageInput = document.getElementById('sis_age');
        if (ageInput) {
          const today = new Date();
          let computedAge = today.getFullYear() - selYear;
          const mDiff = today.getMonth() - selMonth;
          if (mDiff < 0 || (mDiff === 0 && today.getDate() < selDay)) computedAge -= 1;
          if (computedAge >= 10 && computedAge <= 99) {
            ageInput.value = String(computedAge);
          }
        }
      }

      function scrollToValues(smooth = false) {
        const behavior = smooth ? 'smooth' : 'auto';
        monthCol.scrollTo({ top: selMonth * ROW_H, behavior });
        dayCol.scrollTo({ top: (selDay - 1) * ROW_H, behavior });
        const yIdx = YEARS.indexOf(selYear);
        if (yIdx !== -1) {
          yearCol.scrollTo({ top: yIdx * ROW_H, behavior });
        }
      }

      
      renderMonths();
      renderDays();
      renderYears();

      
      let scrollTimerM, scrollTimerD, scrollTimerY;

      monthCol.addEventListener('scroll', () => {
        clearTimeout(scrollTimerM);
        scrollTimerM = setTimeout(() => {
          const idx = Math.max(0, Math.min(MONTHS.length - 1, Math.round(monthCol.scrollTop / ROW_H)));
          if (idx !== selMonth) {
            selMonth = idx;
            renderDays();
            updateActiveClasses();
            updateInput();
            dayCol.scrollTo({ top: (selDay - 1) * ROW_H, behavior: 'auto' });
          }
        }, 60);
      });

      dayCol.addEventListener('scroll', () => {
        clearTimeout(scrollTimerD);
        scrollTimerD = setTimeout(() => {
          const maxDays = getDaysInMonth(selYear, selMonth);
          const day = Math.max(1, Math.min(maxDays, Math.round(dayCol.scrollTop / ROW_H) + 1));
          if (day !== selDay) {
            selDay = day;
            updateActiveClasses();
            updateInput();
          }
        }, 60);
      });

      yearCol.addEventListener('scroll', () => {
        clearTimeout(scrollTimerY);
        scrollTimerY = setTimeout(() => {
          const idx = Math.max(0, Math.min(YEARS.length - 1, Math.round(yearCol.scrollTop / ROW_H)));
          const year = YEARS[idx];
          if (year && year !== selYear) {
            selYear = year;
            renderDays();
            updateActiveClasses();
            updateInput();
            dayCol.scrollTo({ top: (selDay - 1) * ROW_H, behavior: 'auto' });
          }
        }, 60);
      });

      
      monthCol.addEventListener('click', (e) => {
        const item = e.target.closest('.wheel-item');
        if (!item) return;
        const idx = parseInt(item.getAttribute('data-idx'), 10);
        if (!isNaN(idx)) {
          selMonth = idx;
          monthCol.scrollTo({ top: selMonth * ROW_H, behavior: 'smooth' });
          renderDays();
          updateActiveClasses();
          updateInput();
          dayCol.scrollTo({ top: (selDay - 1) * ROW_H, behavior: 'auto' });
        }
      });

      dayCol.addEventListener('click', (e) => {
        const item = e.target.closest('.wheel-item');
        if (!item) return;
        const val = parseInt(item.getAttribute('data-val'), 10);
        if (!isNaN(val)) {
          selDay = val;
          dayCol.scrollTo({ top: (selDay - 1) * ROW_H, behavior: 'smooth' });
          updateActiveClasses();
          updateInput();
        }
      });

      yearCol.addEventListener('click', (e) => {
        const item = e.target.closest('.wheel-item');
        if (!item) return;
        const val = parseInt(item.getAttribute('data-val'), 10);
        if (!isNaN(val)) {
          selYear = val;
          const yIdx = YEARS.indexOf(selYear);
          yearCol.scrollTo({ top: yIdx * ROW_H, behavior: 'smooth' });
          renderDays();
          updateActiveClasses();
          updateInput();
          dayCol.scrollTo({ top: (selDay - 1) * ROW_H, behavior: 'auto' });
        }
      });

      
      function openPopover() {
        popover.style.display = 'block';
        setTimeout(() => {
          scrollToValues(false);
          updateActiveClasses();
          if (!input.value) updateInput();
        }, 20);
      }

      function closePopover() {
        popover.style.display = 'none';
      }

      input.addEventListener('click', (e) => {
        e.stopPropagation();
        if (popover.style.display === 'none' || !popover.style.display) {
          openPopover();
        } else {
          closePopover();
        }
      });

      if (icon) {
        icon.addEventListener('click', (e) => {
          e.stopPropagation();
          if (popover.style.display === 'none' || !popover.style.display) {
            openPopover();
          } else {
            closePopover();
          }
        });
      }

      if (doneBtn) {
        doneBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          updateInput();
          closePopover();
        });
      }

      if (clearBtn) {
        clearBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          input.value = '';
          closePopover();
        });
      }

      const outsideClickHandler = (e) => {
        if (!container.contains(e.target)) {
          closePopover();
        }
      };
      document.addEventListener('click', outsideClickHandler);

      
      form.addEventListener('submit', () => {
        document.removeEventListener('click', outsideClickHandler);
      }, { once: true });
    }

    initWheelDatePicker();

    const normNamePart = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.+$/, '');
    const validateRegisteredStudentName = () => {
      const fEl = document.getElementById('sis_first_name');
      const mEl = document.getElementById('sis_middle_name');
      const lEl = document.getElementById('sis_last_name');
      const sEl = document.getElementById('sis_suffix');
      const errBox = document.getElementById('sis_name_mismatch_msg');

      const fVal = fEl?.value?.trim() || '';
      const mVal = mEl?.value?.trim() || '';
      const lVal = lEl?.value?.trim() || '';
      const sRaw = sEl?.value?.trim() || '';
      const sVal = sRaw.toLowerCase() === 'none' ? '' : sRaw;
      const combined = [fVal, mVal, lVal, sVal].filter(Boolean).join(' ');

      const expFirst = normNamePart(expectedRegisteredName.firstName);
      const expMiddle = normNamePart(expectedRegisteredName.middleName);
      const expLast = normNamePart(expectedRegisteredName.lastName);
      const expSuffix = normNamePart(expectedRegisteredName.suffix);
      const expFull = normNamePart(expectedRegisteredName.fullName);

      let errMsg = '';
      let firstBad = false;
      let lastBad = false;
      let midBad = false;
      let sufBad = false;

      if (!fVal || !lVal) {
        errMsg = 'Both First Name and Last Name are required.';
        firstBad = !fVal;
        lastBad = !lVal;
      } else if (/[0-9]/.test(fVal) || /[0-9]/.test(lVal) || (mVal && /[0-9]/.test(mVal))) {
        errMsg = 'Student name cannot contain numbers. Letters only.';
        firstBad = /[0-9]/.test(fVal);
        lastBad = /[0-9]/.test(lVal);
        midBad = Boolean(mVal && /[0-9]/.test(mVal));
      } else if (expFull && expFull !== 'guest') {
        const gotFirst = normNamePart(fVal);
        const gotMiddle = normNamePart(mVal);
        const gotLast = normNamePart(lVal);
        const gotSuffix = normNamePart(sVal);
        const gotFull = normNamePart(combined);

        let matches = false;
        if (expFirst && expLast) {
          const firstOk = gotFirst === expFirst;
          const lastOk = gotLast === expLast;
          let midOk = true;
          if (expMiddle && gotMiddle) {
            midOk = gotMiddle === expMiddle
              || (gotMiddle.length === 1 && expMiddle.startsWith(gotMiddle))
              || (expMiddle.length === 1 && gotMiddle.startsWith(expMiddle));
          }
          let sufOk = true;
          if (expSuffix && gotSuffix) {
            sufOk = gotSuffix === expSuffix;
          }
          matches = (firstOk && lastOk && midOk && sufOk) || (gotFull === expFull);
          if (!matches) {
            firstBad = !firstOk;
            lastBad = !lastOk;
            midBad = !midOk;
            sufBad = !sufOk;
          }
        } else {
          matches = gotFull === expFull;
          if (!matches) {
            firstBad = true;
            lastBad = true;
          }
        }

        if (!matches) {
          const displayExp = expectedRegisteredName.fullName || [expectedRegisteredName.firstName, expectedRegisteredName.middleName, expectedRegisteredName.lastName, expectedRegisteredName.suffix].filter(Boolean).join(' ');
          errMsg = `Entered name does not match your registered account name (${displayExp}). You must enter your own registered first and last name to proceed.`;
        }
      }

      if (fEl) fEl.style.borderColor = firstBad ? '#ef4444' : '';
      if (lEl) lEl.style.borderColor = lastBad ? '#ef4444' : '';
      if (mEl) mEl.style.borderColor = midBad ? '#ef4444' : '';
      if (sEl) sEl.style.borderColor = sufBad ? '#ef4444' : '';
      if (errBox) {
        if (errMsg) {
          errBox.innerHTML = `<i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i>${sanitizeHTML(errMsg)}`;
          errBox.style.display = 'block';
        } else {
          errBox.textContent = '';
          errBox.style.display = 'none';
        }
      }

      return {
        valid: !errMsg,
        error: errMsg,
        firstName: fVal,
        middleName: mVal,
        lastName: lVal,
        suffix: sVal,
        fullName: combined,
        focusEl: firstBad ? fEl : (lastBad ? lEl : (midBad ? mEl : (sufBad ? sEl : fEl)))
      };
    };

    ['sis_first_name', 'sis_last_name', 'sis_middle_name', 'sis_suffix'].forEach((fieldId) => {
      document.getElementById(fieldId)?.addEventListener('input', () => {
        validateRegisteredStudentName();
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('sisSubmitBtn');
      const resetSubmitBtn = () => {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Information Sheet';
        }
      };

      const nameCheck = validateRegisteredStudentName();
      if (!nameCheck.valid) {
        showToast(nameCheck.error, 'warning');
        nameCheck.focusEl?.focus();
        resetSubmitBtn();
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';
      }

      const payload = {
        first_name: nameCheck.firstName,
        middle_name: nameCheck.middleName,
        last_name: nameCheck.lastName,
        suffix: nameCheck.suffix,
        name: nameCheck.fullName,
        date_of_birth: document.getElementById('sis_date_of_birth')?.value?.trim(),
        age: document.getElementById('sis_age')?.value?.trim(),
        sex: document.getElementById('sis_sex')?.value?.trim(),
        civil_status: document.getElementById('sis_civil_status')?.value?.trim(),
        place_of_birth: document.getElementById('sis_place_of_birth')?.value?.trim(),
        father_name: document.getElementById('sis_father_name')?.value?.trim(),
        mother_name: document.getElementById('sis_mother_name')?.value?.trim(),
        guardian_name: document.getElementById('sis_guardian_name')?.value?.trim(),
        permanent_address: document.getElementById('sis_permanent_address')?.value?.trim(),
        email_address: document.getElementById('sis_email_address')?.value?.trim(),
        cellphone_number: document.getElementById('sis_cellphone_number')?.value?.trim(),
        religion: document.getElementById('sis_religion')?.value?.trim(),
        allergies: document.getElementById('sis_allergies')?.value?.trim(),
        hobbies: document.getElementById('sis_hobbies')?.value?.trim(),
        extracurricular_activities: document.getElementById('sis_extracurricular_activities')?.value?.trim(),
        self_description_word: document.getElementById('sis_self_description_word')?.value?.trim(),
        memorable_subject: document.getElementById('sis_memorable_subject')?.value?.trim(),
        career_path: document.getElementById('sis_career_path')?.value?.trim(),
        life_philosophy: document.getElementById('sis_life_philosophy')?.value?.trim(),
        abroad_plans: document.getElementById('sis_abroad_plans')?.value?.trim(),
        dreams_ambitions: document.getElementById('sis_dreams_ambitions')?.value?.trim(),
        ambition_plan: document.getElementById('sis_ambition_plan')?.value?.trim(),
        immersion_expectations: document.getElementById('sis_immersion_expectations')?.value?.trim()
      };

      if (payload.cellphone_number && /[a-zA-Z]/.test(payload.cellphone_number)) {
        showToast('Cellphone number cannot contain letters. Numbers only.', 'warning');
        resetSubmitBtn();
        return;
      }

      try {
        const submitUser = window.currentUser || activeUser || {};
        const submitProfile = submitUser.config?.sections?.Profile || {};
        const submitBody = {
          ...payload,
          actorUsername: submitUser.username || '',
          actorRole: submitUser.role || 'student',
          actorId: submitUser.id || submitUser.userId || null,
          actorEmail: submitUser.email || submitProfile.email || payload.email_address || '',
          username: submitUser.username || '',
          userId: submitUser.id || submitUser.userId || null,
          lrn: submitUser.lrn || submitProfile.lrn || ''
        };
        const res = await fetch('api/student-info-sheet.php', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(submitBody)
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          showToast(data.error || 'Failed to save Information Sheet.', 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Information Sheet';
          }
          return;
        }

        
        window.__studentInfoSheetComplete = true;
        window.__studentInfoSheetData = data?.data?.sheet || payload;

        const currentActive = window.currentUser || {};
        if (currentActive.username) {
          sessionStorage.setItem(`__studentInfoSheetComplete_${currentActive.username}`, 'true');
        }

        if (currentActive.config?.sections?.Profile) {
          if (payload.name) currentActive.config.sections.Profile.fullName = payload.name;
          if (payload.permanent_address) currentActive.config.sections.Profile.address = payload.permanent_address;
          if (payload.email_address) currentActive.config.sections.Profile.email = payload.email_address;
          if (payload.cellphone_number) currentActive.config.sections.Profile.contact = payload.cellphone_number;
          if (payload.guardian_name) currentActive.config.sections.Profile.guardian = payload.guardian_name;
          if (payload.date_of_birth) currentActive.config.sections.Profile.dob = payload.date_of_birth;
          if (payload.place_of_birth) currentActive.config.sections.Profile.place_of_birth = payload.place_of_birth;
          if (payload.age) currentActive.config.sections.Profile.age = payload.age;
          if (payload.sex) currentActive.config.sections.Profile.sex = payload.sex;
          if (payload.civil_status) currentActive.config.sections.Profile.civil_status = payload.civil_status;
        }

        if (currentActive.username && currentActive.config?.sections?.Profile) {
          try {
            const storageKey = `capstone_student_profile_${currentActive.username}`;
            localStorage.setItem(storageKey, JSON.stringify(currentActive.config.sections.Profile));
            const rawSession = sessionStorage.getItem('user');
            if (rawSession) {
              const parsed = JSON.parse(rawSession);
              if (payload.name) parsed.displayName = payload.name;
              if (payload.name) parsed.fullName = payload.name;
              if (parsed.config?.sections?.Profile) {
                parsed.config.sections.Profile = currentActive.config.sections.Profile;
              }
              sessionStorage.setItem('user', JSON.stringify(parsed));
            }
          } catch (e) {}
        }

        showToast('Student Information Sheet submitted successfully!', 'success');
        closeModal();

        
        const alertBanner = document.querySelector('.student-info-sheet-alert');
        if (alertBanner) {
          alertBanner.style.transition = 'opacity 0.3s ease, height 0.3s ease';
          alertBanner.style.opacity = '0';
          setTimeout(() => alertBanner.remove(), 300);
        }

        
        const pending = window.__pendingGatedSection;
        window.__pendingGatedSection = null;
        if (pending && window.navigateToSection) {
          window.navigateToSection(pending);
        } else if (window.renderDashboard) {
          window.renderDashboard();
        }

      } catch (err) {
        console.warn('[StudentInfoSheet] Network error, checking offline fallback:', err);
        if (!isOnline()) {
          try {
            const localId = 'sis_' + Date.now();
            await saveToQueue(STORES.STUDENT_QUEUE, {
              localId,
              ...payload,
              type: 'student_info_sheet',
              savedAt: new Date().toISOString()
            });
            window.__studentInfoSheetComplete = true;
            window.__studentInfoSheetData = payload;
            showToast('You are offline. Student Information Sheet saved locally and queued for auto-sync.', 'info');
            closeModal();
            if (window.renderDashboard) window.renderDashboard();
            return;
          } catch (offlineErr) {}
        }
        showToast('Network error while saving Student Information Sheet. Please check connection.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Information Sheet';
        }
      }
    });
  }, 120);
}
window.openStudentInfoSheetModal = openStudentInfoSheetModal;



export async function viewStudentInfoSheet(studentId, studentName = 'Student', meta = {}) {
  openModal(`Student Information Sheet - ${sanitizeHTML(studentName)}`, `
    <div style="padding:20px; text-align:center;">
      <i class="fa-solid fa-spinner fa-spin" style="font-size:24px; color:#2563eb;"></i>
      <p style="margin-top:8px; font-size:14.5px; color:#64748b;">Loading student information sheet...</p>
    </div>
  `);

  try {
    const viewerUser = window.currentUser || {};
    const params = new URLSearchParams();
    if (studentId !== undefined && studentId !== null && String(studentId).trim() !== '') {
      params.set('studentId', String(studentId).trim());
    }
    if (studentName && studentName !== 'Student') {
      params.set('studentName', String(studentName).trim());
    }
    if (meta && meta.lrn) {
      params.set('lrn', String(meta.lrn).trim());
    }
    if (meta && meta.username) {
      params.set('username', String(meta.username).trim());
    }
    if (meta && meta.email) {
      params.set('email', String(meta.email).trim());
    }
    if (viewerUser.username) params.set('actorUsername', String(viewerUser.username));
    if (viewerUser.role) params.set('actorRole', String(viewerUser.role));
    if (viewerUser.id || viewerUser.userId) params.set('actorId', String(viewerUser.id || viewerUser.userId));
    const res = await fetch(`api/student-info-sheet.php?${params.toString()}`, {
      method: 'GET',
      credentials: 'include'
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.data?.exists) {
      openModal(`Student Information Sheet - ${sanitizeHTML(studentName)}`, `
        <div style="padding:24px; text-align:center;">
          <div style="font-size:36px; color:#f59e0b; margin-bottom:8px;"><i class="fa-solid fa-triangle-exclamation"></i></div>
          <h4 style="margin:0 0 6px 0; font-size:16px;">Not Yet Submitted</h4>
          <p style="margin:0 0 16px 0; font-size:14.5px; color:#64748b;">This student has not yet completed and submitted their official Student Information Sheet.</p>
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
        </div>
      `);
      return;
    }

    const s = data.data.sheet;
    const sheetDisplayName = s.name || studentName;
    const viewHtml = `
      <div style="max-height:75vh; overflow-y:auto; padding:4px 6px;">
        <div id="studentInfoSheetPrintContent" data-student-name="${sanitizeHTML(sheetDisplayName)}" style="display:flex; flex-direction:column; gap:16px;">
          <div class="sis-print-card" style="background:var(--c-surface-alt, #f8fafc); border:1px solid var(--c-border, #e2e8f0); border-radius:10px; padding:14px 16px; display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
            <div>
              <h4 style="margin:0; font-size:16px; color:var(--c-text, #1e293b); font-weight:700;">${sanitizeHTML(sheetDisplayName)}</h4>
              <span style="font-size:13.5px; color:var(--c-text-muted, #64748b);">Submitted: ${sanitizeHTML(s.submitted_at || 'Recorded')}</span>
            </div>
            <button type="button" class="btn btn-secondary btn-small sis-no-print" onclick="window.printStudentInfoSheet()" style="display:inline-flex; align-items:center; gap:6px; font-size:13.5px;">
              <i class="fa-solid fa-print"></i> Print
            </button>
          </div>

          <div class="sis-print-card" style="border:1px solid var(--c-border, #e2e8f0); border-radius:10px; padding:16px; background:var(--c-surface, #ffffff);">
            <h5 style="margin:0 0 10px 0; font-size:14.5px; font-weight:700; color:#1e3a8a;">I. PERSONAL &amp; FAMILY INFORMATION</h5>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px; font-size:14px;">
              <div><strong>Date of Birth:</strong> ${sanitizeHTML(s.date_of_birth || 'N/A')}</div>
              <div><strong>Age:</strong> ${sanitizeHTML(s.age || 'N/A')}</div>
              <div><strong>Sex:</strong> ${sanitizeHTML(s.sex || 'N/A')}</div>
              <div><strong>Civil Status:</strong> ${sanitizeHTML(s.civil_status || 'N/A')}</div>
              <div><strong>Place of Birth:</strong> ${sanitizeHTML(s.place_of_birth || 'N/A')}</div>
              <div><strong>Father:</strong> ${sanitizeHTML(s.father_name || 'N/A')}</div>
              <div><strong>Mother:</strong> ${sanitizeHTML(s.mother_name || 'N/A')}</div>
              <div><strong>Guardian:</strong> ${sanitizeHTML(s.guardian_name || 'N/A')}</div>
              <div><strong>Email:</strong> ${sanitizeHTML(s.email_address || 'N/A')}</div>
              <div><strong>Cellphone:</strong> ${sanitizeHTML(s.cellphone_number || 'N/A')}</div>
              <div><strong>Religion:</strong> ${sanitizeHTML(s.religion || 'N/A')}</div>
              <div><strong>Allergies:</strong> ${sanitizeHTML(s.allergies || 'N/A')}</div>
              <div><strong>Hobbies:</strong> ${sanitizeHTML(s.hobbies || 'N/A')}</div>
              <div style="grid-column:1 / -1;"><strong>Address:</strong> ${sanitizeHTML(s.permanent_address || 'N/A')}</div>
            </div>
          </div>

          <div class="sis-print-card" style="border:1px solid var(--c-border, #e2e8f0); border-radius:10px; padding:16px; background:var(--c-surface, #ffffff);">
            <h5 style="margin:0 0 10px 0; font-size:14.5px; font-weight:700; color:#d97706;">II. REFLECTIONS &amp; IMMERSION PREPAREDNESS</h5>
            <div style="display:flex; flex-direction:column; gap:10px; font-size:14px;">
              <div><strong>Extra-curricular Activities:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.extracurricular_activities || 'None specified')}</p></div>
              <div><strong>One word or object describing yourself:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.self_description_word || 'None specified')}</p></div>
              <div><strong>Memorable subject/class &amp; why:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.memorable_subject || 'None specified')}</p></div>
              <div><strong>Career path:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.career_path || 'None specified')}</p></div>
              <div><strong>Philosophy in life:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.life_philosophy || 'None specified')}</p></div>
              <div><strong>Plans to go abroad:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.abroad_plans || 'None specified')}</p></div>
              <div><strong>Dreams &amp; ambitions:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.dreams_ambitions || 'None specified')}</p></div>
              <div><strong>Plan to achieve goals:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.ambition_plan || 'None specified')}</p></div>
              <div><strong>Immersion expectations &amp; apprehensions:</strong><p style="margin:2px 0 0 0; color:var(--c-text-muted, #475569);">${sanitizeHTML(s.immersion_expectations || 'None specified')}</p></div>
            </div>
          </div>

          <div class="sis-no-print" style="display:flex; justify-content:flex-end; padding-top:6px;">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
          </div>
        </div>
      </div>
    `;

    openModal(`Student Information Sheet - ${sanitizeHTML(studentName)}`, viewHtml);

  } catch (err) {
    showToast('Failed to load Student Information Sheet.', 'error');
    closeModal();
  }
}

export function printStudentInfoSheet() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const source = document.getElementById('studentInfoSheetPrintContent');
  if (!source) {
    window.print();
    return;
  }

  const clone = source.cloneNode(true);
  clone.removeAttribute('id');
  clone.querySelectorAll('.sis-no-print, button').forEach(el => el.remove());

  const studentName = source.getAttribute('data-student-name') || 'Student';
  const printedDate = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const printDocHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Student Information Sheet - ${sanitizeHTML(studentName)}</title>
  <style>
    @page { size: portrait; margin: 12mm; }
    :root {
      --c-surface: #ffffff;
      --c-surface-alt: #f8fafc;
      --c-border: #cbd5e1;
      --c-text: #0f172a;
      --c-text-muted: #475569;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 13px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sis-doc-header {
      text-align: center;
      margin-bottom: 14px;
      border-bottom: 2px solid #182f4c;
      padding-bottom: 10px;
    }
    .sis-doc-sub {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      color: #64748b;
      letter-spacing: 0.05em;
    }
    .sis-doc-school {
      font-size: 16px;
      font-weight: 800;
      color: #182f4c;
      margin: 2px 0;
    }
    .sis-doc-title {
      font-size: 13.5px;
      font-weight: 700;
      color: #0f172a;
      margin-top: 3px;
      text-transform: uppercase;
    }
    .sis-doc-date {
      font-size: 11px;
      color: #64748b;
      margin-top: 3px;
    }
    .sis-print-card {
      break-inside: avoid;
      page-break-inside: avoid;
      background: #ffffff !important;
      color: #0f172a !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 8px !important;
      padding: 12px 14px !important;
      margin-bottom: 12px;
    }
    h4, h5 { color: #0f172a; }
    p, span, div { color: inherit; }
  </style>
</head>
<body>
  <div class="sis-doc-header">
    <div class="sis-doc-sub">Republic of the Philippines &bull; Department of Education</div>
    <div class="sis-doc-school">TAGOLOAN SENIOR HIGH SCHOOL</div>
    <div class="sis-doc-title">Student Information Sheet — Work Immersion</div>
    <div class="sis-doc-date">Printed: ${sanitizeHTML(printedDate)}</div>
  </div>
  ${clone.outerHTML}
</body>
</html>`;

  try {
    let iframe = document.getElementById('sisPrintFrame');
    if (iframe) iframe.remove();
    iframe = document.createElement('iframe');
    iframe.id = 'sisPrintFrame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed; right:0; bottom:0; width:0; height:0; border:0; opacity:0; pointer-events:none;';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!frameDoc || !iframe.contentWindow) {
      throw new Error('Print frame unavailable');
    }
    frameDoc.open();
    frameDoc.write(printDocHtml);
    frameDoc.close();

    const cleanupFrame = () => {
      try {
        const el = document.getElementById('sisPrintFrame');
        if (el) el.remove();
      } catch (e) {}
    };

    iframe.contentWindow.addEventListener('afterprint', cleanupFrame, { once: true });
    setTimeout(cleanupFrame, 15000);
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (printErr) {
        cleanupFrame();
        showToast('Unable to open print dialog.', 'error');
      }
    }, 120);
    return;
  } catch (e) {}

  let printArea = document.getElementById('sisPrintArea');
  if (!printArea) {
    printArea = document.createElement('div');
    printArea.id = 'sisPrintArea';
    document.body.appendChild(printArea);
  }
  const headerEl = document.createElement('div');
  headerEl.style.cssText = 'text-align:center; margin-bottom:14px; border-bottom:2px solid #182f4c; padding-bottom:10px;';
  headerEl.innerHTML = `
    <div style="font-size:12px; font-weight:700; text-transform:uppercase; color:#64748b; letter-spacing:0.05em;">Republic of the Philippines &bull; Department of Education</div>
    <div style="font-size:16px; font-weight:800; color:#182f4c; margin:2px 0;">TAGOLOAN SENIOR HIGH SCHOOL</div>
    <div style="font-size:13.5px; font-weight:700; color:#0f172a; margin-top:4px; text-transform:uppercase;">Student Information Sheet — Work Immersion</div>
    <div style="font-size:11.5px; color:#64748b; margin-top:4px;">Printed: ${sanitizeHTML(printedDate)}</div>
  `;
  printArea.innerHTML = '';
  printArea.appendChild(headerEl);
  printArea.appendChild(clone);

  const cleanup = () => {
    try {
      document.body.classList.remove('printing-student-info-sheet');
      const area = document.getElementById('sisPrintArea');
      if (area) area.remove();
    } catch (e) {}
  };

  document.body.classList.remove('admin-printing');
  document.body.classList.add('printing-student-info-sheet');
  window.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(cleanup, 4000);
  setTimeout(() => {
    try {
      window.print();
    } catch (err) {
      cleanup();
      showToast('Unable to open print dialog.', 'error');
    }
  }, 60);
}
window.printStudentInfoSheet = printStudentInfoSheet;
window.viewStudentInfoSheet = viewStudentInfoSheet;




window.openStudentReflectionModal = async function() {
  const renderedHours = getStudentRenderedHours(studentState?.attendanceRecords || [], window.__studentPortfolioData);
  const isUnlocked = renderedHours >= 80;
  openModal('Student Work Immersion Reflection', '<p class="p-4 text-slate-500">Loading your reflection...</p>');
  try {
    const res = await fetch('api/reflection.php');
    const json = await res.json();
    const existingText = json?.data?.reflectionText || '';

    openModal('Student Work Immersion Reflection', `
      <form id="studentReflectionForm" class="space-y-4" style="max-width: 650px;">
        <p class="text-sm text-slate-600">
          Write your overall reflection on your Work Immersion experience at your host partner company.
          Discuss the skills you acquired, challenges overcome, professional values learned, and how this prepared you for your future career or higher education.
        </p>
        ${!isUnlocked ? `
          <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px 14px; font-size:14px; color:#92400e;">
            <i class="fa-solid fa-lock mr-1"></i>
            <strong>Locked:</strong> My Reflection can only be edited once you have rendered at least 80 immersion hours (${renderedHours} / 80h completed).
          </div>
        ` : ''}
        <div class="form-group">
          <label class="text-xs font-bold text-slate-700">My Reflection Essay</label>
          <textarea id="studentReflectionText" rows="9" class="w-full mt-1 p-3 border rounded-lg text-sm text-slate-800 leading-relaxed" ${!isUnlocked ? 'disabled readonly style="background:#f1f5f9; color:#64748b; cursor:not-allowed;"' : ''} placeholder="${isUnlocked ? 'During my immersion, I learned...' : `Locked until 80 hours rendered (${renderedHours}/80h).`}" required>${sanitizeHTML(existingText)}</textarea>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px;">
          <small class="text-xs text-slate-400">Included in your final digital portfolio submission.</small>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn ${isUnlocked ? 'btn-primary' : 'btn-secondary'}" ${!isUnlocked ? 'disabled style="cursor:not-allowed; opacity:0.65;"' : ''}><i class="fa-solid ${isUnlocked ? 'fa-floppy-disk' : 'fa-lock'} mr-1"></i> ${isUnlocked ? 'Save Reflection' : 'Locked (Requires 80h)'}</button>
          </div>
        </div>
      </form>
    `);

    setTimeout(() => {
      const form = document.getElementById('studentReflectionForm');
      if (!form) return;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (getStudentRenderedHours(studentState?.attendanceRecords || [], window.__studentPortfolioData) < 80) {
          showToast('My Reflection is locked until you have rendered at least 80 immersion hours.', 'warning');
          return;
        }
        const text = document.getElementById('studentReflectionText')?.value?.trim();
        if (!text) {
          showToast('Please write your reflection before saving.', 'warning');
          return;
        }
        try {
          const saveRes = await fetch('api/reflection.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reflectionText: text })
          });
          const saveJson = await saveRes.json();
          if (saveJson?.success) {
            showToast('Reflection saved successfully.', 'success');
            closeModal();
            if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
          } else {
            showToast(saveJson?.error || 'Failed to save reflection.', 'error');
          }
        } catch (err) {
          showToast('Network error saving reflection.', 'error');
        }
      });
    }, 100);
  } catch (e) {
    showToast('Failed to load reflection.', 'error');
    closeModal();
  }
};




window.openPortfolioCompletenessModal = async function() {
  openModal('Digital Portfolio Completeness Check', '<p class="p-4 text-slate-500">Auditing your immersion portfolio...</p>');
  try {
    const res = await fetch('api/portfolio.php?check=1');
    const json = await res.json();
    if (!json?.success) {
      showToast(json?.error || 'Unable to check portfolio.', 'error');
      closeModal();
      return;
    }

    const data = json.data;
    const pct = data.completenessPercent || 0;
    const checklist = data.checklist || [];

    openModal('Digital Portfolio Completeness Check', `
      <div style="max-width: 680px; font-size: 14.5px;">
        <div style="background: linear-gradient(135deg, #1e3a8a 0%, #1e293b 100%); color: #fff; padding: 18px 20px; border-radius: 12px; margin-bottom: 16px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <h4 style="margin:0; font-size:16px; font-weight:700;">Portfolio Readiness Score</h4>
              <p style="margin:4px 0 0 0; font-size:13.5px; color:#93c5fd;">${data.completedCount} of ${data.totalCount} mandatory requirements fulfilled</p>
            </div>
            <div style="font-size:26px; font-weight:800; color:#60a5fa;">${pct}%</div>
          </div>
          <div style="background:rgba(255,255,255,0.2); border-radius:999px; height:8px; margin-top:12px; overflow:hidden;">
            <div style="background:${pct >= 100 ? '#10b981' : pct >= 70 ? '#3b82f6' : '#f59e0b'}; height:100%; width:${pct}%; transition:width 0.4s ease;"></div>
          </div>
        </div>

        <div style="max-height: 380px; overflow-y: auto; padding-right: 4px; display:flex; flex-direction:column; gap:8px;">
          ${checklist.map(item => `
            <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 14px; border:1px solid ${item.complete ? '#bbf7d0' : '#fde68a'}; background:${item.complete ? '#f0fdf4' : '#fffbeb'}; border-radius:8px;">
              <div style="display:flex; align-items:center; gap:10px;">
                <i class="fa-solid ${item.complete ? 'fa-circle-check text-green-600' : 'fa-circle-exclamation text-amber-500'}" style="font-size:16px;"></i>
                <div>
                  <strong style="color:#1e293b; font-size:14.5px;">${sanitizeHTML(item.item)}</strong>
                  <p style="margin:2px 0 0 0; font-size:13.5px; color:#64748b;">${sanitizeHTML(item.detail)}</p>
                </div>
              </div>
              <span class="badge ${item.complete ? 'badge-success' : 'badge-warning'}" style="font-size:13px; padding:3px 10px; border-radius:999px;">
                ${item.complete ? 'Ready' : 'Pending'}
              </span>
            </div>
          `).join('')}
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:18px; padding-top:12px; border-top:1px solid #e2e8f0;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
          <button type="button" class="btn btn-primary" onclick="window.downloadOfficialPortfolioPdf()">
            <i class="fa-solid fa-file-arrow-down mr-1"></i> Download PDF Portfolio
          </button>
        </div>
      </div>
    `);
  } catch (err) {
    showToast('Failed to audit portfolio completeness.', 'error');
    closeModal();
  }
};




if (typeof window.downloadOfficialPortfolioPdf !== 'function') {
  window.downloadOfficialPortfolioPdf = async function(triggerBtn = null) {
    try {
      await import('./actions/studentPortfolioActions.js?v=20261209_v29');
      if (typeof window.downloadOfficialPortfolioPdf === 'function') {
        return window.downloadOfficialPortfolioPdf(triggerBtn);
      }
    } catch (err) {
      console.error('Portfolio PDF loader error:', err);
      showToast('Failed to load Official DepEd Portfolio PDF generator.', 'error');
    }
  };
}




window.openStudentJobDescriptionModal = async function() {
  openModal('Workplace Job Description', '<p class="p-4 text-slate-500">Loading job description...</p>');
  try {
    const res = await fetch('api/job-description.php');
    const json = await res.json();
    const jd = json?.data || {};

    openModal('Workplace Job Description', `
      <div style="max-width: 600px; font-size: 15px;">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:16px; margin-bottom:14px;">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:12px;">
            <div>
              <span style="font-size:13px; color:#64748b; font-weight:600; text-transform:uppercase;">Host Company</span>
              <strong style="display:block; color:#1e293b; margin-top:2px;">${sanitizeHTML(jd.companyName || 'Assigned Partner')}</strong>
            </div>
            <div>
              <span style="font-size:13px; color:#64748b; font-weight:600; text-transform:uppercase;">Designated Position / Role</span>
              <strong style="display:block; color:#2563eb; margin-top:2px;">${sanitizeHTML(jd.jobTitle || 'Immersion Trainee')}</strong>
            </div>
          </div>
          <div>
            <span style="font-size:13px; color:#64748b; font-weight:600; text-transform:uppercase;">Duties & Responsibilities</span>
            <div style="margin-top:6px; color:#334155; line-height:1.5; white-space:pre-wrap; background:#fff; padding:12px; border:1px solid #cbd5e1; border-radius:8px;">
              ${sanitizeHTML(jd.jobDescription || 'Standard Work Immersion technical assignments and hands-on workplace responsibilities as designated by host partner supervisor.')}
            </div>
          </div>
        </div>
        <div style="display:flex; justify-content:flex-end;">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
        </div>
      </div>
    `);
  } catch (err) {
    showToast('Failed to load job description.', 'error');
    closeModal();
  }
};




window.openAbsenceExplanationModal = function(absenceDate = '') {
  const defaultDate = absenceDate || new Date().toISOString().split('T')[0];
  openModal('Submit Absence Explanation', `
    <form id="absenceExplanationForm" class="space-y-4" style="max-width:550px;">
      <p class="text-sm text-slate-600">
        You were marked absent on <strong>${sanitizeHTML(defaultDate)}</strong>. Under DepEd Work Immersion guidelines, all absences must be explained with a valid reason to determine make-up hours.
      </p>
      <div class="form-group">
        <label class="text-xs font-bold text-slate-700">Date of Absence</label>
        <input type="date" id="absenceDateInput" class="w-full mt-1 p-2 border rounded" value="${sanitizeHTML(defaultDate)}" required readonly />
      </div>
      <div class="form-group">
        <label class="text-xs font-bold text-slate-700">Detailed Reason for Absence</label>
        <textarea id="absenceReasonText" rows="4" class="w-full mt-1 p-2.5 border rounded text-sm text-slate-800" placeholder="State reason (e.g. Medical illness with doctor certificate, family emergency, severe weather)..." required></textarea>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary"><i class="fa-solid fa-paper-plane mr-1"></i> Submit Reason</button>
      </div>
    </form>
  `);

  setTimeout(() => {
    const form = document.getElementById('absenceExplanationForm');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const date = document.getElementById('absenceDateInput')?.value?.trim();
      const reason = document.getElementById('absenceReasonText')?.value?.trim();
      if (!reason) {
        showToast('Please provide a detailed reason.', 'warning');
        return;
      }
      try {
        const res = await fetch('api/absence-detection.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'explain', absenceDate: date, reason })
        });
        const json = await res.json();
        if (json?.success) {
          showToast('Absence explanation submitted to your teacher coordinator.', 'success');
          closeModal();
        } else {
          showToast(json?.error || 'Failed to submit explanation.', 'error');
        }
      } catch (err) {
        showToast('Network error submitting explanation.', 'error');
      }
    });
  }, 100);
};


export { showNeedHelpModal };
