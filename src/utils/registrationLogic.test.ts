import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { EVENT_CONFIG, formatEventDocumentTitle, isLongEventTitle } from '../../event/eventConfig';
import { buildSlipDetailRows, buildSlipFilename, formatSlipQualification } from './slipImage';
import {
  ADDRESS_MAX_LENGTH,
  ADDRESS_MIN_LENGTH,
  EMAIL_MAX_LENGTH,
  EXPERIENCE_STATUS_OPTIONS,
  EXPERIENCE_YEARS_OPTIONS,
  GENDER_OPTIONS,
  HARYANA_DISTRICTS,
  INSTITUTION_LABELS,
  INSTITUTION_MAX_LENGTH,
  ITI_NAME_OPTIONS,
  NAME_MAX_LENGTH,
  OTHER_DETAILS_MAX_LENGTH,
  QUALIFICATION_OPTIONS,
  SHEET_HEADERS,
  STATE_OPTIONS,
  VERHOEFF_D,
  VERHOEFF_P,
  buildSubmissionPayload,
  calculateAgeYears,
  computeRetryDelayMs,
  computeSubmissionFingerprint,
  createEmptyFormData,
  generateRequestId,
  getLiveFieldFeedback,
  getMaxPassoutYear,
  getPassoutYears,
  getQualificationLabel,
  getStreamLabel,
  hasInvalidNameChars,
  isRetryableHttpStatus,
  isValidISODate,
  isValidScriptUrl,
  mapApiResponseToSubmissionResult,
  normalizeMobile,
  sanitizeForSheet,
  sanitizeNameInput,
  shouldRetryApiResponse,
  toTitleCase,
  validateFormData,
  validateNameField,
  validateVerhoeff,
} from './registrationLogic';

const VERHOEFF_INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

function makeValidVerhoeffString(prefix11: string): string {
  let c = 0;
  const reversed = prefix11.split('').reverse().map(Number);
  for (let i = 0; i < reversed.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[(i + 1) % 8][reversed[i]]];
  }
  return prefix11 + String(VERHOEFF_INV[c]);
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

test('Sheet headers match exact 21-column Sheet1 contract', () => {
  assert.equal(SHEET_HEADERS.length, 21);
  assert.equal(SHEET_HEADERS[0], 'Serial_No');
  assert.equal(SHEET_HEADERS[1], 'Registration_ID');
  assert.equal(SHEET_HEADERS[5], 'DOB');
  assert.equal(SHEET_HEADERS[8], 'Aadhaar_No');
  assert.equal(SHEET_HEADERS[9], 'Mobile_No');
  assert.equal(SHEET_HEADERS[12], 'State');
  assert.equal(SHEET_HEADERS[13], 'District');
  assert.equal(SHEET_HEADERS[17], 'Institution_Name');
  assert.equal(SHEET_HEADERS[19], 'Experience_Status');
  assert.equal(SHEET_HEADERS[20], 'Experience_Years');
  assert.ok(!SHEET_HEADERS.includes('Updated_At' as never));
  assert.ok(!SHEET_HEADERS.includes('Status' as never));
  assert.ok(!SHEET_HEADERS.includes('Sheet_Row' as never));
  assert.ok(!SHEET_HEADERS.includes('Percentage' as never));
  assert.deepEqual(EXPERIENCE_STATUS_OPTIONS, [
    { label: 'Fresher', value: 'Fresher' },
    { label: 'Experienced', value: 'Experienced' },
  ]);
  assert.deepEqual(EXPERIENCE_YEARS_OPTIONS, [
    '1 Year',
    '2 Years',
    '3 Years',
    '4 Years',
    '5 Years',
    '6 Years',
    '7 Years',
    '8 Years',
    '9 Years',
    '10 Years',
    'More than 10 Years',
  ]);
  assert.deepEqual(GENDER_OPTIONS, [
    { label: 'Male', value: 'Male' },
    { label: 'Female', value: 'Female' },
  ]);
  assert.deepEqual(
    STATE_OPTIONS.map((s) => s.value),
    ['Haryana', 'Rajasthan', 'Punjab', 'Uttar Pradesh', 'Himachal Pradesh', 'Uttarakhand', 'Other'],
  );
  assert.equal(HARYANA_DISTRICTS.length, 23);
  assert.ok(HARYANA_DISTRICTS.includes('Hansi'));
  assert.ok(HARYANA_DISTRICTS.includes('Hisar'));
  assert.deepEqual(
    HARYANA_DISTRICTS,
    [...HARYANA_DISTRICTS].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })),
  );
  assert.equal(INSTITUTION_LABELS['10th'], 'School Name');
  assert.equal(INSTITUTION_LABELS['12th'], 'School Name');
  assert.equal(INSTITUTION_LABELS.ITI, 'ITI Name');
  assert.equal(INSTITUTION_LABELS.Diploma, 'Institute Name');
  assert.equal(INSTITUTION_LABELS.Graduation, 'Institute Name');
  assert.equal(ITI_NAME_OPTIONS.length, 16);
  assert.equal(ITI_NAME_OPTIONS[ITI_NAME_OPTIONS.length - 1], 'Other');
  assert.ok(ITI_NAME_OPTIONS.includes('Shri Ram Pvt. ITI (Hansi)'));
  assert.ok(ITI_NAME_OPTIONS.includes('Govt. ITI Hansi'));
  assert.deepEqual(
    ITI_NAME_OPTIONS.slice(0, -1),
    [...ITI_NAME_OPTIONS.slice(0, -1)].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })),
  );
});

test('QUALIFICATION_OPTIONS is 100% English, alphabetically sorted, no duplicates, and ends with Other', () => {
  for (const [key, list] of Object.entries(QUALIFICATION_OPTIONS)) {
    const values = list.map((item) => item.value);
    const labels = list.map((item) => item.label);
    assert.equal(new Set(values).size, values.length, `Duplicate value in ${key}`);
    assert.equal(new Set(labels).size, labels.length, `Duplicate label in ${key}`);
    assert.deepEqual(list[list.length - 1], { label: 'Other', value: 'Other' });
    const withoutOther = labels.slice(0, -1);
    const sorted = [...withoutOther].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    assert.deepEqual(withoutOther, sorted, `${key} options must be sorted alphabetically`);
    for (const label of labels) {
      assert.ok(!DEVANAGARI_RE.test(label), `Unexpected Devanagari in ${key}: ${label}`);
    }
  }
  assert.equal(QUALIFICATION_OPTIONS.ITI.length, 48);
  assert.equal(QUALIFICATION_OPTIONS.Graduation.length, 21);
  const itiValues = QUALIFICATION_OPTIONS.ITI.map((o) => o.value);
  for (const requiredTrade of [
    'Arch. Draughtsman',
    'Basic Cosmetology',
    'CAED',
    'CHNM',
    'COPA',
    'HSI',
    'Mechanic (RAC)',
    'MMV',
    'Plastic Processing Op.',
    'SOT (Embroidery)',
    'Steno (English)',
    'Steno (Hindi)',
    'Tech. Power Electronics',
  ]) {
    assert.ok(itiValues.includes(requiredTrade), `Missing trade: ${requiredTrade}`);
  }
  for (const trade of itiValues) {
    assert.ok(trade.length <= 25, `Trade name too long: ${trade} (${trade.length})`);
  }
});

test('Verhoeff checksum accepts valid 12-digit input starting 2-9 and rejects leading 0/1 or tampered digit', () => {
  const valid = makeValidVerhoeffString('23456789012');
  const lastDigit = Number(valid[11]);
  const tampered = valid.slice(0, 11) + String((lastDigit + 1) % 10);
  const leadingZero = makeValidVerhoeffString('00000000001');
  assert.equal(validateVerhoeff(valid), true);
  assert.equal(validateVerhoeff(tampered), false);
  assert.equal(validateVerhoeff(leadingZero), false);
  assert.equal(validateVerhoeff('12345'), false);
});

test('toTitleCase and calculateAgeYears behave accurately', () => {
  assert.equal(toTitleCase('amit kumar sharma'), 'Amit Kumar Sharma');
  assert.equal(toTitleCase('RAJESH '), 'Rajesh ');
  assert.equal(toTitleCase('s.k. verma'), 'S.K. Verma');
  assert.equal(calculateAgeYears('2012-12-25', '2026-12-25'), 14);
  assert.equal(calculateAgeYears('2012-12-26', '2026-12-25'), 13);
  assert.equal(isValidISODate('2004-02-29'), true);
  assert.equal(isValidISODate('2005-02-29'), false);
  assert.equal(isValidISODate('2025-02-31'), false);
  assert.equal(isValidISODate('2025-13-01'), false);
  assert.equal(isValidISODate('bad-date'), false);
});

test('getLiveFieldFeedback gives immediate valid/error status on typing and blur', () => {
  // DOB
  assert.equal(getLiveFieldFeedback('dob', '', { todayISO: '2026-12-25', isBlur: false }), null);
  assert.deepEqual(getLiveFieldFeedback('dob', '', { todayISO: '2026-12-25', isBlur: true }), {
    tone: 'error',
    message: 'Please select your date of birth.',
  });
  assert.deepEqual(getLiveFieldFeedback('dob', '2015-01-01', { todayISO: '2026-12-25' }), {
    tone: 'error',
    message: 'Minimum age not qualified (minimum 14 years required).',
  });
  assert.deepEqual(getLiveFieldFeedback('dob', '2004-05-15', { todayISO: '2026-12-25' }), {
    tone: 'valid',
    message: 'Valid age (22 years).',
  });

  // Mobile
  assert.equal(getLiveFieldFeedback('mobile', '98765', { isBlur: false }), null);
  assert.deepEqual(getLiveFieldFeedback('mobile', '98765', { isBlur: true }), {
    tone: 'error',
    message: 'Wrong mobile number.',
  });
  assert.deepEqual(getLiveFieldFeedback('mobile', '1234', { isBlur: false }), {
    tone: 'error',
    message: 'Wrong mobile number.',
  });
  assert.deepEqual(getLiveFieldFeedback('mobile', '9999999999', { isBlur: false }), {
    tone: 'error',
    message: 'Wrong mobile number.',
  });
  assert.deepEqual(getLiveFieldFeedback('mobile', '9876543210', { isBlur: false }), {
    tone: 'valid',
    message: 'Valid mobile number.',
  });

  // Email (optional)
  assert.equal(getLiveFieldFeedback('email', '', { isBlur: true }), null);
  assert.equal(getLiveFieldFeedback('email', 'amit@', { isBlur: false }), null);
  assert.deepEqual(getLiveFieldFeedback('email', 'amit@', { isBlur: true }), {
    tone: 'error',
    message: 'Wrong email ID.',
  });
  assert.deepEqual(getLiveFieldFeedback('email', 'amit@example.com', { isBlur: false }), {
    tone: 'valid',
    message: 'Valid email ID.',
  });

  // Aadhaar
  assert.equal(getLiveFieldFeedback('aadhaar', '', { isBlur: true }), null);
  assert.equal(getLiveFieldFeedback('aadhaar', '23456', { isBlur: false }), null);
  assert.deepEqual(getLiveFieldFeedback('aadhaar', '23456', { isBlur: true }), {
    tone: 'error',
    message: 'Aadhaar number must be exactly 12 digits.',
  });
  assert.deepEqual(getLiveFieldFeedback('aadhaar', '0123', { isBlur: false }), {
    tone: 'error',
    message: 'Invalid Aadhaar number. Please check all 12 digits.',
  });
  const validAadhaar = makeValidVerhoeffString('23456789012');
  assert.deepEqual(getLiveFieldFeedback('aadhaar', validAadhaar, { isBlur: false }), {
    tone: 'valid',
    message: 'Valid 12-digit Aadhaar number.',
  });
  const tampered = validAadhaar.slice(0, 11) + String((Number(validAadhaar[11]) + 1) % 10);
  assert.deepEqual(getLiveFieldFeedback('aadhaar', tampered, { isBlur: false }), {
    tone: 'error',
    message: 'Invalid Aadhaar number. Please check all 12 digits.',
  });
});

test('normalizeMobile and sanitizeForSheet behave accurately', () => {
  assert.equal(normalizeMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeMobile('09876543210'), '9876543210');
  assert.equal(sanitizeForSheet('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeForSheet('Amit Sharma'), 'Amit Sharma');
});

test('validateFormData enforces English error messages and all rules', () => {
  const emptyErrors = validateFormData(createEmptyFormData(), { todayISO: '2026-12-25' });
  for (const msg of Object.values(emptyErrors)) {
    assert.ok(msg && !DEVANAGARI_RE.test(msg), `Non-English error: ${msg}`);
  }
  assert.ok(emptyErrors.candidateName);
  assert.ok(emptyErrors.category);
  assert.equal(emptyErrors.email, undefined);
  assert.ok(emptyErrors.mobile);
  assert.equal(emptyErrors.aadhaar, undefined);

  const valid = createEmptyFormData();
  valid.candidateName = 'Amit Sharma';
  valid.fatherName = 'Rajesh Sharma';
  valid.dob = '2004-05-15';
  valid.gender = 'Male';
  valid.category = 'General';
  valid.mobile = '9876543210';
  valid.email = 'amit.sharma@example.com';
  valid.address = 'Street 2, Hansi';
  valid.state = 'Haryana';
  valid.district = 'Hansi';
  valid.qualification = 'ITI';
  valid.streamTrade = 'Welder';
  valid.institutionName = 'Govt. ITI Hansi';
  valid.passoutYear = '2025';
  valid.experienceStatus = 'Fresher';
  assert.deepEqual(validateFormData(valid, { todayISO: '2026-12-25' }), {});

  valid.experienceStatus = '';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).experienceStatus,
    'Please select your experience status.',
  );
  valid.experienceStatus = 'Experienced';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).experienceYears,
    'Please select your years of experience.',
  );
  valid.experienceYears = 'More than 10 Years';
  assert.deepEqual(validateFormData(valid, { todayISO: '2026-12-25' }), {});
  valid.experienceYears = '3 Years';
  assert.deepEqual(validateFormData(valid, { todayISO: '2026-12-25' }), {});
  valid.experienceStatus = 'Fresher';
  valid.experienceYears = '';

  valid.district = '';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).district, 'Please select your district.');

  valid.state = 'Rajasthan';
  assert.deepEqual(validateFormData(valid, { todayISO: '2026-12-25' }), {});

  valid.state = 'Other';
  assert.deepEqual(validateFormData(valid, { todayISO: '2026-12-25' }), {});

  valid.state = '';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).state, 'Please select your state.');

  valid.state = 'Haryana';
  valid.district = 'Hisar';

  valid.institutionName = '';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).institutionName,
    'Please select your ITI name.',
  );
  valid.institutionName = 'Other';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).otherInstitutionName,
    'Please enter your ITI name.',
  );
  valid.otherInstitutionName = 'Custom Pvt. ITI';
  assert.deepEqual(validateFormData(valid, { todayISO: '2026-12-25' }), {});
  valid.institutionName = 'Govt. ITI Hansi';
  valid.otherInstitutionName = '';

  valid.dob = '2026-12-26';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).dob,
    'Date of birth cannot be a future date.',
  );
  valid.dob = '2012-12-26';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).dob,
    'Minimum age not qualified (minimum 14 years required).',
  );
  valid.dob = '2012-12-25';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).dob, undefined);
  valid.dob = '2004-05-15';

  valid.mobile = '9999999999';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).mobile, 'Wrong mobile number.');
  valid.mobile = '1234567890';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).mobile, 'Wrong mobile number.');
  valid.mobile = '9876543210';

  valid.email = '';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).email, undefined);
  valid.email = 'bad..email@example.com';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).email, 'Wrong email ID.');
  valid.email = 'not-an-email';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).email, 'Wrong email ID.');
  valid.email = 'amit.sharma@example.com';
  valid.passoutYear = '2027';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).passoutYear, undefined);
  valid.passoutYear = '2028';
  assert.ok(validateFormData(valid, { todayISO: '2026-12-25' }).passoutYear);
  assert.equal(validateFormData(valid, { todayISO: '2027-01-05' }).passoutYear, undefined);
  valid.passoutYear = '2029';
  assert.ok(validateFormData(valid, { todayISO: '2027-01-05' }).passoutYear);
  assert.equal(getMaxPassoutYear(new Date(2025, 5, 1)), 2027);
  assert.equal(getMaxPassoutYear(new Date(2026, 11, 27)), 2027);
  assert.equal(getMaxPassoutYear(new Date(2027, 0, 1)), 2028);
  assert.equal(getMaxPassoutYear(new Date(2030, 4, 10)), 2031);
  assert.equal(getPassoutYears(new Date(2027, 0, 1))[0], '2028');
  valid.passoutYear = '2024';

  valid.aadhaar = '12345';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).aadhaar,
    'Aadhaar number must be exactly 12 digits.',
  );
  valid.aadhaar = makeValidVerhoeffString('23456789012');
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).aadhaar, undefined);
  valid.aadhaar = '';

  valid.gender = 'Other';
  assert.ok(validateFormData(valid, { todayISO: '2026-12-25' }).gender);
  valid.gender = 'Female';

  valid.streamTrade = 'Other';
  assert.ok(validateFormData(valid, { todayISO: '2026-12-25' }).otherDetails);
  valid.otherDetails = 'Special Trade';
  assert.deepEqual(validateFormData(valid, { todayISO: '2026-12-25' }), {});

  // Address min 5 / max 300
  assert.equal(ADDRESS_MIN_LENGTH, 5);
  assert.equal(ADDRESS_MAX_LENGTH, 300);
  valid.address = 'Hans';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).address,
    'Please enter a valid address (at least 5 characters).',
  );
  valid.address = 'Hansi';
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).address, undefined);
  valid.address = 'A'.repeat(300);
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).address, undefined);
  valid.address = 'A'.repeat(301);
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).address,
    'Address cannot exceed 300 characters.',
  );
  valid.address = 'Street 2, Hansi';

  // Email max 100 (optional)
  assert.equal(EMAIL_MAX_LENGTH, 100);
  const valid100Email = `${'a'.repeat(88)}@example.com`;
  assert.equal(valid100Email.length, 100);
  valid.email = valid100Email;
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).email, undefined);
  const invalid101Email = `${'a'.repeat(89)}@example.com`;
  assert.equal(invalid101Email.length, 101);
  valid.email = invalid101Email;
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).email,
    'Email ID cannot exceed 100 characters.',
  );
  assert.deepEqual(getLiveFieldFeedback('email', invalid101Email, { isBlur: false }), {
    tone: 'error',
    message: 'Email ID cannot exceed 100 characters.',
  });
  valid.email = 'amit.sharma@example.com';

  // otherDetails max 100
  assert.equal(OTHER_DETAILS_MAX_LENGTH, 100);
  valid.otherDetails = 'X'.repeat(100);
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).otherDetails, undefined);
  valid.otherDetails = 'X'.repeat(101);
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).otherDetails,
    'Details cannot exceed 100 characters.',
  );
  valid.otherDetails = 'Special Trade';

  // otherInstitutionName (ITI -> Other) & institutionName (non-ITI) 2-150
  assert.equal(INSTITUTION_MAX_LENGTH, 150);
  valid.institutionName = 'Other';
  valid.otherInstitutionName = 'A';
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).otherInstitutionName,
    'Please enter your ITI name.',
  );
  valid.otherInstitutionName = 'I'.repeat(150);
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).otherInstitutionName, undefined);
  valid.otherInstitutionName = 'I'.repeat(151);
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).otherInstitutionName,
    'ITI name cannot exceed 150 characters.',
  );
  valid.qualification = '10th';
  valid.streamTrade = 'HBSE';
  valid.otherDetails = '';
  valid.otherInstitutionName = '';
  valid.institutionName = 'S'.repeat(150);
  assert.equal(validateFormData(valid, { todayISO: '2026-12-25' }).institutionName, undefined);
  valid.institutionName = 'S'.repeat(151);
  assert.equal(
    validateFormData(valid, { todayISO: '2026-12-25' }).institutionName,
    'School Name cannot exceed 150 characters.',
  );
});

test('English label lookups return clean English text', () => {
  assert.equal(getQualificationLabel('ITI'), 'ITI');
  assert.equal(getStreamLabel('ITI', 'Welder'), 'Welder');
  assert.equal(getStreamLabel('Graduation', 'B.Tech / B.E.'), 'B.Tech / B.E.');
});

test('Deliverable standalone-index.html and Code.gs parse cleanly with zero duplicate mobile matching', () => {
  const html = fs.readFileSync('src/deliverables/standalone-index.html', 'utf8');
  assert.ok(html.includes('कृपया प्रतीक्षा करें...'));
  assert.ok(html.includes('आगे की प्रक्रिया के लिए कृपया नीचे से अपनी रजिस्ट्रेशन स्लिप डाउनलोड कर लें।'));
  assert.ok(html.includes('कृपया एक ही बार रजिस्ट्रेशन करें।'));
  assert.ok(html.includes('id="downloadSlipBtn"'));
  assert.ok(html.includes('id="downloadNotice"'));
  assert.ok(html.includes('Downloads या Gallery में चेक करें'));
  assert.ok(html.includes('CANDIDATE DETAILS'));
  assert.ok(html.includes('lastSlipDetails'));
  assert.ok(!html.includes('duplicateModal'));
  assert.ok(!html.includes('confirmUpdate'));
  assert.ok(!html.includes('status === "duplicate"'));
  assert.ok(!html.includes('slipSerialNo'));
  assert.ok(!html.includes('slipSummaryTable'));
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'standalone-index.html must contain inline script');
  assert.doesNotThrow(() => new vm.Script(scriptMatch[1], { filename: 'standalone-index.js' }));
  assert.ok(!html.includes('no-cors'));
  assert.ok(!html.includes('TKT-'));
  assert.ok(!html.includes('id="percentage"'));
  assert.ok(!html.includes('name="gender" value="Other"'));
  const scriptUrlMatch = html.match(/scriptUrl:\s*"([^"]+)"/);
  assert.ok(scriptUrlMatch, 'standalone-index.html must declare EVENT_CONFIG.scriptUrl');
  const scriptUrlValue = scriptUrlMatch[1];
  assert.ok(
    scriptUrlValue === 'PASTE_YOUR_GOOGLE_APPS_SCRIPT_EXEC_URL_HERE' || isValidScriptUrl(scriptUrlValue),
    'EVENT_CONFIG.scriptUrl must be the placeholder or a valid Google Apps Script /exec URL',
  );
  assert.ok(html.includes('const EVENT_CONFIG = {'));
  assert.ok(html.includes('id="headerInstitute"'));
  assert.ok(html.includes('id="headerEvent"'));
  assert.ok(html.includes('id="headerDate"'));

  const gs = fs.readFileSync('event/Code.gs', 'utf8');
  assert.ok(!DEVANAGARI_RE.test(gs), 'Code.gs must be 100% English');
  assert.ok(!gs.includes('existingRowIndex'));
  assert.ok(!gs.includes('confirmUpdate'));
  assert.ok(!gs.includes('status: "duplicate"'));
  assert.ok(!gs.includes('ALLOW_UPDATES'));
  assert.doesNotThrow(() => new vm.Script(gs, { filename: 'Code.gs' }));
  assert.ok(!gs.includes('const EVENT_NAME ='));
  assert.ok(!gs.includes('const EVENT_DATE ='));
  assert.ok(gs.includes('Registration API is active. Status: '));
  assert.ok(gs.includes('const REG_PREFIX = "R";'));
  assert.ok(gs.includes('if (lastRow <= 1)'));
  assert.ok(gs.includes('const REGISTRATION_OPEN = true;'));
  assert.ok(gs.includes('function isRegistrationOpen()'));
  assert.ok(gs.includes('function closeRegistration()'));
  assert.ok(gs.includes('function openRegistration()'));
  assert.ok(gs.includes('function resetRegistrationCounter()'));
  assert.ok(html.includes('id="registrationClosedCard"'));
  assert.ok(!gs.includes('Sheet_Row'));
  assert.ok(!gs.includes('"Percentage"'));
  assert.ok(gs.includes('const ALLOWED_GENDER = ["Male", "Female"];'));
  assert.ok(gs.includes('const ALLOWED_CATEGORY = ["General", "OBC", "SC", "ST", "EWS"];'));
  assert.ok(html.includes('id="state"'));
  assert.ok(html.includes('id="districtWrap"'));
  assert.ok(html.includes('"Hansi"'));
  assert.ok(html.includes('id="itiName"'));
  assert.ok(html.includes('id="otherInstitutionName"'));
  assert.ok(html.includes('Shri Ram Pvt. ITI (Hansi)'));
  assert.ok(gs.includes('ITI_NAME_OPTIONS'));
  assert.ok(gs.includes('Shri Ram Pvt. ITI (Hansi)'));
  assert.ok(html.includes('id="institutionName"'));
  assert.ok(gs.includes('"State"'));
  assert.ok(gs.includes('"Institution_Name"'));
  assert.ok(gs.includes('ALLOWED_STATES'));
  assert.ok(gs.includes('HARYANA_DISTRICTS'));
  assert.ok(html.includes('<label for="category">Category <span class="req">*</span></label>'));
  assert.ok(html.includes('<label for="email">Email ID <span class="opt">(Optional)</span></label>'));
  assert.ok(!html.includes('VERHOEFF_INV'));
  assert.ok(!html.includes('input[type="number"]'));
  assert.ok(!gs.includes('VERHOEFF_INV'));
  assert.ok(html.includes('isValidISODate'));
  assert.ok(gs.includes('isValidISODate'));
  assert.ok(html.includes('id="experienceYears"'));
  assert.ok(html.includes('More than 10 Years'));
  assert.ok(html.includes('function getMaxPassoutYear('));
  assert.ok(html.includes('id="email" name="email" maxlength="100"'));
  assert.ok(html.includes('id="address" name="address" maxlength="300"'));
  assert.ok(html.includes('id="otherDetails" name="otherDetails" maxlength="100"'));
  assert.ok(html.includes('id="otherInstitutionName" name="otherInstitutionName" maxlength="150"'));
  assert.ok(html.includes('id="institutionName" name="institutionName" maxlength="150"'));
  assert.ok(gs.includes('"Experience_Status"'));
  assert.ok(gs.includes('"Experience_Years"'));
  assert.ok(gs.includes('More than 10 Years'));
});

test('Apps Script URL validator, payload builder, and response mapper match Code.gs contract', () => {
  assert.equal(isValidScriptUrl(EVENT_CONFIG.scriptUrl), true);
  assert.equal(isValidScriptUrl('PASTE_YOUR_GOOGLE_APPS_SCRIPT_EXEC_URL_HERE'), false);
  assert.equal(isValidScriptUrl('https://example.com/exec'), false);

  const form = {
    ...createEmptyFormData(),
    candidateName: 'ravi kumar',
    fatherName: 'suresh kumar',
    dob: '2002-05-10',
    gender: 'Male',
    category: 'OBC',
    mobile: '+91 9876543210',
    email: 'ravi@example.com',
    address: 'Main Bazaar, Hansi',
    state: 'Haryana',
    district: 'Hansi',
    qualification: 'ITI',
    streamTrade: 'Other',
    otherDetails: 'CNC Operator',
    institutionName: 'Other',
    otherInstitutionName: 'Model ITI Hansi',
    passoutYear: '2024',
    experienceStatus: 'Experienced',
    experienceYears: '2 Years',
  };

  const payload = buildSubmissionPayload(form);
  assert.equal(payload.candidateName, 'Ravi Kumar');
  assert.equal(payload.fatherName, 'Suresh Kumar');
  assert.equal(payload.mobile, '9876543210');
  assert.equal(payload.district, 'Hansi');
  assert.equal(payload.institutionName, 'Other');
  assert.equal(payload.otherInstitutionName, 'Model ITI Hansi');
  assert.equal(payload.otherDetails, 'CNC Operator');
  assert.equal(payload.experienceYears, '2 Years');

  const outsidePayload = buildSubmissionPayload({
    ...form,
    state: 'Rajasthan',
    district: 'Hansi',
    experienceStatus: 'Fresher',
  });
  assert.equal(outsidePayload.district, '');
  assert.equal(outsidePayload.experienceYears, '');

  const successResult = mapApiResponseToSubmissionResult(
    {
      status: 'success',
      registrationId: 'R0001',
      serialNo: 1,
      submittedAt: '2026-12-25T08:00:00.000Z',
    },
    payload,
  );
  assert.equal(successResult.status, 'success');
  assert.equal(successResult.registrationId, 'R0001');
  assert.equal(successResult.serialNo, 1);
  assert.equal(successResult.summary?.experienceLabel, 'Experienced (2 Years)');
  assert.equal('confirmUpdate' in payload, false);

  const errorResult = mapApiResponseToSubmissionResult(
    { status: 'error', busy: true, message: 'Server is busy' },
    payload,
  );
  assert.equal(errorResult.status, 'error');
  assert.equal(errorResult.busy, true);
  assert.equal(errorResult.message, 'Server is busy');
});

test('EVENT_CONFIG supports switching events cleanly with title sizing and document title helpers', () => {
  assert.equal(EVENT_CONFIG.instituteName, 'Government ITI Hansi');
  assert.equal(isValidScriptUrl(EVENT_CONFIG.scriptUrl), true);
  assert.equal(isLongEventTitle('Mega Job Fair'), false);
  assert.equal(isLongEventTitle('Pradhan Mantri National Apprenticeship Mela'), true);
  assert.equal(
    formatEventDocumentTitle({
      instituteName: 'Government ITI Hansi',
      eventName: 'Pradhan Mantri National Apprenticeship Mela',
    }),
    'Government ITI Hansi — Pradhan Mantri National Apprenticeship Mela',
  );
  assert.equal(
    formatEventDocumentTitle({ instituteName: '', eventName: 'Job Fair' }),
    'Job Fair',
  );
  assert.equal(typeof EVENT_CONFIG.registrationOpen, 'boolean');
  assert.ok(EVENT_CONFIG.registrationClosedMessage.length > 0);
  const closedMapped = mapApiResponseToSubmissionResult(
    { status: 'closed', message: 'Event ended.' },
    createEmptyFormData() as unknown as Record<string, string>,
  );
  assert.equal(closedMapped.status, 'closed');
  assert.equal(closedMapped.message, 'Event ended.');
});

test('Retry, backoff, and idempotency fingerprint helpers behave accurately', () => {
  // Unique request IDs match Code.gs sanitizer constraints
  const idA = generateRequestId();
  const idB = generateRequestId();
  assert.notEqual(idA, idB);
  assert.match(idA, /^[A-Za-z0-9_-]{8,80}$/);
  assert.match(idB, /^[A-Za-z0-9_-]{8,80}$/);

  // Fingerprint ignores requestId and website honeypot, and detects real edits
  const basePayload = { candidateName: 'Amit', mobile: '9876543210', qualification: 'ITI' };
  assert.equal(
    computeSubmissionFingerprint({ ...basePayload, requestId: 'req-1', website: '' }),
    computeSubmissionFingerprint({ ...basePayload, requestId: 'req-2', website: 'bot' }),
  );
  assert.notEqual(
    computeSubmissionFingerprint(basePayload),
    computeSubmissionFingerprint({ ...basePayload, mobile: '9876543211' }),
  );

  // Exponential backoff with jitter prevents thundering-herd spikes
  assert.equal(computeRetryDelayMs(1, () => 0), 1500);
  assert.equal(computeRetryDelayMs(1, () => 1), 2500);
  assert.equal(computeRetryDelayMs(2, () => 0), 3000);
  assert.equal(computeRetryDelayMs(2, () => 1), 4500);
  assert.equal(computeRetryDelayMs(3, () => 0), 6000);
  assert.equal(computeRetryDelayMs(3, () => 1), 8000);

  // Only transient HTTP errors and busy flags are retryable
  assert.equal(isRetryableHttpStatus(408), true);
  assert.equal(isRetryableHttpStatus(429), true);
  assert.equal(isRetryableHttpStatus(500), true);
  assert.equal(isRetryableHttpStatus(503), true);
  assert.equal(isRetryableHttpStatus(400), false);
  assert.equal(isRetryableHttpStatus(403), false);
  assert.equal(isRetryableHttpStatus(404), false);

  assert.equal(shouldRetryApiResponse({ status: 'error', busy: true }), true);
  assert.equal(shouldRetryApiResponse({ status: 'error', busy: false }), false);
  assert.equal(shouldRetryApiResponse({ status: 'closed' }), false);
  assert.equal(shouldRetryApiResponse({ status: 'success', registrationId: 'R0001' }), false);
});

test('Code.gs VM simulation handles 1,000+ append-only submissions, row expansion, no skipped IDs, IST timestamps, JSON+query payload, and flush-before-unlock', () => {
  const gs = fs.readFileSync('event/Code.gs', 'utf8');
  const rows: string[][] = [];
  const propsMap = new Map<string, string>();
  const cacheMap = new Map<string, string>();
  const formattedRanges: Array<{ startRow: number; col: number; numRows: number; format: string }> = [];
  const insertRowsCalls: Array<{ afterPosition: number; howMany: number }> = [];
  const errorLogs: string[] = [];
  let maxRowsCount = 1000; // Default new Google Sheet size!
  let lockHeld = false;
  let lockAttempts = 0;
  let lastLockWaitMs = 0;
  let lockBusyMode = false;
  let cacheFailMode = false;
  let propWriteFailOnce = false;
  let writeFailOnce = false;
  let writeFailMessage = 'Simulated transient Sheets write failure';
  let mockTodayISO = '2026-12-25';
  let flushCallsWhileLocked = 0;
  let totalFlushCalls = 0;
  let pendingRowBuffer: { row: number; values: string[][] } | null = null;

  const mockSheet = {
    getLastRow: () => rows.length,
    getMaxRows: () => maxRowsCount,
    insertRowsAfter: (afterPosition: number, howMany: number) => {
      insertRowsCalls.push({ afterPosition, howMany });
      maxRowsCount += howMany;
    },
    insertSheet: () => mockSheet,
    setFrozenRows: () => {},
    getRange: (row: number, col: number, numRows: number, numCols: number) => ({
      setValues: (vals: string[][]) => {
        if (row > maxRowsCount) {
          throw new Error(`Cell reference out of bounds: row ${row} > maxRows ${maxRowsCount}`);
        }
        if (writeFailOnce) {
          writeFailOnce = false;
          throw new Error(writeFailMessage);
        }
        if (row === 1 && numRows === 1 && rows.length === 0) {
          rows[0] = vals[0].slice();
        } else {
          // Simulate Sheets buffering until flush()
          pendingRowBuffer = { row, values: vals.map((r) => r.slice()) };
        }
      },
      getValues: () => {
        const out: string[][] = [];
        for (let i = 0; i < numRows; i++) {
          const r = rows[row - 1 + i] || [];
          out.push(r.slice(col - 1, col - 1 + numCols));
        }
        return out;
      },
      setFontWeight: function () { return this; },
      setBackground: function () { return this; },
      setFontColor: function () { return this; },
      setNumberFormat: function (format: string) {
        formattedRanges.push({ startRow: row, col, numRows, format });
        return this;
      },
    }),
  };

  const sandbox = {
    console: {
      error: (...args: unknown[]) => { errorLogs.push(args.map(String).join(' ')); },
      log: () => {},
    },
    Date,
    Math,
    JSON,
    Object,
    String,
    Number,
    Array,
    RegExp,
    parseInt,
    isNaN,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (name: string) => (name === 'Sheet1' ? mockSheet : null),
        insertSheet: () => mockSheet,
      }),
      flush: () => {
        totalFlushCalls++;
        if (lockHeld) flushCallsWhileLocked++;
        if (pendingRowBuffer) {
          rows[pendingRowBuffer.row - 1] = pendingRowBuffer.values[0];
          pendingRowBuffer = null;
        }
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => propsMap.get(k) ?? null,
        setProperty: (k: string, v: string) => {
          if (propWriteFailOnce && k === 'LAST_REG_NO') {
            propWriteFailOnce = false;
            throw new Error('Simulated PropertiesService outage');
          }
          propsMap.set(k, v);
        },
      }),
    },
    CacheService: {
      getScriptCache: () => {
        if (cacheFailMode) throw new Error('Cache outage');
        return {
          get: (k: string) => cacheMap.get(k) ?? null,
          put: (k: string, v: string) => { cacheMap.set(k, v); },
        };
      },
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: (ms: number) => {
          lockAttempts++;
          lastLockWaitMs = ms;
          if (lockBusyMode) return false;
          lockHeld = true;
          return true;
        },
        releaseLock: () => {
          lockHeld = false;
        },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
      createTextOutput: (text: string) => ({
        text,
        setMimeType: function () { return this; },
        getContent: function () { return text; },
      }),
    },
    Session: { getScriptTimeZone: () => 'UTC' },
    Utilities: {
      formatDate: (_date: Date, tz: string, pattern: string) => {
        assert.equal(tz, 'Asia/Kolkata');
        return pattern === 'yyyy-MM-dd' ? mockTodayISO : `${mockTodayISO} 14:35:20`;
      },
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(gs, sandbox);

  const post = (parameter: Record<string, string>) => {
    const out = (sandbox as unknown as { doPost: (e: { parameter: Record<string, string> }) => { getContent: () => string } }).doPost({ parameter });
    return JSON.parse(out.getContent()) as {
      status: string;
      registrationId?: string;
      serialNo?: number;
      submittedAt?: string;
      busy?: boolean;
      deduplicated?: boolean;
      message?: string;
    };
  };

  const baseParam = {
    candidateName: 'Amit Sharma',
    fatherName: 'Rajesh Sharma',
    dob: '2004-05-15',
    gender: 'Male',
    category: 'General',
    aadhaar: '',
    mobile: '9876543210',
    email: 'amit@example.com',
    address: 'Street 1, Hansi',
    state: 'Haryana',
    district: 'Hansi',
    qualification: 'ITI',
    streamTrade: 'Electrician',
    otherDetails: '',
    institutionName: 'Govt. ITI Hansi',
    otherInstitutionName: '',
    passoutYear: '2024',
    experienceStatus: 'Fresher',
    experienceYears: '',
    website: '',
  };

  // 0. parsePayload merges query params with JSON postData body properly
  const parsePayloadFn = (sandbox as unknown as { parsePayload: (e: unknown) => Record<string, string> }).parsePayload;
  const mergedPayload = parsePayloadFn({
    parameter: { source: 'web', mobile: '9999999999' },
    postData: {
      type: 'application/json',
      contents: JSON.stringify({ candidateName: 'Json Candidate', mobile: '9876543210' }),
    },
  });
  assert.equal(mergedPayload.source, 'web');
  assert.equal(mergedPayload.candidateName, 'Json Candidate');
  assert.equal(mergedPayload.mobile, '9876543210');

  // 1. Invalid submission is rejected BEFORE acquiring the lock
  const lockBeforeInvalid = lockAttempts;
  const badRes = post({ ...baseParam, mobile: '12345', requestId: 'bad-req-0001' });
  assert.equal(badRes.status, 'error');
  assert.equal(lockAttempts, lockBeforeInvalid, 'Invalid request must not acquire script lock');

  // 2. First valid submission auto-runs setupSheet(): expands 1,000 -> 3,000 rows,
  // formats DOB/Aadhaar/Mobile as "@", uses 8-10s lock wait, writes IST Submitted_At, and flushes inside lock
  const r1 = post({ ...baseParam, requestId: 'req-candidate-0001' });
  assert.equal(r1.status, 'success');
  assert.equal(r1.registrationId, 'R0001');
  assert.equal(r1.serialNo, 1);
  assert.equal(r1.submittedAt, '2026-12-25 14:35:20');
  assert.equal(rows[1][2], '2026-12-25 14:35:20');
  assert.ok(lastLockWaitMs >= 8000 && lastLockWaitMs <= 10000, `Unexpected LOCK_WAIT_MS: ${lastLockWaitMs}`);
  assert.equal(maxRowsCount, 3000);
  assert.equal(insertRowsCalls[0].afterPosition, 1000);
  assert.equal(insertRowsCalls[0].howMany, 2000);
  assert.deepEqual(
    formattedRanges.slice(0, 3),
    [
      { startRow: 1, col: 6, numRows: 3000, format: '@' },
      { startRow: 1, col: 9, numRows: 3000, format: '@' },
      { startRow: 1, col: 10, numRows: 3000, format: '@' },
    ],
  );
  assert.equal(flushCallsWhileLocked, 1);
  assert.equal(rows.length, 2); // header + 1 row

  // 3. Accidental double-submit / retry with SAME requestId returns R0001 without adding a row
  const r1Retry = post({ ...baseParam, requestId: 'req-candidate-0001' });
  assert.equal(r1Retry.status, 'success');
  assert.equal(r1Retry.registrationId, 'R0001');
  assert.equal(r1Retry.deduplicated, true);
  assert.equal(rows.length, 2);

  // 4. Simulated sheet write failure logs console.error and does NOT skip R0002
  writeFailOnce = true;
  const failedWrite = post({ ...baseParam, requestId: 'req-candidate-0002' });
  assert.equal(failedWrite.status, 'error');
  assert.equal(failedWrite.busy, true);
  assert.equal(propsMap.get('LAST_REG_NO'), '1');
  assert.equal(errorLogs.length, 1);
  assert.match(errorLogs[0], /Simulated transient Sheets write failure/);

  // 5. Retry after failed write receives R0002 (no skipped ID!)
  const r2 = post({ ...baseParam, requestId: 'req-candidate-0002' });
  assert.equal(r2.status, 'success');
  assert.equal(r2.registrationId, 'R0002');
  assert.equal(r2.serialNo, 2);
  assert.equal(rows.length, 3);

  // 6. Simulate CacheService outage — submission still succeeds cleanly
  cacheFailMode = true;
  const r3 = post({ ...baseParam, requestId: 'req-candidate-0003' });
  assert.equal(r3.status, 'success');
  assert.equal(r3.registrationId, 'R0003');
  cacheFailMode = false;

  // 7. Simulate lock busy — returns busy: true so client retries with backoff
  lockBusyMode = true;
  const busyRes = post({ ...baseParam, requestId: 'req-candidate-0004' });
  assert.equal(busyRes.status, 'error');
  assert.equal(busyRes.busy, true);
  lockBusyMode = false;

  // 8. Run to 1,000 total unique candidate rows (997 more), mixing duplicate retries
  const seenIds = new Set<string>(['R0001', 'R0002', 'R0003']);
  for (let i = 4; i <= 1000; i++) {
    const reqId = `burst-req-${String(i).padStart(4, '0')}`;
    const res = post({ ...baseParam, requestId: reqId });
    assert.equal(res.status, 'success');
    assert.ok(res.registrationId);
    assert.equal(seenIds.has(res.registrationId!), false, `Duplicate ID generated: ${res.registrationId}`);
    seenIds.add(res.registrationId!);

    // Every 25th submission, simulate a timeout-triggered duplicate retry
    if (i % 25 === 0) {
      const retry = post({ ...baseParam, requestId: reqId });
      assert.equal(retry.status, 'success');
      assert.equal(retry.registrationId, res.registrationId);
      assert.equal(retry.deduplicated, true);
    }
  }
  assert.equal(seenIds.size, 1000);
  assert.equal(rows.length, 1001); // 1 header + 1,000 rows
  assert.equal(seenIds.has('R1000'), true);
  assert.equal(flushCallsWhileLocked, totalFlushCalls);

  // 9. Verify auto row expansion (+500 rows with "@" plain-text formatting) when lastRow + 1 > maxRows
  maxRowsCount = 1001; // force exact boundary at next submission (targetRow 1002 > 1001)
  const formatCountBeforeGrow = formattedRanges.length;
  const r1001 = post({ ...baseParam, requestId: 'burst-grow-1001' });
  assert.equal(r1001.status, 'success');
  assert.equal(r1001.registrationId, 'R1001');
  assert.equal(maxRowsCount, 1501);
  assert.deepEqual(
    formattedRanges.slice(formatCountBeforeGrow),
    [
      { startRow: 1002, col: 6, numRows: 500, format: '@' },
      { startRow: 1002, col: 9, numRows: 500, format: '@' },
      { startRow: 1002, col: 10, numRows: 500, format: '@' },
    ],
  );

  // 10. formatRegId stays collision-free past 9999
  const fmt = (sandbox as unknown as { formatRegId: (n: number) => string }).formatRegId;
  assert.equal(fmt(9999), 'R9999');
  assert.equal(fmt(10000), 'R10000');

  // 11. closeRegistration / openRegistration update cache instantly
  (sandbox as unknown as { closeRegistration: () => void }).closeRegistration();
  assert.equal(post({ ...baseParam, requestId: 'after-close-0001' }).status, 'closed');
  assert.equal(rows.length, 1002);
  (sandbox as unknown as { openRegistration: () => void }).openRegistration();
  assert.equal(post({ ...baseParam, requestId: 'after-open-0001' }).registrationId, 'R1002');
  // 12. Code.gs strictly validates Candidate_Name and Father_Name (dots allowed, digits/symbols/repeats rejected)
  assert.equal(post({ ...baseParam, candidateName: 'Amit123', requestId: 'bad-name-digit-01' }).status, 'error');
  assert.equal(post({ ...baseParam, candidateName: 'Amit@Sharma', requestId: 'bad-name-sym-001' }).status, 'error');
  assert.equal(post({ ...baseParam, fatherName: 'A..K. Singh', requestId: 'bad-name-dots-01' }).status, 'error');
  assert.equal(post({ ...baseParam, candidateName: 'Rammmm', requestId: 'bad-name-rep-001' }).status, 'error');
  assert.equal(post({ ...baseParam, candidateName: 'A. K. Singh', fatherName: 'R.K. Verma', requestId: 'ok-name-dots-001' }).status, 'success');

  // 13. Code.gs enforces length limits on address (5-300), email (<=100), otherDetails (<=100), and institution names (2-150)
  assert.equal(post({ ...baseParam, address: 'Hans', requestId: 'bad-addr-min-001' }).status, 'error');
  assert.equal(post({ ...baseParam, address: 'A'.repeat(301), requestId: 'bad-addr-max-001' }).status, 'error');
  assert.equal(post({ ...baseParam, address: 'Hansi', requestId: 'ok-addr-min-0001' }).status, 'success');
  assert.equal(post({ ...baseParam, address: 'A'.repeat(300), requestId: 'ok-addr-max-0001' }).status, 'success');
  assert.equal(post({ ...baseParam, email: `${'a'.repeat(89)}@example.com`, requestId: 'bad-email-max-01' }).status, 'error');
  assert.equal(post({ ...baseParam, streamTrade: 'Other', otherDetails: 'X'.repeat(101), requestId: 'bad-other-max-01' }).status, 'error');
  assert.equal(post({ ...baseParam, institutionName: 'Other', otherInstitutionName: 'I'.repeat(151), requestId: 'bad-oiti-max-001' }).status, 'error');
  assert.equal(post({ ...baseParam, qualification: '10th', streamTrade: 'HBSE', institutionName: 'S'.repeat(151), requestId: 'bad-sch-max-0001' }).status, 'error');

  // 14. setProperty failure after flush() still returns success and next ID advances cleanly (no duplicate row or ID)
  const rowsBeforePropFail = rows.length;
  const lastIdNumBefore = Number(propsMap.get('LAST_REG_NO'));
  propWriteFailOnce = true;
  const propFailRes = post({ ...baseParam, requestId: 'prop-fail-ok-001' });
  assert.equal(propFailRes.status, 'success');
  assert.equal(propFailRes.registrationId, `R${lastIdNumBefore + 1}`);
  assert.equal(rows.length, rowsBeforePropFail + 1);
  // Retrying same requestId returns deduplicated original ID
  const propFailRetry = post({ ...baseParam, requestId: 'prop-fail-ok-001' });
  assert.equal(propFailRetry.status, 'success');
  assert.equal(propFailRetry.deduplicated, true);
  assert.equal(propFailRetry.registrationId, propFailRes.registrationId);
  assert.equal(rows.length, rowsBeforePropFail + 1);
  // Next new submission reads the last sheet row ID and never reuses the ID
  const afterPropFailRes = post({ ...baseParam, requestId: 'after-prop-ok-01' });
  assert.equal(afterPropFailRes.status, 'success');
  assert.equal(afterPropFailRes.registrationId, `R${lastIdNumBefore + 2}`);

  // 15. Permanent errors return busy: false with safe generic message (never leak internal error text)
  writeFailMessage = 'You do not have permission to call SpreadsheetApp';
  writeFailOnce = true;
  const permErrRes = post({ ...baseParam, requestId: 'perm-error-00001' });
  assert.equal(permErrRes.status, 'error');
  assert.equal(permErrRes.busy, false);
  assert.ok(permErrRes.message && !permErrRes.message.toLowerCase().includes('permission'));
  assert.ok(permErrRes.message && !permErrRes.message.toLowerCase().includes('busy'));
  writeFailMessage = 'Simulated transient Sheets write failure';

  // 16. Dynamic passout year follows IST year + 1 automatically
  assert.equal(post({ ...baseParam, passoutYear: '2028', requestId: 'yr-2026-bad-0001' }).status, 'error');
  mockTodayISO = '2027-01-05';
  assert.equal(post({ ...baseParam, passoutYear: '2028', requestId: 'yr-2027-ok-00001' }).status, 'success');
  assert.equal(post({ ...baseParam, passoutYear: '2029', requestId: 'yr-2027-bad-0001' }).status, 'error');
  mockTodayISO = '2026-12-25';
});

test('name sanitization and strict validation allow dots while blocking digits, symbols, and invalid formats', () => {
  assert.equal(hasInvalidNameChars('Amit Sharma'), false);
  assert.equal(hasInvalidNameChars('A. K. Singh'), false);
  assert.equal(hasInvalidNameChars('Amit123'), true);
  assert.equal(hasInvalidNameChars('Amit@Kumar'), true);
  assert.equal(hasInvalidNameChars('Amit-Kumar'), true);

  assert.equal(sanitizeNameInput('A1. @K2..  Singh!'), 'A. K. Singh');
  assert.equal(sanitizeNameInput('..  Amit'), 'Amit');
  assert.equal(sanitizeNameInput('Amit .Kumar'), 'Amit Kumar');
  assert.equal(sanitizeNameInput('A'.repeat(80)).length, NAME_MAX_LENGTH);

  for (const good of ['Amit Sharma', 'A. K. Singh', 'A.K. Singh', 'A.K.Singh', 'Deepak Hooda', 'Poornima Devi', 'Mohd. Imran', 'S P Yadav']) {
    assert.equal(validateNameField(good, 'candidate'), null, `Expected valid name: ${good}`);
    assert.equal(validateNameField(good, 'father'), null, `Expected valid father name: ${good}`);
  }

  for (const bad of ['', 'A', 'A.', '.Amit', 'Amit123', 'Amit@Sharma', 'Amit-Kumar', 'Amit_Kumar', 'A..K. Singh', 'Amit .Kumar', 'AAA', 'Rammmm', 'अमित कुमार', 'A'.repeat(61)]) {
    assert.ok(validateNameField(bad, 'candidate'), `Expected invalid name: ${bad}`);
    assert.ok(validateNameField(bad, 'father'), `Expected invalid father name: ${bad}`);
  }

  // Live feedback waits on 1 valid letter while typing, flags on blur, and flags bad chars immediately
  assert.equal(getLiveFieldFeedback('candidateName', 'A', { isBlur: false }), null);
  assert.equal(getLiveFieldFeedback('candidateName', 'A', { isBlur: true })?.tone, 'error');
  assert.equal(getLiveFieldFeedback('candidateName', 'A. K. Singh', { isBlur: false })?.tone, 'valid');
  assert.equal(getLiveFieldFeedback('candidateName', 'Amit1', { isBlur: false })?.tone, 'error');
  assert.equal(getLiveFieldFeedback('fatherName', 'A..K.', { isBlur: false })?.tone, 'error');

  // standalone-index.html resets name touchedFields cleanly on Fill New Form
  const standaloneHtml = fs.readFileSync('src/deliverables/standalone-index.html', 'utf8');
  assert.ok(standaloneHtml.includes('touchedFields.candidateName = false; touchedFields.fatherName = false;'));
  assert.ok(!standaloneHtml.includes('status-updated'));
  assert.ok(!standaloneHtml.includes('lastSlipStatus'));
});

test('buildSlipFilename and buildSlipDetailRows format downloaded slip details cleanly', () => {
  assert.equal(buildSlipFilename('R0001', 'Mega Job Fair'), 'Mega-Job-Fair-R0001.png');
  assert.equal(
    buildSlipFilename('R1234', 'Pradhan Mantri National Apprenticeship Mela'),
    'Pradhan-Mantri-National-Apprenticeship-Mela-R1234.png',
  );
  assert.equal(buildSlipFilename('R0005', '  !!!  '), 'Registration-Slip-R0005.png');
  assert.equal(buildSlipFilename('', 'Job Fair'), 'Job-Fair-SLIP.png');

  assert.equal(
    formatSlipQualification({ qualificationLabel: 'ITI', streamLabel: 'Electrician' }),
    'ITI — Electrician',
  );
  assert.equal(
    formatSlipQualification({
      qualificationLabel: 'ITI',
      streamLabel: 'Other',
      otherDetails: 'CNC Operator',
    }),
    'ITI — Other (CNC Operator)',
  );
  assert.deepEqual(
    buildSlipDetailRows({
      candidateName: 'Amit Kumar',
      fatherName: 'Rajesh Kumar',
      qualificationLabel: 'ITI',
      streamLabel: 'Electrician',
      experienceLabel: 'Experienced (4 Years)',
    }),
    [
      { label: 'Candidate Name', value: 'Amit Kumar' },
      { label: "Father's Name", value: 'Rajesh Kumar' },
      { label: 'Qualification', value: 'ITI — Electrician' },
      { label: 'Experience', value: 'Experienced (4 Years)' },
    ],
  );
  assert.deepEqual(buildSlipDetailRows(undefined), []);
});


