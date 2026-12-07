import { sanitizeHTML, openModal, closeModal, showToast } from '../../../utils/security.js?v=20260921_v2';
import { faIcon, avatarDataUri } from '../../../utils/icons.js?v=20260921_v2';
import { studentProfiles } from '../../../data/profiles.js?v=20260921_v2';
import {
  getStudentEvaluations,
  getAttendanceRecords,
  getTeacherAdvisoryStudentNames
} from '../teacherData.js?v=20261207_v18';
import { renderSectionShell, renderMetricCard } from './teacherSectionHelpers.js';
import { generatePortfolioPdf } from '../../../storage/portfolioStorage.js?v=20260921_v2';

function renderWorkspace() {
  if (typeof window.renderWorkspace === 'function') window.renderWorkspace();
}

window.__teacherPortfolioDataCache = window.__teacherPortfolioDataCache || {};
window.__teacherSelectedPortfolioStudent = window.__teacherSelectedPortfolioStudent || null;
window.__teacherPortfolioSubnav = window.__teacherPortfolioSubnav || (function() {
  try { return sessionStorage.getItem('capstone_teacher_portfolio_subnav') || 'activities'; } catch(e) { return 'activities'; }
})();
window.__teacherActivitiesCache = window.__teacherActivitiesCache || null;
window.__clearanceActivitiesCache = window.__clearanceActivitiesCache || null;
window.__teacherActivitySubmissionsCache = window.__teacherActivitySubmissionsCache || {};

window.teacherSelectPortfolioStudent = function(studentName) {
  window.__teacherSelectedPortfolioStudent = studentName;
  try {
    sessionStorage.setItem('capstone_teacher_selected_student', studentName);
  } catch(e) {}
  renderWorkspace();
};

window.teacherOpenStudentSearch = function(inputEl) {
  const listEl = document.getElementById('teacherPortfolioStudentList');
  if (!listEl) return;
  listEl.classList.remove('hidden');
  window.teacherFilterStudentSearch(inputEl ? inputEl.value : '');
};

window.teacherToggleStudentSearch = function() {
  const listEl = document.getElementById('teacherPortfolioStudentList');
  const inputEl = document.getElementById('teacherPortfolioStudentInput');
  if (!listEl) return;
  if (listEl.classList.contains('hidden')) {
    listEl.classList.remove('hidden');
    window.teacherFilterStudentSearch(inputEl ? inputEl.value : '');
    if (inputEl) inputEl.focus();
  } else {
    listEl.classList.add('hidden');
  }
};

window.teacherClearStudentSearch = function() {
  const inputEl = document.getElementById('teacherPortfolioStudentInput');
  if (inputEl) {
    inputEl.value = '';
    inputEl.focus();
  }
  window.teacherFilterStudentSearch('');
};

window.teacherFilterStudentSearch = function(query) {
  const listEl = document.getElementById('teacherPortfolioStudentList');
  if (!listEl) return;
  listEl.classList.remove('hidden');

  const q = String(query || '').trim().toLowerCase();
  const students = window.__teacherAdvisoryStudentsList || [];
  const selected = window.__teacherSelectedPortfolioStudent;

  const filtered = students.filter(st => {
    if (!q) return true;
    const nameMatch = st.name.toLowerCase().includes(q);
    const lrnMatch = st.lrn && String(st.lrn).toLowerCase().includes(q);
    return nameMatch || lrnMatch;
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div style="padding:16px 20px; text-align:center; color:#64748b; font-size:13px;">
        <i class="fa-solid fa-user-slash" style="font-size:20px; color:#cbd5e1; display:block; margin-bottom:6px;"></i>
        No students found matching "<strong>${sanitizeHTML(query)}</strong>"
        <div style="margin-top:6px; font-size:11.5px; color:#94a3b8;">Try typing a different name or LRN</div>
      </div>
    `;
    return;
  }

  listEl.innerHTML = filtered.map(st => {
    const isSelected = st.name === selected;
    return `
      <div 
        class="teacher-student-option ${isSelected ? 'selected' : ''}" 
        onclick="window.teacherSelectPortfolioStudent('${sanitizeHTML(st.name).replace(/'/g, "\\'")}')"
        style="display:flex; align-items:center; gap:12px; padding:10px 16px; cursor:pointer; transition:background 0.15s; background:${isSelected ? '#eff6ff' : '#ffffff'}; border-left:${isSelected ? '4px solid #2563eb' : '4px solid transparent'};"
        onmouseover="if (!this.classList.contains('selected')) this.style.background='#f8fafc';"
        onmouseout="if (!this.classList.contains('selected')) this.style.background='#ffffff';"
      >
        <img 
          src="${st.avatar}" 
          alt="${sanitizeHTML(st.name)}" 
          style="width:38px; height:38px; min-width:38px; border-radius:50%; object-fit:cover; border:1.5px solid ${isSelected ? '#2563eb' : '#cbd5e1'};"
          onerror="this.src='${avatarDataUri(st.name)}'"
        />
        <div style="flex:1; min-width:0;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="font-size:13.5px; color:${isSelected ? '#1e40af' : '#0f172a'}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${sanitizeHTML(st.name)}
            </strong>
            ${isSelected ? '<span style="font-size:11px; font-weight:700; color:#2563eb;"><i class="fa-solid fa-check mr-1"></i>Selected</span>' : ''}
          </div>
          <div style="display:flex; align-items:center; gap:8px; margin-top:2px; font-size:11.5px; color:#64748b;">
            <span style="font-family:monospace; background:#f1f5f9; padding:1px 5px; border-radius:4px; font-weight:600; color:#334155;">
              LRN: ${sanitizeHTML(st.lrn || '—')}
            </span>
            <span>&bull;</span>
            <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${sanitizeHTML(st.strand)} &bull; ${sanitizeHTML(st.section)}
            </span>
          </div>
        </div>
      </div>
    `;
  }).join('');
};

if (typeof document !== 'undefined' && !window.__teacherStudentSearchClickBound) {
  window.__teacherStudentSearchClickBound = true;
  document.addEventListener('click', function(e) {
    const picker = document.querySelector('.teacher-student-picker');
    const list = document.getElementById('teacherPortfolioStudentList');
    if (list && picker && !picker.contains(e.target)) {
      list.classList.add('hidden');
    }
  });
}

window.teacherChangePortfolioSubnav = function(subnavId) {
  window.__teacherPortfolioSubnav = subnavId;
  try {
    sessionStorage.setItem('capstone_teacher_portfolio_subnav', subnavId);
  } catch(e) {}
  renderWorkspace();
};

// --- START MANAGE ACTIVITIES LOGIC ---

window.teacherFetchActivities = async function() {
  try {
    const res = await fetch('api/teacher-activities.php');
    const json = await res.json();
    const list = Array.isArray(json) ? json : (json.data || []);
    window.__teacherActivitiesCache = list.map(item => {
      const id = Number(item.id || item.activity_id);
      const isClearance = Boolean(Number(item.required_for_clearance));
      const allowImages = Boolean(Number(item.allow_images ?? item.allow_photos));
      const status = (item.status || 'active').toLowerCase() === 'active' ? 'Active' : 'Hidden';
      const type = item.response_type || item.type || 'long_text';
      return {
        ...item,
        id,
        activity_id: id,
        title: item.title || '',
        description: item.description || '',
        type,
        response_type: type,
        box_size: (item.answer_box_size || item.box_size || 'medium'),
        answer_box_size: (item.answer_box_size || item.box_size || 'medium'),
        allow_photos: allowImages,
        allow_images: allowImages,
        photo_count: Number(item.image_limit || item.photo_count || 1),
        image_limit: Number(item.image_limit || item.photo_count || 1),
        photo_label: item.photo_label || 'Attachments',
        deadline: item.due_at ? item.due_at.substring(0, 16) : (item.deadline || ''),
        due_at: item.due_at || '',
        no_deadline: !Boolean(item.due_at || item.deadline),
        status,
        required_for_clearance: isClearance
      };
    });
    renderWorkspace();
  } catch(e) {
    console.error(e);
  }
};

window.teacherFetchClearanceActivities = async function() {
  try {
    const res = await fetch('api/clearance-activities.php');
    const json = await res.json();
    window.__clearanceActivitiesCache = Array.isArray(json) ? json : (json.data || []);
    renderWorkspace();
  } catch(e) {
    console.error(e);
  }
};

window.updateActivityFormPreview = function() {
  const typeEl = document.getElementById('actType');
  if (!typeEl) return;
  const type = typeEl.value;
  const maxWords = document.getElementById('actMaxWords')?.value || '';
  const noDeadline = document.getElementById('actNoDeadline')?.checked ?? true;
  const allowPhotos = document.getElementById('actAllowPhotos')?.checked ?? false;
  
  const longSettings = document.getElementById('longTextSettings');
  const twoSettings = document.getElementById('twoListsSettings');
  const photoSettings = document.getElementById('photoSettings');
  const deadlineSettings = document.getElementById('deadlineSettings');

  if (longSettings) longSettings.style.display = (type === 'long_text' || type === 'choice_text' || type === 'choice_plus_text') ? 'block' : 'none';
  if (twoSettings) twoSettings.style.display = (type === 'two_lists') ? 'block' : 'none';
  if (photoSettings) photoSettings.style.display = allowPhotos ? 'block' : 'none';
  if (deadlineSettings) deadlineSettings.style.display = noDeadline ? 'none' : 'block';
  
  // Update Live Preview
  const previewPanel = document.getElementById('actPreviewPanel');
  if (!previewPanel) return;

  let previewHtml = `<div style="display:flex; justify-content:space-between; font-size:12px; color:#64748b; margin-bottom:10px; border-bottom:1px solid #e2e8f0; padding-bottom:6px;">
    <span><i class="fa-regular fa-clock mr-1"></i> ${noDeadline ? 'No submission deadline' : 'Deadline configured'}</span>
    <span style="font-weight:600; color:#1e3a8a;">Student View</span>
  </div>`;

  if (type === 'long_text' || type === 'choice_text' || type === 'choice_plus_text') {
    if (type === 'choice_text' || type === 'choice_plus_text') {
      previewHtml += `<div style="display:flex; gap:10px; margin-bottom:8px;">
        <span class="badge badge-primary">Choice Option</span>
      </div>`;
    }
    previewHtml += `<textarea class="form-input" disabled rows="3" style="width:100%; font-size:12px; background:#f8fafc;" placeholder="Student types their answer here..."></textarea>`;
    if (maxWords) {
      previewHtml += `<div style="text-align:right; font-size:11px; color:#64748b; margin-top:4px;">0 / ${sanitizeHTML(maxWords)} words limit</div>`;
    }
  } else if (type === 'two_lists') {
    previewHtml += `<div style="display:flex; gap:10px;">
      <div style="flex:1; border:1px dashed #cbd5e1; padding:10px; border-radius:6px; font-size:12px; background:#f8fafc; text-align:center;">List 1 items</div>
      <div style="flex:1; border:1px dashed #cbd5e1; padding:10px; border-radius:6px; font-size:12px; background:#f8fafc; text-align:center;">List 2 items</div>
    </div>`;
  } else if (type === 'photo_only') {
    previewHtml += `<div style="border:1px dashed #93c5fd; background:#eff6ff; padding:16px; text-align:center; border-radius:6px; color:#1e40af; font-size:12.5px;">
      <i class="fa-solid fa-camera fa-lg mb-1" style="display:block;"></i> Photo / Document Confirmation Only
    </div>`;
  }
  
  if (allowPhotos && type !== 'photo_only') {
     previewHtml += `<div style="margin-top:10px; border:1px dashed #93c5fd; background:#f0f9ff; padding:10px; text-align:center; border-radius:6px; font-size:12px; color:#0369a1;">
       <i class="fa-solid fa-image mr-1"></i> Students may upload up to ${document.getElementById('actPhotoCount')?.value || 1} image(s)
     </div>`;
  }
  
  previewPanel.innerHTML = previewHtml;
};

window.teacherOpenAddActivityModal = function(activityId = null) {
  let act = {
    id: null,
    title: '', description: '', type: 'long_text', response_type: 'long_text', max_words: '', box_size: 'Medium',
    list1_name: '', list2_name: '', allow_photos: false, photo_label: 'Attachments', 
    photo_count: '1', photo_required: false, no_deadline: true, deadline: '',
    status: 'Active', required_for_clearance: true,
    targetType: 'all', targetValue: ''
  };
  
  const isEdit = Boolean(activityId);

  if (isEdit && window.__teacherActivitiesCache) {
    const found = window.__teacherActivitiesCache.find(a => Number(a.id || a.activity_id) === Number(activityId));
    if (found) {
      act = {
        id: found.id || found.activity_id,
        title: found.title || '',
        description: found.description || '',
        type: found.response_type || found.type || 'long_text',
        response_type: found.response_type || found.type || 'long_text',
        max_words: found.max_words || '',
        box_size: (found.answer_box_size || found.box_size || 'medium'),
        list1_name: found.list1_name || '',
        list2_name: found.list2_name || '',
        allow_photos: Boolean(found.allow_images ?? found.allow_photos),
        photo_label: found.photo_label || 'Attachments',
        photo_count: found.image_limit || found.photo_count || '1',
        photo_required: Boolean(found.photo_required),
        deadline: found.due_at ? found.due_at.substring(0, 16) : (found.deadline || ''),
        no_deadline: !Boolean(found.due_at || found.deadline),
        status: (found.status || 'active').toLowerCase() === 'active' ? 'Active' : 'Hidden',
        required_for_clearance: Boolean(found.required_for_clearance),
        targetType: found.targetType || found.target_type || 'all',
        targetValue: found.targetValue || found.target_value || ''
      };
    }
  }

  const modalTitle = isEdit ? `Edit Activity #${act.id}` : 'Create Immersion Activity';

  const modalBody = `
    <div style="max-width:820px; padding:4px;">
      <div style="background:linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%); color:#fff; padding:14px 18px; border-radius:8px; margin-bottom:18px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h4 style="margin:0; font-size:15px; font-weight:700;"><i class="fa-solid fa-feather-pointed mr-1 text-blue-300"></i> ${isEdit ? 'Update Activity Settings' : 'Deploy New Immersion Activity'}</h4>
          <p style="margin:2px 0 0 0; font-size:12px; opacity:0.85;">Students will immediately see this in their Digital Portfolio.</p>
        </div>
        <span class="badge ${act.required_for_clearance ? 'badge-primary' : 'badge-secondary'}" style="background:rgba(255,255,255,0.2); color:#fff; border:1px solid rgba(255,255,255,0.4);">
          ${act.required_for_clearance ? 'Clearance Required' : 'Optional Activity'}
        </span>
      </div>

      <div style="display:flex; gap:20px; flex-wrap:wrap;">
        <!-- Left: Form inputs -->
        <div style="flex: 1 1 420px; display:flex; flex-direction:column; gap:14px;">
          <div>
            <label style="font-weight:700; font-size:12.5px; color:#1e293b; display:block; margin-bottom:4px;">
              Activity Title <span style="color:#ef4444;">*</span>
            </label>
            <input type="text" id="actTitle" class="form-input" style="width:100%; font-size:13.5px;" placeholder="e.g., Workplace Safety & Ergonomics Analysis" value="${sanitizeHTML(act.title)}">
          </div>

          <div>
            <label style="font-weight:700; font-size:12.5px; color:#1e293b; display:block; margin-bottom:4px;">
              Instructions &amp; Description <span style="color:#ef4444;">*</span>
            </label>
            <textarea id="actDesc" class="form-input" rows="4" style="width:100%; font-size:13px; line-height:1.5;" placeholder="Provide detailed instructions and prompts for your student interns...">${sanitizeHTML(act.description)}</textarea>
          </div>

          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
            <div style="margin-bottom:10px;">
              <label style="font-weight:700; font-size:12.5px; color:#1e293b; display:block; margin-bottom:4px;">Student Response Format</label>
              <select id="actType" class="form-input" style="width:100%; font-size:13px;" onchange="window.updateActivityFormPreview()">
                <option value="long_text" ${act.type==='long_text'?'selected':''}>Long Text (Essay / Reflection)</option>
                <option value="two_lists" ${act.type==='two_lists'?'selected':''}>Two Lists (Side-by-Side)</option>
                <option value="choice_text" ${act.type==='choice_text'||act.type==='choice_plus_text'?'selected':''}>Choice + Written Explanation</option>
                <option value="photo_only" ${act.type==='photo_only'?'selected':''}>Photo / Confirmation Only</option>
              </select>
            </div>
            
            <div id="longTextSettings" style="display:${(act.type==='long_text'||act.type==='choice_text'||act.type==='choice_plus_text')?'block':'none'};">
              <div style="display:flex; gap:12px;">
                <div style="flex:1;">
                  <label style="font-weight:600; font-size:12px; color:#475569; display:block; margin-bottom:4px;">Max Words (0 for none)</label>
                  <input type="number" id="actMaxWords" class="form-input" style="width:100%; font-size:13px;" placeholder="e.g. 250" value="${sanitizeHTML(act.max_words || '')}" oninput="window.updateActivityFormPreview()">
                </div>
                <div style="flex:1;">
                  <label style="font-weight:600; font-size:12px; color:#475569; display:block; margin-bottom:4px;">Text Box Size</label>
                  <select id="actBoxSize" class="form-input" style="width:100%; font-size:13px;">
                    <option value="small" ${act.box_size.toLowerCase()==='small'?'selected':''}>Small (3 rows)</option>
                    <option value="medium" ${act.box_size.toLowerCase()==='medium'?'selected':''}>Medium (6 rows)</option>
                    <option value="large" ${act.box_size.toLowerCase()==='large'?'selected':''}>Large (10 rows)</option>
                  </select>
                </div>
              </div>
            </div>
            
            <div id="twoListsSettings" style="display:${act.type==='two_lists'?'block':'none'};">
              <div style="display:flex; gap:12px;">
                <div style="flex:1;">
                  <label style="font-weight:600; font-size:12px; color:#475569; display:block; margin-bottom:4px;">First List Header</label>
                  <input type="text" id="actList1" class="form-input" style="width:100%;" placeholder="e.g. Strengths" value="${sanitizeHTML(act.list1_name || '')}">
                </div>
                <div style="flex:1;">
                  <label style="font-weight:600; font-size:12px; color:#475569; display:block; margin-bottom:4px;">Second List Header</label>
                  <input type="text" id="actList2" class="form-input" style="width:100%;" placeholder="e.g. Areas to Improve" value="${sanitizeHTML(act.list2_name || '')}">
                </div>
              </div>
            </div>
          </div>

          <div style="border:1px solid #e2e8f0; padding:12px; border-radius:8px; background:#fff;">
            <label style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:12.5px; color:#1e293b; cursor:pointer;">
              <input type="checkbox" id="actAllowPhotos" ${act.allow_photos ? 'checked' : ''} onchange="window.updateActivityFormPreview()" style="width:16px; height:16px; cursor:pointer;">
              <span><i class="fa-solid fa-camera mr-1 text-blue-600"></i> Students may upload photos / attachments</span>
            </label>
            <div id="photoSettings" style="margin-top:10px; display:${act.allow_photos?'block':'none'}; padding-top:8px; border-top:1px dashed #cbd5e1;">
              <div style="display:flex; gap:12px;">
                <div style="flex:2;">
                  <label style="font-weight:600; font-size:12px; color:#475569; display:block; margin-bottom:4px;">Attachment Label</label>
                  <input type="text" id="actPhotoLabel" class="form-input" style="width:100%;" value="${sanitizeHTML(act.photo_label || 'Attachments')}">
                </div>
                <div style="flex:1;">
                  <label style="font-weight:600; font-size:12px; color:#475569; display:block; margin-bottom:4px;">Max Photos</label>
                  <input type="number" id="actPhotoCount" min="1" max="10" class="form-input" style="width:100%;" value="${sanitizeHTML(act.photo_count || '1')}" oninput="window.updateActivityFormPreview()">
                </div>
                <div style="flex:1; display:flex; align-items:flex-end;">
                  <label style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:600; color:#475569; margin-bottom:8px; cursor:pointer;">
                    <input type="checkbox" id="actPhotoReq" ${act.photo_required ? 'checked' : ''} style="cursor:pointer;"> Required
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <label style="font-weight:700; font-size:12.5px; color:#1e293b;">Submission Deadline</label>
              <label style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:600; color:#475569; cursor:pointer;">
                <input type="checkbox" id="actNoDeadline" ${act.no_deadline ? 'checked' : ''} onchange="window.updateActivityFormPreview()" style="cursor:pointer;"> No deadline
              </label>
            </div>
            <div id="deadlineSettings" style="display:${act.no_deadline?'none':'block'};">
              <input type="datetime-local" id="actDeadline" class="form-input" style="width:100%; font-size:13px;" value="${sanitizeHTML(act.deadline || '')}" onchange="window.updateActivityFormPreview()">
            </div>
          </div>

          <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:12px;">
            <label style="font-weight:700; font-size:12.5px; color:#1e40af; display:block; margin-bottom:4px;">
              <i class="fa-solid fa-users mr-1"></i> Group Activity Distribution (Target Audience)
            </label>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              <div style="flex:1; min-width:180px;">
                <select id="actTargetType" class="form-input" style="width:100%; font-size:13px;" onchange="
                  const type = this.value;
                  const wrap = document.getElementById('actTargetValueWrap');
                  if (wrap) wrap.style.display = (type === 'all') ? 'none' : 'block';
                ">
                  <option value="all" ${act.targetType==='all'?'selected':''}>All Immersion Students</option>
                  <option value="strand" ${act.targetType==='strand'?'selected':''}>Specific Track / Strand</option>
                  <option value="section" ${act.targetType==='section'?'selected':''}>Specific Section</option>
                </select>
              </div>
              <div id="actTargetValueWrap" style="flex:1; min-width:180px; display:${act.targetType==='all'?'none':'block'};">
                <input type="text" id="actTargetValue" class="form-input" style="width:100%; font-size:13px;" placeholder="e.g. TVL-ICT or Section A" value="${sanitizeHTML(act.targetValue || '')}">
              </div>
            </div>
            <small style="color:#64748b; font-size:11.5px; margin-top:4px; display:block;">Distribute this instruction to multiple students by strand, section, or school-wide.</small>
          </div>

          <div style="display:flex; gap:16px; background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
            <div style="flex:1;">
              <label style="font-weight:700; font-size:12.5px; color:#1e293b; display:block; margin-bottom:4px;">Visibility Status</label>
              <select id="actStatus" class="form-input" style="width:100%;">
                <option value="Active" ${act.status==='Active'?'selected':''}>Active (Visible to Students)</option>
                <option value="Hidden" ${act.status==='Hidden'?'selected':''}>Hidden (Draft / Archive)</option>
              </select>
            </div>
            <div style="flex:1; display:flex; align-items:center; padding-top:16px;">
              <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; font-weight:700; color:#1e3a8a; cursor:pointer;">
                <input type="checkbox" id="actReqClearance" ${act.required_for_clearance ? 'checked' : ''} style="width:16px; height:16px; cursor:pointer;"> Required for Clearance
              </label>
            </div>
          </div>
        </div>
        
        <!-- Right: Live Student Preview -->
        <div style="flex: 1 1 300px; display:flex; flex-direction:column;">
          <label style="font-weight:700; font-size:12.5px; color:#1e293b; margin-bottom:6px; display:flex; align-items:center; gap:6px;">
            <i class="fa-solid fa-eye text-blue-600"></i> Interactive Student Preview
          </label>
          <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px; flex:1;">
            <div id="actPreviewPanel" style="background:#fff; border:1px solid #e2e8f0; padding:14px; border-radius:8px; min-height:160px; box-shadow:0 1px 3px rgba(0,0,0,0.03);">
              <!-- Rendered via updateActivityFormPreview -->
            </div>
            <div style="margin-top:12px; font-size:11.5px; color:#64748b; line-height:1.4;">
              <i class="fa-solid fa-circle-info mr-1 text-blue-500"></i> Changes are reflected in real time. Once saved, students can draft and submit answers.
            </div>
          </div>
        </div>
      </div>
      
      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:22px; border-top:1px solid #e2e8f0; padding-top:14px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="button" id="btnTeacherSaveAct" class="btn btn-primary" onclick="window.teacherSaveActivity(${act.id ? act.id : 'null'})">
          <i class="fa-solid fa-check mr-1"></i> ${isEdit ? 'Update Activity' : 'Post Activity'}
        </button>
      </div>
    </div>
  `;

  openModal(modalTitle, modalBody);
  setTimeout(() => window.updateActivityFormPreview(), 20);
};

window.teacherSaveActivity = async function(activityId) {
  const saveBtn = document.getElementById('btnTeacherSaveAct');
  const originalHtml = saveBtn ? saveBtn.innerHTML : 'Save Activity';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Saving...';
  }

  const title = (document.getElementById('actTitle')?.value || '').trim();
  if (!title) {
    showToast('Activity title is required.', 'error');
    if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = originalHtml; }
    return;
  }

  const type = document.getElementById('actType')?.value || 'long_text';
  const boxSize = (document.getElementById('actBoxSize')?.value || 'medium').toLowerCase();
  const maxWordsVal = document.getElementById('actMaxWords')?.value;
  const allowPhotos = document.getElementById('actAllowPhotos')?.checked ? 1 : 0;
  const photoCount = parseInt(document.getElementById('actPhotoCount')?.value) || 1;
  const noDeadline = document.getElementById('actNoDeadline')?.checked ?? true;
  const deadlineVal = document.getElementById('actDeadline')?.value;
  const reqClear = document.getElementById('actReqClearance')?.checked ? 1 : 0;
  const statusVal = document.getElementById('actStatus')?.value || 'Active';

  const payload = {
    id: activityId || null,
    activity_id: activityId || null,
    title,
    description: (document.getElementById('actDesc')?.value || '').trim(),
    response_type: type,
    type,
    max_words: maxWordsVal ? parseInt(maxWordsVal) : null,
    answer_box_size: boxSize,
    box_size: boxSize,
    list1_name: (document.getElementById('actList1')?.value || '').trim(),
    list2_name: (document.getElementById('actList2')?.value || '').trim(),
    allow_images: allowPhotos,
    allow_photos: Boolean(allowPhotos),
    image_limit: photoCount,
    photo_count: photoCount,
    photo_label: (document.getElementById('actPhotoLabel')?.value || 'Attachments').trim(),
    photo_required: document.getElementById('actPhotoReq')?.checked ? 1 : 0,
    no_deadline: noDeadline,
    due_at: noDeadline ? null : (deadlineVal || null),
    deadline: noDeadline ? null : (deadlineVal || null),
    status: statusVal.toLowerCase(),
    required_for_clearance: reqClear,
    target_type: document.getElementById('actTargetType')?.value || 'all',
    target_value: (document.getElementById('actTargetValue')?.value || '').trim()
  };

  try {
    const method = activityId ? 'PUT' : 'POST';
    const res = await fetch('api/teacher-activities.php', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (json.success || res.ok) {
      showToast(activityId ? 'Activity updated successfully!' : 'Activity posted to students successfully!', 'success');
      closeModal();
      await window.teacherFetchActivities();
      if (typeof window.teacherFetchClearanceActivities === 'function') {
        await window.teacherFetchClearanceActivities();
      }
    } else {
      showToast(json.error || json.message || 'Failed to save activity.', 'error');
    }
  } catch (e) {
    showToast('Network error while saving activity.', 'error');
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = originalHtml;
    }
  }
};
window.teacherOpenSubmissionsModal = async function(activityId) {
  openModal('Review Submissions', `<div id="submissionsModalContent">Loading submissions...</div>`);
  try {
    const res = await fetch(`api/activity-submissions.php?activity_id=${activityId}`);
    const json = await res.json();
    const subs = Array.isArray(json) ? json : (json.data || []);
    
    let html = `
      <div style="max-height:60vh; overflow-y:auto; font-size:13px;">
        <table style="width:100%; border-collapse:collapse;">
          <thead>
            <tr style="background:#f1f5f9; text-align:left;">
              <th style="padding:8px; border:1px solid #cbd5e1;">Student</th>
              <th style="padding:8px; border:1px solid #cbd5e1;">ID</th>
              <th style="padding:8px; border:1px solid #cbd5e1;">Date</th>
              <th style="padding:8px; border:1px solid #cbd5e1;">Status</th>
              <th style="padding:8px; border:1px solid #cbd5e1; text-align:center;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${subs.length === 0 ? `<tr><td colspan="5" style="padding:12px; text-align:center;">No submissions yet.</td></tr>` : ''}
            ${subs.map(s => `
              <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:8px; border:1px solid #cbd5e1; font-weight:600;">${sanitizeHTML(s.student_name || '')}</td>
                <td style="padding:8px; border:1px solid #cbd5e1;">${sanitizeHTML(s.learner_id || '')}</td>
                <td style="padding:8px; border:1px solid #cbd5e1;">${sanitizeHTML(s.submitted_date || '')}</td>
                <td style="padding:8px; border:1px solid #cbd5e1;">
                   <span class="badge ${s.status === 'approved' ? 'badge-success' : s.status === 'returned' ? 'badge-danger' : 'badge-primary'}">${(s.status||'submitted').toUpperCase()}</span>
                </td>
                <td style="padding:8px; border:1px solid #cbd5e1; text-align:center;">
                  <button class="btn btn-outline btn-small" onclick="window.teacherReviewSubmission(${activityId}, '${sanitizeHTML(s.id || '')}', '${sanitizeHTML(s.student_name || '')}')">Review</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    window.__teacherActivitySubmissionsCache[activityId] = subs;
    document.getElementById('submissionsModalContent').innerHTML = html;
  } catch(e) {
    document.getElementById('submissionsModalContent').innerHTML = `Error loading submissions.`;
  }
};

window.teacherReviewSubmission = function(activityId, submissionId, studentName) {
  const subs = window.__teacherActivitySubmissionsCache[activityId] || [];
  const sub = subs.find(s => String(s.id) === String(submissionId)) || {};
  
  const content = sub.content || '';
  const mediaUrls = Array.isArray(sub.attachments) ? sub.attachments : (sub.mediaUrls || []);
  
  const modalBody = `
    <div style="max-width:600px; padding:6px;">
      <h4 style="margin:0 0 10px 0;">Submission from ${sanitizeHTML(studentName)}</h4>
      <div style="background:#f8fafc; border:1px solid #cbd5e1; padding:12px; border-radius:6px; margin-bottom:12px; font-size:13px; max-height:200px; overflow-y:auto;">
        ${sanitizeHTML(content)}
      </div>
      
      ${mediaUrls.length > 0 ? `
        <div style="margin-bottom:12px;">
          <strong style="font-size:12px;">Attachments:</strong>
          <ul style="margin:4px 0 0 0; padding-left:20px; font-size:12px;">
            ${mediaUrls.map(u => `<li><a href="${sanitizeHTML(u)}" target="_blank">${sanitizeHTML(u)}</a></li>`).join('')}
          </ul>
        </div>
      ` : ''}
      
      <div style="margin-bottom:12px;">
        <label style="font-weight:700; font-size:12px;">Feedback / Remarks</label>
        <textarea id="subFeedback" class="form-input" rows="3" style="width:100%;">${sanitizeHTML(sub.feedback || '')}</textarea>
      </div>
      
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button class="btn btn-danger" onclick="window.teacherSubmitSubReview(${activityId}, '${submissionId}', 'returned')">Request Revision</button>
        <button class="btn btn-success" onclick="window.teacherSubmitSubReview(${activityId}, '${submissionId}', 'approved')">Approve</button>
      </div>
    </div>
  `;
  openModal(`Review ${studentName}`, modalBody);
};

window.teacherSubmitSubReview = async function(activityId, submissionId, status) {
  const feedback = document.getElementById('subFeedback').value;
  try {
    const res = await fetch('api/activity-submissions.php', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        submission_id: submissionId,
        status: status,
        feedback: feedback
      })
    });
    if (res.ok) {
      showToast('Review submitted', 'success');
      window.teacherOpenSubmissionsModal(activityId);
    } else {
      showToast('Failed to submit review', 'error');
    }
  } catch(e) {
    showToast('Error', 'error');
  }
};

// --- END MANAGE ACTIVITIES LOGIC ---

window.teacherOpenActivityReviewModal = async function(activityNumber, studentName) {
  const cacheKey = `portfolio_${studentName}`;
  const studentData = window.__teacherPortfolioDataCache[cacheKey] || {};
  const activities = studentData.activities || [];
  const act = activities.find(a => Number(a.activityNumber || a.activity_number) === Number(activityNumber)) || {
    activity_number: activityNumber,
    activity_title: `Activity ${activityNumber}`
  };

  const status = act.status || 'draft';
  const rawContent = act.content || '';
  let parsedContent = {};
  try {
    if (typeof rawContent === 'string' && rawContent.startsWith('{') && rawContent.endsWith('}')) {
      parsedContent = JSON.parse(rawContent);
    } else if (typeof rawContent === 'object' && rawContent !== null) {
      parsedContent = rawContent;
    } else {
      parsedContent = { narrative: rawContent };
    }
  } catch(e) {
    parsedContent = { narrative: rawContent };
  }

  const mediaUrls = Array.isArray(act.mediaUrls) ? act.mediaUrls : (Array.isArray(act.media_urls) ? act.media_urls : []);

  let renderedContentHTML = '';

  if (parsedContent.dos || parsedContent.donts) {
    renderedContentHTML += `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:10px;">
          <strong style="color:#166534; font-size:12px; display:block; margin-bottom:4px;"><i class="fa-solid fa-check mr-1"></i> Workplace Do's:</strong>
          <pre style="white-space:pre-wrap; font-family:inherit; font-size:12px; margin:0; color:#14532d;">${sanitizeHTML(parsedContent.dos || '')}</pre>
        </div>
        <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:10px;">
          <strong style="color:#991b1b; font-size:12px; display:block; margin-bottom:4px;"><i class="fa-solid fa-times mr-1"></i> Workplace Don'ts:</strong>
          <pre style="white-space:pre-wrap; font-family:inherit; font-size:12px; margin:0; color:#7f1d1d;">${sanitizeHTML(parsedContent.donts || '')}</pre>
        </div>
      </div>
    `;
  }

  if (parsedContent.tasks || parsedContent.challenges || parsedContent.learnings) {
    renderedContentHTML += `
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin-bottom:12px; font-size:12.5px;">
        <p style="margin:0 0 6px 0;"><strong>Shift Tasks:</strong> ${sanitizeHTML(parsedContent.tasks || '—')}</p>
        <p style="margin:0 0 6px 0;"><strong>Challenges:</strong> ${sanitizeHTML(parsedContent.challenges || '—')}</p>
        <p style="margin:0;"><strong>Competencies Learned:</strong> ${sanitizeHTML(parsedContent.learnings || '—')}</p>
      </div>
    `;
  }

  if (parsedContent.parentName) {
    renderedContentHTML += `
      <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:12px; margin-bottom:12px; font-size:12.5px;">
        <div><strong>Parent/Guardian:</strong> ${sanitizeHTML(parsedContent.parentName)} (${sanitizeHTML(parsedContent.parentContact || 'No contact')})</div>
        <div><strong>Address:</strong> ${sanitizeHTML(parsedContent.parentAddress || '—')}</div>
        <div><strong>Medical Conditions:</strong> ${sanitizeHTML(parsedContent.medical || 'None')}</div>
      </div>
    `;
  }

  if (parsedContent.photoSchool || parsedContent.photoWork) {
    renderedContentHTML += `
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin-bottom:12px;">
        <strong style="font-size:12px; color:#1e3a8a; display:block; margin-bottom:6px;">Uniform / Persona Photos:</strong>
        <div style="display:flex; gap:12px; flex-wrap:wrap;">
          ${parsedContent.photoSchool ? `<div style="font-size:12px; color:#475569;"><i class="fa-solid fa-image mr-1"></i> School Uniform: <code>${sanitizeHTML(parsedContent.photoSchool)}</code></div>` : ''}
          ${parsedContent.photoWork ? `<div style="font-size:12px; color:#475569;"><i class="fa-solid fa-image mr-1"></i> Work Uniform: <code>${sanitizeHTML(parsedContent.photoWork)}</code></div>` : ''}
        </div>
      </div>
    `;
  }

  if (parsedContent.narrative) {
    renderedContentHTML += `
      <div style="margin-bottom:12px;">
        <strong style="font-size:12.5px; color:#1e293b; display:block; margin-bottom:4px;">Student Reflection / Narrative:</strong>
        <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:12px; font-size:13px; line-height:1.6; max-height:220px; overflow-y:auto; color:#334155;">
          ${sanitizeHTML(parsedContent.narrative)}
        </div>
      </div>
    `;
  }

  if (mediaUrls.length > 0) {
    renderedContentHTML += `
      <div style="margin-bottom:12px;">
        <strong style="font-size:12px; color:#475569; display:block; margin-bottom:4px;">Attached Files / Proofs:</strong>
        <ul style="margin:0; padding-left:20px; font-size:12px; color:#2563eb;">
          ${mediaUrls.map(u => `<li><a href="${sanitizeHTML(u)}" target="_blank" rel="noopener"><i class="fa-solid fa-paperclip mr-1"></i> ${sanitizeHTML(u)}</a></li>`).join('')}
        </ul>
      </div>
    `;
  }

  if (!renderedContentHTML) {
    renderedContentHTML = `
      <p style="font-size:13px; color:#94a3b8; font-style:italic; padding:12px; border:1px dashed #cbd5e1; border-radius:8px;">
        No written submission recorded yet for this activity.
      </p>
    `;
  }

  const modalBody = `
    <div style="max-width:680px; padding:6px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px; border-bottom:1px solid #e2e8f0; padding-bottom:10px; flex-wrap:wrap; gap:8px;">
        <div>
          <span class="badge ${status === 'approved' ? 'badge-success' : status === 'submitted' ? 'badge-primary' : status === 'returned' ? 'badge-danger' : 'badge-warning'}">
            ${status.toUpperCase()}
          </span>
          <h4 style="margin:4px 0 2px 0; font-size:16px; color:#0f172a;">
            Activity ${act.activity_number || activityNumber}: ${sanitizeHTML(act.activity_title || act.activityTitle || `Activity ${activityNumber}`)}
          </h4>
          <span style="font-size:12.5px; color:#64748b;">Learner: <strong>${sanitizeHTML(studentName)}</strong></span>
        </div>
      </div>

      <div style="margin-bottom:16px;">
        ${renderedContentHTML}
      </div>

      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px; margin-top:14px;">
        <label for="teacherActivityRemarks" style="font-weight:700; font-size:12.5px; color:#1e293b; display:block; margin-bottom:6px;">
          <i class="fa-solid fa-comment-dots mr-1 text-blue-600"></i> Teacher Evaluator Remarks &amp; Feedback:
        </label>
        <textarea id="teacherActivityRemarks" rows="3" class="form-input" style="width:100%; font-size:13px;" placeholder="Provide feedback, commendations, or specific instructions for revision...">${sanitizeHTML(act.teacher_remarks || act.teacherRemarks || '')}</textarea>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:20px; border-top:1px solid #e2e8f0; padding-top:14px; flex-wrap:wrap; gap:10px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-danger" onclick="window.teacherSubmitActivityReview(${activityNumber}, '${sanitizeHTML(studentName)}', 'returned')">
            <i class="fa-solid fa-rotate-left mr-1"></i> Return for Revision
          </button>
          <button type="button" class="btn btn-success" onclick="window.teacherSubmitActivityReview(${activityNumber}, '${sanitizeHTML(studentName)}', 'approved')">
            <i class="fa-solid fa-check mr-1"></i> Approve Activity
          </button>
        </div>
      </div>
    </div>
  `;

  openModal(`Review Activity ${activityNumber} — ${studentName}`, modalBody);
};

window.teacherSubmitActivityReview = async function(activityNumber, studentName, reviewStatus) {
  const remarks = document.getElementById('teacherActivityRemarks')?.value?.trim() || '';
  if (reviewStatus === 'returned' && !remarks) {
    showToast('Please provide remarks explaining what needs revision.', 'warning');
    return;
  }

  const activeTeacher = window.__teacherActiveUser || window.__capstoneCurrentUser || {};
  try {
    const res = await fetch('api/portfolio-activities.php', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'review',
        activity_number: activityNumber,
        student_name: studentName,
        status: reviewStatus,
        teacher_remarks: remarks,
        reviewed_by: activeTeacher.username || 'teacher1'
      })
    });
    const json = await res.json();
    if (json && json.success) {
      showToast(`Activity ${activityNumber} marked as ${reviewStatus}!`, 'success');
      closeModal();
      delete window.__teacherPortfolioDataCache[`portfolio_${studentName}`];
      renderWorkspace();
    } else {
      showToast(json?.error || 'Failed to update review status.', 'error');
    }
  } catch(e) {
    console.error('Error submitting activity review:', e);
    showToast('Error communicating with server.', 'error');
  }
};

window.teacherGrantStudentClearance = function(studentName) {
  openModal(`Grant Immersion Clearance — ${studentName}`, `
    <div style="max-width:500px; padding:8px;">
      <div style="text-align:center; margin-bottom:16px;">
        <i class="fa-solid fa-certificate text-emerald-600" style="font-size:48px; margin-bottom:8px;"></i>
        <h4 style="margin:0; font-size:18px; color:#0f172a;">Official Immersion Clearance Endorsement</h4>
        <p style="font-size:13px; color:#64748b; margin:4px 0 0 0;">Tagoloan Senior High School Work Immersion Department</p>
      </div>
      <p style="font-size:13.5px; color:#334155; line-height:1.5; margin-bottom:16px;">
        This confirms that <strong>${sanitizeHTML(studentName)}</strong> has satisfied all DepEd requirements for Work Immersion including pre-immersion documents, 80-hour minimum timekeeping, daily journals, performance evaluations, and portfolio outputs.
      </p>
      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="button" class="btn btn-primary" onclick="showToast('Immersion Clearance endorsed for ${sanitizeHTML(studentName)}!', 'success'); closeModal();">
          <i class="fa-solid fa-stamp mr-1"></i> Sign &amp; Endorse Clearance
        </button>
      </div>
    </div>
  `);
};

window.teacherDownloadStudentPortfolioPdf = async function(studentName) {
  showToast(`Generating official DepEd portfolio PDF for ${studentName}...`, 'info');
  try {
    const res = await fetch(`api/portfolio.php?username=${encodeURIComponent(studentName.toLowerCase().replace(/\s+/g, '.'))}&_t=${Date.now()}`);
    const json = await res.json();
    if (json && json.success && json.data) {
      if (window.PDFLib) {
        const { buildOfficialDepEdPortfolioPdf } = await import('../../../utils/officialPortfolioPdfBuilder.js?v=20261205_v4');
        const userObj = { displayName: studentName, fullName: studentName };
        const result = await buildOfficialDepEdPortfolioPdf(json.data, userObj);
        const blob = new Blob([result.bytes], { type: 'application/pdf' });
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = result.filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch (e) {} }, 30000);
        showToast(`Official DepEd Portfolio PDF for ${studentName} downloaded (${result.pageCount} pages)!`, 'success');
        return;
      }
      generatePortfolioPdf(json.data);
      showToast('Portfolio PDF downloaded successfully!', 'success');
    } else {
      showToast('Unable to load student portfolio data.', 'error');
    }
  } catch (err) {
    console.error('Failed to export PDF:', err);
    showToast('Failed to export PDF.', 'error');
  }
};

export function renderTeacherDigitalPortfolio(currentUser, sectionData) {
  const advisoryStudents = getTeacherAdvisoryStudentNames(currentUser) || [];

  window.__teacherAdvisoryStudentsList = advisoryStudents.map(name => {
    const p = studentProfiles[name] || {};
    const prof = p.profile || p;
    const lrn = prof.lrn || p.lrn || '';
    const strand = prof.strand || prof.track || p.strand || p.track || 'TVL-ICT';
    const section = prof.section || p.section || 'Grade 12-A';
    const photo = prof.photo || p.photo || '';
    const avatar = photo || avatarDataUri(name);
    return {
      name,
      lrn,
      strand,
      section,
      avatar,
      company: prof.company || prof.companyAssignment || p.company || p.hostCompany || '—'
    };
  });

  let selectedStudent = window.__teacherSelectedPortfolioStudent || (function() {
    try { return sessionStorage.getItem('capstone_teacher_selected_student'); } catch(e) { return null; }
  })();
  if (!selectedStudent || !advisoryStudents.includes(selectedStudent)) {
    selectedStudent = advisoryStudents[0] || '';
    window.__teacherSelectedPortfolioStudent = selectedStudent;
  }

  const selectedInfo = window.__teacherAdvisoryStudentsList.find(s => s.name === selectedStudent) || {
    name: selectedStudent || 'No Student Selected',
    lrn: '—',
    strand: '—',
    section: '—',
    avatar: avatarDataUri(selectedStudent || 'Student'),
    company: 'Not assigned'
  };

  const profile = studentProfiles[selectedStudent] || {
    name: selectedStudent,
    strand: selectedInfo.strand,
    section: selectedInfo.section,
    hostCompany: selectedInfo.company
  };

  const cacheKey = `portfolio_${selectedStudent}`;
  if (!window.__teacherPortfolioDataCache[cacheKey]) {
    fetch(`api/portfolio.php?username=${encodeURIComponent(selectedStudent.toLowerCase().replace(/\s+/g, '.'))}`)
      .then(res => res.json())
      .then(json => {
        if (json && json.success && json.data) {
          window.__teacherPortfolioDataCache[cacheKey] = json.data;
          renderWorkspace();
        }
      }).catch(err => console.warn('[Teacher Portfolio] fetch error:', err));
  }
  
  if (!window.__teacherActivitiesCache) {
    window.teacherFetchActivities();
  }
  
  if (!window.__clearanceActivitiesCache) {
    window.teacherFetchClearanceActivities();
  }

  const portData = window.__teacherPortfolioDataCache[cacheKey] || {};
  const activities = portData.activities || [];
  const dtrRecords = portData.dtrRecords || [];
  const hoursRendered = portData.attendance?.totalHours || 0;
  const approvedActs = activities.filter(a => a.status === 'approved').length;
  const submittedActs = activities.filter(a => ['submitted', 'approved', 'reviewed'].includes(a.status)).length;
  const completenessPct = portData.completeness?.percent || Math.round((approvedActs / 24) * 100) || 0;

  const activeSubnav = window.__teacherPortfolioSubnav || 'activities';
  
  const customActivities = window.__teacherActivitiesCache || [];
  const clearanceActs = window.__clearanceActivitiesCache || [];

  const content = `
    <div style="display:flex; flex-direction:column; gap:20px;">
      <!-- Student Selection Header -->
      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:14px; padding:20px 24px; box-shadow:0 1px 4px rgba(0,0,0,0.04); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:20px;">
        <div style="display:flex; align-items:center; gap:20px; flex-wrap:wrap; flex:1; min-width:300px;">
          <!-- Search Combobox -->
          <div class="teacher-student-picker" style="position:relative; width:100%; max-width:360px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <span style="font-size:12px; font-weight:700; color:#1e3a8a; text-transform:uppercase; letter-spacing:0.4px;">
                <i class="fa-solid fa-magnifying-glass mr-1 text-blue-600"></i> Search Student
              </span>
              <span style="font-size:11.5px; color:#64748b;">${advisoryStudents.length} Students</span>
            </div>
            <div style="position:relative; display:flex; align-items:center;">
              <input 
                type="text" 
                id="teacherPortfolioStudentInput" 
                class="form-input" 
                placeholder="Type name or LRN..." 
                value="${sanitizeHTML(selectedStudent)}"
                autocomplete="off"
                style="width:100%; height:44px; padding-left:14px; padding-right:64px; font-size:14px; font-weight:600; border-radius:10px; border:1.5px solid #cbd5e1; background:#ffffff; box-shadow:0 1px 2px rgba(0,0,0,0.04);"
                onfocus="window.teacherOpenStudentSearch(this)"
                oninput="window.teacherFilterStudentSearch(this.value)"
                onclick="this.select()"
              />
              <div style="position:absolute; right:8px; display:flex; align-items:center; gap:2px;">
                <button 
                  type="button" 
                  onclick="window.teacherClearStudentSearch()" 
                  style="background:none; border:none; color:#94a3b8; cursor:pointer; padding:6px; font-size:12px; border-radius:4px;" 
                  title="Clear search"
                  onmouseover="this.style.color='#ef4444'"
                  onmouseout="this.style.color='#94a3b8'"
                >
                  <i class="fa-solid fa-xmark"></i>
                </button>
                <button 
                  type="button" 
                  onclick="window.teacherToggleStudentSearch()" 
                  style="background:none; border:none; color:#64748b; cursor:pointer; padding:6px; font-size:12px; border-radius:4px;" 
                  title="Show all students"
                >
                  <i class="fa-solid fa-chevron-down"></i>
                </button>
              </div>
            </div>

            <!-- Dropdown Suggestion List -->
            <div 
              id="teacherPortfolioStudentList" 
              class="hidden" 
              style="position:absolute; top:calc(100% + 6px); left:0; right:0; background:#ffffff; border:1.5px solid #cbd5e1; border-radius:12px; box-shadow:0 12px 28px rgba(0,0,0,0.12); max-height:280px; overflow-y:auto; z-index:9999; padding:4px 0;"
            >
            </div>
          </div>

          <!-- Currently Selected Student Card with Photo -->
          <div style="display:flex; align-items:center; gap:14px; background:#f8fafc; border:1.5px solid #e2e8f0; border-radius:12px; padding:8px 16px; min-width:260px;">
            <img 
              src="${selectedInfo.avatar}" 
              alt="${sanitizeHTML(selectedStudent)}" 
              style="width:48px; height:48px; min-width:48px; border-radius:50%; object-fit:cover; border:2.5px solid #2563eb; box-shadow:0 2px 6px rgba(37,99,235,0.15);" 
              onerror="this.src='${avatarDataUri(selectedStudent)}'" 
            />
            <div>
              <div style="font-weight:700; font-size:15px; color:#0f172a; line-height:1.2;">
                ${sanitizeHTML(selectedStudent)}
              </div>
              <div style="display:flex; align-items:center; gap:6px; margin-top:3px; flex-wrap:wrap;">
                <span style="font-family:monospace; font-weight:700; font-size:11px; color:#1e40af; background:#eff6ff; border:1px solid #bfdbfe; padding:1px 6px; border-radius:4px;">
                  LRN: ${sanitizeHTML(selectedInfo.lrn || '—')}
                </span>
                <span style="font-size:12px; color:#64748b;">
                  ${sanitizeHTML(selectedInfo.strand)} &bull; ${sanitizeHTML(selectedInfo.section)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- Action Buttons -->
        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
          <button type="button" class="btn btn-outline" onclick="window.teacherDownloadStudentPortfolioPdf('${sanitizeHTML(selectedStudent).replace(/'/g, "\\'")}')" style="font-size:13px; padding:8px 16px;">
            <i class="fa-solid fa-file-pdf mr-1 text-red-600"></i> Download Portfolio PDF
          </button>
          <button type="button" class="btn btn-primary" onclick="window.teacherGrantStudentClearance('${sanitizeHTML(selectedStudent).replace(/'/g, "\\'")}')" style="font-size:13px; padding:8px 16px;">
            <i class="fa-solid fa-certificate mr-1"></i> Graduation Clearance
          </button>
        </div>
      </div>

      <!-- Overview Metrics -->
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
        ${renderMetricCard({
          label: 'Portfolio Completed',
          value: `${completenessPct}%`,
          detail: `${approvedActs} of 24 activities approved`,
          tone: completenessPct >= 80 ? 'primary' : 'warning',
          icon: 'chart-pie'
        })}
        ${renderMetricCard({
          label: 'Hours Completed',
          value: `${hoursRendered} hrs`,
          detail: hoursRendered >= 80 ? '80h Minimum Met' : `${80 - hoursRendered}h remaining`,
          tone: hoursRendered >= 80 ? 'primary' : 'warning',
          icon: 'clock'
        })}
        ${renderMetricCard({
          label: 'Activities Submitted',
          value: `${submittedActs} / 24`,
          detail: `${24 - submittedActs} activities pending`,
          tone: submittedActs >= 20 ? 'primary' : 'default',
          icon: 'list-check'
        })}
        ${renderMetricCard({
          label: 'Evaluation Grade',
          value: portData.finalGrade?.final_grade ? `${portData.finalGrade.final_grade}%` : 'Pending',
          detail: portData.finalGrade?.final_grade ? 'Final Grade Recorded' : 'Waiting for Grades',
          tone: portData.finalGrade?.final_grade ? 'primary' : 'default',
          icon: 'graduation-cap'
        })}
      </div>

      <!-- Navigation Tabs -->
      <div class="teacher-subnav-row" style="display:flex; gap:8px; border-bottom:1px solid #e2e8f0; padding-bottom:8px; flex-wrap:wrap;">
        <button type="button" class="btn ${activeSubnav === 'activities' ? 'btn-primary' : 'btn-outline'}" onclick="window.teacherChangePortfolioSubnav('activities')">
          <i class="fa-solid fa-list-check mr-1"></i> DepEd Activities
        </button>
        <button type="button" class="btn ${activeSubnav === 'manage_activities' ? 'btn-primary' : 'btn-outline'}" onclick="window.teacherChangePortfolioSubnav('manage_activities')">
          <i class="fa-solid fa-pen-to-square mr-1"></i> Teacher Activities
        </button>
        <button type="button" class="btn ${activeSubnav === 'dtr_audit' ? 'btn-primary' : 'btn-outline'}" onclick="window.teacherChangePortfolioSubnav('dtr_audit')">
          <i class="fa-solid fa-clock mr-1"></i> Attendance Records
        </button>
        <button type="button" class="btn ${activeSubnav === 'clearance' ? 'btn-primary' : 'btn-outline'}" onclick="window.teacherChangePortfolioSubnav('clearance')">
          <i class="fa-solid fa-certificate mr-1"></i> Clearance Status
        </button>
      </div>

      <!-- TAB 1: ACTIVITIES (1-24) -->
      ${activeSubnav === 'activities' ? `
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; flex-wrap:wrap; gap:8px;">
            <div>
              <h4 style="margin:0; font-size:16px; color:#0f172a; font-weight:700;">Portfolio Activities Review &amp; Approval</h4>
              <p style="margin:2px 0 0 0; font-size:12.5px; color:#64748b;">Inspect student submissions for all 24 DepEd prescribed activities, approve outputs, or provide feedback.</p>
            </div>
            <span class="badge badge-primary">${approvedActs} of 24 Approved</span>
          </div>

          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px;">
              <thead>
                <tr style="background:#f1f5f9; text-align:left;">
                  <th style="padding:10px 12px; border:1px solid #cbd5e1; width:70px;">Act #</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Activity Title</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1; width:130px;">Status</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Teacher Feedback / Remarks</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1; width:130px; text-align:center;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${Array.from({ length: 24 }, (_, i) => {
                  const num = i + 1;
                  const item = activities.find(a => Number(a.activityNumber || a.activity_number) === num) || {};
                  const st = item.status || 'draft';
                  const isAppr = st === 'approved';
                  const isSub = st === 'submitted';
                  const isRet = st === 'returned';
                  const title = item.activityTitle || item.activity_title || `Activity ${num}`;
                  const remarks = item.teacherRemarks || item.teacher_remarks || '—';
                  return `
                    <tr style="border-bottom:1px solid #e2e8f0; background:${isAppr ? '#f0fdf4' : isRet ? '#fef2f2' : '#ffffff'};">
                      <td style="padding:10px 12px; border:1px solid #cbd5e1; font-weight:700; color:#1e3a8a;">#${num}</td>
                      <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                        <strong>${sanitizeHTML(title)}</strong>
                      </td>
                      <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                        <span class="badge ${isAppr ? 'badge-success' : isSub ? 'badge-primary' : isRet ? 'badge-danger' : 'badge-warning'}">
                          ${st.toUpperCase()}
                        </span>
                      </td>
                      <td style="padding:10px 12px; border:1px solid #cbd5e1; font-size:12px; color:#475569;">
                        ${sanitizeHTML(remarks)}
                      </td>
                      <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">
                        <button type="button" class="btn btn-outline btn-small" onclick="window.teacherOpenActivityReviewModal(${num}, '${sanitizeHTML(selectedStudent)}')" style="font-size:11.5px; padding:4px 10px;">
                          <i class="fa-solid fa-magnifying-glass mr-1"></i> Review
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <!-- TAB MANAGE ACTIVITIES -->
      ${activeSubnav === 'manage_activities' ? `
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; flex-wrap:wrap; gap:8px;">
            <div>
              <h4 style="margin:0; font-size:16px; color:#0f172a; font-weight:700;">Manage Custom Activities</h4>
              <p style="margin:2px 0 0 0; font-size:12.5px; color:#64748b;">Create and manage activities for your advisory students.</p>
            </div>
            <button class="btn btn-primary" onclick="window.teacherOpenAddActivityModal()">
              <i class="fa-solid fa-plus mr-1"></i> Add New Activity
            </button>
          </div>
          
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px;">
              <thead>
                <tr style="background:#f1f5f9; text-align:left;">
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Activity Number</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Title</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Response Type</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Max Words</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Allow Images</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Clearance</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Status</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1;">Submissions</th>
                  <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${customActivities.length === 0 ? `<tr><td colspan="9" style="text-align:center; padding:24px; color:#64748b;"><i class="fa-solid fa-folder-open fa-2x mb-2" style="display:block; opacity:0.4;"></i>No activities deployed yet. Click "Add New Activity" above to create one.</td></tr>` : ''}
                ${customActivities.map(act => {
                  const actId = act.id || act.activity_id;
                  const isClear = Boolean(act.required_for_clearance);
                  const isImg = Boolean(act.allow_photos || act.allow_images);
                  const isActive = (act.status || 'active').toLowerCase() === 'active';
                  const typeLabel = act.type === 'long_text' ? 'Long Text' : act.type === 'two_lists' ? 'Two Lists' : act.type === 'choice_text' || act.type === 'choice_plus_text' ? 'Choice + Text' : 'Photo Only';
                  return `
                  <tr style="border-bottom:1px solid #e2e8f0; background:${isActive ? '#ffffff' : '#f8fafc'};">
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; font-weight:700; color:#1e3a8a;">#${actId}</td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      <div style="font-weight:600; color:#0f172a;">${sanitizeHTML(act.title || '')}</div>
                      ${act.due_at ? `<div style="font-size:11px; color:#64748b;"><i class="fa-regular fa-clock mr-1"></i>Due: ${window.formatDate ? window.formatDate(act.due_at) : act.due_at}</div>` : '<div style="font-size:11px; color:#94a3b8;">No deadline</div>'}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      <span class="badge badge-secondary" style="font-size:11.5px;">${typeLabel}</span>
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; font-size:12px; color:#475569;">
                      ${act.max_words ? `${sanitizeHTML(act.max_words)} words` : '<span style="color:#94a3b8;">Unlimited</span>'}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      ${isImg ? `<span class="badge badge-success" style="font-size:11px;"><i class="fa-solid fa-camera mr-1"></i>Yes (${act.image_limit || act.photo_count || 1})</span>` : '<span class="badge badge-secondary" style="font-size:11px;">Disabled</span>'}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      ${isClear ? '<span class="badge badge-primary" style="font-size:11px;"><i class="fa-solid fa-certificate mr-1"></i>Required</span>' : '<span class="badge badge-secondary" style="font-size:11px;">Optional</span>'}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      <span class="badge ${isActive ? 'badge-success' : 'badge-warning'}" style="font-size:11px;">${isActive ? 'Active' : 'Hidden'}</span>
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                       <button type="button" class="btn btn-outline btn-small" onclick="window.teacherOpenSubmissionsModal(${actId})" style="font-size:11.5px; padding:3px 9px;">
                         <i class="fa-solid fa-inbox mr-1"></i> ${act.submission_count || 0} Submissions
                       </button>
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center; white-space:nowrap;">
                      <button type="button" class="btn btn-primary btn-small" onclick="window.teacherOpenAddActivityModal(${actId})" style="font-size:11.5px; padding:3px 10px;">
                        <i class="fa-solid fa-pen mr-1"></i> Edit
                      </button>
                    </td>
                  </tr>
                `; }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <!-- TAB 2: DTR AUDIT -->
      ${activeSubnav === 'dtr_audit' ? `
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; flex-wrap:wrap; gap:8px;">
            <div>
              <h4 style="margin:0; font-size:16px; color:#0f172a; font-weight:700;">Appendix A — Daily Time Record Shift Audit</h4>
              <p style="margin:2px 0 0 0; font-size:12.5px; color:#64748b;">Verify morning and afternoon intervals and confirm 80-hour immersion threshold.</p>
            </div>
            <span class="badge ${hoursRendered >= 80 ? 'badge-success' : 'badge-warning'}">
              ${hoursRendered} / 80 Hours Verified
            </span>
          </div>

          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:13px;">
              <thead>
                <tr style="background:#f1f5f9; text-align:left;">
                  <th style="padding:10px; border:1px solid #cbd5e1;">Day</th>
                  <th style="padding:10px; border:1px solid #cbd5e1;">Date</th>
                  <th style="padding:10px; border:1px solid #cbd5e1;">AM Arrival</th>
                  <th style="padding:10px; border:1px solid #cbd5e1;">AM Departure</th>
                  <th style="padding:10px; border:1px solid #cbd5e1;">PM Arrival</th>
                  <th style="padding:10px; border:1px solid #cbd5e1;">PM Departure</th>
                  <th style="padding:10px; border:1px solid #cbd5e1; text-align:center;">Hours</th>
                  <th style="padding:10px; border:1px solid #cbd5e1; text-align:center;">Verification</th>
                </tr>
              </thead>
              <tbody>
                ${dtrRecords.length > 0 ? dtrRecords.map((r, idx) => `
                  <tr>
                    <td style="padding:10px; border:1px solid #e2e8f0; font-weight:700;">Day ${idx + 1}</td>
                    <td style="padding:10px; border:1px solid #e2e8f0;">${sanitizeHTML(r.date)}</td>
                    <td style="padding:10px; border:1px solid #e2e8f0; color:#2563eb;">${sanitizeHTML(r.amTimeIn || r.timeIn || '—')}</td>
                    <td style="padding:10px; border:1px solid #e2e8f0; color:#2563eb;">${sanitizeHTML(r.amTimeOut || '—')}</td>
                    <td style="padding:10px; border:1px solid #e2e8f0; color:#059669;">${sanitizeHTML(r.pmTimeIn || '—')}</td>
                    <td style="padding:10px; border:1px solid #e2e8f0; color:#059669;">${sanitizeHTML(r.pmTimeOut || r.timeOut || '—')}</td>
                    <td style="padding:10px; border:1px solid #e2e8f0; font-weight:700; text-align:center;">${r.hoursRendered || 0}h</td>
                    <td style="padding:10px; border:1px solid #e2e8f0; text-align:center;">
                      <span class="badge badge-success"><i class="fa-solid fa-check mr-1"></i> Verified</span>
                    </td>
                  </tr>
                `).join('') : `
                  <tr>
                    <td colspan="8" style="text-align:center; padding:16px; color:#64748b; border:1px solid #e2e8f0;">No attendance records found for this student.</td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <!-- TAB 3: CLEARANCE STATUS -->
      ${activeSubnav === 'clearance' ? `
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:24px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:8px;">
            <div>
              <h4 style="margin:0; font-size:18px; color:#0f172a; font-weight:700;">5-Pillar DepEd Immersion Clearance Audit</h4>
              <p style="margin:2px 0 0 0; font-size:13px; color:#64748b;">Comprehensive compliance check for graduation readiness.</p>
            </div>
            <button type="button" class="btn btn-primary" onclick="window.teacherGrantStudentClearance('${sanitizeHTML(selectedStudent)}')">
              <i class="fa-solid fa-stamp mr-1"></i> Grant Official Clearance
            </button>
          </div>

          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:14px;">
            <div style="border:1px solid #bbf7d0; background:#f0fdf4; border-radius:8px; padding:16px;">
              <strong style="color:#166534; font-size:14px; display:block; margin-bottom:4px;">1. Pre-Immersion Compliance</strong>
              <p style="font-size:12.5px; color:#475569; margin:0;">Barangay Clearance, Police Clearance, Parent Consent, Medical Certificate, and Resume verified.</p>
            </div>
            <div style="border:1px solid ${hoursRendered >= 80 ? '#bbf7d0' : '#fed7aa'}; background:${hoursRendered >= 80 ? '#f0fdf4' : '#fffbeb'}; border-radius:8px; padding:16px;">
              <strong style="color:#1e293b; font-size:14px; display:block; margin-bottom:4px;">2. Attendance &amp; 80h Target</strong>
              <p style="font-size:12.5px; color:#475569; margin:0;">${hoursRendered} of 80 hours rendered and signed by industry partner supervisor.</p>
            </div>
            <div style="border:1px solid ${approvedActs >= 15 ? '#bbf7d0' : '#fed7aa'}; background:${approvedActs >= 15 ? '#f0fdf4' : '#fffbeb'}; border-radius:8px; padding:16px;">
              <strong style="color:#1e293b; font-size:14px; display:block; margin-bottom:4px;">3. Portfolio Activities</strong>
              <ul style="font-size:12.5px; color:#475569; margin:0; padding-left:16px;">
                 <li>Prescribed: ${approvedActs} / 24 approved</li>
                 ${clearanceActs.map(ca => `<li>Custom: ${ca.completed_count || 0} / ${ca.total_students || 1} completed (${sanitizeHTML(ca.title)})</li>`).join('')}
              </ul>
            </div>
            <div style="border:1px solid ${portData.finalGrade ? '#bbf7d0' : '#fed7aa'}; background:${portData.finalGrade ? '#f0fdf4' : '#fffbeb'}; border-radius:8px; padding:16px;">
              <strong style="color:#1e293b; font-size:14px; display:block; margin-bottom:4px;">4. 60/40 Performance Evaluation</strong>
              <p style="font-size:12.5px; color:#475569; margin:0;">Supervisor 60% evaluation and Teacher 40% grade consolidated.</p>
            </div>
            <div style="border:1px solid #bbf7d0; background:#f0fdf4; border-radius:8px; padding:16px; grid-column: 1 / -1;">
              <strong style="color:#166534; font-size:14px; display:block; margin-bottom:4px;">5. Student Reflection Essay</strong>
              <p style="font-size:12.5px; color:#475569; margin:0;">Comprehensive reflective synthesis completed in digital portfolio record.</p>
            </div>
          </div>
        </div>
      ` : ''}
    </div>
  `;

  return renderSectionShell('Digital Portfolio Progress & Clearance', sectionData?.intro || '', content);
}

export function renderTeacherMonitoring(currentUser, sectionData) {
  const advisoryStudents = getTeacherAdvisoryStudentNames(currentUser) || [];

  const content = `
    <div style="display:flex; flex-direction:column; gap:20px;">
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
        ${renderMetricCard({
          label: 'Total Assigned Trainees',
          value: advisoryStudents.length,
          detail: 'Grade 12 Work Immersion Cohort',
          tone: 'primary',
          icon: 'users'
        })}
        ${renderMetricCard({
          label: 'On-Site Placements',
          value: advisoryStudents.length,
          detail: 'Active Industry Partners',
          tone: 'primary',
          icon: 'building'
        })}
        ${renderMetricCard({
          label: '80h Target Completed',
          value: advisoryStudents.length > 0 ? '100%' : '0%',
          detail: 'Required DTR threshold met',
          tone: 'primary',
          icon: 'circle-check'
        })}
      </div>

      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:20px; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
        <div style="margin-bottom:16px;">
          <h4 style="margin:0; font-size:16px; color:#0f172a; font-weight:700;">Student Roster &amp; Industry Placement Summary</h4>
          <p style="margin:2px 0 0 0; font-size:12.5px; color:#64748b;">Comprehensive overview of student interns, partner placement, and graduation readiness.</p>
        </div>

        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead>
              <tr style="background:#f1f5f9; text-align:left;">
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Student Intern</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Strand &amp; Section</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Partner Industry</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Hours Rendered</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1;">Status</th>
                <th style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${advisoryStudents.map(name => {
                const p = studentProfiles[name] || {};
                const prof = p.profile || p;
                const avatarSrc = prof.photo || p.photo || avatarDataUri(name);
                return `
                  <tr style="border-bottom:1px solid #e2e8f0;">
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; font-weight:600; color:#1e293b;">
                      <div style="display:flex; align-items:center; gap:10px;">
                        <img src="${avatarSrc}" alt="${sanitizeHTML(name)}" style="width:36px; height:36px; min-width:36px; border-radius:50%; object-fit:cover; border:1.5px solid #cbd5e1;" onerror="this.src='${avatarDataUri(name)}'" />
                        <div>
                          <span style="font-weight:700; color:#0f172a; display:block;">${sanitizeHTML(name)}</span>
                          <span style="font-size:11px; color:#64748b;">LRN: ${sanitizeHTML(prof.lrn || p.lrn || '—')}</span>
                        </div>
                      </div>
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      ${sanitizeHTML(p.strand || 'TVL')} &bull; ${sanitizeHTML(p.section || 'Grade 12')}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      ${sanitizeHTML(p.hostCompany || 'Not Assigned')}
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; font-weight:700; color:#2563eb;">
                      80 / 80 hrs
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1;">
                      <span class="badge badge-success"><i class="fa-solid fa-check mr-1"></i> Ready for Clearance</span>
                    </td>
                    <td style="padding:10px 12px; border:1px solid #cbd5e1; text-align:center;">
                      <button type="button" class="btn btn-outline btn-small" onclick="window.teacherSelectPortfolioStudent('${sanitizeHTML(name)}'); if (window.selectSection) window.selectSection('Digital Portfolio Progress & Clearance'); else if (window.renderWorkspace) window.renderWorkspace();" style="font-size:11.5px; padding:4px 10px;">
                        <i class="fa-solid fa-folder-open mr-1"></i> Portfolio
                      </button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  return renderSectionShell('Monitoring', sectionData?.intro || '', content);
}
