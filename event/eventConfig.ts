/**
 * =====================================================================
 * नए JOB FAIR के लिए सिर्फ़ नीचे दी गई 3 चीज़ें बदलें
 * (EDIT ONLY THESE 3 VALUES BELOW)
 * =====================================================================
 *
 * ध्यान रखें:
 *   1. हर वैल्यू को single quotes ' ... ' के अंदर ही रखें।
 *   2. हर लाइन के अंत में semicolon ( ; ) रहने दें।
 *   3. SCRIPT_URL में हमेशा वही URL पेस्ट करें जो /exec पर ख़त्म हो।
 */

// 1) जॉब फेयर / इवेंट का नाम:
const EVENT_NAME = 'Mega Job Fair';

// 2) जॉब फेयर / इवेंट की तारीख़:
const EVENT_DATE = '28 December 2026';

// 3) नई Google Sheet के Apps Script से मिला /exec URL:
const SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbyl6CvFkCsvV-3XvkYr8ZYUMi7lgQq68h52_cKcmo94ADVYDMBM8dQf2KkNtETUMqvbOw/exec';

// =====================================================================
// अन्य सेटिंग्स — आमतौर पर इन्हें बदलने की ज़रूरत नहीं पड़ती
// (Rarely changed settings — leave as-is unless needed)
// =====================================================================

const INSTITUTE_NAME = 'Government ITI Hansi';
const REG_PREFIX = 'R';
const AADHAAR_REQUIRED = false;   // Aadhaar अनिवार्य करने के लिए true करें
const REGISTRATION_OPEN = true;   // फ़ॉर्म बंद करने के लिए false करें
const REGISTRATION_CLOSED_MESSAGE =
  'Online registration for this event is now closed. Please check back for upcoming events.';

// =====================================================================
// नीचे कुछ भी एडिट न करें (DO NOT EDIT BELOW THIS LINE)
// =====================================================================

export interface EventConfig {
  /** Name of the institute shown above the event title */
  instituteName: string;
  /** Main event headline shown large in the header */
  eventName: string;
  /** Event date displayed below the headline */
  eventDate: string;
  /** Prefix for generated Registration IDs (must match REG_PREFIX in event/Code.gs) */
  regPrefix: string;
  /** Google Apps Script Web App /exec URL for this event's Google Sheet */
  scriptUrl: string;
  /** Set to true to make the 12-digit Aadhaar field mandatory */
  aadhaarRequired: boolean;
  /** Set to false to close registrations and hide the form immediately */
  registrationOpen: boolean;
  /** Message shown to candidates when registrations are closed */
  registrationClosedMessage: string;
}

export const EVENT_CONFIG: EventConfig = {
  instituteName: INSTITUTE_NAME,
  eventName: EVENT_NAME,
  eventDate: EVENT_DATE,
  regPrefix: REG_PREFIX,
  scriptUrl: SCRIPT_URL,
  aadhaarRequired: AADHAAR_REQUIRED,
  registrationOpen: REGISTRATION_OPEN,
  registrationClosedMessage: REGISTRATION_CLOSED_MESSAGE,
};

export function isLongEventTitle(eventName: string): boolean {
  return eventName.trim().length > 26;
}

export function formatEventDocumentTitle(
  config: Pick<EventConfig, 'instituteName' | 'eventName'>,
): string {
  const inst = config.instituteName.trim();
  const ev = config.eventName.trim();
  if (inst && ev) return `${inst} — ${ev}`;
  return ev || inst || 'Registration Form';
}
