'use client';

import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Hand,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Vibrate,
  X,
} from 'lucide-react';
import { useSensoryPreferences } from '@/context/SensoryPreferencesContext';
import { HandednessToggleButton } from '@/components/accessibility/HandednessControls';
import { formatSensoryCombinationSummary } from '@/lib/accessibility/sensoryPreferences';
import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';

export type SensoryButtonVariant = 'header' | 'sidebar' | 'footer' | 'home';

export function SensoryPreferencesButton({
  variant = 'header',
  className = '',
}: {
  variant?: SensoryButtonVariant;
  className?: string;
}) {
  const {
    isMotionReduced,
    vibrationEnabled,
    isVibrationSupported,
    openSensoryModal,
  } = useSensoryPreferences();

  const statusText = `Animaciones ${isMotionReduced ? 'reducidas' : 'activas'}, vibración ${
    !isVibrationSupported
      ? 'no disponible'
      : vibrationEnabled
        ? 'activada'
        : 'desactivada'
  }`;

  const hasCustomAdjustment =
    isMotionReduced || (isVibrationSupported && !vibrationEnabled);

  if (variant === 'header') {
    return (
      <button
        type="button"
        onClick={openSensoryModal}
        data-testid="open-sensory-preferences-header"
        aria-label={`Movimiento y vibración (${statusText})`}
        title="Movimiento y vibración"
        className={`touch-target-min relative inline-flex min-h-[56px] min-w-[56px] items-center justify-center rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
          hasCustomAdjustment
            ? 'border-cyan-400/70 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-900/70'
            : 'border-gray-800 bg-gray-900/90 text-gray-200 hover:bg-gray-800 hover:text-white'
        } ${className}`}
      >
        <SlidersHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
        {hasCustomAdjustment && (
          <span
            aria-hidden="true"
            className="absolute top-2 right-2 h-2 w-2 rounded-full bg-cyan-300"
          />
        )}
      </button>
    );
  }

  const styleByVariant: Record<Exclude<SensoryButtonVariant, 'header'>, string> = {
    home: 'w-full justify-between border-cyan-400/50 bg-[#0B0F19] px-4 py-3 text-sm font-semibold text-cyan-100 hover:bg-gray-800',
    sidebar:
      'w-full justify-start border-gray-700 bg-[#0B0F19] px-3.5 py-2.5 text-xs font-semibold text-gray-100 hover:bg-gray-800',
    footer:
      'w-full sm:w-auto justify-center border-gray-700 bg-[#111827] px-4 py-2.5 text-xs sm:text-sm font-semibold text-gray-100 hover:bg-gray-800',
  };

  return (
    <button
      type="button"
      onClick={openSensoryModal}
      data-testid={`open-sensory-preferences-${variant}`}
      className={`touch-target-min inline-flex min-h-[56px] min-w-[56px] max-w-full items-center gap-2 rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${styleByVariant[variant]} ${className}`}
    >
      <SlidersHorizontal
        size={16}
        className="shrink-0 text-cyan-300"
        aria-hidden="true"
      />
      <span className="min-w-0 text-left leading-snug break-words">
        Movimiento y vibración
      </span>
    </button>
  );
}

export function SensoryPreferencesModal() {
  const {
    motionPreference,
    isMotionReduced,
    systemPrefersReducedMotion,
    vibrationEnabled,
    isVibrationSupported,
    canVibrateNow,
    isSensoryModalOpen,
    closeSensoryModal,
    setMotionPreference,
    toggleMotion,
    toggleVibration,
    confirmAction,
  } = useSensoryPreferences();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const motionSwitchRef = useRef<HTMLButtonElement | null>(null);
  const [testCount, setTestCount] = useState(0);
  const [lastTestDetail, setLastTestDetail] = useState<{
    hapticDispatched: boolean;
    motionReduced: boolean;
  } | null>(null);

  useDialogFocusTrap({
    isOpen: isSensoryModalOpen,
    dialogRef,
    initialFocusRef: motionSwitchRef,
    onClose: closeSensoryModal,
  });

  if (!isSensoryModalOpen) {
    return null;
  }

  const combinationSummary = formatSensoryCombinationSummary({
    motionPreference,
    isMotionReduced,
    systemPrefersReducedMotion,
    vibrationEnabled,
    isVibrationSupported,
    canVibrateNow,
  });

  const handleTestFeedback = () => {
    const outcome = confirmAction(
      'Confirmación de prueba recibida: visual y de texto siempre activas.',
      40
    );
    setTestCount((prev) => prev + 1);
    setLastTestDetail(outcome);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sensory-modal-title"
      aria-describedby="sensory-modal-intro"
      data-testid="sensory-preferences-modal"
      className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center overflow-y-auto bg-black/85 p-2 sm:p-4 pb-24 sm:pb-4 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative my-auto w-full max-w-xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border-2 border-cyan-500/70 bg-[#111827] p-[16px] sm:p-6 text-[#F9FAFB] shadow-2xl space-y-4 focus:outline-none"
      >
        <div className="handedness-action-row flex items-start justify-between gap-3 border-b border-gray-700 pb-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden sm:flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300">
              <SlidersHorizontal size={22} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                Accesibilidad sensorial
              </span>
              <h2
                id="sensory-modal-title"
                className="text-base sm:text-xl font-bold text-white leading-snug"
              >
                Movimiento y vibración a elección
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={closeSensoryModal}
            aria-label="Cerrar ajustes de movimiento y vibración"
            data-testid="close-sensory-preferences-x"
            className="handedness-primary-action touch-target-min flex min-h-[56px] min-w-[56px] shrink-0 items-center justify-center rounded-xl text-gray-200 hover:bg-gray-800 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <p
          id="sensory-modal-intro"
          className="rounded-xl border border-gray-700 bg-[#0B0F19] px-3.5 py-2.5 text-xs sm:text-sm text-gray-200 leading-relaxed"
        >
          Ajusta animaciones y vibración por separado. Aunque desactives ambos, cada acción crítica conserva confirmación visual y de texto en pantalla.
        </p>

        {/* Bloque 1: Animaciones y movimiento */}
        <section
          aria-labelledby="sensory-motion-heading"
          className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0 sm:flex-1 space-y-1">
              <h3
                id="sensory-motion-heading"
                className="flex items-center gap-2 text-sm sm:text-base font-bold text-white"
              >
                <Sparkles
                  size={18}
                  className="shrink-0 text-cyan-300"
                  aria-hidden="true"
                />
                <span>Animaciones y movimiento</span>
              </h3>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                Controla pulsos, transiciones y desplazamientos animados. No afecta la vibración.
              </p>
            </div>

            <button
              ref={motionSwitchRef}
              type="button"
              role="switch"
              aria-checked={!isMotionReduced}
              aria-labelledby="sensory-motion-heading"
              data-testid="toggle-motion-preference"
              onClick={toggleMotion}
              className={`touch-target-min inline-flex min-h-[56px] w-full sm:w-auto sm:min-w-[140px] max-w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
                !isMotionReduced
                  ? 'border-cyan-400 bg-cyan-950/70 text-cyan-100 hover:bg-cyan-900/70'
                  : 'border-amber-400/70 bg-amber-950/60 text-amber-100 hover:bg-amber-900/60'
              }`}
            >
              <span>{isMotionReduced ? 'Reducidas' : 'Activadas'}</span>
            </button>
          </div>

          <p
            data-testid="motion-system-status"
            className="text-xs text-gray-300 leading-relaxed"
          >
            {motionPreference === 'system'
              ? systemPrefersReducedMotion
                ? 'Siguiendo el ajuste del dispositivo: movimiento reducido activo.'
                : 'Siguiendo el ajuste del dispositivo: animaciones normales activas.'
              : motionPreference === 'reduced'
                ? 'Ajuste manual: animaciones reducidas (anula el ajuste del dispositivo).'
                : 'Ajuste manual: animaciones activadas (anula el ajuste del dispositivo).'}
          </p>

          {motionPreference !== 'system' && (
            <button
              type="button"
              data-testid="reset-motion-system"
              onClick={() => setMotionPreference('system')}
              className="touch-target-min inline-flex min-h-[56px] max-w-full items-center justify-center gap-2 rounded-xl border border-gray-600 bg-[#111827] px-4 py-2.5 text-xs sm:text-sm font-semibold text-gray-100 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
            >
              <RotateCcw size={16} className="shrink-0" aria-hidden="true" />
              <span>Seguir ajuste del dispositivo</span>
            </button>
          )}
        </section>

        {/* Bloque 2: Vibración (respuesta háptica) */}
        <section
          aria-labelledby="sensory-vibration-heading"
          className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0 sm:flex-1 space-y-1">
              <h3
                id="sensory-vibration-heading"
                className="flex items-center gap-2 text-sm sm:text-base font-bold text-white"
              >
                <Vibrate
                  size={18}
                  className="shrink-0 text-emerald-300"
                  aria-hidden="true"
                />
                <span>Vibración (respuesta háptica)</span>
              </h3>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                Emite un pulso breve al tocar botones críticos. Funciona incluso con animaciones reducidas.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={canVibrateNow}
              aria-labelledby="sensory-vibration-heading"
              disabled={!isVibrationSupported}
              data-testid="toggle-vibration-preference"
              onClick={toggleVibration}
              className={`touch-target-min inline-flex min-h-[56px] w-full sm:w-auto sm:min-w-[140px] max-w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-65 ${
                !isVibrationSupported
                  ? 'border-gray-600 bg-gray-900 text-gray-300'
                  : vibrationEnabled
                    ? 'border-emerald-400 bg-emerald-950/70 text-emerald-100 hover:bg-emerald-900/70'
                    : 'border-gray-500 bg-gray-800 text-gray-100 hover:bg-gray-700'
              }`}
            >
              <span>
                {!isVibrationSupported
                  ? 'No disponible'
                  : vibrationEnabled
                    ? 'Activada'
                    : 'Desactivada'}
              </span>
            </button>
          </div>

          {!isVibrationSupported && (
            <p
              data-testid="vibration-unsupported-notice"
              className="rounded-lg border border-amber-400/50 bg-amber-950/40 px-3 py-2 text-xs text-amber-100 leading-relaxed"
            >
              Este navegador o dispositivo no ofrece la API de vibración (<code>navigator.vibrate</code>). Las confirmaciones visuales y de texto siguen activas en todo momento.
            </p>
          )}
        </section>

        {/* Bloque 3: Distribución para mano izquierda (T24 / I014) */}
        <section
          aria-labelledby="sensory-handedness-heading"
          className="rounded-xl border border-gray-700 bg-[#0B0F19] p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0 sm:flex-1 space-y-1">
              <h3
                id="sensory-handedness-heading"
                className="flex items-center gap-2 text-sm sm:text-base font-bold text-white"
              >
                <Hand
                  size={18}
                  className="shrink-0 text-cyan-300"
                  aria-hidden="true"
                />
                <span>Controles para mano izquierda</span>
              </h3>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                Acerca Salir Rápido, Antiespía y acciones frecuentes al borde izquierdo sin cambiar nombres, disponibilidad ni orden lógico.
              </p>
            </div>

            <HandednessToggleButton
              variant="modal"
              ariaLabelledBy="sensory-handedness-heading"
            />
          </div>
        </section>

        {/* Bloque 4: Confirmación visual y textual siempre activa */}
        <section
          aria-labelledby="sensory-confirmation-heading"
          className="rounded-xl border border-cyan-500/40 bg-[#0B0F19] p-4 space-y-3"
        >
          <h3
            id="sensory-confirmation-heading"
            className="text-sm font-bold text-cyan-200"
          >
            Confirmación alternativa siempre activa
          </h3>
          <p
            data-testid="sensory-combination-summary"
            className="text-xs sm:text-sm font-medium text-gray-100 leading-relaxed"
          >
            {combinationSummary}
          </p>

          <button
            type="button"
            data-testid="test-sensory-feedback-button"
            onClick={handleTestFeedback}
            className="touch-target-min w-full min-h-[56px] inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/70 bg-cyan-950/60 hover:bg-cyan-900/70 px-4 py-3 text-sm font-bold text-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
          >
            <CheckCircle2 size={18} className="shrink-0" aria-hidden="true" />
            <span>Probar confirmación</span>
          </button>

          {testCount > 0 && lastTestDetail && (
            <div
              role="status"
              aria-live="polite"
              data-testid="sensory-test-confirmation"
              className="rounded-xl border border-emerald-400/60 bg-emerald-950/40 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-100 space-y-1"
            >
              <p className="font-bold flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-300" aria-hidden="true" />
                <span className="font-tabular">
                  Confirmación #{testCount} recibida
                </span>
              </p>
              <p>
                {lastTestDetail.hapticDispatched
                  ? 'Se envió pulso de vibración y se mostró confirmación visual y de texto.'
                  : 'Confirmación visual y de texto mostrada sin vibración.'}
              </p>
            </div>
          )}
        </section>

        <button
          type="button"
          onClick={closeSensoryModal}
          data-testid="close-sensory-preferences-modal"
          className="touch-target-min w-full min-h-[56px] inline-flex items-center justify-center rounded-xl bg-cyan-400 hover:bg-cyan-300 px-4 py-3 text-sm sm:text-base font-bold text-[#0B0F19] shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
        >
          Listo, seguir aquí
        </button>
      </div>
    </div>
  );
}

export function SensoryFeedbackBanner() {
  const { feedbackNotice, dismissFeedbackNotice } = useSensoryPreferences();

  if (!feedbackNotice) {
    return null;
  }

  return (
    <div
      key={feedbackNotice.id}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="sensory-feedback-banner"
      className="sensory-feedback-banner w-full border-b-2 border-cyan-400 bg-[#111827] px-3.5 py-2 text-[#F9FAFB] shadow-lg"
    >
      <div className="handedness-action-row mx-auto flex max-w-[1280px] items-center gap-2.5">
        <CheckCircle2
          size={18}
          className="shrink-0 text-cyan-300"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <span className="block text-xs font-bold uppercase tracking-wider text-cyan-300">
            Confirmación visual
          </span>
          <p className="text-xs sm:text-sm font-semibold text-white leading-snug break-words">
            {feedbackNotice.message}
          </p>
        </div>
        <button
          type="button"
          onClick={dismissFeedbackNotice}
          aria-label="Cerrar confirmación visual"
          data-testid="dismiss-sensory-feedback"
          className="handedness-primary-action inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-lg text-gray-200 hover:bg-gray-800 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
