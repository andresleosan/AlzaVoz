'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  Trash2,
  MapPin,
  Users,
  FileText,
  X,
  Sparkles,
  Crosshair,
  RotateCcw,
} from 'lucide-react';
import { AlzaBotAvatar } from '@/components/AlzaBotAvatar';
import { QuickEscapeButton } from '@/components/QuickEscapeButton';
import { EscapeLimitsButton, QuickEscapeLimitsContent } from '@/components/QuickEscapeLimits';
import {
  EvidenceSanitizerSection,
  type PreparedAttachment,
} from '@/components/report/EvidenceSanitizerSection';
import { LocationStatusPanel } from '@/components/location/LocationStatusPanel';
import { useAppMode } from '@/context/AppModeContext';
import { usePracticeMode } from '@/context/PracticeModeContext';
import {
  SHARED_DEVICE_STORAGE_KEY,
  SHARED_SESSION_CLEAR_EVENT,
  useSharedDevice,
} from '@/context/SharedDeviceContext';
import { PracticeModeToggle } from '@/components/practice/PracticeModeBanner';
import { SharedDeviceToggle } from '@/components/shared-device/SharedDeviceBanner';
import { useNowTicker } from '@/hooks/useNowTicker';
import {
  MAX_REPORT_SUMMARY_CHARS,
  MAX_SAFE_CONTACT_NOTES_CHARS,
  REPORT_SUMMARY_BRIEF_PHRASES,
  SAFE_CONTACT_SILENT_PHRASES,
  composeReportSummaryWithSilentNote,
  isPhraseIncludedInText,
  togglePhraseInText,
} from '@/lib/accessibility/nonVoice';
import {
  assessLocation,
  normalizeAccuracy,
  normalizeTimestamp,
  type LocationSourceKind,
  type LocationStatusKind,
  type ManualLocationKind,
} from '@/lib/location/metadata';
import {
  resolveMedellinComunaOffline,
  reverseGeocodeMedellin,
} from '@/utils/medellinGeo';
import {
  buildReportWhatsAppUrl,
  createClientSecret,
  createOrRecoverReport,
  getReportByKey,
  parseReportRecoveryKey,
  uploadReportAttachment,
  updateReportSafeContact,
} from '@/lib/report/client';
import {
  REPORT_CATEGORIES,
  REPORT_COMMUNES,
  REPORT_RISK_LEVELS,
  RESERVED_COMMUNE,
  SAFE_CONTACT_CHANNELS,
  SAFE_CONTACT_DAYS,
  SAFE_CONTACT_TIME_SLOTS,
  attachmentKindForMime,
  type ReportCategory,
  type ReportRecord,
  type ReportRiskLevel,
  type SafeContactConfig,
  type SafeContactChannel,
  type SafeContactDays,
  type SafeContactTimeSlot,
} from '@/lib/report/contracts';

const DRAFT_STORAGE_KEY = 'alzavoz_report_draft';
const RECORDING_STORAGE_KEY = 'alzavoz_recording_key';

function createPracticeReportCode(): string {
  const randomBytes = new Uint32Array(1);
  crypto.getRandomValues(randomBytes);
  const sixDigits = 100000 + (randomBytes[0] % 900000);
  return `SIM-${new Date().getFullYear()}-${sixDigits}`;
}

const control =
  'touch-target-min min-h-[56px] min-w-[56px] max-w-full inline-flex items-center justify-center rounded-xl border border-gray-600 px-4 py-3 text-center font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-200 disabled:opacity-50 motion-safe:active:scale-95';

type Step = 1 | 2 | 3;

const STEP_TITLES: Record<Step, string> = {
  1: 'Paso 1: Relato y lugar de los hechos',
  2: 'Paso 2: Evidencias limpias y protección de voz',
  3: 'Paso 3: Contacto seguro, vista previa y envío',
};

interface ReportLocationState {
  source: LocationSourceKind;
  manualKind?: ManualLocationKind;
  status: LocationStatusKind;
  timestamp: number | null;
  accuracy: number | null;
  resolvedOutsideMedellin: boolean;
  errorMessage: string | null;
}

interface DraftData {
  category: ReportCategory;
  riskLevel: ReportRiskLevel;
  commune: string;
  neighborhoodReference: string;
  incidentDate: string;
  summary: string;
  writtenEvidenceNote: string;
}

const DEFAULT_DRAFT: DraftData = {
  category: 'violencia-genero-intrafamiliar',
  riskLevel: 'alto',
  commune: RESERVED_COMMUNE,
  neighborhoodReference: '',
  incidentDate: '',
  summary: '',
  writtenEvidenceNote: '',
};

function loadInitialDraft(): DraftData {
  if (typeof window === 'undefined') return DEFAULT_DRAFT;
  try {
    if (sessionStorage.getItem(SHARED_DEVICE_STORAGE_KEY) === 'true') {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      return DEFAULT_DRAFT;
    }
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return DEFAULT_DRAFT;
    const parsed = JSON.parse(raw) as Partial<DraftData>;
    return {
      category: parsed.category ?? DEFAULT_DRAFT.category,
      riskLevel: parsed.riskLevel ?? DEFAULT_DRAFT.riskLevel,
      commune: parsed.commune ?? DEFAULT_DRAFT.commune,
      neighborhoodReference:
        typeof parsed.neighborhoodReference === 'string' ? parsed.neighborhoodReference : '',
      incidentDate: typeof parsed.incidentDate === 'string' ? parsed.incidentDate : '',
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      writtenEvidenceNote:
        typeof parsed.writtenEvidenceNote === 'string' ? parsed.writtenEvidenceNote : '',
    };
  } catch {
    return DEFAULT_DRAFT;
  }
}

function loadInitialSessionRecordingKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    if (sessionStorage.getItem(SHARED_DEVICE_STORAGE_KEY) === 'true') {
      sessionStorage.removeItem(RECORDING_STORAGE_KEY);
      return '';
    }
    return sessionStorage.getItem(RECORDING_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function SafeContactStatusCard({
  record,
  secretKey,
  onUpdated,
  triggerHaptic,
}: {
  record: ReportRecord;
  secretKey: string;
  onUpdated: (updated: ReportRecord) => void;
  triggerHaptic: (ms: number) => void;
}) {
  const currentConfig: SafeContactConfig = record.safeContact ?? { preference: 'no_contact' };
  const [isEditing, setIsEditing] = useState(false);
  const [channel, setChannel] = useState<SafeContactChannel>(currentConfig.channel ?? 'whatsapp');
  const [contactValue, setContactValue] = useState(currentConfig.contactValue ?? '');
  const [timeSlot, setTimeSlot] = useState<SafeContactTimeSlot>(currentConfig.timeSlot ?? 'morning');
  const [customStart, setCustomStart] = useState(currentConfig.customStart ?? '08:00');
  const [customEnd, setCustomEnd] = useState(currentConfig.customEnd ?? '12:00');
  const [days, setDays] = useState<SafeContactDays>(currentConfig.days ?? 'all');
  const [safetyNotes, setSafetyNotes] = useState(currentConfig.safetyNotes ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editToggleRef = useRef<HTMLButtonElement | null>(null);
  const valueInputRef = useRef<HTMLInputElement | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactValue.trim()) {
      setError('Indica tu número, usuario o correo de contacto seguro.');
      window.setTimeout(() => {
        valueInputRef.current?.focus();
      }, 0);
      return;
    }
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      const config: SafeContactConfig = {
        preference: 'safe_contact',
        channel,
        contactValue: contactValue.trim(),
        timeSlot,
        ...(timeSlot === 'custom' ? { customStart, customEnd } : {}),
        days,
        safetyNotes: safetyNotes.trim() || undefined,
      };

      if (record.code.startsWith('SIM-')) {
        const updated: ReportRecord = {
          ...record,
          safeContact: config,
        };
        onUpdated(updated);
        setIsEditing(false);
        setMessage('Condiciones de contacto simuladas actualizadas exitosamente.');
        triggerHaptic(30);
        return;
      }

      const updated = await updateReportSafeContact(record.code, secretKey, config);
      onUpdated(updated);
      setIsEditing(false);
      setMessage('Condiciones de contacto actualizadas exitosamente.');
      triggerHaptic(30);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al actualizar contacto.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleWithdraw = async () => {
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (record.code.startsWith('SIM-')) {
        const updated: ReportRecord = {
          ...record,
          safeContact: { preference: 'no_contact' },
        };
        onUpdated(updated);
        setIsEditing(false);
        setMessage('Preferencia simulada actualizada a NO CONTACTO.');
        triggerHaptic(30);
        return;
      }

      const updated = await updateReportSafeContact(record.code, secretKey, { preference: 'no_contact' });
      onUpdated(updated);
      setIsEditing(false);
      setMessage('Preferencia actualizada a NO CONTACTO. El equipo no podrá comunicarse contigo.');
      triggerHaptic(30);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al retirar contacto.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div data-testid="safe-contact-card" className="rounded-xl border border-violet-500/40 bg-[#0B0F19] p-4 space-y-3 mt-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h3 className="text-sm font-bold text-white">
          Condiciones de contacto vigentes
        </h3>
        <span
          data-testid="safe-contact-badge"
          className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
            currentConfig.preference === 'no_contact'
              ? 'bg-amber-950/80 text-amber-200 border border-amber-500/40'
              : 'bg-emerald-950/80 text-emerald-200 border border-emerald-500/40'
          }`}
        >
          {currentConfig.preference === 'no_contact' ? (
            <>
              <span aria-hidden="true">🚫 </span>
              <span>Sin contacto (No recibir mensajes)</span>
            </>
          ) : (
            <>
              <span aria-hidden="true">🛡️ </span>
              <span>Contacto seguro ({currentConfig.channel?.toUpperCase()})</span>
            </>
          )}
        </span>
      </div>

      {currentConfig.preference === 'safe_contact' ? (
        <div className="text-xs text-gray-300 space-y-1">
          <p>
            <strong>Canal:</strong> {currentConfig.channel?.toUpperCase()} · <strong>Dato:</strong>{' '}
            <span data-sensitive="true">{currentConfig.contactValue}</span>
          </p>
          <p>
            <strong>Franja horaria:</strong>{' '}
            {currentConfig.timeSlot === 'custom'
              ? `${currentConfig.customStart} – ${currentConfig.customEnd} COT`
              : currentConfig.timeSlot === 'morning'
              ? 'Mañana (08:00 – 12:00 COT)'
              : currentConfig.timeSlot === 'afternoon'
              ? 'Tarde (14:00 – 18:00 COT)'
              : 'Noche (18:00 – 21:00 COT)'}{' '}
            · <strong>Días:</strong>{' '}
            {currentConfig.days === 'weekdays'
              ? 'Lunes a Viernes'
              : currentConfig.days === 'weekends'
              ? 'Fines de semana'
              : 'Todos los días'}
          </p>
          {currentConfig.safetyNotes && (
            <p>
              <strong>Notas para el equipo:</strong> {currentConfig.safetyNotes}
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-gray-300">
          Has seleccionado la opción de <strong>no recibir mensajes ni llamadas</strong>. El equipo tiene estrictamente prohibido contactarte para salvaguardar tu seguridad.
        </p>
      )}

      {message && (
        <p role="status" className="text-xs text-emerald-300 font-medium">
          {message}
        </p>
      )}
      {error && (
        <p id="safe-contact-edit-error" role="alert" className="text-xs text-red-300 font-medium">
          {error}
        </p>
      )}

      {!isEditing ? (
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            ref={editToggleRef}
            type="button"
            id="btn-edit-safe-contact"
            onClick={() => {
              setChannel(currentConfig.channel ?? 'whatsapp');
              setContactValue(currentConfig.contactValue ?? '');
              setTimeSlot(currentConfig.timeSlot ?? 'morning');
              setCustomStart(currentConfig.customStart ?? '08:00');
              setCustomEnd(currentConfig.customEnd ?? '12:00');
              setDays(currentConfig.days ?? 'all');
              setSafetyNotes(currentConfig.safetyNotes ?? '');
              setIsEditing(true);
              setMessage(null);
              setError(null);
              window.setTimeout(() => {
                valueInputRef.current?.focus();
              }, 0);
            }}
            className="min-h-12 px-3 py-2 text-xs font-semibold rounded-lg bg-gray-800 text-white hover:bg-gray-700 border border-gray-600"
          >
            Modificar condiciones seguras
          </button>
          {currentConfig.preference === 'safe_contact' && (
            <button
              type="button"
              id="btn-withdraw-safe-contact"
              disabled={isSaving}
              onClick={handleWithdraw}
              className="min-h-12 px-3 py-2 text-xs font-semibold rounded-lg bg-red-950/80 text-red-200 hover:bg-red-900 border border-red-700"
            >
              Retirar contacto por completo
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={handleSave} className="border-t border-gray-700 pt-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-safe-channel" className="block text-xs font-semibold text-white mb-1">
                Canal seguro
              </label>
              <select
                id="edit-safe-channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value as SafeContactChannel)}
                className="min-h-12 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-xs text-white"
              >
                {SAFE_CONTACT_CHANNELS.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-safe-value" className="block text-xs font-semibold text-white mb-1">
                Dato de contacto (teléfono, usuario o correo)
              </label>
              <input
                ref={valueInputRef}
                id="edit-safe-value"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={contactValue}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={error ? 'safe-contact-edit-error' : undefined}
                onChange={(e) => {
                  setContactValue(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="+57 300 0000000"
                className="min-h-12 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-safe-slot" className="block text-xs font-semibold text-white mb-1">
                Franja horaria (COT)
              </label>
              <select
                id="edit-safe-slot"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value as SafeContactTimeSlot)}
                className="min-h-12 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-xs text-white"
              >
                {SAFE_CONTACT_TIME_SLOTS.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-safe-days" className="block text-xs font-semibold text-white mb-1">
                Días permitidos
              </label>
              <select
                id="edit-safe-days"
                value={days}
                onChange={(e) => setDays(e.target.value as SafeContactDays)}
                className="min-h-12 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-xs text-white"
              >
                {SAFE_CONTACT_DAYS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {timeSlot === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-custom-start" className="block text-xs text-gray-300 mb-1">
                  Hora inicio (HH:MM)
                </label>
                <input
                  id="edit-custom-start"
                  type="time"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-12 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="edit-custom-end" className="block text-xs text-gray-300 mb-1">
                  Hora fin (HH:MM)
                </label>
                <input
                  id="edit-custom-end"
                  type="time"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-12 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-xs text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="edit-safe-notes" className="block text-xs font-semibold text-white mb-1">
              Notas de discreción
            </label>
            <input
              id="edit-safe-notes"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={safetyNotes}
              onChange={(e) => setSafetyNotes(e.target.value)}
              placeholder="Instrucciones para el equipo (opcional)"
              maxLength={200}
              className="min-h-12 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-xs text-white"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              id="btn-save-safe-contact"
              disabled={isSaving}
              className="min-h-12 px-4 py-2 text-xs font-bold rounded-lg bg-emerald-800 text-white hover:bg-emerald-700"
            >
              {isSaving ? 'Guardando…' : 'Guardar condiciones'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setError(null);
                window.setTimeout(() => {
                  editToggleRef.current?.focus();
                }, 0);
              }}
              className="min-h-12 px-3 py-2 text-xs font-semibold rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function ConfidentialReportPanel() {
  const { setNavigationLocked, triggerHaptic } = useAppMode();
  const { isPracticeMode, showSimulationModal, simulationModal } = usePracticeMode();
  const { isSharedDevice, openExternalRecordsGuide } = useSharedDevice();
  const [step, setStep] = useState<Step>(1);
  const [category, setCategory] = useState<ReportCategory>(DEFAULT_DRAFT.category);
  const [riskLevel, setRiskLevel] = useState<ReportRiskLevel>(DEFAULT_DRAFT.riskLevel);
  const [commune, setCommune] = useState<string>(DEFAULT_DRAFT.commune);
  const [neighborhoodReference, setNeighborhoodReference] = useState(DEFAULT_DRAFT.neighborhoodReference);
  const [incidentDate, setIncidentDate] = useState(DEFAULT_DRAFT.incidentDate);
  const [summary, setSummary] = useState(DEFAULT_DRAFT.summary);
  const [writtenEvidenceNote, setWrittenEvidenceNote] = useState(DEFAULT_DRAFT.writtenEvidenceNote);
  const [recordingKey, setRecordingKey] = useState('');
  const [sessionRecordingKey, setSessionRecordingKey] = useState<string>('');
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [attachments, setAttachments] = useState<PreparedAttachment[]>([]);
  const [privacyAck, setPrivacyAck] = useState(false);

  const [submittedRecord, setSubmittedRecord] = useState<ReportRecord | null>(null);
  const [submittedSecret, setSubmittedSecret] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [invalidField, setInvalidField] = useState<'summary' | 'safeContact' | 'privacyAck' | null>(null);
  const [stepLiveMessage, setStepLiveMessage] = useState('');

  const [lookupKey, setLookupKey] = useState('');
  const [lookupResult, setLookupResult] = useState<ReportRecord | null>(null);

  // Safe contact preferences (Tarea 11 / Idea I001)
  const [contactPreference, setContactPreference] = useState<'no_contact' | 'safe_contact'>('no_contact');
  const [safeChannel, setSafeChannel] = useState<SafeContactChannel>('whatsapp');
  const [safeContactValue, setSafeContactValue] = useState('');
  const [safeTimeSlot, setSafeTimeSlot] = useState<SafeContactTimeSlot>('morning');
  const [safeCustomStart, setSafeCustomStart] = useState('08:00');
  const [safeCustomEnd, setSafeCustomEnd] = useState('12:00');
  const [safeDays, setSafeDays] = useState<SafeContactDays>('all');
  const [safeNotes, setSafeNotes] = useState('');

  // Vista previa de lo que se comparte: precisión territorial y exclusiones reversibles (Tarea 12 / Idea I002 + T19)
  const [reportLocationPrecision, setReportLocationPrecision] = useState<'full' | 'commune_only' | 'none'>('full');
  const [excludedAttachmentIds, setExcludedAttachmentIds] = useState<string[]>([]);
  const [isRecordingExcluded, setIsRecordingExcluded] = useState(false);
  // Ubicación opcional bajo demanda con edad, precisión y corrección manual (Tarea 17 / Idea I007)
  const [reportLocationState, setReportLocationState] = useState<ReportLocationState | null>(null);

  const attemptRef = useRef<{ requestId: string; clientSecret: string } | null>(null);
  const attachmentsRef = useRef<PreparedAttachment[]>([]);
  const locationRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const neighborhoodInputRef = useRef<HTMLInputElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const summaryInputRef = useRef<HTMLTextAreaElement | null>(null);
  const safeContactInputRef = useRef<HTMLInputElement | null>(null);
  const privacyAckRef = useRef<HTMLInputElement | null>(null);
  const receiptHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const previewCardRef = useRef<HTMLDivElement | null>(null);
  const unlinkRecordingBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreRecordingBtnRef = useRef<HTMLButtonElement | null>(null);
  const focusReceiptOnModalCloseRef = useRef(false);

  useEffect(() => {
    if (!simulationModal && focusReceiptOnModalCloseRef.current) {
      focusReceiptOnModalCloseRef.current = false;
      const timer = window.setTimeout(() => {
        receiptHeadingRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [simulationModal]);

  const includedAttachments = attachments.filter((item) => !excludedAttachmentIds.includes(item.id));
  const excludedPreviewAttachments = attachments.filter((item) => excludedAttachmentIds.includes(item.id));
  const effectiveRecordingKey = isRecordingExcluded ? '' : recordingKey.trim();
  const pendingAttachments = includedAttachments.filter((item) => !item.uploadedReceipt);
  const isPartiallySubmitted = Boolean(submittedRecord && pendingAttachments.length > 0);
  const isComplete = Boolean(submittedRecord && pendingAttachments.length === 0);
  const composedSummary = composeReportSummaryWithSilentNote(summary, writtenEvidenceNote);

  const reportNow = useNowTicker(
    Boolean(reportLocationState && reportLocationState.timestamp !== null)
  );
  const reportLocationAssessment = reportLocationState
    ? assessLocation({
        source: reportLocationState.source,
        manualKind: reportLocationState.manualKind,
        status: reportLocationState.status,
        timestamp: reportLocationState.timestamp,
        accuracy: reportLocationState.accuracy,
        now: reportNow,
      })
    : null;

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    setNavigationLocked(busy || isPartiallySubmitted);
    return () => setNavigationLocked(false);
  }, [busy, isPartiallySubmitted, setNavigationLocked]);

  const invalidateLocationRequests = useCallback(() => {
    ++locationRequestIdRef.current;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      invalidateLocationRequests();
      for (const item of attachmentsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [invalidateLocationRequests]);

  const clearReportFormState = useCallback((resetAllContext: boolean) => {
    ++locationRequestIdRef.current;
    for (const item of attachmentsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setAttachments([]);
    setExcludedAttachmentIds([]);
    setIsRecordingExcluded(false);
    setNeighborhoodReference('');
    setIncidentDate('');
    setSummary('');
    setWrittenEvidenceNote('');
    setRecordingKey('');
    setReportLocationState(null);
    if (resetAllContext) {
      setCategory('violencia-genero-intrafamiliar');
      setRiskLevel('alto');
      setCommune(RESERVED_COMMUNE);
      setSessionRecordingKey('');
      setContactPreference('no_contact');
      setSafeChannel('whatsapp');
      setSafeContactValue('');
      setSafeTimeSlot('morning');
      setSafeCustomStart('08:00');
      setSafeCustomEnd('12:00');
      setSafeDays('all');
      setSafeNotes('');
      setReportLocationPrecision('full');
      setLookupKey('');
      setLookupResult(null);
    }
    setPrivacyAck(false);
    setSubmittedRecord(null);
    setSubmittedSecret('');
    attemptRef.current = null;
    setError('');
    setStatusMessage('');
    setStep(1);
    try {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      if (resetAllContext) {
        sessionStorage.removeItem(RECORDING_STORAGE_KEY);
      }
    } catch {
      // Ignore.
    }
  }, []);

  useEffect(() => {
    const onSharedClear = () => {
      clearReportFormState(true);
    };
    window.addEventListener(SHARED_SESSION_CLEAR_EVENT, onSharedClear);
    window.addEventListener('alzavoz:escape', onSharedClear);
    return () => {
      window.removeEventListener(SHARED_SESSION_CLEAR_EVENT, onSharedClear);
      window.removeEventListener('alzavoz:escape', onSharedClear);
    };
  }, [clearReportFormState]);

  useEffect(() => {
    const restoreTimer = setTimeout(() => {
      const savedDraft = loadInitialDraft();
      const savedRecordingKey = loadInitialSessionRecordingKey();
      setCategory((prev) => (prev === DEFAULT_DRAFT.category ? savedDraft.category : prev));
      setRiskLevel((prev) => (prev === DEFAULT_DRAFT.riskLevel ? savedDraft.riskLevel : prev));
      setCommune((prev) => (prev === DEFAULT_DRAFT.commune ? savedDraft.commune : prev));
      setNeighborhoodReference((prev) =>
        prev === DEFAULT_DRAFT.neighborhoodReference ? savedDraft.neighborhoodReference : prev
      );
      setIncidentDate((prev) =>
        prev === DEFAULT_DRAFT.incidentDate ? savedDraft.incidentDate : prev
      );
      setSummary((prev) => (prev === DEFAULT_DRAFT.summary ? savedDraft.summary : prev));
      setWrittenEvidenceNote((prev) =>
        prev === DEFAULT_DRAFT.writtenEvidenceNote ? savedDraft.writtenEvidenceNote : prev
      );
      if (savedRecordingKey) {
        setSessionRecordingKey((prev) => prev || savedRecordingKey);
      }
      setDraftHydrated(true);
    }, 0);
    return () => clearTimeout(restoreTimer);
  }, []);

  useEffect(() => {
    if (!draftHydrated) return;
    const isDefaultEmptyDraft =
      category === 'violencia-genero-intrafamiliar' &&
      riskLevel === 'alto' &&
      commune === RESERVED_COMMUNE &&
      neighborhoodReference === '' &&
      incidentDate === '' &&
      summary === '' &&
      writtenEvidenceNote === '';
    if (isSharedDevice || isDefaultEmptyDraft) {
      try {
        sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
      return;
    }
    if (isComplete) return;
    try {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          category,
          riskLevel,
          commune,
          neighborhoodReference,
          incidentDate,
          summary,
          writtenEvidenceNote,
        })
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [draftHydrated, category, riskLevel, commune, neighborhoodReference, incidentDate, summary, writtenEvidenceNote, isComplete, isSharedDevice]);

  function handleAddAttachment(item: PreparedAttachment) {
    setAttachments((prev) => [...prev, item]);
  }

  function handleRemoveAttachment(id: string) {
    setExcludedAttachmentIds((prev) => prev.filter((entry) => entry !== id));
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  }

  function goToStep(target: Step) {
    setError('');
    setInvalidField(null);
    setStep(target);
    setStepLiveMessage(
      `Paso ${target} de 3: ${STEP_TITLES[target].replace(/^Paso \d+: /, '')}.`
    );
    window.setTimeout(() => {
      stepHeadingRef.current?.focus();
    }, 0);
  }

  function handleNextFromStep1() {
    if (composedSummary.isTooShort) {
      setError('Describe brevemente lo ocurrido (mínimo 15 caracteres) antes de continuar.');
      setInvalidField('summary');
      window.setTimeout(() => {
        summaryInputRef.current?.focus();
      }, 0);
      return;
    }
    goToStep(2);
  }

  function handleLoadPracticeData() {
    ++locationRequestIdRef.current;
    setReportLocationState(null);
    setCategory('abuso-autoridad-reten');
    setRiskLevel('medio');
    setCommune('04-aranjuez');
    setNeighborhoodReference('Parque de Aranjuez (Simulado)');
    setIncidentDate(new Date().toISOString().slice(0, 10));
    setSummary(
      'Simulación de práctica: Retén policial sin orden visible en la carrera 49. No hubo agresiones físicas, solo solicitud de documentos. Caso ficticio para ensayo.'
    );
    setWrittenEvidenceNote('');
    setError('');
    triggerHaptic(30);
  }

  function markManualLocationOverride() {
    ++locationRequestIdRef.current;
    setReportLocationState((prev) => {
      if (!prev) return prev;
      return {
        source: 'manual',
        manualKind: 'corrected',
        status: 'success',
        timestamp: Date.now(),
        accuracy: null,
        resolvedOutsideMedellin: false,
        errorMessage: null,
      };
    });
  }

  function handleResetLocationToReserve() {
    ++locationRequestIdRef.current;
    triggerHaptic(20);
    setCommune(RESERVED_COMMUNE);
    setNeighborhoodReference('');
    setReportLocationState(null);
  }

  function handleFocusManualLocationCorrection() {
    triggerHaptic(20);
    neighborhoodInputRef.current?.focus();
  }

  function handleQueryReportLocation() {
    if (busy || isComplete) return;
    triggerHaptic(30);
    const reqId = ++locationRequestIdRef.current;

    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setReportLocationState({
        source: null,
        status: 'error',
        timestamp: null,
        accuracy: null,
        resolvedOutsideMedellin: false,
        errorMessage: 'Geolocalización no soportada en este dispositivo',
      });
      return;
    }

    setReportLocationState({
      source: null,
      status: 'loading',
      timestamp: null,
      accuracy: null,
      resolvedOutsideMedellin: false,
      errorMessage: null,
    });

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (!isMountedRef.current || reqId !== locationRequestIdRef.current) return;
        const safeTimestamp = normalizeTimestamp(pos.timestamp);
        const safeAccuracy = normalizeAccuracy(pos.coords.accuracy);
        const offlineMatch = resolveMedellinComunaOffline(
          pos.coords.latitude,
          pos.coords.longitude
        );
        const withinMedellin = offlineMatch.distanceMeters <= 15000;

        if (withinMedellin) {
          setCommune(offlineMatch.zone.name);
        }

        setReportLocationState({
          source: 'gps',
          status: 'success',
          timestamp: safeTimestamp,
          accuracy: safeAccuracy,
          resolvedOutsideMedellin: !withinMedellin,
          errorMessage: null,
        });

        try {
          const enriched = await reverseGeocodeMedellin(
            pos.coords.latitude,
            pos.coords.longitude
          );
          if (!isMountedRef.current || reqId !== locationRequestIdRef.current) return;
          const suggestedRef =
            enriched.address !== 'Dirección exacta sin confirmar'
              ? enriched.address
              : enriched.neighborhood !== 'Barrio sin confirmar'
              ? enriched.neighborhood
              : '';
          if (suggestedRef) {
            setNeighborhoodReference(suggestedRef);
          }
        } catch {
          // Conserva la referencia manual existente sin inventar dirección.
        }
      },
      (err) => {
        if (!isMountedRef.current || reqId !== locationRequestIdRef.current) return;
        const isDenied = err.code === err.PERMISSION_DENIED;
        const msg = isDenied
          ? 'Permiso de GPS no concedido'
          : err.code === err.TIMEOUT
          ? 'Tiempo de espera agotado buscando señal GPS'
          : 'No se pudo obtener la ubicación GPS';

        setReportLocationState({
          source: null,
          status: isDenied ? 'denied' : 'error',
          timestamp: null,
          accuracy: null,
          resolvedOutsideMedellin: false,
          errorMessage: msg,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 5000,
      }
    );
  }

  async function handleSubmitToD1() {
    if (busy) return;
    if (composedSummary.isTooShort) {
      setError('El relato debe tener al menos 15 caracteres.');
      setInvalidField('summary');
      setStep(1);
      setStepLiveMessage('Falta el relato en el Paso 1.');
      window.setTimeout(() => {
        summaryInputRef.current?.focus();
      }, 0);
      return;
    }
    if (composedSummary.exceedsMax) {
      setError(
        `El relato combinado con la nota escrita supera el límite de ${MAX_REPORT_SUMMARY_CHARS} caracteres. Acorta alguno de los textos antes de radicar.`
      );
      setInvalidField('summary');
      setStepLiveMessage('El relato combinado supera el límite de caracteres.');
      return;
    }
    if (contactPreference === 'safe_contact' && !safeContactValue.trim()) {
      setError('Indica tu teléfono o dato de contacto seguro antes de continuar, o selecciona la opción "No recibir mensajes".');
      setInvalidField('safeContact');
      window.setTimeout(() => {
        safeContactInputRef.current?.focus();
      }, 0);
      return;
    }
    if (!privacyAck) {
      setError('Marca la casilla confirmando que leíste qué comparte cada canal y los límites de privacidad.');
      setInvalidField('privacyAck');
      window.setTimeout(() => {
        privacyAckRef.current?.focus();
      }, 0);
      return;
    }
    setInvalidField(null);

    setBusy(true);
    setError('');
    setStatusMessage('Radicando expediente en Cloudflare D1…');
    if (!attemptRef.current) {
      attemptRef.current = {
        requestId: crypto.randomUUID(),
        clientSecret: createClientSecret(),
      };
    }
    const { requestId, clientSecret } = attemptRef.current;
    setSubmittedSecret(clientSecret);

    const safeContactConfig: SafeContactConfig =
      contactPreference === 'no_contact'
        ? { preference: 'no_contact' }
        : {
            preference: 'safe_contact',
            channel: safeChannel,
            contactValue: safeContactValue.trim(),
            timeSlot: safeTimeSlot,
            ...(safeTimeSlot === 'custom' ? { customStart: safeCustomStart, customEnd: safeCustomEnd } : {}),
            days: safeDays,
            safetyNotes: safeNotes.trim() || undefined,
          };

    const finalCommune = reportLocationPrecision === 'none' ? RESERVED_COMMUNE : commune;
    const finalNeighborhood = reportLocationPrecision === 'full' ? neighborhoodReference : '';
    const attachmentsToSend = includedAttachments;
    const includedIds = new Set(attachmentsToSend.map((item) => item.id));

    if (isPracticeMode) {
      const mockCode = createPracticeReportCode();
      const simulatedRecord: ReportRecord = {
        code: mockCode,
        requestId,
        category,
        riskLevel,
        commune: finalCommune,
        neighborhoodReference: finalNeighborhood,
        summary: composedSummary.combined,
        incidentDate: incidentDate || new Date().toISOString().slice(0, 10),
        recordingSessionId: effectiveRecordingKey || null,
        recordingClipCount: effectiveRecordingKey ? 1 : 0,
        expectedAttachments: attachmentsToSend.length,
        attachmentCount: attachmentsToSend.length,
        status: 'recibido (simulado)',
        createdAt: new Date().toISOString(),
        attachments: attachmentsToSend.map((att, i) => ({
          index: i,
          kind: attachmentKindForMime(att.mime),
          mime: att.mime,
          bytes: att.bytes.byteLength,
          sha256: `sim_sha256_${i}_practice`,
          sanitizationSummary: att.summary,
          receivedAt: new Date().toISOString(),
        })),
        safeContact: safeContactConfig,
      };

      setAttachments((prev) =>
        prev.map((entry) =>
          includedIds.has(entry.id)
            ? {
                ...entry,
                uploadedReceipt: { receivedAt: new Date().toISOString() },
              }
            : entry
        )
      );
      setSubmittedRecord(simulatedRecord);
      setStatusMessage('Expediente educativo simulado con éxito. Ningún dato fue transmitido a Cloudflare.');
      setBusy(false);
      triggerHaptic(40);
      focusReceiptOnModalCloseRef.current = true;

      showSimulationModal({
        title: `Simulación: Radicado ${mockCode}`,
        message:
          'Has completado la radicación en modo de práctica. En una denuncia real, la información se cifra y se guarda anónimamente en Cloudflare D1 y las evidencias en Cloudflare R2. Aquí ningún dato salió de tu navegador.',
        payloadText: `Código de práctica: ${mockCode}\nCategoría: ${category}\nRiesgo: ${riskLevel}\nComuna: ${finalCommune}\nEvidencias simuladas: ${attachmentsToSend.length}`,
        details: [
          'No se realizó ninguna petición HTTP a los servidores de producción.',
          'La base de datos Cloudflare D1 permanece intacta.',
          'Conserva tu recibo simulado para familiarizarte con el formato.',
        ],
      });
      return;
    }

    try {
      const baseRecord = await createOrRecoverReport(
        {
          requestId,
          category,
          riskLevel,
          commune: finalCommune,
          neighborhoodReference: finalNeighborhood,
          summary: composedSummary.combined,
          incidentDate,
          ...(effectiveRecordingKey ? { recordingKey: effectiveRecordingKey } : {}),
          expectedAttachments: attachmentsToSend.length,
          privacyAck: true,
          safeContact: safeContactConfig,
        },
        clientSecret,
        AbortSignal.timeout(20_000)
      );
      setSubmittedRecord(baseRecord);

      for (let idx = 0; idx < attachmentsToSend.length; idx++) {
        const item = attachmentsToSend[idx];
        if (item.uploadedReceipt) continue;
        setStatusMessage(`Subiendo evidencia limpia ${idx + 1} de ${attachmentsToSend.length} a R2…`);
        const receipt = await uploadReportAttachment(
          baseRecord.code,
          clientSecret,
          idx,
          item.bytes,
          item.mime,
          item.summary,
          AbortSignal.timeout(20_000)
        );
        setAttachments((prev) =>
          prev.map((entry) =>
            entry.id === item.id ? { ...entry, uploadedReceipt: { receivedAt: receipt.receivedAt } } : entry
          )
        );
      }

      const refreshed = await getReportByKey(`${baseRecord.code}.${clientSecret}`, AbortSignal.timeout(15_000));
      setSubmittedRecord(refreshed.record);
      setStatusMessage('Expediente radicado y verificado en Cloudflare D1.');
      setStepLiveMessage(`Expediente radicado con éxito. Código ${refreshed.record.code}.`);
      window.setTimeout(() => {
        receiptHeadingRef.current?.focus();
      }, 0);
      try {
        sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
      triggerHaptic(40);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar el envío. Tu expediente o adjuntos pendientes pueden reintentarse sin duplicar.'
      );
      setStatusMessage('');
    } finally {
      setBusy(false);
    }
  }

  async function handleLookupReport(e: React.FormEvent) {
    e.preventDefault();
    if (!lookupKey.trim() || busy) return;
    if (lookupKey.trim().toUpperCase().startsWith('SIM-')) {
      setError('Los expedientes de práctica (SIM-...) no se almacenan en la nube y no pueden consultarse remotamente.');
      setLookupResult(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { record } = await getReportByKey(lookupKey, AbortSignal.timeout(15_000));
      setLookupResult(record);
      setStatusMessage(`Expediente ${record.code} consultado desde Cloudflare D1.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo consultar el expediente.');
      setLookupResult(null);
    } finally {
      setBusy(false);
    }
  }

  function handleStartNewReport() {
    clearReportFormState(false);
  }

  const fullCaseKey = submittedRecord && submittedSecret ? `${submittedRecord.code}.${submittedSecret}` : '';
  const effectiveCommune = reportLocationPrecision === 'none' ? RESERVED_COMMUNE : commune;
  const effectiveNeighborhood = reportLocationPrecision === 'full' ? neighborhoodReference : '';
  const whatsappData = buildReportWhatsAppUrl({
    code: submittedRecord?.code,
    category,
    riskLevel,
    commune: effectiveCommune,
    neighborhoodReference: effectiveNeighborhood,
    summary: composedSummary.combined || 'Solicitud de apoyo confidencial en Medellín.',
    incidentDate,
    cleanAttachmentCount: includedAttachments.length,
    hasLinkedRecording: Boolean(effectiveRecordingKey || submittedRecord?.recordingSessionId),
  });

  return (
    <section aria-labelledby="report-title" className="mx-auto w-full max-w-3xl space-y-6 pb-12 text-base text-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 min-w-[min(100%,22rem)] flex-1">
          <AlzaBotAvatar mode="violet" size="md" showLivePulse={false} />
          <div className="min-w-[min(100%,14rem)] flex-1">
            <h1 id="report-title" className="text-2xl font-bold text-white break-words">
              Denuncia confidencial y bóveda D1
            </h1>
            <p className="mt-1 text-sm text-gray-300">
              Limpia metadatos en tu navegador, protege tu voz y elige cómo compartir tu caso sin crear cuenta.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 max-w-full">
          <SharedDeviceToggle />
          <PracticeModeToggle />
          <EscapeLimitsButton variant="report" />
        </div>
      </div>

      {isSharedDevice && (
        <div
          role="status"
          data-testid="shared-device-report-notice"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/50 bg-[#0B1628] p-4 text-xs sm:text-sm text-cyan-100"
        >
          <p className="leading-relaxed">
            <strong className="text-white">Sesión sin memoria activa:</strong> los campos sensibles no se recuerdan en el navegador. Al salir se eliminan los borradores de la pantalla.
          </p>
          <button
            type="button"
            onClick={openExternalRecordsGuide}
            className="touch-target-min min-h-[56px] max-w-full inline-flex items-center justify-center rounded-xl border border-cyan-400/50 bg-[#111827] px-3.5 py-2 text-center text-xs font-semibold text-cyan-100 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-cyan-300"
          >
            Qué registros externos permanecen
          </button>
        </div>
      )}

      <nav aria-label="Pasos de la denuncia confidencial" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => goToStep(1)}
          aria-current={step === 1 ? 'step' : undefined}
          className={`${control} text-sm ${
            step === 1 ? 'bg-gray-700 border-amber-200' : 'bg-[#111827] text-gray-300'
          }`}
        >
          1. Hechos
        </button>
        <button
          type="button"
          onClick={() => goToStep(2)}
          aria-current={step === 2 ? 'step' : undefined}
          className={`${control} text-sm ${
            step === 2 ? 'bg-gray-700 border-amber-200' : 'bg-[#111827] text-gray-300'
          }`}
        >
          2. Evidencias ({attachments.length})
        </button>
        <button
          type="button"
          onClick={() => goToStep(3)}
          aria-current={step === 3 ? 'step' : undefined}
          className={`${control} text-sm ${
            step === 3 ? 'bg-gray-700 border-amber-200' : 'bg-[#111827] text-gray-300'
          }`}
        >
          3. Privacidad y envío
        </button>
      </nav>

      <div
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="report-step-live-status"
      >
        {stepLiveMessage}
      </div>

      {error && (
        <p id="report-form-error" role="alert" className="rounded-xl border border-amber-300 bg-gray-900 p-4 text-amber-100">
          {error}
        </p>
      )}
      {statusMessage && (
        <p role="status" className="rounded-xl border border-gray-600 bg-gray-900 p-4 text-gray-100">
          {statusMessage}
        </p>
      )}

      {step === 1 && (
        <div className="space-y-5 rounded-xl border border-gray-700 bg-[#111827] p-[16px] sm:p-5">
          <h2
            ref={stepHeadingRef}
            tabIndex={-1}
            className="text-lg font-bold text-white focus:outline-none"
          >
            {STEP_TITLES[1]}
          </h2>
          {isPracticeMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-950/40 p-3 text-xs sm:text-sm text-amber-200">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-amber-400 shrink-0" aria-hidden="true" />
                <span>
                  <strong>Modo de práctica:</strong> Puedes rellenar el formulario con datos ficticios con un solo toque.
                </span>
              </div>
              <button
                type="button"
                data-testid="load-practice-report-button"
                onClick={handleLoadPracticeData}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-900/60 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-amber-300 active:scale-95 transition-transform"
              >
                Cargar ejemplo de práctica
              </button>
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="report-category" className="block font-semibold text-white">
              Tipo de situación
            </label>
            <select
              id="report-category"
              disabled={busy || isComplete}
              value={category}
              onChange={(e) => setCategory(e.target.value as ReportCategory)}
              className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-white"
            >
              {REPORT_CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <fieldset disabled={busy || isComplete} className="space-y-2">
            <legend className="font-semibold text-white">Nivel de urgencia o riesgo</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {REPORT_RISK_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  aria-pressed={riskLevel === lvl.id}
                  onClick={() => setRiskLevel(lvl.id)}
                  className={`${control} text-sm ${
                    riskLevel === lvl.id ? 'bg-gray-700 border-amber-200' : 'bg-gray-950 text-gray-300'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="space-y-3 rounded-xl border border-gray-700/80 bg-[#0B0F19] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Ubicación aproximada del lugar (opcional)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-gray-300">
                  Nunca consultamos tu GPS al abrir esta pantalla ni enviamos coordenadas exactas a D1. Puedes estimar tu comuna ahora o elegir y corregir todo manualmente.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="report-query-location-btn"
                  disabled={busy || isComplete || reportLocationState?.status === 'loading'}
                  onClick={handleQueryReportLocation}
                  className={`${control} bg-gray-900 hover:bg-gray-800 text-xs sm:text-sm gap-2`}
                >
                  <Crosshair className="h-4 w-4 text-violet-300 shrink-0" aria-hidden="true" />
                  <span>
                    {reportLocationState?.status === 'loading'
                      ? 'Consultando ubicación…'
                      : 'Consultar ubicación actual (opcional)'}
                  </span>
                </button>
                {reportLocationState && (
                  <button
                    type="button"
                    data-testid="report-reset-location-btn"
                    disabled={busy || isComplete}
                    onClick={handleResetLocationToReserve}
                    className={`${control} bg-gray-950 hover:bg-gray-800 text-xs gap-1.5`}
                  >
                    <RotateCcw className="h-4 w-4 text-gray-300 shrink-0" aria-hidden="true" />
                    <span>Usar reserva</span>
                  </button>
                )}
              </div>
            </div>

            {reportLocationAssessment && (
              <div className="space-y-2">
                <LocationStatusPanel
                  assessment={reportLocationAssessment}
                  isLoading={reportLocationState?.status === 'loading'}
                  onOpenManualCorrection={handleFocusManualLocationCorrection}
                  manualCorrectionButtonLabel="Corregir comuna o referencia manualmente"
                  testIdPrefix="report-location"
                  hideManualActionWhenAlreadyHealthy
                />
                {reportLocationState?.resolvedOutsideMedellin && (
                  <p className="text-xs leading-relaxed text-amber-200">
                    Las coordenadas superan el perímetro urbano aproximado de las comunas de Medellín. Verifica la comuna, corregimiento o referencia manualmente.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="report-commune" className="block font-semibold text-white">
                Comuna o corregimiento (opcional por privacidad)
              </label>
              <select
                id="report-commune"
                disabled={busy || isComplete}
                value={commune}
                onChange={(e) => {
                  setCommune(e.target.value);
                  markManualLocationOverride();
                }}
                className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-white"
              >
                {REPORT_COMMUNES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="report-neighborhood" className="block text-sm font-medium text-gray-200">
                  Referencia del lugar (opcional)
                </label>
                <input
                  ref={neighborhoodInputRef}
                  id="report-neighborhood"
                  data-sensitive="true"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={160}
                  disabled={busy || isComplete}
                  value={neighborhoodReference}
                  onChange={(e) => {
                    setNeighborhoodReference(e.target.value);
                    markManualLocationOverride();
                  }}
                  placeholder="Ej. Cerca a estación o vía pública (no pongas tu casa)"
                  className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-white"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="report-date" className="block text-sm font-medium text-gray-200">
                  Fecha o momento aproximado (opcional)
                </label>
                <input
                  id="report-date"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={40}
                  disabled={busy || isComplete}
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  placeholder="Ej. Hoy 7:30 p. m."
                  className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-white"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div
              data-testid="report-summary-brief-phrases"
              className="rounded-xl border border-violet-500/30 bg-[#0B0F19] p-3.5 space-y-2.5"
            >
              <p className="text-xs font-semibold text-gray-200">
                Respuestas breves para armar el relato sin hablar (opcional)
              </p>
              <div
                role="group"
                aria-label="Frases breves para el relato del caso"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {REPORT_SUMMARY_BRIEF_PHRASES.map((opt) => {
                  const active = isPhraseIncludedInText(summary, opt.phrase);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`report-summary-phrase-${opt.id}`}
                      disabled={busy || isComplete}
                      aria-pressed={active}
                      onClick={() => {
                        const result = togglePhraseInText(
                          summary,
                          opt.phrase,
                          MAX_REPORT_SUMMARY_CHARS
                        );
                        if (result.truncated) {
                          setError(
                            `El relato ya está cerca del máximo de ${MAX_REPORT_SUMMARY_CHARS} caracteres.`
                          );
                          setInvalidField('summary');
                          return;
                        }
                        setSummary(result.nextText);
                        if (invalidField === 'summary' && result.nextText.trim().length >= 15) {
                          setInvalidField(null);
                          setError('');
                        }
                        setStepLiveMessage(
                          result.added
                            ? `Frase "${opt.shortLabel}" añadida al relato.`
                            : `Frase "${opt.shortLabel}" retirada del relato.`
                        );
                      }}
                      className={`${control} justify-start text-left text-xs ${
                        active
                          ? 'border-violet-400 bg-violet-950/50 text-white'
                          : 'bg-gray-950 text-gray-200 hover:bg-gray-800'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="report-summary" className="font-semibold text-white">
                Qué ocurrió (mínimo 15 caracteres)
              </label>
              <span id="report-summary-counter" className="font-tabular text-xs text-gray-300">
                {summary.trim().length} / 2000
              </span>
            </div>
            <textarea
              ref={summaryInputRef}
              id="report-summary"
              data-sensitive="true"
              autoComplete="off"
              spellCheck={false}
              rows={4}
              maxLength={2000}
              disabled={busy || isComplete}
              value={summary}
              aria-invalid={invalidField === 'summary' || undefined}
              aria-describedby={
                invalidField === 'summary'
                  ? 'report-summary-counter report-form-error'
                  : 'report-summary-counter'
              }
              onChange={(e) => {
                setSummary(e.target.value);
                if (invalidField === 'summary') {
                  setInvalidField(null);
                  setError('');
                }
              }}
              placeholder="Describe los hechos relevantes. Si prefieres no identificarte, evita incluir tu nombre completo o teléfono en este texto."
              className="w-full rounded-xl border border-gray-600 bg-gray-950 p-3 text-white leading-relaxed"
            />
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <h2
            ref={stepHeadingRef}
            tabIndex={-1}
            className="text-lg font-bold text-white focus:outline-none"
          >
            {STEP_TITLES[2]}
          </h2>
          <EvidenceSanitizerSection
            attachments={attachments}
            onAddAttachment={handleAddAttachment}
            onRemoveAttachment={handleRemoveAttachment}
            recordingKey={recordingKey}
            onRecordingKeyChange={(value) => {
              setRecordingKey(value);
              setIsRecordingExcluded(false);
            }}
            sessionRecordingKey={sessionRecordingKey}
            disabled={busy || isComplete}
            writtenEvidenceNote={writtenEvidenceNote}
            onWrittenEvidenceNoteChange={(value) => {
              setWrittenEvidenceNote(value);
              if (invalidField === 'summary') {
                setInvalidField(null);
                setError('');
              }
            }}
            combinedSummaryLength={composedSummary.length}
            maxCombinedSummaryLength={MAX_REPORT_SUMMARY_CHARS}
          />
        </div>
      )}

      {step === 3 && (
        <div className="space-y-5">
          <h2
            ref={stepHeadingRef}
            tabIndex={-1}
            className="text-lg font-bold text-white focus:outline-none"
          >
            {STEP_TITLES[3]}
          </h2>
          {/* Condiciones de contacto seguro (Tarea 11 / Idea I001) */}
          <div className="rounded-xl border border-violet-500/30 bg-[#111827] p-[16px] sm:p-5 space-y-4">
            <div className="flex items-center gap-2">
              <span className="flex h-3 w-3 shrink-0 rounded-full bg-violet-400" aria-hidden="true" />
              <h3 className="text-lg font-bold text-white">
                Condiciones de contacto seguro (Protección personal)
              </h3>
            </div>
            <p className="text-sm leading-relaxed text-gray-300">
              Si tu situación es de alto riesgo o convives con un presunto agresor, puedes ordenar que nadie intente comunicarse contigo o limitar el contacto a un canal y horario seguro.
            </p>

            <div
              role="group"
              aria-label="Preferencia de contacto seguro"
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <button
                type="button"
                id="contact-pref-none"
                aria-pressed={contactPreference === 'no_contact'}
                onClick={() => {
                  setContactPreference('no_contact');
                  if (invalidField === 'safeContact') {
                    setInvalidField(null);
                    setError('');
                  }
                }}
                className={`min-h-[56px] rounded-xl border p-4 text-left transition ${
                  contactPreference === 'no_contact'
                    ? 'border-amber-400 bg-amber-950/40 text-white font-bold'
                    : 'border-gray-700 bg-[#0B0F19] text-gray-300 hover:border-gray-500'
                }`}
              >
                <span className="block text-base font-semibold">
                  <span aria-hidden="true">🚫 </span>No recibir mensajes
                </span>
                <span className="block text-xs text-gray-400 mt-1">
                  Reserva total. Nadie te llamará ni te escribirá. Consultas tú con tu clave privada.
                </span>
              </button>

              <button
                type="button"
                id="contact-pref-safe"
                aria-pressed={contactPreference === 'safe_contact'}
                onClick={() => setContactPreference('safe_contact')}
                className={`min-h-[56px] rounded-xl border p-4 text-left transition ${
                  contactPreference === 'safe_contact'
                    ? 'border-violet-400 bg-violet-950/40 text-white font-bold'
                    : 'border-gray-700 bg-[#0B0F19] text-gray-300 hover:border-gray-500'
                }`}
              >
                <span className="block text-base font-semibold">
                  <span aria-hidden="true">🛡️ </span>Autorizar contacto seguro
                </span>
                <span className="block text-xs text-gray-400 mt-1">
                  Solo por el canal y franja horaria que elijas a continuación.
                </span>
              </button>
            </div>

            {contactPreference === 'safe_contact' && (
              <div className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 space-y-4 mt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="safe-channel-select" className="block text-sm font-semibold text-white mb-1">
                      Canal seguro
                    </label>
                    <select
                      id="safe-channel-select"
                      value={safeChannel}
                      onChange={(e) => setSafeChannel(e.target.value as SafeContactChannel)}
                      className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-sm text-white"
                    >
                      {SAFE_CONTACT_CHANNELS.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="safe-contact-value-input" className="block text-sm font-semibold text-white mb-1">
                      Teléfono, usuario o correo seguro
                    </label>
                    <input
                      ref={safeContactInputRef}
                      id="safe-contact-value-input"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={safeContactValue}
                      aria-invalid={invalidField === 'safeContact' || undefined}
                      aria-describedby={invalidField === 'safeContact' ? 'report-form-error' : undefined}
                      onChange={(e) => {
                        setSafeContactValue(e.target.value);
                        if (invalidField === 'safeContact') {
                          setInvalidField(null);
                          setError('');
                        }
                      }}
                      placeholder="Ej: +57 300 1234567 o usuario"
                      className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-sm text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="safe-timeslot-select" className="block text-sm font-semibold text-white mb-1">
                      Franja horaria autorizada (Hora Colombia COT)
                    </label>
                    <select
                      id="safe-timeslot-select"
                      value={safeTimeSlot}
                      onChange={(e) => setSafeTimeSlot(e.target.value as SafeContactTimeSlot)}
                      className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-sm text-white"
                    >
                      {SAFE_CONTACT_TIME_SLOTS.map((slot) => (
                        <option key={slot.id} value={slot.id}>
                          {slot.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="safe-days-select" className="block text-sm font-semibold text-white mb-1">
                      Días autorizados
                    </label>
                    <select
                      id="safe-days-select"
                      value={safeDays}
                      onChange={(e) => setSafeDays(e.target.value as SafeContactDays)}
                      className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-sm text-white"
                    >
                      {SAFE_CONTACT_DAYS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {safeTimeSlot === 'custom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="safe-custom-start-input" className="block text-xs text-gray-300 mb-1">
                        Hora inicio (HH:MM)
                      </label>
                      <input
                        id="safe-custom-start-input"
                        type="time"
                        value={safeCustomStart}
                        onChange={(e) => setSafeCustomStart(e.target.value)}
                        className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-sm text-white font-tabular"
                      />
                    </div>
                    <div>
                      <label htmlFor="safe-custom-end-input" className="block text-xs text-gray-300 mb-1">
                        Hora fin (HH:MM)
                      </label>
                      <input
                        id="safe-custom-end-input"
                        type="time"
                        value={safeCustomEnd}
                        onChange={(e) => setSafeCustomEnd(e.target.value)}
                        className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-sm text-white font-tabular"
                      />
                    </div>
                  </div>
                )}

                {safeChannel === 'phone_call' && (
                  <p
                    data-testid="safe-contact-voice-hint"
                    className="rounded-lg border border-amber-400/50 bg-amber-950/30 p-3 text-xs leading-relaxed text-amber-100"
                  >
                    Si no puedes hablar por voz, puedes cambiar a WhatsApp, Signal o Correo electrónico para recibir solo texto.
                  </p>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-gray-200">
                    Indicaciones rápidas de solo texto (opcional)
                  </p>
                  <div
                    role="group"
                    aria-label="Indicaciones rápidas de contacto solo por texto"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {SAFE_CONTACT_SILENT_PHRASES.map((opt) => {
                      const active = isPhraseIncludedInText(safeNotes, opt.phrase);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`safe-contact-phrase-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => {
                            const result = togglePhraseInText(
                              safeNotes,
                              opt.phrase,
                              MAX_SAFE_CONTACT_NOTES_CHARS
                            );
                            if (result.truncated) {
                              setError(
                                `Las instrucciones de discreción admiten hasta ${MAX_SAFE_CONTACT_NOTES_CHARS} caracteres.`
                              );
                              return;
                            }
                            setError('');
                            setSafeNotes(result.nextText);
                            setStepLiveMessage(
                              result.added
                                ? `Indicación "${opt.shortLabel}" añadida a notas de contacto.`
                                : `Indicación "${opt.shortLabel}" retirada de notas de contacto.`
                            );
                          }}
                          className={`${control} justify-start text-left text-xs ${
                            active
                              ? 'border-violet-400 bg-violet-950/50 text-white'
                              : 'bg-gray-950 text-gray-200 hover:bg-gray-800'
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label htmlFor="safe-notes-textarea" className="block text-sm font-semibold text-white mb-1">
                    Instrucciones de discreción para el equipo (opcional)
                  </label>
                  <input
                    id="safe-notes-textarea"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={safeNotes}
                    onChange={(e) => setSafeNotes(e.target.value)}
                    maxLength={200}
                    placeholder="Ej: Preguntar por 'María', decir que es encuesta cívica, no dejar correo de voz."
                    className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-gray-950 px-3 text-sm text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Vista previa de lo que se comparte (Tarea 12 / Idea I002) */}
          <div
            ref={previewCardRef}
            tabIndex={-1}
            data-testid="report-share-preview-card"
            className="rounded-xl border border-amber-300/40 bg-[#111827] p-[16px] sm:p-5 space-y-4 focus:outline-none"
          >
            <div className="flex items-center gap-2">
              <Eye className="h-5 w-5 text-amber-300 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-lg font-bold text-white">
                  Vista previa de lo que se comparte
                </h3>
                <p className="text-xs text-gray-300">
                  Saber quién recibirá cada dato antes de confirmar un envío.
                </p>
              </div>
            </div>

            {/* 1. Destinatarios */}
            <div className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 space-y-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-300">
                <Users className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>Destinatarios autorizados para este reporte</span>
              </span>
              <ul className="space-y-1.5 text-xs text-gray-200">
                <li className="flex items-start gap-2">
                  <span className="text-emerald-400 font-bold" aria-hidden="true">✓</span>
                  <div>
                    <strong className="text-white">Bóveda AlzaVoz (Cloudflare D1 + R2):</strong> Recepción cifrada en tránsito; el equipo cívico procesa tu caso según el nivel de riesgo ({riskLevel}) y categoría ({category}).
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-400 font-bold" aria-hidden="true">✓</span>
                  <div>
                    <strong className="text-white">Regla de contacto:</strong>{' '}
                    {contactPreference === 'no_contact' ? (
                      <span className="text-amber-200">
                        <span aria-hidden="true">🚫 </span>Sin contacto (nadie te llamará ni escribirá).
                      </span>
                    ) : (
                      <span className="text-violet-200">
                        <span aria-hidden="true">📱 </span>Canal {safeChannel} ({safeContactValue || 'Sin dato'}) en franja {safeTimeSlot}.
                      </span>
                    )}
                  </div>
                </li>
              </ul>
            </div>

            {/* 2. Archivos y evidencias a transmitir */}
            <div className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-300">
                  <FileText className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                  <span>Archivos y evidencias a transmitir ({includedAttachments.length})</span>
                </span>
                <span className="text-xs text-gray-400">Puedes retirar o volver a incluir antes de enviar</span>
              </div>

              {includedAttachments.length > 0 ? (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {includedAttachments.map((item, idx) => (
                    <div
                      key={item.id}
                      data-testid={`attachment-preview-row-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-700 bg-gray-900/60 p-2.5 text-xs text-gray-200"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-white break-words">
                          {item.fileName || `Evidencia ${idx + 1}`}
                        </p>
                        <p className="text-xs text-gray-400 font-tabular break-words">
                          {item.mime} · {(item.bytes.byteLength / 1024).toFixed(1)} KB (Limpio de EXIF)
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid={`remove-attachment-preview-${item.id}`}
                        disabled={busy || isComplete || Boolean(item.uploadedReceipt)}
                        onClick={() => {
                          triggerHaptic(30);
                          setExcludedAttachmentIds((prev) =>
                            prev.includes(item.id) ? prev : [...prev, item.id]
                          );
                          setStepLiveMessage(
                            `Evidencia ${item.fileName || idx + 1} apartada de este envío. Puedes volver a incluirla antes de radicar.`
                          );
                          window.setTimeout(() => {
                            const restoreBtn = document.querySelector<HTMLElement>(
                              `[data-testid="restore-attachment-preview-${item.id}"]`
                            );
                            (restoreBtn ?? previewCardRef.current)?.focus();
                          }, 0);
                        }}
                        aria-label={`Retirar evidencia ${item.fileName || idx + 1} de este envío`}
                        className="touch-target-min min-h-[56px] min-w-[56px] flex items-center gap-1 rounded-lg border border-red-800/60 bg-red-950/40 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-900/50 transition disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Retirar</span>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400 italic">
                  Sin evidencias de archivos adjuntos. Solo se transmitirá el relato de los hechos.
                </p>
              )}

              {excludedPreviewAttachments.length > 0 && (
                <div
                  data-testid="excluded-preview-attachments"
                  className="space-y-2 rounded-lg border border-gray-700 bg-gray-900/70 p-3 text-xs text-gray-200"
                >
                  <p className="font-semibold text-gray-200">
                    Apartadas de este envío (conservadas en el Paso 2):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {excludedPreviewAttachments.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`restore-attachment-preview-${item.id}`}
                        disabled={busy || isComplete}
                        onClick={() => {
                          triggerHaptic(20);
                          setExcludedAttachmentIds((prev) => prev.filter((id) => id !== item.id));
                          setStepLiveMessage(
                            `Evidencia ${item.fileName} incluida nuevamente en este envío.`
                          );
                          window.setTimeout(() => {
                            const removeBtn = document.querySelector<HTMLElement>(
                              `[data-testid="remove-attachment-preview-${item.id}"]`
                            );
                            (removeBtn ?? previewCardRef.current)?.focus();
                          }, 0);
                        }}
                        className="touch-target-min inline-flex min-h-[56px] max-w-full items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-[#0B0F19] px-3 py-2 text-left text-xs font-semibold text-cyan-200 break-words hover:bg-gray-800 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Volver a incluir {item.fileName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {Boolean(recordingKey.trim()) && !isRecordingExcluded && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/20 p-2.5 text-xs text-amber-200">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-white break-words">
                      Grabación de caja negra vinculada
                    </p>
                    <p className="font-mono text-xs text-amber-300 break-all">
                      {recordingKey}
                    </p>
                  </div>
                  <button
                    ref={unlinkRecordingBtnRef}
                    type="button"
                    data-testid="unlink-recording-preview-btn"
                    disabled={busy || isComplete}
                    onClick={() => {
                      triggerHaptic(30);
                      setIsRecordingExcluded(true);
                      setStepLiveMessage('Grabación apartada solo de este envío.');
                      window.setTimeout(() => {
                        (restoreRecordingBtnRef.current ?? previewCardRef.current)?.focus();
                      }, 0);
                    }}
                    className="touch-target-min min-h-[56px] min-w-[56px] flex items-center gap-1 rounded-lg border border-amber-700 bg-amber-900/40 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-800/50 transition disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Desvincular</span>
                  </button>
                </div>
              )}

              {Boolean(recordingKey.trim()) && isRecordingExcluded && (
                <div
                  data-testid="excluded-recording-preview"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-700 bg-gray-900/70 p-3 text-xs text-gray-200"
                >
                  <span>Grabación apartada solo de este envío (la clave sigue en el Paso 2).</span>
                  <button
                    ref={restoreRecordingBtnRef}
                    type="button"
                    data-testid="restore-recording-preview-btn"
                    disabled={busy || isComplete}
                    onClick={() => {
                      triggerHaptic(20);
                      setIsRecordingExcluded(false);
                      setStepLiveMessage('Grabación vinculada nuevamente a este envío.');
                      window.setTimeout(() => {
                        (unlinkRecordingBtnRef.current ?? previewCardRef.current)?.focus();
                      }, 0);
                    }}
                    className="touch-target-min inline-flex min-h-[56px] max-w-full items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-[#0B0F19] px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-gray-800 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Volver a vincular grabación</span>
                  </button>
                </div>
              )}
              {composedSummary.hasSilentNote && (
                <div
                  data-testid="report-preview-silent-note"
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-violet-500/40 bg-violet-950/20 p-3 text-xs text-gray-100"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-semibold text-white">
                      Nota escrita incluida sin micrófono
                    </p>
                    <p data-sensitive="true" className="break-words text-violet-100 leading-relaxed">
                      {writtenEvidenceNote.trim()}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || isComplete}
                    onClick={() => goToStep(2)}
                    className="touch-target-min min-h-[56px] min-w-[56px] rounded-lg border border-violet-400/50 bg-[#0B0F19] px-3 py-2 text-xs font-semibold text-violet-100 hover:bg-gray-800 disabled:opacity-50"
                  >
                    Editar en Paso 2
                  </button>
                </div>
              )}
            </div>

            {/* 3. Precisión de ubicación */}
            <div className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 space-y-2.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-300">
                <MapPin className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                <span>Precisión territorial de la denuncia</span>
              </span>

              <div
                role="group"
                aria-label="Precisión territorial de la denuncia"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                <button
                  type="button"
                  data-testid="report-precision-full-btn"
                  aria-pressed={reportLocationPrecision === 'full'}
                  onClick={() => {
                    setReportLocationPrecision('full');
                    setStepLiveMessage('Precisión territorial: Comuna y referencia.');
                  }}
                  className={`min-h-[56px] rounded-xl border p-2 text-center flex flex-col items-center justify-center transition ${
                    reportLocationPrecision === 'full'
                      ? 'border-amber-400 bg-amber-950/40 text-amber-100 font-bold'
                      : 'border-gray-700 bg-gray-900 text-gray-400 hover:bg-gray-800'
                  }`}
                >
                  <span className="text-xs">Comuna + Referencia</span>
                  <span className="text-xs text-gray-400">Información completa</span>
                </button>

                <button
                  type="button"
                  data-testid="report-precision-commune-btn"
                  aria-pressed={reportLocationPrecision === 'commune_only'}
                  onClick={() => {
                    setReportLocationPrecision('commune_only');
                    setStepLiveMessage('Precisión territorial: Solo Comuna.');
                  }}
                  className={`min-h-[56px] rounded-xl border p-2 text-center flex flex-col items-center justify-center transition ${
                    reportLocationPrecision === 'commune_only'
                      ? 'border-amber-400 bg-amber-950/40 text-amber-100 font-bold'
                      : 'border-gray-700 bg-gray-900 text-gray-400 hover:bg-gray-800'
                  }`}
                >
                  <span className="text-xs">Solo Comuna</span>
                  <span className="text-xs text-gray-400">Ocultar referencia exacta</span>
                </button>

                <button
                  type="button"
                  data-testid="report-precision-none-btn"
                  aria-pressed={reportLocationPrecision === 'none'}
                  onClick={() => {
                    setReportLocationPrecision('none');
                    setStepLiveMessage('Precisión territorial: Sin Ubicación.');
                  }}
                  className={`min-h-[56px] rounded-xl border p-2 text-center flex flex-col items-center justify-center transition ${
                    reportLocationPrecision === 'none'
                      ? 'border-violet-400 bg-violet-950/40 text-violet-100 font-bold'
                      : 'border-gray-700 bg-gray-900 text-gray-400 hover:bg-gray-800'
                  }`}
                >
                  <span className="text-xs">Sin Ubicación</span>
                  <span className="text-xs text-gray-400">Reserva territorial total</span>
                </button>
              </div>

              <p className="text-xs text-gray-300 leading-relaxed pt-1">
                {reportLocationPrecision === 'full'
                  ? `Se informará: Comuna "${commune}" y referencia "${neighborhoodReference || 'Sin referencia barrial específica'}".`
                  : reportLocationPrecision === 'commune_only'
                  ? `Se informará: Únicamente Comuna "${commune}". La referencia barrial exacta ha sido retirada del payload.`
                  : 'Se informará: "Sin indicar (reserva de ubicación)". Ni la comuna ni la referencia territorial viajarán en el expediente.'}
              </p>

              {reportLocationAssessment && (
                <p
                  data-testid="report-preview-location-meta"
                  className={`rounded-lg border p-2.5 text-xs leading-relaxed ${
                    reportLocationPrecision === 'none'
                      ? 'border-gray-700 bg-gray-900/60 text-gray-300'
                      : reportLocationAssessment.needsAttention
                      ? 'border-amber-500/60 bg-amber-950/30 text-amber-100'
                      : 'border-gray-700 bg-gray-900/60 text-gray-200'
                  }`}
                >
                  {reportLocationPrecision === 'none'
                    ? 'Reserva territorial activa: no se incluirá origen, hora ni referencia de ubicación en el expediente.'
                    : reportLocationState?.source === 'gps'
                    ? `Origen estimado por dispositivo: ${reportLocationAssessment.freshnessLabel}${
                        reportLocationAssessment.obtainedAtLabel
                          ? ` (${reportLocationAssessment.obtainedAtLabel}${
                              reportLocationAssessment.relativeAgeLabel
                                ? `, ${reportLocationAssessment.relativeAgeLabel}`
                                : ''
                            })`
                          : ''
                      } · ${reportLocationAssessment.precisionLabel}. No se envían coordenadas GPS a D1.`
                    : reportLocationState?.source === 'manual'
                    ? `Origen: Ubicación corregida manualmente${
                        reportLocationAssessment.obtainedAtLabel
                          ? ` (${reportLocationAssessment.obtainedAtLabel})`
                          : ''
                      }. Sin coordenadas GPS en el expediente.`
                    : `Consulta GPS no disponible (${reportLocationState?.errorMessage ?? 'sin señal'}). Se enviará únicamente tu selección manual.`}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-gray-700 bg-[#111827] p-5 space-y-4">
            <h3 className="text-lg font-bold text-white">Qué comparte y qué observa cada canal</h3>
            <p className="text-sm leading-relaxed text-gray-300">
              Ningún sistema en internet ofrece anonimato mágico. Revisa qué datos recibe cada opción antes de elegir:
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-gray-600 bg-[#0B0F19] p-4 space-y-2">
                <h4 className="font-bold text-white">Opción A · Bóveda AlzaVoz (Cloudflare D1 + R2)</h4>
                <ul className="list-disc pl-5 text-sm leading-relaxed text-gray-300 space-y-1">
                  <li>
                    <strong>Qué se guarda:</strong> tu relato, categoría, nivel de riesgo, comuna elegida, archivos ya
                    limpios de EXIF/GPS y el vínculo a tu sesión de grabación R2.
                  </li>
                  <li>
                    <strong>Qué no guarda la base de datos:</strong> no pedimos cuenta ni guardamos tu dirección IP,
                    teléfono ni User-Agent en D1 o R2.
                  </li>
                  <li>
                    <strong>Límite real:</strong> la solicitud viaja por la red de Cloudflare (que observa metadatos de
                    conexión HTTPS en tránsito) y el equipo autorizado podrá leer el relato y las evidencias para
                    atender el caso.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-gray-600 bg-[#0B0F19] p-4 space-y-2">
                <h4 className="font-bold text-white">Opción B · Compartir por WhatsApp (+57 3234306794)</h4>
                <ul className="list-disc pl-5 text-sm leading-relaxed text-gray-300 space-y-1">
                  <li>
                    <strong>Qué se envía:</strong> un mensaje de texto con el resumen del caso (y el código{' '}
                    <code>ALZ-XXXX</code> si ya radicaste en D1).
                  </li>
                  <li>
                    <strong>Qué observa el destinatario y Meta:</strong> al abrir WhatsApp,{' '}
                    <strong>quedan visibles tu número de teléfono, nombre de perfil y foto</strong> ante el receptor y
                    los servidores de WhatsApp/Meta.
                  </li>
                  <li>
                    <strong>Archivos:</strong> el enlace web no adjunta archivos automáticamente; si deseas enviarlos,
                    descarga la copia limpia en el Paso 2 y adjúntala en el chat.
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div
            data-testid="quick-escape-explanation"
            className="rounded-xl border border-gray-700 bg-[#111827] p-5 space-y-3"
          >
            <h3 className="text-lg font-bold text-white">Qué oculta Antiespía y qué limpia o deja Salir Rápido</h3>
            <QuickEscapeLimitsContent compact />
            <QuickEscapeButton variant="full" />
          </div>

          {!isComplete && (
            <label
              htmlFor="report-privacy-ack"
              className="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border border-gray-600 bg-[#111827] p-4"
            >
              <input
                ref={privacyAckRef}
                id="report-privacy-ack"
                type="checkbox"
                checked={privacyAck}
                disabled={busy}
                aria-invalid={invalidField === 'privacyAck' || undefined}
                aria-describedby={invalidField === 'privacyAck' ? 'report-form-error' : undefined}
                onChange={(e) => {
                  setPrivacyAck(e.target.checked);
                  if (invalidField === 'privacyAck' && e.target.checked) {
                    setInvalidField(null);
                    setError('');
                  }
                }}
                className="h-6 w-6 shrink-0 accent-amber-300"
              />
              <span className="text-sm font-medium leading-relaxed text-white">
                Entiendo qué datos comparte cada canal, los límites de la transformación de voz y qué limpia la salida
                rápida.
              </span>
            </label>
          )}

          {submittedRecord && (
            <div
              data-testid="report-receipt-card"
              className="rounded-xl border border-amber-200 bg-[#111827] p-5 space-y-3"
            >
              {isPracticeMode && (
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                  <span>Simulación Educativa · Sin efecto legal</span>
                </div>
              )}
              <h2
                ref={receiptHeadingRef}
                tabIndex={-1}
                data-testid="report-receipt-heading"
                className="text-xl font-bold text-white focus:outline-none"
              >
                {isPracticeMode
                  ? 'Expediente simulado (Modo de práctica)'
                  : isPartiallySubmitted
                  ? 'Expediente creado · faltan evidencias por subir'
                  : 'Expediente radicado en D1'}
              </h2>
              <p className="text-sm text-gray-300">
                Código único de caso:{' '}
                <strong data-testid="report-code" data-sensitive="true" className="font-tabular text-lg text-amber-200">
                  {submittedRecord.code}
                </strong>
              </p>
              <p className="text-sm text-gray-300 font-tabular">
                Estado: <strong>{submittedRecord.status}</strong> · Evidencias en R2:{' '}
                <strong>
                  {submittedRecord.attachmentCount} / {submittedRecord.expectedAttachments}
                </strong>
                {submittedRecord.recordingSessionId
                  ? ` · Grabación vinculada (${submittedRecord.recordingClipCount} clips en R2)`
                  : ''}
              </p>
              <div className="space-y-2 pt-2">
                <label htmlFor="report-secret-key" className="block text-sm font-semibold text-white">
                  Clave privada de consulta del expediente (cópiala antes de salir)
                </label>
                <input
                  id="report-secret-key"
                  data-sensitive="true"
                  type="password"
                  readOnly
                  value={fullCaseKey}
                  className="min-h-14 w-full rounded-xl border border-gray-600 bg-gray-950 px-3 font-mono text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(fullCaseKey)
                      .then(() => setStatusMessage('Clave del expediente copiada al portapapeles.'))
                      .catch(() => setError('No se pudo copiar automáticamente. Copia el valor del campo.'))
                  }
                  className={`${control} w-full bg-gray-900`}
                >
                  Copiar clave privada del expediente
                </button>
              </div>

              {/* Condiciones de contacto vigentes en el expediente recién radicado */}
              <SafeContactStatusCard
                record={submittedRecord}
                secretKey={submittedSecret}
                onUpdated={setSubmittedRecord}
                triggerHaptic={triggerHaptic}
              />

              {isComplete && (
                <button
                  type="button"
                  onClick={handleStartNewReport}
                  className={`${control} w-full bg-gray-900 text-sm`}
                >
                  Preparar otro reporte nuevo
                </button>
              )}
            </div>
          )}

          <div className="rounded-xl border border-gray-700 bg-[#111827] p-5 space-y-3">
            <h3 className="text-lg font-bold text-white">Canal opcional: vista previa para WhatsApp</h3>
            <p className="text-sm text-gray-300">
              Este es el texto exacto que se preparará si decides abrir WhatsApp. No se envía nada automáticamente:
            </p>
            <pre
              data-testid="whatsapp-preview-text"
              data-sensitive="true"
              className="whitespace-pre-wrap break-words rounded-xl border border-gray-700 bg-[#0B0F19] p-3 font-sans text-xs leading-relaxed text-gray-200"
            >
              {whatsappData.previewText}
            </pre>
            {isPracticeMode ? (
              <button
                type="button"
                data-testid="whatsapp-channel-link"
                onClick={() => {
                  triggerHaptic(50);
                  showSimulationModal({
                    title: 'Simulación: Resumen de Denuncia en WhatsApp',
                    message:
                      'En una denuncia real este enlace abriría WhatsApp con el texto preparado para enviar a organizaciones de derechos humanos o personerías. En modo de práctica no se abre WhatsApp.',
                    payloadText: whatsappData.previewText,
                    details: [
                      'Recuerda que WhatsApp revela tu número de teléfono al destinatario.',
                      'No se abrió ninguna ventana externa ni se transmitieron datos.',
                    ],
                  });
                }}
                className={`${control} w-full bg-gray-900 hover:bg-gray-800 text-center text-sm`}
              >
                Abrir resumen en WhatsApp (Simulación de práctica)
              </button>
            ) : (
              <a
                data-testid="whatsapp-channel-link"
                href={whatsappData.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`${control} w-full bg-gray-900 hover:bg-gray-800 text-center text-sm`}
              >
                Abrir resumen en WhatsApp (revela tu teléfono al destinatario)
              </a>
            )}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-gray-700 bg-[#111827] p-4">
        {step === 1 ? (
          <button
            type="button"
            onClick={handleNextFromStep1}
            className={`${control} w-full bg-gray-800 border-amber-200`}
          >
            Continuar a evidencias y voz
          </button>
        ) : step === 2 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button type="button" onClick={() => goToStep(1)} className={`${control} w-full bg-gray-900`}>
              Volver a hechos
            </button>
            <button
              type="button"
              onClick={() => goToStep(3)}
              className={`${control} w-full bg-gray-800 border-amber-200`}
            >
              Continuar a privacidad y envío
            </button>
          </div>
        ) : isPartiallySubmitted ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSubmitToD1()}
            className={`${control} w-full bg-amber-900 border-amber-300`}
          >
            {busy ? 'Reintentando subida…' : `Reintentar ${pendingAttachments.length} evidencia(s) pendiente(s)`}
          </button>
        ) : !isComplete ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              data-testid="btn-cancel-report-submission"
              onClick={() => goToStep(1)}
              className={`${control} w-full bg-gray-900 hover:bg-gray-800 text-gray-300`}
            >
              Cancelar y volver a hechos
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSubmitToD1()}
              className={`${control} w-full ${isPracticeMode ? 'bg-amber-600 hover:bg-amber-500 text-gray-950 font-bold' : 'bg-red-800'}`}
            >
              {busy
                ? isPracticeMode
                  ? 'Simulando radicación de prueba…'
                  : 'Radicando en Cloudflare D1…'
                : isPracticeMode
                ? 'Radicar en modo práctica (Sin envíos)'
                : 'Radicar denuncia en bóveda D1'}
            </button>
          </div>
        ) : (
          <p className="py-3 text-center font-semibold text-white font-tabular">
            {isPracticeMode
              ? `Expediente simulado ${submittedRecord?.code} generado localmente (sin envíos)`
              : `Expediente ${submittedRecord?.code} confirmado en D1`}
          </p>
        )}
      </div>

      <details className="rounded-xl border border-gray-700 bg-[#111827] p-4">
        <summary className="min-h-14 cursor-pointer py-3 font-semibold text-white">
          Consultar un expediente radicado anteriormente
        </summary>
        <form onSubmit={(e) => void handleLookupReport(e)} className="mt-3 space-y-3">
          <label htmlFor="report-lookup-input" className="block text-sm text-gray-200">
            Pega tu clave <code>ALZ-AAAA-XXXXXX.secreto</code>
          </label>
          <input
            id="report-lookup-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={lookupKey}
            onChange={(e) => setLookupKey(e.target.value)}
            className="min-h-14 w-full rounded-xl border border-gray-600 bg-gray-950 px-3 font-mono text-sm text-white"
          />
          <button type="submit" disabled={busy || !lookupKey.trim()} className={`${control} w-full bg-gray-900`}>
            Consultar expediente en D1
          </button>
          {lookupResult && (
            <div data-testid="lookup-result" className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 text-sm space-y-1">
              <p className="font-bold text-white font-tabular">
                Código: <span data-sensitive="true">{lookupResult.code}</span> · Estado: {lookupResult.status}
              </p>
              <p className="text-gray-300">
                Comuna: {lookupResult.commune} · Adjuntos verificados: {lookupResult.attachmentCount}
                {lookupResult.recordingSessionId ? ` · Clips R2 vinculados: ${lookupResult.recordingClipCount}` : ''}
              </p>
              <p data-sensitive="true" className="text-gray-200 pt-1">
                {lookupResult.summary}
              </p>
              {(() => {
                try {
                  const parsedSecret = parseReportRecoveryKey(lookupKey).secret;
                  return (
                    <SafeContactStatusCard
                      record={lookupResult}
                      secretKey={parsedSecret}
                      onUpdated={setLookupResult}
                      triggerHaptic={triggerHaptic}
                    />
                  );
                } catch {
                  return null;
                }
              })()}
            </div>
          )}
        </form>
      </details>
    </section>
  );
}
