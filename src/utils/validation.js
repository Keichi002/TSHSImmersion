export function validateTeacherStudentPayload(payload = {}) {
  const errors = {};

  const fullName = String(payload.fullName || '').trim();
  if (!fullName) {
    errors.fullName = 'Full name is required.';
  } else if (/[0-9]/.test(fullName)) {
    errors.fullName = 'Learner name cannot contain numbers. Letters only.';
  }

  const lrn = String(payload.lrn || '').trim();
  if (!/^[0-9]{12}$/.test(lrn)) errors.lrn = 'LRN must be a 12-digit number (digits only).';

  const track = String(payload.track || '').trim();
  if (!track) errors.track = 'Track/Strand is required.';

  const contactNumber = String(payload.contactNumber || '').trim();
  if (contactNumber && !/^09\d{9}$/.test(contactNumber.replace(/[-\s]/g, ''))) {
    errors.contactNumber = 'Use a valid 11-digit mobile number starting with 09.';
  }

  const email = String(payload.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.';

  return { isValid: Object.keys(errors).length === 0, errors };
}

export function validateFeedbackPayload(payload = {}) {
  const errors = {};

  const trainee = String(payload.trainee || '').trim();
  if (!trainee) errors.trainee = 'Please select a trainee.';

  const message = String(payload.message || '').trim();
  if (!message || message.length < 8) errors.message = 'Message should be at least 8 characters.';

  return { isValid: Object.keys(errors).length === 0, errors };
}
