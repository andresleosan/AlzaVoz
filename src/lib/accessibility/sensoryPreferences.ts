export const SENSORY_PREFERENCES_STORAGE_KEY = 'alzavoz_sensory_preferences';

export type MotionPreference = 'system' | 'enabled' | 'reduced';

export interface StoredSensoryPreferences {
  motion: MotionPreference;
  vibration: boolean;
}

export interface SensoryStateSummary {
  motionPreference: MotionPreference;
  isMotionReduced: boolean;
  systemPrefersReducedMotion: boolean;
  vibrationEnabled: boolean;
  isVibrationSupported: boolean;
  canVibrateNow: boolean;
}

export const DEFAULT_SENSORY_PREFERENCES: StoredSensoryPreferences = {
  motion: 'system',
  vibration: true,
};

function isMotionPreference(value: unknown): value is MotionPreference {
  return value === 'system' || value === 'enabled' || value === 'reduced';
}

export function parseStoredSensoryPreferences(
  raw: string | null
): StoredSensoryPreferences {
  if (!raw) {
    return { ...DEFAULT_SENSORY_PREFERENCES };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_SENSORY_PREFERENCES };
    }
    const candidate = parsed as Record<string, unknown>;
    const motion = isMotionPreference(candidate.motion)
      ? candidate.motion
      : DEFAULT_SENSORY_PREFERENCES.motion;
    const vibration =
      typeof candidate.vibration === 'boolean'
        ? candidate.vibration
        : DEFAULT_SENSORY_PREFERENCES.vibration;

    return { motion, vibration };
  } catch {
    return { ...DEFAULT_SENSORY_PREFERENCES };
  }
}

export function detectVibrationApiSupport(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function resolveSensoryState(
  prefs: StoredSensoryPreferences,
  systemPrefersReducedMotion: boolean,
  isVibrationSupported: boolean
): SensoryStateSummary {
  const isMotionReduced =
    prefs.motion === 'reduced' ||
    (prefs.motion === 'system' && systemPrefersReducedMotion);
  const canVibrateNow = prefs.vibration && isVibrationSupported;

  return {
    motionPreference: prefs.motion,
    isMotionReduced,
    systemPrefersReducedMotion,
    vibrationEnabled: prefs.vibration,
    isVibrationSupported,
    canVibrateNow,
  };
}

export function formatSensoryCombinationSummary(state: SensoryStateSummary): string {
  const motionLabel = state.isMotionReduced ? 'reducidas' : 'activadas';
  const vibrationLabel = !state.isVibrationSupported
    ? 'no disponible en este navegador'
    : state.vibrationEnabled
      ? 'activada'
      : 'desactivada';

  return `Animaciones: ${motionLabel} · Vibración: ${vibrationLabel} · Confirmación visual y de texto siempre activa.`;
}
