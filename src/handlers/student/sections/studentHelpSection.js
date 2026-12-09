import { studentState } from '../studentState.js?v=20261209_v44';
import { sanitizeHTML } from '../../../utils/security.js?v=20261209_v32';

/**
 * Student Work Immersion Help & Guidelines Section
 * Provides students with:
 *  - Summary of official DepEd Work Immersion guidelines
 *  - School-specific Work Immersion rules
 *  - How to properly Time-In / Time-Out
 *  - How to write Daily Journals
 *  - Contact details of the Work Immersion Coordinator
 */
export function scrollToHelpSection(targetId) {
  if (typeof document === 'undefined' || !targetId) return false;
  const target = document.getElementById(String(targetId));
  if (!target) return false;
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return true;
}

if (typeof window !== 'undefined') {
  window.scrollToHelpSection = scrollToHelpSection;
}

export function renderStudentHelp(ctx = {}) {
  const currentUser = ctx.currentUser || window.currentUser || {};
  const profile = currentUser.config?.sections?.Profile || {};
  const coordinator = profile.coordinator || profile.teacherAdviser || 'Your Work Immersion Coordinator';
  const teacherEmail = profile.teacherEmail || '';
  const teacherContact = profile.teacherContact || '';

  const html = `
    <div class="module-shell">
      <section class="module-page-header">
        <div>
          <p class="eyebrow">Help &amp; Guidelines</p>
          <h3>Work Immersion Program Guide</h3>
          <p class="muted">Everything you need to know about your DepEd Senior High School Work Immersion program.</p>
        </div>
      </section>

      <!-- Quick Navigation Pills -->
      <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:20px;">
        <button type="button" data-help-target="wi-overview" onclick="window.scrollToHelpSection && window.scrollToHelpSection('wi-overview')" style="padding:7px 16px; background:#eff6ff; color:#1d4ed8; border-radius:999px; font-size:14.5px; font-weight:600; text-decoration:none; border:1px solid #bfdbfe; cursor:pointer; font-family:inherit;">Program Overview</button>
        <button type="button" data-help-target="wi-rules" onclick="window.scrollToHelpSection && window.scrollToHelpSection('wi-rules')" style="padding:7px 16px; background:#f0fdf4; color:#15803d; border-radius:999px; font-size:14.5px; font-weight:600; text-decoration:none; border:1px solid #bbf7d0; cursor:pointer; font-family:inherit;">School Rules</button>
        <button type="button" data-help-target="wi-timein" onclick="window.scrollToHelpSection && window.scrollToHelpSection('wi-timein')" style="padding:7px 16px; background:#fffbeb; color:#d97706; border-radius:999px; font-size:14.5px; font-weight:600; text-decoration:none; border:1px solid #fde68a; cursor:pointer; font-family:inherit;">Time-In / Time-Out</button>
        <button type="button" data-help-target="wi-journal" onclick="window.scrollToHelpSection && window.scrollToHelpSection('wi-journal')" style="padding:7px 16px; background:#faf5ff; color:#7c3aed; border-radius:999px; font-size:14.5px; font-weight:600; text-decoration:none; border:1px solid #ddd6fe; cursor:pointer; font-family:inherit;">Daily Journal</button>
        <button type="button" data-help-target="wi-contact" onclick="window.scrollToHelpSection && window.scrollToHelpSection('wi-contact')" style="padding:7px 16px; background:#fff1f2; color:#be123c; border-radius:999px; font-size:14.5px; font-weight:600; text-decoration:none; border:1px solid #fecdd3; cursor:pointer; font-family:inherit;">Contact Info</button>
      </div>

      <div style="display:flex; flex-direction:column; gap:20px;">

        <!-- 1. Program Overview -->
        <section id="wi-overview" style="scroll-margin-top:84px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:22px 26px; border-left:4px solid #2563eb;">
          <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
            <div style="width:40px; height:40px; background:#eff6ff; border-radius:10px; display:flex; align-items:center; justify-content:center; color:#2563eb; font-size:18px;">
              <i class="fa-solid fa-book-open"></i>
            </div>
            <div>
              <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">DepEd Work Immersion Program Overview</h4>
              <p style="margin:0; font-size:14px; color:#64748b;">Based on DepEd Order No. 30, s. 2017</p>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px; font-size:15px; color:#334155; line-height:1.65;">
            <p style="margin:0;"><strong>What is Work Immersion?</strong> Work Immersion is a required subject in the Senior High School (SHS) curriculum where Grade 12 students are exposed to actual workplace settings and experience industry-specific activities relevant to their chosen track and strand.</p>
            <p style="margin:0;"><strong>Duration:</strong> A minimum of <strong>80 hours</strong> of actual immersion at a partner industry.</p>
            <p style="margin:0;"><strong>Purpose:</strong> To strengthen the capability of Grade 12 students to make informed decisions about their career pathways, and prepare them for employment, entrepreneurship, or higher education.</p>
            <div style="background:#eff6ff; border-radius:8px; padding:12px 14px; margin-top:4px;">
              <strong style="color:#1e40af; font-size:14.5px;">Key Outputs Required:</strong>
              <ul style="margin:8px 0 0 0; padding-left:20px; display:flex; flex-direction:column; gap:4px; font-size:14.5px; color:#1e3a8a;">
                <li>Completed Student Information Sheet (Onboarding)</li>
                <li>Pre-Immersion Requirements (9 mandatory documents)</li>
                <li>Daily Time Record — DTR (Appendix A)</li>
                <li>Daily Accomplishment Journals (one per shift)</li>
                <li>Final Narrative Report / Reflection Essay</li>
                <li>Supervisor Evaluation (60% weight)</li>
                <li>Teacher Evaluation (40% weight)</li>
                <li>Digital Portfolio (compiled output)</li>
              </ul>
            </div>
          </div>
        </section>

        <!-- 2. School Rules -->
        <section id="wi-rules" style="scroll-margin-top:84px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:22px 26px; border-left:4px solid #10b981;">
          <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
            <div style="width:40px; height:40px; background:#f0fdf4; border-radius:10px; display:flex; align-items:center; justify-content:center; color:#10b981; font-size:18px;">
              <i class="fa-solid fa-shield-halved"></i>
            </div>
            <div>
              <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">School Work Immersion Rules</h4>
              <p style="margin:0; font-size:14px; color:#64748b;">Tarlacan Senior High School — SY 2026-2027</p>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px; font-size:15px; color:#334155; line-height:1.65;">
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <i class="fa-solid fa-circle-check" style="color:#10b981; margin-top:2px; flex-shrink:0;"></i>
              <span>Always wear your school ID and proper attire as required by the partner company.</span>
            </div>
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <i class="fa-solid fa-circle-check" style="color:#10b981; margin-top:2px; flex-shrink:0;"></i>
              <span>Time In and Time Out must be recorded using the biometric Face Capture system (80%–100% profile match required) every shift.</span>
            </div>
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <i class="fa-solid fa-circle-check" style="color:#10b981; margin-top:2px; flex-shrink:0;"></i>
              <span>Daily journals must be submitted within 24 hours after each shift.</span>
            </div>
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <i class="fa-solid fa-circle-check" style="color:#10b981; margin-top:2px; flex-shrink:0;"></i>
              <span>Any absence must be communicated to your Teacher Coordinator on the same day. A valid excuse letter is required upon return.</span>
            </div>
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <i class="fa-solid fa-circle-check" style="color:#10b981; margin-top:2px; flex-shrink:0;"></i>
              <span>Tardiness (arriving more than 15 minutes after the scheduled start time) must be explained with a written reason submitted through the system.</span>
            </div>
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <i class="fa-solid fa-circle-check" style="color:#10b981; margin-top:2px; flex-shrink:0;"></i>
              <span>Students must maintain professional conduct at the partner company at all times.</span>
            </div>
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid #f1f5f9;">
              <i class="fa-solid fa-circle-check" style="color:#10b981; margin-top:2px; flex-shrink:0;"></i>
              <span>Using social media or personal devices during work hours without supervisor permission is prohibited.</span>
            </div>
            <div style="display:flex; align-items:flex-start; gap:8px; padding:8px 0;">
              <i class="fa-solid fa-triangle-exclamation" style="color:#f59e0b; margin-top:2px; flex-shrink:0;"></i>
              <span>Failure to complete the required 80 hours, submit mandatory requirements, or violate the MOA agreement may result in a failing grade or incomplete mark.</span>
            </div>
          </div>
        </section>

        <!-- 3. How to Time-In / Time-Out -->
        <section id="wi-timein" style="scroll-margin-top:84px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:22px 26px; border-left:4px solid #f59e0b;">
          <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
            <div style="width:40px; height:40px; background:#fffbeb; border-radius:10px; display:flex; align-items:center; justify-content:center; color:#d97706; font-size:18px;">
              <i class="fa-solid fa-clock"></i>
            </div>
            <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">How to Properly Time-In &amp; Time-Out</h4>
          </div>
          <div style="display:flex; flex-direction:column; gap:12px; font-size:15px; color:#334155; line-height:1.65;">
            <div style="background:#fffbeb; border-radius:8px; padding:12px 14px; display:flex; align-items:flex-start; gap:10px;">
              <i class="fa-solid fa-lightbulb" style="color:#d97706; margin-top:2px;"></i>
              <p style="margin:0;"><strong>Important:</strong> All attendance is recorded biometrically using Face Capture. Make sure you register your face profile in your <strong>Profile</strong> section before your first shift so the system can verify an 80% to 100% match.</p>
            </div>
            <div>
              <strong style="color:#0f172a; font-size:15.5px;">Step-by-Step: Time-In</strong>
              <ol style="margin:8px 0 0 0; padding-left:20px; display:flex; flex-direction:column; gap:6px;">
                <li>Register your face in the <strong>Profile</strong> section if you haven't already done so.</li>
                <li>Go to the <strong>Attendance</strong> section from the sidebar.</li>
                <li>Click the blue <strong>"Face Capture Time In"</strong> button.</li>
                <li>Allow your browser to access your camera when prompted.</li>
                <li>Position your face clearly in the camera frame for biometric scanning (requires 80%–100% match).</li>
                <li>Once verified, your Time-In is recorded with a timestamp and GPS location.</li>
              </ol>
            </div>
            <div>
              <strong style="color:#0f172a; font-size:15.5px;">Step-by-Step: Time-Out</strong>
              <ol style="margin:8px 0 0 0; padding-left:20px; display:flex; flex-direction:column; gap:6px;">
                <li>Return to the <strong>Attendance</strong> section from the sidebar.</li>
                <li>Click the orange <strong>"Face Capture Time Out"</strong> button.</li>
                <li>Complete the facial verification the same way as Time-In.</li>
                <li>Your rendered hours for the shift are automatically calculated and saved.</li>
              </ol>
            </div>
            <div style="background:#fef2f2; border-radius:8px; padding:10px 14px; display:flex; align-items:flex-start; gap:10px;">
              <i class="fa-solid fa-triangle-exclamation" style="color:#ef4444; margin-top:2px;"></i>
              <p style="margin:0; font-size:14px; color:#991b1b;">If you forget to Time Out, your record will be flagged. You will need to submit an explanation reason before your next Time-In. Contact your coordinator if you encounter any issues.</p>
            </div>
          </div>
        </section>

        <!-- 4. How to Write Daily Journals -->
        <section id="wi-journal" style="scroll-margin-top:84px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:22px 26px; border-left:4px solid #7c3aed;">
          <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
            <div style="width:40px; height:40px; background:#faf5ff; border-radius:10px; display:flex; align-items:center; justify-content:center; color:#7c3aed; font-size:18px;">
              <i class="fa-solid fa-book-open"></i>
            </div>
            <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">How to Write a Daily Accomplishment Journal</h4>
          </div>
          <div style="display:flex; flex-direction:column; gap:12px; font-size:15px; color:#334155; line-height:1.65;">
            <p style="margin:0;">Your daily journal is an official DepEd requirement that documents your immersion experience each day. It must be submitted after every shift to your Teacher Coordinator for review and approval.</p>
            <div>
              <strong style="color:#0f172a; font-size:15.5px;">Required Fields in Each Journal Entry:</strong>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px; margin-top:10px;">
                <div style="background:#f8fafc; border-radius:8px; padding:10px 12px;">
                  <strong style="color:#5b21b6; font-size:14px; text-transform:uppercase; letter-spacing:0.3px;">Date &amp; Time</strong>
                  <p style="margin:4px 0 0 0; font-size:14.5px; color:#475569;">The exact date, time-in, and time-out of your shift.</p>
                </div>
                <div style="background:#f8fafc; border-radius:8px; padding:10px 12px;">
                  <strong style="color:#5b21b6; font-size:14px; text-transform:uppercase; letter-spacing:0.3px;">Daily Activity</strong>
                  <p style="margin:4px 0 0 0; font-size:14.5px; color:#475569;">Describe the specific tasks you performed during the shift in detail.</p>
                </div>
                <div style="background:#f8fafc; border-radius:8px; padding:10px 12px;">
                  <strong style="color:#5b21b6; font-size:14px; text-transform:uppercase; letter-spacing:0.3px;">Skills Learned</strong>
                  <p style="margin:4px 0 0 0; font-size:14.5px; color:#475569;">List technical or professional skills you applied or developed.</p>
                </div>
                <div style="background:#f8fafc; border-radius:8px; padding:10px 12px;">
                  <strong style="color:#5b21b6; font-size:14px; text-transform:uppercase; letter-spacing:0.3px;">Problems Encountered</strong>
                  <p style="margin:4px 0 0 0; font-size:14.5px; color:#475569;">Honestly describe any challenges or difficulties you faced.</p>
                </div>
                <div style="background:#f8fafc; border-radius:8px; padding:10px 12px;">
                  <strong style="color:#5b21b6; font-size:14px; text-transform:uppercase; letter-spacing:0.3px;">Solutions Applied</strong>
                  <p style="margin:4px 0 0 0; font-size:14.5px; color:#475569;">Explain how you addressed or resolved those challenges.</p>
                </div>
                <div style="background:#ede9fe; border-radius:8px; padding:10px 12px; border:1px solid #c4b5fd;">
                  <strong style="color:#5b21b6; font-size:14px; text-transform:uppercase; letter-spacing:0.3px;">Reflection &amp; Insights ⭐</strong>
                  <p style="margin:4px 0 0 0; font-size:14.5px; color:#5b21b6;">Required — Reflect on your personal and professional growth from the day's experience.</p>
                </div>
              </div>
            </div>
            <div style="background:#f0fdf4; border-radius:8px; padding:12px 14px;">
              <strong style="color:#15803d; font-size:15px;">Tips for a High-Quality Journal Entry:</strong>
              <ul style="margin:6px 0 0 0; padding-left:18px; display:flex; flex-direction:column; gap:4px; font-size:14.5px; color:#166534;">
                <li>Be specific and detailed — avoid vague statements like "I helped the staff".</li>
                <li>Use professional language appropriate for official school records.</li>
                <li>Attach photos or supporting files when relevant to your activities.</li>
                <li>Submit your journal on the same day or within 24 hours of your shift.</li>
                <li>If your journal is returned for revision, address the coordinator's remarks promptly.</li>
              </ul>
            </div>
          </div>
        </section>

        <!-- 5. Contact Information -->
        <section id="wi-contact" style="scroll-margin-top:84px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:22px 26px; border-left:4px solid #ef4444;">
          <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
            <div style="width:40px; height:40px; background:#fff1f2; border-radius:10px; display:flex; align-items:center; justify-content:center; color:#ef4444; font-size:18px;">
              <i class="fa-solid fa-headset"></i>
            </div>
            <h4 style="margin:0; font-size:16px; font-weight:700; color:#0f172a;">Contact Your Work Immersion Coordinator</h4>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px; font-weight:600;">WI Coordinator</dt>
              <dd style="font-weight:700; color:#0f172a; font-size:15.5px;">${sanitizeHTML(coordinator)}</dd>
            </div>
            ${teacherEmail ? `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px; font-weight:600;">Email Address</dt>
              <dd style="font-weight:600; color:#2563eb; font-size:15px;"><a href="mailto:${sanitizeHTML(teacherEmail)}" style="color:#2563eb; text-decoration:none;">${sanitizeHTML(teacherEmail)}</a></dd>
            </div>
            ` : ''}
            ${teacherContact ? `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #f1f5f9;">
              <dt style="color:#64748b; font-size:14.5px; font-weight:600;">Contact Number</dt>
              <dd style="font-weight:600; color:#0f172a; font-size:15px;">${sanitizeHTML(teacherContact)}</dd>
            </div>
            ` : ''}
            <div style="background:#fef2f2; border-radius:8px; padding:12px 14px; margin-top:4px; font-size:14.5px; color:#991b1b;">
              <i class="fa-solid fa-circle-info" style="margin-right:6px;"></i>
              For urgent concerns regarding your immersion (safety, workplace issues, unfair treatment), contact your coordinator immediately. Do not wait.
            </div>
          </div>
        </section>

      </div>
    </div>
  `;
  return html;
}
