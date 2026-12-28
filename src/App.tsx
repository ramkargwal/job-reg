import { useEffect, useRef, useState } from 'react';
import { ConfirmationSlip } from './components/ConfirmationSlip';
import { DuplicateRegistrationModal } from './components/DuplicateRegistrationModal';
import { RegistrationClosed } from './components/RegistrationClosed';
import { RegistrationForm } from './components/RegistrationForm';
import { EVENT_CONFIG, formatEventDocumentTitle, isLongEventTitle } from '../event/eventConfig';
import {
  SavedRegistrationRecord,
  findLocalDuplicateRegistration,
  saveRegistrationToLocalStorage,
} from './utils/duplicateRegistration';
import { isAutoCloseExpired } from './utils/autoClose';
import { clearFormDraft, loadFormDraft, saveFormDraft } from './utils/formDraft';
import {
  ADDRESS_MAX_LENGTH,
  AppsScriptApiResponse,
  EMAIL_MAX_LENGTH,
  FormErrors,
  FormFieldKey,
  INSTITUTION_MAX_LENGTH,
  LiveValidatedFieldKey,
  MAX_SUBMIT_RETRIES,
  OTHER_DETAILS_MAX_LENGTH,
  QualificationKey,
  REQUEST_TIMEOUT_MS,
  RegistrationFormData,
  SubmissionResult,
  buildSubmissionPayload,
  computeRetryDelayMs,
  computeSubmissionFingerprint,
  createEmptyFormData,
  generateRequestId,
  getLiveFieldFeedback,
  hasInvalidNameChars,
  isRetryableHttpStatus,
  isValidScriptUrl,
  mapApiResponseToSubmissionResult,
  sanitizeNameInput,
  shouldRetryApiResponse,
  toTitleCase,
  validateFormData,
} from './utils/registrationLogic';

// =====================================================================
// मुख्य ऐप कंट्रोलर (src/App.tsx)
// यह फ़ाइल पूरे रजिस्ट्रेशन पोर्टल का दिमाग है: फ़ॉर्म स्टेट, ड्राफ़्ट सेव,
// डुप्लिकेट चेक, ऑटो-क्लोज़ लॉक और Apps Script सबमिशन यहीं से कंट्रोल होते हैं।
// =====================================================================

// हर टेक्स्ट फ़ील्ड की अधिकतम लंबाई ताकि गलत/बहुत बड़ा डेटा न भेजा जा सके
const FIELD_MAX_LENGTHS: Partial<Record<FormFieldKey, number>> = {
  email: EMAIL_MAX_LENGTH,
  address: ADDRESS_MAX_LENGTH,
  otherDetails: OTHER_DETAILS_MAX_LENGTH,
  institutionName: INSTITUTION_MAX_LENGTH,
  otherInstitutionName: INSTITUTION_MAX_LENGTH,
};

// जिन फ़ील्ड्स पर टाइप करते ही लाइव वैलिडेशन (तुरंत सही/ग़लत संदेश) चलता है
const LIVE_FIELDS_SET = new Set<FormFieldKey>(['candidateName', 'fatherName', 'dob', 'mobile', 'email']);

// अधूरे या फ़ेल हुए सबमिशन की requestId याद रखने के लिए sessionStorage कुंजी
// (ताकि Retry करने पर Sheet में दोबारा डुप्लिकेट एंट्री न बने)
const PENDING_REQUEST_STORAGE_KEY = 'jobfair_pending_request_v1';

interface PendingRequestRecord {
  fingerprint: string;
  requestId: string;
}

function loadPendingRequest(): PendingRequestRecord | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_REQUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRequestRecord>;
    if (typeof parsed.fingerprint === 'string' && typeof parsed.requestId === 'string' && parsed.requestId) {
      return { fingerprint: parsed.fingerprint, requestId: parsed.requestId };
    }
  } catch {
    // Ignore storage access errors in private/restricted browsers.
  }
  return null;
}

function savePendingRequest(record: PendingRequestRecord): void {
  try {
    window.sessionStorage.setItem(PENDING_REQUEST_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage access errors.
  }
}

function clearPendingRequestStorage(): void {
  try {
    window.sessionStorage.removeItem(PENDING_REQUEST_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

// टाइमआउट के साथ fetch कॉल — धीमे नेटवर्क पर रिक्वेस्ट हमेशा के लिए अटकी न रहे
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timerId);
  }
}

// पहले VITE_SCRIPT_URL env var देखें, न होने पर event/eventConfig.ts का SCRIPT_URL लें
const SCRIPT_URL = String(import.meta.env.VITE_SCRIPT_URL || EVENT_CONFIG.scriptUrl).trim();

// बिल्ड के समय vite.config.ts द्वारा सेट किया गया सटीक ऑटो-क्लोज़ टाइमस्टैम्प (ms)
// इससे बिना सर्वर को कॉल किए ब्राउज़र में ठीक समय पर फ़ॉर्म बंद हो जाता है
const BUILD_AUTO_CLOSE_AT =
  typeof __EVENT_AUTO_CLOSE_AT__ === 'number' && Number.isFinite(__EVENT_AUTO_CLOSE_AT__)
    ? __EVENT_AUTO_CLOSE_AT__
    : null;

function isLiveField(field: FormFieldKey): field is LiveValidatedFieldKey {
  return LIVE_FIELDS_SET.has(field);
}

const FIELD_ORDER: FormFieldKey[] = [
  'candidateName',
  'fatherName',
  'dob',
  'category',
  'gender',
  'mobile',
  'email',
  'state',
  'district',
  'address',
  'qualification',
  'streamTrade',
  'otherDetails',
  'institutionName',
  'otherInstitutionName',
  'passoutYear',
  'experienceStatus',
  'experienceYears',
];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

// भीड़ या नेटवर्क रुकावट के समय Apps Script पर सुरक्षित ऑटो-Retry (समान requestId के साथ)
async function sendToAppsScriptWithRetry(
  url: string,
  params: URLSearchParams,
  onStatusLabel: (label: string) => void,
): Promise<AppsScriptApiResponse> {
  for (let attempt = 0; attempt <= MAX_SUBMIT_RETRIES; attempt++) {
    if (attempt === 0) {
      onStatusLabel('कृपया प्रतीक्षा करें...');
    } else {
      onStatusLabel(`कृपया प्रतीक्षा करें, पुनः प्रयास हो रहा है... (${attempt}/${MAX_SUBMIT_RETRIES})`);
      await wait(computeRetryDelayMs(attempt));
    }

    try {
      const res = await fetchWithTimeout(url, { method: 'POST', body: params }, REQUEST_TIMEOUT_MS);
      if (!res.ok) {
        if (isRetryableHttpStatus(res.status) && attempt < MAX_SUBMIT_RETRIES) continue;
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as AppsScriptApiResponse;
      if (shouldRetryApiResponse(data) && attempt < MAX_SUBMIT_RETRIES) {
        continue;
      }
      return data;
    } catch (err) {
      const httpMatch = err instanceof Error ? /^Server returned HTTP (\d+)$/.exec(err.message) : null;
      const isPermanentHttpError = Boolean(httpMatch && !isRetryableHttpStatus(Number(httpMatch[1])));
      if (isPermanentHttpError || attempt >= MAX_SUBMIT_RETRIES) {
        throw err;
      }
    }
  }
  throw new Error('Unable to reach server');
}

export default function App() {
  // पेज खुलते समय अगर sessionStorage में इसी इवेंट का ड्राफ़्ट मौजूद है तो उसे वापस लोड करें
  const [formData, setFormData] = useState<RegistrationFormData>(
    () =>
      loadFormDraft({ eventName: EVENT_CONFIG.eventName, eventDate: EVENT_CONFIG.eventDate }) ||
      createEmptyFormData(),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Partial<Record<FormFieldKey, boolean>>>({});
  const [bannerError, setBannerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitLabel, setSubmitLabel] = useState('कृपया प्रतीक्षा करें...');
  const [slipResult, setSlipResult] = useState<SubmissionResult | null>(null);
  const [duplicateMatch, setDuplicateMatch] = useState<SavedRegistrationRecord | null>(null);
  // फ़ॉर्म खुला है या नहीं: GitHub सेटिंग AND बिल्ड-टाइम ऑटो-क्लोज़ समय — दोनों की जाँच
  const [isOpen, setIsOpen] = useState<boolean>(
    () => EVENT_CONFIG.registrationOpen && !isAutoCloseExpired(Date.now(), BUILD_AUTO_CLOSE_AT),
  );
  const [closedMessage, setClosedMessage] = useState<string>(EVENT_CONFIG.registrationClosedMessage);
  // तेज़ डबल-टैप रोकने के लिए सिंक्रोनस लॉक (React state अपडेट से पहले ही काम करता है)
  const submittingRef = useRef(false);
  const pendingRequestRef = useRef<PendingRequestRecord | null>(null);
  const nameWarnTimersRef = useRef<Partial<Record<'candidateName' | 'fatherName', number>>>({});
  const longTitle = isLongEventTitle(EVENT_CONFIG.eventName);

  const clearNameWarnTimer = (field: 'candidateName' | 'fatherName') => {
    const timerId = nameWarnTimersRef.current[field];
    if (typeof timerId === 'number') {
      window.clearTimeout(timerId);
      delete nameWarnTimersRef.current[field];
    }
  };

  useEffect(() => {
    return () => {
      clearNameWarnTimer('candidateName');
      clearNameWarnTimer('fatherName');
    };
  }, []);

  // ब्राउज़र टैब का Title और लिंक-प्रीव्यू Meta टैग्स EVENT_CONFIG से सिंक रखना
  useEffect(() => {
    const title = formatEventDocumentTitle(EVENT_CONFIG);
    document.title = title;
    const desc = `${title} (${EVENT_CONFIG.eventDate}) online registration form.`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', `${EVENT_CONFIG.eventDate} ${EVENT_CONFIG.eventName} online registration.`);
  }, []);

  useEffect(() => {
    pendingRequestRef.current = loadPendingRequest();
  }, []);

  // हर बदलाव पर फ़ॉर्म ड्राफ़्ट sessionStorage में सेव करें ताकि कॉल/रिफ्रेश पर डेटा न उड़े
  useEffect(() => {
    if (!isOpen || slipResult) return;
    saveFormDraft({ eventName: EVENT_CONFIG.eventName, eventDate: EVENT_CONFIG.eventDate }, formData);
  }, [formData, isOpen, slipResult]);

  // लाइव ब्राउज़र टाइमर: ठीक ऑटो-क्लोज़ समय पर बिना किसी सर्वर कॉल के फ़ॉर्म और Duplicate पॉपअप बंद करें
  useEffect(() => {
    if (!isOpen || BUILD_AUTO_CLOSE_AT === null) return;
    const remainingMs = BUILD_AUTO_CLOSE_AT - Date.now();
    if (remainingMs <= 0) {
      setDuplicateMatch(null);
      setIsOpen(false);
      return;
    }
    const timerId = window.setTimeout(() => {
      setDuplicateMatch(null);
      setIsOpen(false);
    }, Math.min(remainingMs, 2147483647));
    return () => window.clearTimeout(timerId);
  }, [isOpen]);

  const clearErrorKeys = (keys: FormFieldKey[]) => {
    setErrors((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const key of keys) {
        if (next[key]) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const applyLiveError = (field: LiveValidatedFieldKey, value: string, isBlur: boolean) => {
    const feedback = getLiveFieldFeedback(field, value, { isBlur });
    setErrors((prev) => {
      if (feedback?.tone === 'error') {
        if (prev[field] === feedback.message) return prev;
        return { ...prev, [field]: feedback.message };
      }
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  // इनपुट बदलते ही नाम सफ़ाई (Title Case) और लाइव त्रुटि संदेश अपडेट करना
  const handleFieldChange = (field: FormFieldKey, value: string) => {
    if (field === 'candidateName' || field === 'fatherName') {
      clearNameWarnTimer(field);
      const hadInvalidChar = hasInvalidNameChars(value);
      const nextValue = toTitleCase(sanitizeNameInput(value));
      setFormData((prev) => ({ ...prev, [field]: nextValue }));
      if (hadInvalidChar) {
        const label = field === 'fatherName' ? "father's name" : 'name';
        setErrors((prev) => ({
          ...prev,
          [field]: `Only English letters, spaces, and dot (.) are allowed in ${label}.`,
        }));
        nameWarnTimersRef.current[field] = window.setTimeout(() => {
          delete nameWarnTimersRef.current[field];
          applyLiveError(field, nextValue, false);
        }, 2500);
      } else {
        applyLiveError(field, nextValue, Boolean(touched[field]));
      }
      setBannerError('');
      return;
    }
    const maxLen = FIELD_MAX_LENGTHS[field];
    const nextValue = typeof maxLen === 'number' ? value.slice(0, maxLen) : value;
    setFormData((prev) => ({ ...prev, [field]: nextValue }));
    if (isLiveField(field)) {
      applyLiveError(field, nextValue, Boolean(touched[field]));
    } else {
      clearErrorKeys([field]);
    }
    setBannerError('');
  };

  const handleFieldBlur = (field: FormFieldKey, value: string) => {
    if (!isLiveField(field)) return;
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
    if (field === 'candidateName' || field === 'fatherName') {
      clearNameWarnTimer(field);
      const cleaned = toTitleCase(sanitizeNameInput(value).replace(/\s+/g, ' ').trim());
      setFormData((prev) => (prev[field] === cleaned ? prev : { ...prev, [field]: cleaned }));
      applyLiveError(field, cleaned, true);
      return;
    }
    applyLiveError(field, value, true);
  };

  const handleStateChange = (state: string) => {
    setFormData((prev) => ({
      ...prev,
      state,
      district: state === 'Haryana' ? prev.district : '',
    }));
    clearErrorKeys(state !== 'Haryana' ? ['state', 'district'] : ['state']);
    setBannerError('');
  };

  const handleQualificationChange = (qual: QualificationKey) => {
    setFormData((prev) => ({
      ...prev,
      qualification: qual,
      streamTrade: '',
      otherDetails: '',
      institutionName: '',
      otherInstitutionName: '',
    }));
    clearErrorKeys([
      'qualification',
      'streamTrade',
      'otherDetails',
      'institutionName',
      'otherInstitutionName',
    ]);
    setBannerError('');
  };

  const handleInstitutionChange = (value: string) => {
    setFormData((prev) => ({
      ...prev,
      institutionName: value,
      otherInstitutionName: value === 'Other' ? prev.otherInstitutionName : '',
    }));
    clearErrorKeys(
      value !== 'Other' ? ['institutionName', 'otherInstitutionName'] : ['institutionName'],
    );
    setBannerError('');
  };

  const handleStreamChange = (stream: string) => {
    setFormData((prev) => ({
      ...prev,
      streamTrade: stream,
      otherDetails: stream === 'Other' ? prev.otherDetails : '',
    }));
    clearErrorKeys(stream !== 'Other' ? ['streamTrade', 'otherDetails'] : ['streamTrade']);
    setBannerError('');
  };

  const handleExperienceStatusChange = (status: string) => {
    setFormData((prev) => ({
      ...prev,
      experienceStatus: status,
      experienceYears: status === 'Experienced' ? prev.experienceYears : '',
    }));
    clearErrorKeys(
      status !== 'Experienced' ? ['experienceStatus', 'experienceYears'] : ['experienceStatus'],
    );
    setBannerError('');
  };

  // Google Apps Script को डेटा भेजने वाला मुख्य फ़ंक्शन:
  // एक जैसा फ़िंगरप्रिंट होने पर पुरानी requestId दोबारा भेजता है ताकि डुप्लिकेट रो न बने
  const submitRegistration = async (
    payload: Record<string, string>,
    options: { forceNew?: boolean } = {},
  ) => {
    const fingerprint = computeSubmissionFingerprint(payload);
    const currentPending = pendingRequestRef.current;
    const requestId =
      !options.forceNew && currentPending && currentPending.fingerprint === fingerprint
        ? currentPending.requestId
        : generateRequestId();
    const pendingRecord = { fingerprint, requestId };
    pendingRequestRef.current = pendingRecord;
    savePendingRequest(pendingRecord);

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(payload)) {
      params.append(key, value);
    }
    params.append('requestId', requestId);

    submittingRef.current = true;
    setErrors({});
    setBannerError('');
    setSubmitting(true);
    setSubmitLabel('कृपया प्रतीक्षा करें...');

    try {
      const apiResponse = await sendToAppsScriptWithRetry(SCRIPT_URL, params, setSubmitLabel);
      const result = mapApiResponseToSubmissionResult(apiResponse || {}, payload);

      if (result.status === 'closed') {
        pendingRequestRef.current = null;
        clearPendingRequestStorage();
        setIsOpen(false);
        setClosedMessage(result.message);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (result.status === 'error') {
        if (!result.busy) {
          pendingRequestRef.current = null;
          clearPendingRequestStorage();
        }
        setBannerError(
          result.busy
            ? 'The server is very busy right now. Your details are still here — please tap Submit again to retry safely without creating a duplicate.'
            : result.message,
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      pendingRequestRef.current = null;
      clearPendingRequestStorage();
      clearFormDraft();
      if (result.registrationId) {
        saveRegistrationToLocalStorage({
          eventName: EVENT_CONFIG.eventName,
          eventDate: EVENT_CONFIG.eventDate,
          candidateName: payload.candidateName,
          mobile: payload.mobile,
          registrationId: result.registrationId,
          summary: result.summary,
        });
      }
      setSlipResult(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setBannerError(
        'Connection timed out or the server is busy. Your details are still here — please tap Submit again to retry safely without creating a duplicate.',
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setSubmitLabel('कृपया प्रतीक्षा करें...');
    }
  };

  // सबमिट बटन हैंडलर: डबल-टैप गार्ड → ऑटो-क्लोज़ जाँच → URL जाँच → वैलिडेशन → लोकल डुप्लिकेट चेक
  const handleSubmit = async (focusField: (field: FormFieldKey) => void) => {
    // Synchronous guard prevents rapid double-taps before React disables the button.
    if (submittingRef.current) return;

    if (BUILD_AUTO_CLOSE_AT !== null && isAutoCloseExpired(Date.now(), BUILD_AUTO_CLOSE_AT)) {
      setDuplicateMatch(null);
      setIsOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!isValidScriptUrl(SCRIPT_URL)) {
      setBannerError(
        'Warning: This form is not connected to the server yet. Please ask the administrator to configure SCRIPT_URL.',
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const validationErrors = validateFormData(formData);
    const firstInvalid = FIELD_ORDER.find((key) => validationErrors[key]);
    if (firstInvalid) {
      clearNameWarnTimer('candidateName');
      clearNameWarnTimer('fatherName');
      setErrors(validationErrors);
      setTouched({
        candidateName: true,
        fatherName: true,
        dob: true,
        mobile: true,
        email: true,
      });
      focusField(firstInvalid);
      return;
    }

    const payload = buildSubmissionPayload(formData);
    const fingerprint = computeSubmissionFingerprint(payload);
    const isPendingRetry = pendingRequestRef.current?.fingerprint === fingerprint;
    if (!isPendingRetry) {
      const existing = findLocalDuplicateRegistration({
        eventName: EVENT_CONFIG.eventName,
        eventDate: EVENT_CONFIG.eventDate,
        candidateName: payload.candidateName,
        mobile: payload.mobile,
      });
      if (existing) {
        setDuplicateMatch(existing);
        return;
      }
    }

    await submitRegistration(payload);
  };

  // यदि कैंडिडेट Duplicate पॉपअप से जानबूझकर नई एंट्री सबमिट करे (ऑटो-क्लोज़ चेक के साथ)
  const handleForceSubmitDuplicate = async () => {
    if (submittingRef.current) return;
    if (BUILD_AUTO_CLOSE_AT !== null && isAutoCloseExpired(Date.now(), BUILD_AUTO_CLOSE_AT)) {
      setDuplicateMatch(null);
      setIsOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const payload = buildSubmissionPayload(formData);
    setDuplicateMatch(null);
    await submitRegistration(payload, { forceNew: true });
  };

  // नया फ़ॉर्म शुरू करते समय सभी स्टेट, पेंडिंग रिक्वेस्ट और सेव ड्राफ़्ट पूरी तरह साफ़ करें
  const handleNewForm = () => {
    submittingRef.current = false;
    pendingRequestRef.current = null;
    clearNameWarnTimer('candidateName');
    clearNameWarnTimer('fatherName');
    clearPendingRequestStorage();
    clearFormDraft();
    setFormData(createEmptyFormData());
    setErrors({});
    setTouched({});
    setBannerError('');
    setDuplicateMatch(null);
    setSubmitting(false);
    setSubmitLabel('कृपया प्रतीक्षा करें...');
    setSlipResult(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen px-3 py-4 pb-10 sm:px-4 sm:py-7">
      <main className="mx-auto w-full max-w-[780px]">
        <header className="print-header-card mb-5 overflow-hidden rounded-2xl bg-gradient-to-br from-[#24075b] via-[#3b0f8c] to-[#56199f] text-center text-white shadow-[0_14px_34px_rgba(36,7,91,0.28)]">
          <div
            className="h-1 w-full bg-gradient-to-r from-[#f26b1d] via-[#f6c945] to-[#c4121a]"
            aria-hidden="true"
          />
          <div className="px-5 py-7 sm:px-8 sm:py-9">
            <p className="header-inst font-display m-0 text-[12.5px] font-semibold uppercase tracking-[0.18em] text-[#efe7ff] sm:text-[14.5px]">
              {EVENT_CONFIG.instituteName}
            </p>
            <h1
              className={`header-title font-display mt-2 mb-0 font-extrabold leading-[1.14] tracking-[-0.025em] text-balance text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.24)] sm:mt-2.5 ${
                longTitle ? 'text-[26px] sm:text-[36px]' : 'text-[34px] sm:text-[46px]'
              }`}
            >
              {EVENT_CONFIG.eventName}
            </h1>
            <div className="mt-4 flex items-center justify-center gap-3 sm:mt-5 sm:gap-4">
              <span className="h-px w-8 bg-[#f6c945]/75 sm:w-12" aria-hidden="true" />
              <p className="header-date font-display m-0 text-[15px] font-semibold tracking-[0.08em] text-[#fde08d] tabular-nums sm:text-[17.5px]">
                {EVENT_CONFIG.eventDate}
              </p>
              <span className="h-px w-8 bg-[#f6c945]/75 sm:w-12" aria-hidden="true" />
            </div>
          </div>
          <div
            className="h-[3px] w-full bg-gradient-to-r from-[#0f8f3a] via-[#1ea84d] to-[#0f8f3a]"
            aria-hidden="true"
          />
        </header>

        {/* मुख्य स्क्रीन स्विच: स्लिप तैयार हो तो स्लिप, बंद हो तो Closed कार्ड, वरना रजिस्ट्रेशन फ़ॉर्म */}
        {slipResult ? (
          <ConfirmationSlip result={slipResult} onNewForm={handleNewForm} />
        ) : !isOpen ? (
          <RegistrationClosed message={closedMessage} />
        ) : (
          <RegistrationForm
            formData={formData}
            errors={errors}
            submitting={submitting}
            submitLabel={submitLabel}
            bannerError={bannerError}
            onFieldChange={handleFieldChange}
            onFieldBlur={handleFieldBlur}
            onStateChange={handleStateChange}
            onQualificationChange={handleQualificationChange}
            onInstitutionChange={handleInstitutionChange}
            onStreamChange={handleStreamChange}
            onExperienceStatusChange={handleExperienceStatusChange}
            onWebsiteChange={(val) => setFormData((prev) => ({ ...prev, website: val }))}
            onSubmit={handleSubmit}
          />
        )}
        {duplicateMatch && (
          <DuplicateRegistrationModal
            record={duplicateMatch}
            onSubmitAgain={handleForceSubmitDuplicate}
            onClose={() => setDuplicateMatch(null)}
          />
        )}
      </main>
    </div>
  );
}
