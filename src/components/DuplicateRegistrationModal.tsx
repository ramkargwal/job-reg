import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { EVENT_CONFIG } from '../../event/eventConfig';
import { SavedRegistrationRecord } from '../utils/duplicateRegistration';
import { downloadRegistrationSlipPng } from '../utils/slipImage';

interface DuplicateRegistrationModalProps {
  record: SavedRegistrationRecord;
  onSubmitAgain: () => void;
  onClose: () => void;
}

export function DuplicateRegistrationModal({
  record,
  onSubmitAgain,
  onClose,
}: DuplicateRegistrationModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const downloadBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    downloadBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleDownloadSlip = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadRegistrationSlipPng({
        instituteName: EVENT_CONFIG.instituteName,
        eventName: record.eventName,
        eventDate: record.eventDate,
        registrationId: record.registrationId,
        details: record.summary,
      });
      setDownloadNotice({
        tone: 'success',
        message: 'स्लिप डाउनलोड हो गई है — कृपया अपने फ़ोन के Downloads या Gallery में चेक करें।',
      });
    } catch {
      setDownloadNotice({
        tone: 'error',
        message: 'स्लिप डाउनलोड नहीं हो सकी — कृपया इस पेज का स्क्रीनशॉट ले लें।',
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#072c56]/55 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="duplicate-modal-title"
        data-testid="duplicate-registration-modal"
        className="relative w-full max-w-[460px] rounded-2xl border border-slate-200 bg-white px-5 pt-10 pb-6 text-center shadow-[0_20px_50px_rgba(7,44,86,0.28)] sm:p-7"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="बंद करें"
          className="absolute top-2.5 right-2.5 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <h2
          id="duplicate-modal-title"
          className="m-0 text-[19.5px] font-extrabold leading-snug text-balance text-[#102438] sm:px-6 sm:text-[22px]"
        >
          आपका रजिस्ट्रेशन पहले ही हो चुका है
        </h2>

        <p className="mt-2 mb-0 text-[14.5px] font-semibold text-[#4b6075]">
          {record.eventName} · {record.eventDate}
        </p>

        <div className="mt-4 rounded-xl border-[1.5px] border-[#0b4f8a]/30 bg-slate-50 px-3 py-4 sm:px-4">
          <p
            data-testid="duplicate-modal-reg-id"
            className="m-0 break-words text-[22px] font-extrabold tracking-wide text-[#0b4f8a] sm:text-[27px]"
          >
            Registration ID: {record.registrationId}
          </p>
        </div>

        <p className="mt-4 mb-0 text-[15px] font-medium leading-relaxed text-balance text-[#102438]">
          आपको दोबारा फ़ॉर्म भरने की ज़रूरत नहीं है। नीचे हरा बटन दबाएँ।
        </p>

        <button
          ref={downloadBtnRef}
          type="button"
          onClick={handleDownloadSlip}
          disabled={downloading}
          data-testid="duplicate-download-slip-btn"
          className="mt-4 inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#15803d] px-5 py-3 text-[16.5px] font-bold text-white shadow-sm transition hover:bg-[#166534] disabled:cursor-not-allowed disabled:opacity-75"
        >
          <Download className="h-[19px] w-[19px] shrink-0" aria-hidden="true" />
          <span>{downloading ? 'कृपया प्रतीक्षा करें...' : 'Download Slip'}</span>
        </button>

        {downloadNotice && (
          <p
            role="status"
            aria-live="polite"
            className={`mt-3 mb-0 rounded-lg border px-3.5 py-2.5 text-center text-[13.5px] font-medium leading-relaxed ${
              downloadNotice.tone === 'success'
                ? 'border-[#15803d]/35 bg-[#ecfdf5] text-[#14532d]'
                : 'border-[#b45309]/40 bg-[#fffbeb] text-[#78350f]'
            }`}
          >
            {downloadNotice.message}
          </p>
        )}

        <div className="mt-4">
          <button
            type="button"
            onClick={onSubmitAgain}
            data-testid="duplicate-submit-again-btn"
            className="cursor-pointer border-0 bg-transparent px-2 py-1 text-[13.5px] font-medium text-[#4b6075] underline underline-offset-4 transition hover:text-[#0b4f8a]"
          >
            जानकारी में गलती थी? दोबारा सबमिट करें (नई ID बनेगी)
          </button>
        </div>
      </div>
    </div>
  );
}
