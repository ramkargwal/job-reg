// =====================================================================
// ZERO-EDIT BACKEND — Copy, Paste, and Deploy as-is for any new event.
// No need to edit event name or date here; update them only in event/eventConfig.ts.
// =====================================================================
const SHEET_NAME = "Sheet1";
const REG_PREFIX = "R";

// Default open/closed state: kept true so opening/closing on GitHub
// (event/eventConfig.ts + auto-close.yml at 6:00 PM IST) works directly.
// Optional: closeRegistration() / openRegistration() remain available for manual override.
const REGISTRATION_OPEN = true;
const AUTO_CLOSE_TIME = "18:00"; // 24-hour IST format (HH:mm)
const AUTO_CLOSE_AT_PROP = "AUTO_CLOSE_AT";
const AUTO_CLOSE_CACHE_KEY = "AUTO_CLOSE_AT_CACHE";
const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata is fixed UTC+05:30 (no DST)
const REGISTRATION_CLOSED_MESSAGE = "Online registration for this event is now closed. Please check back for upcoming events.";

// High-traffic reliability settings (tuned for ~1,000+ registrations/hour bursts)
const REQUEST_CACHE_PREFIX = "REQ_";
const REQUEST_CACHE_TTL_SECONDS = 21600; // 6 hours (Apps Script max)
const REG_OPEN_CACHE_KEY = "REG_OPEN_STATUS";
const REG_OPEN_CACHE_TTL_SECONDS = 60;
const LOCK_WAIT_MS = 30000;
const INITIAL_SHEET_ROWS = 3000;
const ROW_GROWTH_CHUNK = 500;
const EVENT_TIMEZONE = "Asia/Kolkata";

// 20-column Sheet1 header contract (must stay in sync with src/utils/registrationLogic.ts)
const SHEET_HEADERS = [
  "Serial_No",
  "Registration_ID",
  "Submitted_At",
  "Candidate_Name",
  "Father_Name",
  "DOB",
  "Gender",
  "Category",
  "Mobile_No",
  "Email_ID",
  "Full_Address",
  "State",
  "District",
  "Qualification",
  "Stream_Trade_Degree",
  "Other_Details",
  "Institution_Name",
  "Passout_Year",
  "Experience_Status",
  "Experience_Years"
];

const ALLOWED_GENDER = ["Male", "Female"];
const ALLOWED_CATEGORY = ["General", "OBC", "SC", "ST", "EWS"];
const ALLOWED_EXPERIENCE_STATUS = ["Fresher", "Experienced"];
const ALLOWED_EXPERIENCE_YEARS = [
  "1 Year", "2 Years", "3 Years", "4 Years", "5 Years",
  "6 Years", "7 Years", "8 Years", "9 Years", "10 Years",
  "More than 10 Years"
];
const ALLOWED_STATES = ["Haryana", "Rajasthan", "Punjab", "Uttar Pradesh", "Himachal Pradesh", "Uttarakhand", "Other"];
const HARYANA_DISTRICTS = [
  "Ambala", "Bhiwani", "Charkhi Dadri", "Faridabad", "Fatehabad",
  "Gurugram", "Hansi", "Hisar", "Jhajjar", "Jind",
  "Kaithal", "Karnal", "Kurukshetra", "Mahendragarh", "Nuh",
  "Palwal", "Panchkula", "Panipat", "Rewari", "Rohtak",
  "Sirsa", "Sonipat", "Yamunanagar"
];
const ITI_NAME_OPTIONS = [
  "Govt. ITI (Women) Adampur", "Govt. ITI (Women) Hansi", "Govt. ITI (Women) Hisar",
  "Govt. ITI Adampur", "Govt. ITI Baklana", "Govt. ITI Balsamand",
  "Govt. ITI Barwala", "Govt. ITI Hansi", "Govt. ITI Hisar",
  "Govt. ITI Nalwa", "Govt. ITI Piyau Majra", "Govt. ITI Rakhi Shahpur",
  "Govt. ITI Surewala", "Sainik Pariwar Bhawan ITI Hisar", "Shri Ram Pvt. ITI (Hansi)",
  "Other"
];
const ALLOWED_QUALIFICATION_OPTIONS = {
  "10th": ["CBSE", "HBSE", "Other"],
  "12th": ["Arts", "Commerce", "Medical", "Non-Medical", "Other"],
  "ITI": [
    "Arch. Draughtsman", "Attendant Operator", "Basic Cosmetology", "CAED",
    "Carpenter", "CHNM", "COPA", "Dental Lab Technician",
    "Draughtsman (Civil)", "Draughtsman (Mech.)", "Dress Making", "Electrician",
    "Electronics Mechanic", "Fashion Design Tech.", "Fire Tech. & Safety", "Fitter",
    "Food Production (Gen.)", "Forger & Heat Treater", "Foundryman", "HSI",
    "ICTSM", "Instrument Mechanic", "Lab Assistant", "Machinist",
    "Mason", "Mech. Agri. Machinery", "Mech. Auto Elec.", "Mechanic (Diesel)",
    "Mechanic (RAC)", "Mechanic (Tractor)", "MMV", "Painter (Gen.)",
    "Plastic Processing Op.", "Plumber", "Pump Operator cum Mech.", "Sewing Technology",
    "Sheet Metal Worker", "Solar Tech. (Elec.)", "SOT (Embroidery)", "Steno (English)",
    "Steno (Hindi)", "Surveyor", "Tech. Power Electronics", "Tool & Die Maker",
    "Turner", "Welder", "Wireman", "Other"
  ],
  "Diploma": [
    "Automobile Engineering", "Chemical Engineering", "Civil Engineering",
    "Computer Science / IT", "D.Pharma", "Electrical Engineering",
    "Electronics and Communication", "Hotel Management", "Mechanical Engineering",
    "Textile Engineering", "Other"
  ],
  "Graduation": [
    "B.A.", "B.Arch", "B.Com.", "B.Ed.", "B.Lib", "B.P.Ed", "B.Pharm", "B.Sc.",
    "B.Sc. (Agriculture)", "B.Sc. (Nursing)", "B.Tech / B.E.", "B.Voc",
    "BAMS / BMS", "BBA", "BCA", "BDS", "BFA", "BHM", "LLB", "MBBS", "Other"
  ]
};

function applyPlainTextFormats(sheet, startRow, numRows) {
  if (numRows <= 0) return;
  sheet.getRange(startRow, 6, numRows, 1).setNumberFormat("@"); // F: DOB
  sheet.getRange(startRow, 9, numRows, 1).setNumberFormat("@"); // I: Mobile_No
}

// Optional manual helper — doPost() automatically calls setupSheet() on the
// very first submission to a blank sheet (creates headers, 3,000 rows, and plain-text columns).
// Never resets the LAST_REG_NO counter in PropertiesService.
function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);

  const currentMaxRows = sheet.getMaxRows();
  if (currentMaxRows < INITIAL_SHEET_ROWS) {
    sheet.insertRowsAfter(currentMaxRows, INITIAL_SHEET_ROWS - currentMaxRows);
  }

  sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
  sheet.getRange(1, 1, 1, SHEET_HEADERS.length)
    .setFontWeight("bold")
    .setBackground("#0b4f8a")
    .setFontColor("#ffffff");
  sheet.setFrozenRows(1);

  applyPlainTextFormats(sheet, 1, sheet.getMaxRows());
}

// Optional: Run this manually ONLY if you want to restart IDs from R0001
// on the same Apps Script project after clearing old data rows.
function resetRegistrationCounter() {
  PropertiesService.getScriptProperties().setProperty("LAST_REG_NO", "0");
}

function getScriptCacheSafe() {
  try {
    return typeof CacheService !== "undefined" ? CacheService.getScriptCache() : null;
  } catch (err) {
    return null;
  }
}

function sanitizeRequestId(raw) {
  const id = String(raw || "").trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(id) ? id : "";
}

function getCachedSubmission(cache, requestId) {
  if (!cache || !requestId) return null;
  try {
    const raw = cache.get(REQUEST_CACHE_PREFIX + requestId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.registrationId) return parsed;
  } catch (err) {}
  return null;
}

function putCachedSubmission(cache, requestId, record) {
  if (!cache || !requestId || !record) return;
  try {
    cache.put(REQUEST_CACHE_PREFIX + requestId, JSON.stringify(record), REQUEST_CACHE_TTL_SECONDS);
  } catch (err) {}
}

// =====================================================================
// Auto-close time helpers and open/close controls (PropertiesService + Cache)
// =====================================================================
function parseCloseTimeHHMM(raw) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(raw || "").trim());
  if (!match) return { hour: 18, minute: 0 };
  return { hour: parseInt(match[1], 10), minute: parseInt(match[2], 10) };
}

function computeNextAutoCloseAt(openedAtMs, closeTimeHHMM) {
  const closeTime = parseCloseTimeHHMM(closeTimeHHMM || AUTO_CLOSE_TIME);
  const istNow = new Date(openedAtMs + IST_OFFSET_MS);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  let day = istNow.getUTCDate();
  const openedMinutes = istNow.getUTCHours() * 60 + istNow.getUTCMinutes();
  const closeMinutes = closeTime.hour * 60 + closeTime.minute;
  if (openedMinutes >= closeMinutes) {
    day += 1;
  }
  return Date.UTC(year, month, day, closeTime.hour, closeTime.minute, 0, 0) - IST_OFFSET_MS;
}

function getStoredAutoCloseAt(props) {
  const raw = props.getProperty(AUTO_CLOSE_AT_PROP);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getAutoCloseAtMs() {
  const cache = getScriptCacheSafe();
  if (cache) {
    try {
      const cached = cache.get(AUTO_CLOSE_CACHE_KEY);
      if (cached === "NONE") return null;
      if (cached) {
        const parsed = Number(cached);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    } catch (err) {}
  }
  const stored = getStoredAutoCloseAt(PropertiesService.getScriptProperties());
  if (cache) {
    try {
      cache.put(AUTO_CLOSE_CACHE_KEY, stored ? String(stored) : "NONE", REG_OPEN_CACHE_TTL_SECONDS);
    } catch (err) {}
  }
  return stored;
}

function isRegistrationOpen(nowMs) {
  const now = typeof nowMs === "number" ? nowMs : Date.now();
  const cache = getScriptCacheSafe();
  if (cache) {
    try {
      const cached = cache.get(REG_OPEN_CACHE_KEY);
      if (cached === "false") return false;
      if (cached === "true") {
        const cachedCloseRaw = cache.get(AUTO_CLOSE_CACHE_KEY);
        if (cachedCloseRaw && cachedCloseRaw !== "NONE") {
          const cachedCloseAt = Number(cachedCloseRaw);
          if (Number.isFinite(cachedCloseAt) && cachedCloseAt > 0 && now >= cachedCloseAt) {
            closeRegistration();
            return false;
          }
          return true;
        }
        if (cachedCloseRaw === "NONE") return true;
      }
    } catch (err) {}
  }

  const props = PropertiesService.getScriptProperties();
  const override = props.getProperty("REGISTRATION_OPEN");
  let open = override === "false" ? false : (override === "true" ? true : REGISTRATION_OPEN);
  let autoCloseAt = open ? getStoredAutoCloseAt(props) : null;

  if (open && autoCloseAt !== null && now >= autoCloseAt) {
    closeRegistration();
    return false;
  }

  if (cache) {
    try {
      cache.put(REG_OPEN_CACHE_KEY, open ? "true" : "false", REG_OPEN_CACHE_TTL_SECONDS);
      cache.put(AUTO_CLOSE_CACHE_KEY, autoCloseAt ? String(autoCloseAt) : "NONE", REG_OPEN_CACHE_TTL_SECONDS);
    } catch (err) {}
  }
  return open;
}

// Run this function from the Apps Script toolbar to close registrations immediately (no redeploy needed).
function closeRegistration() {
  const props = PropertiesService.getScriptProperties();
  props.setProperty("REGISTRATION_OPEN", "false");
  props.deleteProperty(AUTO_CLOSE_AT_PROP);
  const cache = getScriptCacheSafe();
  if (cache) {
    try {
      cache.put(REG_OPEN_CACHE_KEY, "false", REG_OPEN_CACHE_TTL_SECONDS);
      cache.put(AUTO_CLOSE_CACHE_KEY, "NONE", REG_OPEN_CACHE_TTL_SECONDS);
    } catch (err) {}
  }
}

// Run this function from the Apps Script toolbar to open registrations immediately (no redeploy needed).
// Automatically closes at AUTO_CLOSE_TIME (6:00 PM IST): same day if opened before 18:00 IST,
// or next day if opened at/after 18:00 IST.
function openRegistration(nowMs) {
  const now = typeof nowMs === "number" ? nowMs : Date.now();
  const autoCloseAt = computeNextAutoCloseAt(now, AUTO_CLOSE_TIME);
  const props = PropertiesService.getScriptProperties();
  props.setProperty("REGISTRATION_OPEN", "true");
  props.setProperty(AUTO_CLOSE_AT_PROP, String(autoCloseAt));
  const cache = getScriptCacheSafe();
  if (cache) {
    try {
      cache.put(REG_OPEN_CACHE_KEY, "true", REG_OPEN_CACHE_TTL_SECONDS);
      cache.put(AUTO_CLOSE_CACHE_KEY, String(autoCloseAt), REG_OPEN_CACHE_TTL_SECONDS);
    } catch (err) {}
  }
  return autoCloseAt;
}

function doGet(e) {
  const open = isRegistrationOpen();
  const autoCloseAt = open ? getAutoCloseAtMs() : null;
  if (e && e.parameter && e.parameter.action === "status") {
    return jsonResponse({
      status: "ok",
      registrationOpen: open,
      autoCloseAt: autoCloseAt,
      autoCloseTime: AUTO_CLOSE_TIME,
      message: REGISTRATION_CLOSED_MESSAGE
    });
  }
  return ContentService
    .createTextOutput("Registration API is active. Status: " + (open ? "OPEN" : "CLOSED"))
    .setMimeType(ContentService.MimeType.TEXT);
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeMobile(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.indexOf("91") === 0) digits = digits.substring(2);
  else if (digits.length === 11 && digits.indexOf("0") === 0) digits = digits.substring(1);
  return digits;
}

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 60;
const ADDRESS_MIN_LENGTH = 5;
const ADDRESS_MAX_LENGTH = 300;
const INSTITUTION_MIN_LENGTH = 2;
const INSTITUTION_MAX_LENGTH = 150;
const OTHER_DETAILS_MAX_LENGTH = 100;
const EMAIL_MAX_LENGTH = 100;
const PASSOUT_YEAR_MIN = 2000;
const PASSOUT_YEAR_MAX_FLOOR = 2027;

function getMaxPassoutYear(todayISO) {
  const refYear = isValidISODate(todayISO) ? parseInt(todayISO.slice(0, 4), 10) : new Date().getFullYear();
  return Math.max(PASSOUT_YEAR_MAX_FLOOR, refYear + 1);
}

function isTransientBackendError(err) {
  if (err instanceof TypeError || err instanceof ReferenceError || err instanceof SyntaxError) {
    return false;
  }
  const msg = String(err && err.message ? err.message : err).toLowerCase();
  if (/permission|access denied|unauthorized|not authorized|authorization|do not have permission|not found|does not exist|cannot read propert|is not a function|is not defined/.test(msg)) {
    return false;
  }
  return /\b(timeout|timed out|busy|lock|unavailable|rate limit|temporarily|transient|deadline)\b|service error|internal error|server error|failed while accessing|service invoked too many times|too many simultaneous|try again|please wait|spreadsheets failed/.test(msg);
}

function toTitleCase(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/(^|[\s.'-])([a-z])/g, function (_, sep, ch) { return sep + ch.toUpperCase(); });
}

function validateNameField(raw, fieldType) {
  const label = fieldType === "father" ? "father's name" : "name";
  const capLabel = fieldType === "father" ? "Father's name" : "Name";
  const cleaned = String(raw || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "Please enter a valid " + label + " (at least " + NAME_MIN_LENGTH + " letters).";
  if (cleaned.length > NAME_MAX_LENGTH) return capLabel + " cannot exceed " + NAME_MAX_LENGTH + " characters.";
  if (!/^[A-Za-z. ]+$/.test(cleaned)) return "Only English letters, spaces, and dot (.) are allowed in " + label + ".";
  if (!/^[A-Za-z]/.test(cleaned)) return capLabel + " must start with a letter.";
  if (/\.\./.test(cleaned)) return "Double dots (..) are not allowed in " + label + ".";
  if (/\s\./.test(cleaned)) return "Please check the placement of dot (.) in " + label + ".";
  if ((cleaned.match(/[A-Za-z]/g) || []).length < NAME_MIN_LENGTH) return "Please enter a valid " + label + " with at least " + NAME_MIN_LENGTH + " letters.";
  if (/([A-Za-z])\1\1/i.test(cleaned)) return "Please enter a valid " + label + " (repeated letters are not allowed).";
  return "";
}

function isValidISODate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const parts = iso.split("-").map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.getUTCFullYear() === parts[0] && d.getUTCMonth() === parts[1] - 1 && d.getUTCDate() === parts[2];
}

function calculateAgeYears(dobISO, todayISO) {
  const b = dobISO.split("-").map(Number);
  const t = todayISO.split("-").map(Number);
  let age = t[0] - b[0];
  if (t[1] < b[1] || (t[1] === b[1] && t[2] < b[2])) age -= 1;
  return age;
}

function isValidMobile(mobile) {
  return /^[6-9][0-9]{9}$/.test(mobile) && !/^(\d)\1{9}$/.test(mobile);
}

function isValidEmail(email) {
  const trimmed = String(email || "").trim();
  return trimmed.indexOf("..") === -1 && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(trimmed);
}

function sanitizeForSheet(val) {
  const str = String(val === undefined || val === null ? "" : val).trim();
  if (!str) return "";
  return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
}

// Extracts request fields safely from both JSON and form-urlencoded POST payloads
function parsePayload(e) {
  const params = {};
  if (e && e.parameter) {
    Object.keys(e.parameter).forEach(function (k) {
      params[k] = e.parameter[k];
    });
  }
  if (e && e.postData && e.postData.contents) {
    const contentType = String(e.postData.type || "").toLowerCase();
    const raw = String(e.postData.contents || "").trim();
    if (contentType.indexOf("application/json") !== -1 || raw.charAt(0) === "{") {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          Object.keys(parsed).forEach(function (k) {
            params[k] = parsed[k];
          });
        }
      } catch (err) {
        console.error("parsePayload JSON parse error: " + String(err));
      }
    }
  }
  return params;
}

function getTodayISO() {
  return Utilities.formatDate(new Date(), EVENT_TIMEZONE, "yyyy-MM-dd");
}

function formatSubmittedAtIST(date) {
  return Utilities.formatDate(date || new Date(), EVENT_TIMEZONE, "yyyy-MM-dd HH:mm:ss");
}

function formatRegId(num) {
  const n = String(num);
  return REG_PREFIX + (num < 10000 ? ("0000" + n).slice(-4) : n);
}

// Computes the next registration number WITHOUT committing to PropertiesService.
// Caller must persist LAST_REG_NO only AFTER the sheet write and flush() succeed.
function computeNextRegNumber(sheet, lastRow, props) {
  // If the sheet has no candidate rows yet (fresh or cleared sheet),
  // automatically restart numbering from R0001.
  if (lastRow <= 1) {
    return 1;
  }

  let lastNum = parseInt(props.getProperty("LAST_REG_NO") || "0", 10);
  if (isNaN(lastNum) || lastNum < 0) lastNum = 0;

  // Cross-check the last written Registration_ID cell (1-cell read) so a previous
  // setProperty() failure after flush() can never reuse an existing ID.
  const lastIdRaw = String(sheet.getRange(lastRow, 2, 1, 1).getValues()[0][0] || "").trim();
  const lastMatch = lastIdRaw.match(/^(?:[A-Z]+-?)(\d+)$/);
  if (lastMatch) {
    const sheetLastNum = parseInt(lastMatch[1], 10);
    if (!isNaN(sheetLastNum) && sheetLastNum > lastNum) lastNum = sheetLastNum;
  }

  // Only scan full ID column if neither PropertiesService nor the last row had a valid ID
  if (lastNum === 0) {
    const idValues = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
    for (let i = 0; i < idValues.length; i++) {
      const rawId = String(idValues[i][0] || "").trim();
      const match = rawId.match(/^(?:[A-Z]+-?)(\d+)$/);
      if (match) {
        const numericPart = parseInt(match[1], 10);
        if (!isNaN(numericPart) && numericPart > lastNum) lastNum = numericPart;
      }
    }
  }

  return lastNum + 1;
}

// =====================================================================
// Main submission endpoint (doPost) - lock-safe for 1,000+ entries/hour bursts:
// Validate outside lock -> idempotency cache check -> 30s script lock ->
// write row + flush() -> save LAST_REG_NO -> release lock.
// =====================================================================
function doPost(e) {
  if (!isRegistrationOpen()) {
    return jsonResponse({ status: "closed", message: REGISTRATION_CLOSED_MESSAGE });
  }
  const data = parsePayload(e);
  if (String(data.website || "").trim() !== "") {
    return jsonResponse({ status: "error", message: "Invalid request." });
  }

  // Validate and normalize BEFORE acquiring the lock so invalid requests
  // never slow down or block valid candidates during burst traffic.
  const requestId = sanitizeRequestId(data.requestId);
  const candidateName = toTitleCase(String(data.candidateName || "").replace(/\s+/g, " ").trim());
  const fatherName = toTitleCase(String(data.fatherName || "").replace(/\s+/g, " ").trim());
  const dob = String(data.dob || "").trim();
  const gender = String(data.gender || "").trim();
  const category = String(data.category || "").trim();
  const mobile = normalizeMobile(data.mobile);
  const email = String(data.email || "").trim();
  const address = String(data.address || "").trim();
  const state = String(data.state || "").trim();
  const district = state === "Haryana" ? String(data.district || "").trim() : "";
  const qualification = String(data.qualification || "").trim();
  const streamTrade = String(data.streamTrade || "").trim();
  const otherDetails = String(data.otherDetails || "").trim();
  const rawInstitutionName = String(data.institutionName || "").trim();
  const otherInstitutionName = String(data.otherInstitutionName || "").trim();
  const passoutYear = String(data.passoutYear || "").trim();
  const experienceStatus = String(data.experienceStatus || "").trim();
  const experienceYears = experienceStatus === "Experienced" ? String(data.experienceYears || "").trim() : "";
  const todayISO = getTodayISO();

  const candidateNameErr = validateNameField(candidateName, "candidate");
  if (candidateNameErr) return jsonResponse({ status: "error", message: candidateNameErr });
  const fatherNameErr = validateNameField(fatherName, "father");
  if (fatherNameErr) return jsonResponse({ status: "error", message: fatherNameErr });
  if (!isValidISODate(dob) || dob > todayISO) return jsonResponse({ status: "error", message: "Please select a valid date of birth. Future dates are not allowed." });
  if (calculateAgeYears(dob, todayISO) < 14) return jsonResponse({ status: "error", message: "Minimum age not qualified (minimum 14 years required)." });
  if (ALLOWED_GENDER.indexOf(gender) === -1) return jsonResponse({ status: "error", message: "Please select a valid gender." });
  if (ALLOWED_CATEGORY.indexOf(category) === -1) return jsonResponse({ status: "error", message: "Please select your category." });
  if (!isValidMobile(mobile)) return jsonResponse({ status: "error", message: "Wrong mobile number." });
  if (email !== "") {
    if (email.length > EMAIL_MAX_LENGTH) return jsonResponse({ status: "error", message: "Email ID cannot exceed " + EMAIL_MAX_LENGTH + " characters." });
    if (!isValidEmail(email)) return jsonResponse({ status: "error", message: "Wrong email ID." });
  }
  if (!address) return jsonResponse({ status: "error", message: "Please enter your full address." });
  if (address.length < ADDRESS_MIN_LENGTH) return jsonResponse({ status: "error", message: "Please enter a valid address (at least " + ADDRESS_MIN_LENGTH + " characters)." });
  if (address.length > ADDRESS_MAX_LENGTH) return jsonResponse({ status: "error", message: "Address cannot exceed " + ADDRESS_MAX_LENGTH + " characters." });
  if (ALLOWED_STATES.indexOf(state) === -1) return jsonResponse({ status: "error", message: "Please select your state." });
  if (state === "Haryana" && HARYANA_DISTRICTS.indexOf(district) === -1) return jsonResponse({ status: "error", message: "Please select your district." });

  const allowedStreams = ALLOWED_QUALIFICATION_OPTIONS[qualification];
  if (!allowedStreams) return jsonResponse({ status: "error", message: "Please select a valid qualification." });
  if (!streamTrade || allowedStreams.indexOf(streamTrade) === -1) return jsonResponse({ status: "error", message: "Please select a valid stream / trade / degree." });
  if (streamTrade === "Other") {
    if (!otherDetails) return jsonResponse({ status: "error", message: "Please specify other details." });
    if (otherDetails.length > OTHER_DETAILS_MAX_LENGTH) return jsonResponse({ status: "error", message: "Details cannot exceed " + OTHER_DETAILS_MAX_LENGTH + " characters." });
  }
  let institutionName = rawInstitutionName;
  if (qualification === "ITI") {
    if (ITI_NAME_OPTIONS.indexOf(rawInstitutionName) === -1) return jsonResponse({ status: "error", message: "Please select your ITI name." });
    if (rawInstitutionName === "Other") {
      if (otherInstitutionName.length < INSTITUTION_MIN_LENGTH) return jsonResponse({ status: "error", message: "Please enter your ITI name." });
      if (otherInstitutionName.length > INSTITUTION_MAX_LENGTH) return jsonResponse({ status: "error", message: "ITI name cannot exceed " + INSTITUTION_MAX_LENGTH + " characters." });
      institutionName = otherInstitutionName;
    }
  } else {
    if (rawInstitutionName.length < INSTITUTION_MIN_LENGTH) return jsonResponse({ status: "error", message: "Please enter your school / institute name." });
    if (rawInstitutionName.length > INSTITUTION_MAX_LENGTH) return jsonResponse({ status: "error", message: "School / institute name cannot exceed " + INSTITUTION_MAX_LENGTH + " characters." });
  }

  const yearNum = parseInt(passoutYear, 10);
  const maxPassoutYear = getMaxPassoutYear(todayISO);
  if (!/^\d{4}$/.test(passoutYear) || isNaN(yearNum) || yearNum < PASSOUT_YEAR_MIN || yearNum > maxPassoutYear) return jsonResponse({ status: "error", message: "Please select a valid passout year." });
  if (ALLOWED_EXPERIENCE_STATUS.indexOf(experienceStatus) === -1) return jsonResponse({ status: "error", message: "Please select your experience status." });
  if (experienceStatus === "Experienced" && ALLOWED_EXPERIENCE_YEARS.indexOf(experienceYears) === -1) return jsonResponse({ status: "error", message: "Please select your years of experience." });

  // Fast-path idempotency check: if this exact retry already completed,
  // return the original Registration ID without acquiring the write lock.
  const cache = getScriptCacheSafe();
  const earlyCached = getCachedSubmission(cache, requestId);
  if (earlyCached) {
    return jsonResponse({
      status: "success",
      registrationId: earlyCached.registrationId,
      serialNo: earlyCached.serialNo,
      submittedAt: earlyCached.submittedAt,
      deduplicated: true,
      message: "Registration Successful!"
    });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    return jsonResponse({
      status: "error",
      busy: true,
      message: "Server is busy, please try again in a few seconds."
    });
  }

  try {
    // Re-check open status and idempotency cache inside the lock to prevent races.
    if (!isRegistrationOpen()) {
      return jsonResponse({ status: "closed", message: REGISTRATION_CLOSED_MESSAGE });
    }
    const lockedCached = getCachedSubmission(cache, requestId);
    if (lockedCached) {
      return jsonResponse({
        status: "success",
        registrationId: lockedCached.registrationId,
        serialNo: lockedCached.serialNo,
        submittedAt: lockedCached.submittedAt,
        deduplicated: true,
        message: "Registration Successful!"
      });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NAME);
    let lastRow = sheet ? sheet.getLastRow() : 0;
    if (!sheet || lastRow === 0) {
      setupSheet();
      sheet = ss.getSheetByName(SHEET_NAME);
      lastRow = 1;
    }

    // Prevent Google Sheets 1,000-row "out of bounds" crash during bursts
    const targetRow = lastRow + 1;
    const maxRows = sheet.getMaxRows();
    if (targetRow > maxRows) {
      const rowsToAdd = Math.max(ROW_GROWTH_CHUNK, targetRow - maxRows);
      sheet.insertRowsAfter(maxRows, rowsToAdd);
      applyPlainTextFormats(sheet, maxRows + 1, rowsToAdd);
    }

    const props = PropertiesService.getScriptProperties();
    const submittedAt = formatSubmittedAtIST(new Date());
    const serialNo = lastRow;
    const nextRegNum = computeNextRegNumber(sheet, lastRow, props);
    const registrationId = formatRegId(nextRegNum);

    const newRow = [
      serialNo, registrationId, submittedAt, sanitizeForSheet(candidateName),
      sanitizeForSheet(fatherName), dob, gender, category, mobile,
      sanitizeForSheet(email), sanitizeForSheet(address), state, district,
      qualification, streamTrade, streamTrade === "Other" ? sanitizeForSheet(otherDetails) : "",
      sanitizeForSheet(institutionName), passoutYear, experienceStatus, experienceYears
    ];

    sheet.getRange(targetRow, 1, 1, SHEET_HEADERS.length).setValues([newRow]);
    // Flush BEFORE releasing the lock so the next request's getLastRow() always
    // sees this row and never overwrites it during burst traffic.
    SpreadsheetApp.flush();

    // Persist LAST_REG_NO ONLY after sheet write + flush() succeed
    // so a failed write never permanently skips a Registration ID.
    // Guarded in its own try/catch so a property-write hiccup never returns
    // a false "busy" error after the row is already saved in Sheet1.
    try {
      props.setProperty("LAST_REG_NO", String(nextRegNum));
    } catch (propErr) {
      console.error(
        "LAST_REG_NO update failed after flush [requestId=" + (requestId || "none") + ", regId=" + registrationId + "]: " +
        (propErr && propErr.stack ? propErr.stack : String(propErr))
      );
    }

    putCachedSubmission(cache, requestId, {
      registrationId: registrationId,
      serialNo: serialNo,
      submittedAt: submittedAt
    });

    return jsonResponse({
      status: "success",
      registrationId: registrationId,
      serialNo: serialNo,
      submittedAt: submittedAt,
      message: "Registration Successful!"
    });
  } catch (err) {
    console.error(
      "doPost error [requestId=" + (requestId || "none") + "]: " +
      (err && err.stack ? err.stack : String(err))
    );
    const transient = isTransientBackendError(err);
    return jsonResponse({
      status: "error",
      busy: transient,
      message: transient
        ? "Server is busy, please try again in a few seconds."
        : "Unable to save your registration right now. Please try again later or contact the help desk."
    });
  } finally {
    lock.releaseLock();
  }
}
