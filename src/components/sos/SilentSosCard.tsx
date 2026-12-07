"use client";

import { useState } from "react";
import { Check, Copy, Eye, MessageSquareText, Trash2 } from "lucide-react";
import {
  MAX_SOS_SILENT_NOTE_CHARS,
  SOS_SILENT_PHRASES,
  cleanWrittenNote,
} from "@/lib/accessibility/nonVoice";
import { useAppMode } from "@/context/AppModeContext";

interface SilentSosCardProps {
  selectedPhraseIds: readonly string[];
  customNote: string;
  onTogglePhrase: (phraseId: string) => void;
  onCustomNoteChange: (value: string) => void;
  onClearAll: () => void;
  onOpenPreview: () => void;
  preparedMessage: string;
}

export function SilentSosCard({
  selectedPhraseIds,
  customNote,
  onTogglePhrase,
  onCustomNoteChange,
  onClearAll,
  onOpenPreview,
  preparedMessage,
}: SilentSosCardProps) {
  const { triggerHaptic } = useAppMode();
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const cleanedNoteCount = cleanWrittenNote(customNote, MAX_SOS_SILENT_NOTE_CHARS).length;
  const hasContent = selectedPhraseIds.length > 0 || cleanedNoteCount > 0;

  const handleToggle = (phraseId: string, label: string) => {
    const isAlreadySelected = selectedPhraseIds.includes(phraseId);
    triggerHaptic(30);
    onTogglePhrase(phraseId);
    setLiveAnnouncement(
      isAlreadySelected
        ? `Frase "${label}" retirada del mensaje de auxilio.`
        : `Frase "${label}" añadida al mensaje de auxilio.`
    );
  };

  const handleCopyPrepared = async () => {
    triggerHaptic(40);
    setCopyError(false);
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(preparedMessage);
      setCopiedMessage(true);
      setLiveAnnouncement("Mensaje de auxilio por texto copiado al portapapeles.");
      window.setTimeout(() => setCopiedMessage(false), 3000);
    } catch {
      setCopyError(true);
      setLiveAnnouncement(
        "No pudimos copiar automáticamente. Abre revisar y enviar para ver el texto completo."
      );
    }
  };

  const handleClear = () => {
    triggerHaptic(25);
    onClearAll();
    setCopiedMessage(false);
    setCopyError(false);
    setLiveAnnouncement("Selecciones y nota escrita limpiadas.");
  };

  return (
    <section
      aria-label="Alternativas cuando no puedes hablar"
      data-testid="sos-silent-card"
      className="min-w-0 space-y-4 rounded-2xl border border-amber-500/40 bg-[#111827] p-[16px] sm:p-5"
    >
      <div
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="sos-silent-live-status"
      >
        {liveAnnouncement}
      </div>

      <div className="handedness-action-row flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-950/50 text-amber-300">
            <MessageSquareText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white leading-snug">
              No puedo hablar ahora (Auxilio solo por texto)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-gray-300">
              Elige frases breves o escribe una nota. No activa micrófono ni inicia llamadas.
            </p>
          </div>
        </div>

        {hasContent && (
          <button
            type="button"
            data-testid="sos-silent-clear-btn"
            onClick={handleClear}
            className="handedness-primary-action touch-target-min inline-flex min-h-[56px] min-w-[56px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-gray-700 bg-[#0B0F19] px-3 py-2 text-xs font-semibold text-gray-200 transition hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
          >
            <Trash2 className="h-4 w-4 text-gray-300 shrink-0" aria-hidden="true" />
            <span>Limpiar texto</span>
          </button>
        )}
      </div>

      <div
        role="group"
        aria-label="Respuestas breves de emergencia sin hablar"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
      >
        {SOS_SILENT_PHRASES.map((option) => {
          const selected = selectedPhraseIds.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              data-testid={`sos-silent-phrase-${option.id}`}
              aria-pressed={selected}
              onClick={() => handleToggle(option.id, option.shortLabel)}
              className={`touch-target-min flex min-h-[56px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 ${
                selected
                  ? "border-amber-400 bg-amber-950/50 text-white"
                  : "border-gray-700 bg-[#0B0F19] text-gray-200 hover:bg-gray-800"
              }`}
            >
              <span className="min-w-0 break-words leading-snug">{option.shortLabel}</span>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                  selected
                    ? "border-amber-300 bg-amber-400 text-gray-950"
                    : "border-gray-600 bg-gray-900 text-transparent"
                }`}
                aria-hidden="true"
              >
                <Check className="h-4 w-4 stroke-[3]" />
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="sos-silent-note"
            className="text-xs font-semibold text-gray-200"
          >
            Nota breve escrita (opcional, sin usar voz)
          </label>
          <span className="font-tabular text-xs text-gray-300">
            {customNote.length} / {MAX_SOS_SILENT_NOTE_CHARS}
          </span>
        </div>
        <textarea
          id="sos-silent-note"
          data-testid="sos-silent-note-input"
          data-sensitive="true"
          autoComplete="off"
          spellCheck={false}
          rows={2}
          maxLength={MAX_SOS_SILENT_NOTE_CHARS}
          value={customNote}
          onChange={(e) => onCustomNoteChange(e.target.value.slice(0, MAX_SOS_SILENT_NOTE_CHARS))}
          placeholder="Ej: Apto 402 bloque B, puerta cerrada, por favor no llamen."
          className="min-h-[56px] w-full rounded-xl border border-gray-600 bg-[#0B0F19] p-3 text-sm text-white placeholder-gray-400 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
        />
      </div>

      {hasContent && (
        <p
          data-testid="sos-silent-active-summary"
          className="rounded-xl border border-amber-400/40 bg-amber-950/30 p-3 text-xs leading-relaxed text-amber-100"
        >
          Listo en tu mensaje de WhatsApp, copia y vista previa: {selectedPhraseIds.length} frase(s)
          {cleanedNoteCount > 0 ? " + nota escrita" : ""}.
        </p>
      )}

      {copyError && (
        <p role="alert" className="text-xs text-amber-200">
          No se pudo copiar automáticamente al portapapeles. Usa &ldquo;Revisar y enviar por texto&rdquo; para leer o copiar manualmente.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          data-testid="sos-silent-copy-btn"
          onClick={() => void handleCopyPrepared()}
          className="touch-target-min flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-gray-600 bg-[#0B0F19] px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
        >
          {copiedMessage ? (
            <>
              <Check className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="text-emerald-300">¡Mensaje copiado!</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span>Copiar mensaje de auxilio</span>
            </>
          )}
        </button>

        <button
          type="button"
          data-testid="sos-silent-open-preview-btn"
          onClick={onOpenPreview}
          className="touch-target-min flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/60 bg-amber-950/40 px-3.5 py-2.5 text-sm font-semibold text-amber-100 transition hover:bg-amber-900/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
        >
          <Eye className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />
          <span>Revisar y enviar por texto</span>
        </button>
      </div>
    </section>
  );
}
