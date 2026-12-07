"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ShieldAlert,
  MessageCircle,
  Share2,
  Volume2,
  Check,
  Eye,
} from "lucide-react";
import { useEmergencyLocation } from "@/hooks/useEmergencyLocation";
import { useTrustedContacts } from "@/hooks/useTrustedContacts";
import { GiantLocationCard } from "@/components/sos/GiantLocationCard";
import { EmergencyDialerGrid } from "@/components/sos/EmergencyDialerGrid";
import { TrustedContactsCard } from "@/components/sos/TrustedContactsCard";
import { SilentSosCard } from "@/components/sos/SilentSosCard";
import { useAppMode } from "@/context/AppModeContext";
import { usePracticeMode } from "@/context/PracticeModeContext";
import { SHARED_SESSION_CLEAR_EVENT } from "@/context/SharedDeviceContext";
import { PracticeModeToggle } from "@/components/practice/PracticeModeBanner";
import { SosSharePreviewModal } from "@/components/sos/SosSharePreviewModal";
import { LocationPrecision, RecipientInfo } from "@/types/sharing";
import {
  buildSosWhatsAppLink,
  formatSosMessageWithPrecision,
} from "@/lib/sharing/preview";
import {
  MAX_SOS_SILENT_NOTE_CHARS,
  type SilentSosContent,
} from "@/lib/accessibility/nonVoice";
import { useNowTicker } from "@/hooks/useNowTicker";

export function SosEmergencyPanel() {
  const { triggerHaptic } = useAppMode();
  const { isPracticeMode, showSimulationModal } = usePracticeMode();
  const {
    location,
    refreshLocation,
    setManualZone,
    setManualCorrection,
    copyLocationText,
    getDictationText,
    copied,
  } = useEmergencyLocation();

  const {
    contacts,
    addContact,
    removeContact,
    getWhatsAppLink,
  } = useTrustedContacts();

  const [shareSuccess, setShareSuccess] = useState<boolean>(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<"whatsapp" | "broadcast">("broadcast");
  const [selectedSilentPhraseIds, setSelectedSilentPhraseIds] = useState<string[]>([]);
  const [silentCustomNote, setSilentCustomNote] = useState<string>("");
  const liveNow = useNowTicker(location.timestamp !== null, 15_000);

  useEffect(() => {
    const clearSilentContent = () => {
      setSelectedSilentPhraseIds([]);
      setSilentCustomNote("");
    };
    window.addEventListener("alzavoz:escape", clearSilentContent);
    window.addEventListener(SHARED_SESSION_CLEAR_EVENT, clearSilentContent);
    return () => {
      window.removeEventListener("alzavoz:escape", clearSilentContent);
      window.removeEventListener(SHARED_SESSION_CLEAR_EVENT, clearSilentContent);
    };
  }, []);

  const silentContent = useMemo<SilentSosContent>(
    () => ({
      selectedPhraseIds: selectedSilentPhraseIds,
      customNote: silentCustomNote,
    }),
    [selectedSilentPhraseIds, silentCustomNote]
  );

  const handleToggleSilentPhrase = (phraseId: string) => {
    setSelectedSilentPhraseIds((prev) =>
      prev.includes(phraseId)
        ? prev.filter((id) => id !== phraseId)
        : [...prev, phraseId]
    );
  };

  const handleSilentNoteChange = (value: string) => {
    setSilentCustomNote(value.slice(0, MAX_SOS_SILENT_NOTE_CHARS));
  };

  const handleClearSilentContent = () => {
    setSelectedSilentPhraseIds([]);
    setSilentCustomNote("");
  };

  // Formato para mensaje de WhatsApp directo
  const rawLocationText = getDictationText(liveNow);
  const whatsappLocationMeta = {
    accuracy: location.accuracy,
    source: location.source,
    manualKind: location.manualKind,
    status: location.status,
    now: liveNow,
    silentContent,
  };
  const officialWaUrl = getWhatsAppLink(
    "+573234306794",
    rawLocationText,
    location.latitude,
    location.longitude,
    location.timestamp ?? undefined,
    whatsappLocationMeta
  );
  const preparedSilentMessage = useMemo(
    () =>
      formatSosMessageWithPrecision({
        locationText: rawLocationText,
        neighborhood: location.neighborhood,
        comunaName: location.comunaName,
        lat: location.latitude,
        lon: location.longitude,
        precision: "exact",
        timestamp: location.timestamp ?? undefined,
        accuracy: location.accuracy,
        source: location.source,
        manualKind: location.manualKind,
        status: location.status,
        now: liveNow,
        silentContent,
      }),
    [rawLocationText, location, liveNow, silentContent]
  );

  const handleOpenPreview = (mode: "whatsapp" | "broadcast") => {
    triggerHaptic(50);
    setPreviewMode(mode);
    setIsPreviewOpen(true);
  };

  const handleConfirmShare = async ({
    text,
    recipients,
  }: {
    text: string;
    recipients: RecipientInfo[];
    precision: LocationPrecision;
  }) => {
    setIsPreviewOpen(false);
    triggerHaptic(50);

    if (isPracticeMode) {
      showSimulationModal({
        title: "Simulación: Despacho de Auxilio",
        message: "En una emergencia real este mensaje se enviaría inmediatamente a los destinatarios seleccionados. En este modo de práctica no se envía ningún mensaje ni se abre WhatsApp.",
        recipients: recipients.map((r) => `${r.name} (${r.detail})`),
        payloadText: text,
        details: [
          "Verificaste los destinatarios y la precisión de ubicación.",
          "Ningún dato salió de tu dispositivo ni se transmitió por WhatsApp.",
        ],
      });
      setShareSuccess(true);
      setTimeout(() => setShareSuccess(false), 3000);
      return;
    }

    const hasBroadcast = recipients.some((r) => r.id === "broadcast-all");
    if (hasBroadcast && typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "🚨 ALERTA SOS ALZAVOZ MEDELLÍN",
          text,
        });
        setShareSuccess(true);
        setTimeout(() => setShareSuccess(false), 3000);
        return;
      } catch {
        // Usuario canceló compartir o no soportado
      }
    }

    // Si seleccionó Apoyo oficial o contactos específicos, abrir WhatsApp
    const targetRecipient =
      recipients.find((r) => r.category === "official") ||
      recipients.find((r) => r.category === "trusted");

    if (targetRecipient) {
      const url = buildSosWhatsAppLink(targetRecipient.detail, text);
      window.open(url, "_blank", "noopener,noreferrer");
      setShareSuccess(true);
      setTimeout(() => setShareSuccess(false), 3000);
    }
  };

  const handleMainSosCall = () => {
    triggerHaptic(
      100,
      isPracticeMode
        ? "Simulación de llamada de emergencia 123 abierta."
        : "Iniciando llamada de emergencia al 123."
    );
  };

  return (
    <div className="grid w-full items-start gap-8 pb-8 lg:grid-cols-2">
      <div className="min-w-0 space-y-6">
        <PracticeModeToggle className="w-full" />

        {/* 1. BOTÓN DE PÁNICO HERO (UX BAJO ESTRÉS - FITTS' LAW) */}
        <section
          aria-label="Botón de Pánico Principal"
          className="flex flex-col items-center justify-center rounded-2xl border border-red-900 bg-red-950/30 p-[16px] sm:p-6 text-center"
        >
          <div className="flex max-w-full flex-col items-center">
            <h1 className="mb-4 text-2xl font-semibold text-white">Emergencia SOS</h1>

            {/* Gran Pulsador Circular de Pánico (Touch Target > 140px) */}
            <div className="relative my-2 max-w-full">
              {isPracticeMode ? (
                <button
                  type="button"
                  onClick={() => {
                    handleMainSosCall();
                    showSimulationModal({
                      title: "Simulación: Llamada de emergencia SOS 123",
                      message: "En una emergencia real tu teléfono llamará directamente al 123 (Policía y Central de Emergencias de Medellín). En este modo de práctica no se efectúa ninguna llamada telefónica.",
                      phoneNumber: "123",
                      serviceName: "Policía y Emergencias 123",
                      details: [
                        "Dirección lista para dictar: " + (location.address || "Medellín, Colombia"),
                        "Conserva la calma y responde las preguntas del operador.",
                      ],
                    });
                  }}
                  aria-label="Simulación: Llamar a Emergencias Policía 123 ahora"
                  className="touch-target-min flex min-h-[144px] min-w-[144px] max-w-full flex-col items-center justify-center rounded-full bg-amber-600 px-5 py-4 text-white transition-colors hover:bg-amber-500 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white active:bg-amber-700"
                >
                  <ShieldAlert className="h-10 w-10 text-white" aria-hidden="true" />
                  <span className="text-2xl font-bold text-white">
                    SOS 123
                  </span>
                  <span className="text-xs font-medium text-amber-100">
                    Simulación
                  </span>
                </button>
              ) : (
                <a
                  href="tel:123"
                  onClick={handleMainSosCall}
                  aria-label="Llamar a Emergencias Policía 123 ahora"
                  className="touch-target-min flex min-h-[144px] min-w-[144px] max-w-full flex-col items-center justify-center rounded-full bg-red-600 px-5 py-4 text-white transition-colors hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white active:bg-red-700"
                >
                  <ShieldAlert className="h-10 w-10 text-white" aria-hidden="true" />
                  <span className="text-2xl font-bold text-white">
                    SOS 123
                  </span>
                  <span className="text-xs font-medium text-red-100">
                    Tocar para Llamar
                  </span>
                </a>
              )}
            </div>

            <p className="mt-4 max-w-sm text-sm leading-relaxed text-red-100">
              Marca sin costo a la Policía y Central de Emergencias de Medellín.
            </p>
          </div>
        </section>

        {/* 2. BOTONES DE ACCIÓN RÁPIDA: ALERTA SILENCIOSA WHATSAPP Y VISTA PREVIA */}
        <section
          aria-label="Alerta Silenciosa por WhatsApp"
          className="grid gap-3"
        >
          {isPracticeMode ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(
                  50,
                  "Simulación de alerta silenciosa por WhatsApp abierta."
                );
                showSimulationModal({
                  title: "Simulación: Alerta Silenciosa WhatsApp",
                  message:
                    "En una emergencia real se abriría WhatsApp con el mensaje de auxilio preconfigurado dirigido a la línea oficial de socorro. En modo de práctica no se envía ningún mensaje ni se abre WhatsApp.",
                  recipients: ["Línea Oficial de Auxilio (+57 323 430 6794)"],
                  payloadText: preparedSilentMessage,
                  details: [
                    "El mensaje incluye tu ubicación actual y el texto de socorro.",
                    "No se abrió ninguna ventana externa ni se transmitieron datos.",
                  ],
                });
              }}
              className="touch-target-min flex items-center justify-center gap-2.5 rounded-xl bg-emerald-800 p-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <MessageCircle className="w-5 h-5 text-white" aria-hidden="true" />
              <span>Alerta Silenciosa WhatsApp (Simulación)</span>
            </button>
          ) : (
            <a
              href={officialWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                triggerHaptic(50, "Abriendo alerta silenciosa por WhatsApp.")
              }
              className="touch-target-min flex items-center justify-center gap-2.5 rounded-xl bg-emerald-800 p-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <MessageCircle className="w-5 h-5 text-white" aria-hidden="true" />
              <span>Alerta Silenciosa WhatsApp</span>
            </a>
          )}

          <button
            type="button"
            data-testid="btn-open-sos-preview"
            onClick={() => handleOpenPreview("broadcast")}
            aria-label="Vista previa de lo que se comparte: revisar destinatarios y precisión antes de enviar"
            className="touch-target-min flex items-center justify-center gap-2 rounded-xl border border-red-800/80 bg-red-950/40 p-3 text-sm font-semibold text-red-200 hover:bg-red-900/50 transition-colors"
          >
            <Eye className="w-4 h-4 text-red-400" aria-hidden="true" />
            <span>Vista previa de lo que se comparte</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenPreview("broadcast")}
            aria-label={
              shareSuccess
                ? "¡Alerta Difundida! Compartir alerta de ubicación nuevamente"
                : "Difundir a Contactos: compartir alerta de ubicación"
            }
            className="touch-target-min flex items-center justify-center gap-2 rounded-xl border border-gray-700 bg-gray-900 p-3 text-sm font-semibold text-gray-200 transition-colors hover:bg-gray-800"
          >
            {shareSuccess ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-400">¡Alerta Difundida!</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4 text-gray-300" aria-hidden="true" />
                <span>Difundir a Contactos</span>
              </>
            )}
          </button>
          <div
            aria-live="polite"
            aria-atomic="true"
            className="sr-only"
            data-testid="sos-share-live-status"
          >
            {shareSuccess
              ? "Alerta SOS preparada para compartir con los destinatarios elegidos."
              : ""}
          </div>
        </section>

        {/* 2B. ALTERNATIVAS CUANDO NO PUEDES HABLAR (T25 / IDEA I015) */}
        <SilentSosCard
          selectedPhraseIds={selectedSilentPhraseIds}
          customNote={silentCustomNote}
          onTogglePhrase={handleToggleSilentPhrase}
          onCustomNoteChange={handleSilentNoteChange}
          onClearAll={handleClearSilentContent}
          onOpenPreview={() => handleOpenPreview("whatsapp")}
          preparedMessage={preparedSilentMessage}
        />

        {/* 3. LECTURA GIGANTE PARA EL 123 (DIRECCIÓN, BARRIO & GPS) */}
        <GiantLocationCard
          location={location}
          onRefresh={refreshLocation}
          onSelectZone={setManualZone}
          onManualCorrection={setManualCorrection}
          onCopyText={copyLocationText}
          copied={copied}
        />
      </div>

      <div className="min-w-0 space-y-6">
        {/* 4. MARCADOR DIRECTO DE EMERGENCIAS (POLICÍA, PÚRPURA, CRUE, BOMBEROS, TRÁNSITO) */}
        <EmergencyDialerGrid />

        {/* 5. GESTOR DE CONTACTOS DE CONFIANZA */}
        <TrustedContactsCard
          contacts={contacts}
          onAddContact={addContact}
          onRemoveContact={removeContact}
          getWhatsAppLink={(phone) =>
            getWhatsAppLink(
              phone,
              rawLocationText,
              location.latitude,
              location.longitude,
              location.timestamp ?? undefined,
              whatsappLocationMeta
            )
          }
        />

        {/* 6. GUÍA TÁCTICA DE ALZA BOT DEFENSOR BAJO ESTRÉS */}
        <section
          aria-label="Guía Legal y Táctica de Alza Bot Defensor"
          className="border-t border-gray-800 pt-6"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="mb-3 flex items-center gap-2">
              <Volume2 className="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">
                Guía Táctica Alza Bot (Al llamar al 123)
              </h2>
            </div>

            <ul className="space-y-3 text-sm leading-relaxed text-gray-300">
              <li>
                <strong className="text-amber-300">1. Dicta primero la dirección:</strong> Si la llamada se corta, la patrulla ya sabrá a dónde dirigirse.
              </li>
              <li>
                <strong className="text-red-300">2. Derecho a Grabar:</strong> El Art. 21 del Código de Policía (Ley 1801) te autoriza expresamente a filmar el procedimiento policial.
              </li>
              <li>
                <strong className="text-white">3. Mantén la calma:</strong> Responde si hay personas lesionadas o presencia de armas. No cuelgues.
              </li>
            </ul>

            <div className="pt-3">
              <Link
                href="/device-check"
                prefetch={false}
                data-testid="sos-device-check-link"
                className="touch-target-min inline-flex min-h-[56px] max-w-full items-center gap-2 rounded-xl border border-gray-700 bg-[#111827] px-4 py-2.5 text-xs font-semibold text-cyan-200 underline underline-offset-4 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
              >
                Comprobar cámara, micrófono y ubicación sin enviar datos
              </Link>
            </div>
          </div>
        </section>
      </div>

      {/* MODAL DE VISTA PREVIA DE LO QUE SE COMPARTE (IDEA I002 / T12) */}
      <SosSharePreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        onConfirm={handleConfirmShare}
        location={location}
        dictationText={rawLocationText}
        contacts={contacts}
        mode={previewMode}
        silentContent={silentContent}
        onToggleSilentPhrase={handleToggleSilentPhrase}
        onSilentNoteChange={handleSilentNoteChange}
      />
    </div>
  );
}
