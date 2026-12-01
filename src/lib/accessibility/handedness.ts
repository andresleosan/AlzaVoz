export const HANDEDNESS_STORAGE_KEY = 'alzavoz_handedness_preference';

export type HandednessPreference = 'standard' | 'left';

export const DEFAULT_HANDEDNESS: HandednessPreference = 'standard';

export function isHandednessPreference(
  value: unknown
): value is HandednessPreference {
  return value === 'standard' || value === 'left';
}

export function parseStoredHandedness(
  raw: string | null
): HandednessPreference {
  if (!raw) {
    return DEFAULT_HANDEDNESS;
  }

  const trimmed = raw.trim();
  if (isHandednessPreference(trimmed)) {
    return trimmed;
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (isHandednessPreference(parsed)) {
      return parsed;
    }
    if (parsed && typeof parsed === 'object') {
      const candidate = parsed as Record<string, unknown>;
      if (isHandednessPreference(candidate.handedness)) {
        return candidate.handedness;
      }
    }
  } catch {
    return DEFAULT_HANDEDNESS;
  }

  return DEFAULT_HANDEDNESS;
}

export function formatHandednessLabel(pref: HandednessPreference): string {
  return pref === 'left' ? 'Activado' : 'Estándar';
}

export function formatHandednessAnnouncement(
  pref: HandednessPreference
): string {
  return pref === 'left'
    ? 'Controles para mano izquierda activados: acciones frecuentes acercadas al borde izquierdo.'
    : 'Distribución estándar restaurada.';
}
