'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  DEFAULT_SENSORY_PREFERENCES,
  SENSORY_PREFERENCES_STORAGE_KEY,
  detectVibrationApiSupport,
  parseStoredSensoryPreferences,
  resolveSensoryState,
  type MotionPreference,
  type StoredSensoryPreferences,
} from '@/lib/accessibility/sensoryPreferences';
import {
  SHARED_DEVICE_STORAGE_KEY,
  SHARED_SESSION_CLEAR_EVENT,
  useSharedDevice,
} from '@/context/SharedDeviceContext';

export interface SensoryFeedbackNotice {
  id: number;
  message: string;
  hapticDispatched: boolean;
  motionReduced: boolean;
}

export interface SensoryPreferencesContextValue {
  motionPreference: MotionPreference;
  isMotionReduced: boolean;
  systemPrefersReducedMotion: boolean;
  vibrationEnabled: boolean;
  isVibrationSupported: boolean;
  canVibrateNow: boolean;
  hydrated: boolean;
  isSensoryModalOpen: boolean;
  openSensoryModal: () => void;
  closeSensoryModal: () => void;
  feedbackNotice: SensoryFeedbackNotice | null;
  dismissFeedbackNotice: () => void;
  setMotionPreference: (pref: MotionPreference) => void;
  toggleMotion: () => void;
  setVibrationEnabled: (enabled: boolean) => void;
  toggleVibration: () => void;
  triggerHaptic: (durationMs?: number, feedbackMessage?: string) => boolean;
  confirmAction: (
    message: string,
    durationMs?: number
  ) => { hapticDispatched: boolean; motionReduced: boolean };
}

interface SensoryExternalSnapshot {
  prefs: StoredSensoryPreferences;
  systemPrefersReducedMotion: boolean;
  isVibrationSupported: boolean;
  hydrated: boolean;
}

const SERVER_SNAPSHOT: SensoryExternalSnapshot = {
  prefs: DEFAULT_SENSORY_PREFERENCES,
  systemPrefersReducedMotion: false,
  isVibrationSupported: false,
  hydrated: false,
};

let clientSnapshot: SensoryExternalSnapshot = SERVER_SNAPSHOT;
const storeListeners = new Set<() => void>();

function isSharedSessionActive(contextSharedDevice: boolean): boolean {
  if (contextSharedDevice) return true;
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem(SHARED_DEVICE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readStoredPrefsFromClient(): StoredSensoryPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SENSORY_PREFERENCES };
  }
  try {
    return parseStoredSensoryPreferences(
      localStorage.getItem(SENSORY_PREFERENCES_STORAGE_KEY)
    );
  } catch {
    return { ...DEFAULT_SENSORY_PREFERENCES };
  }
}

function readSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function snapshotsEqual(
  a: SensoryExternalSnapshot,
  b: SensoryExternalSnapshot
): boolean {
  return (
    a.hydrated === b.hydrated &&
    a.systemPrefersReducedMotion === b.systemPrefersReducedMotion &&
    a.isVibrationSupported === b.isVibrationSupported &&
    a.prefs.motion === b.prefs.motion &&
    a.prefs.vibration === b.prefs.vibration
  );
}

function emitSensoryChange(): void {
  for (const listener of storeListeners) {
    listener();
  }
}

function updateSensoryStore(
  updater: (prev: SensoryExternalSnapshot) => SensoryExternalSnapshot
): void {
  const next = updater(clientSnapshot);
  if (!snapshotsEqual(clientSnapshot, next)) {
    clientSnapshot = next;
    emitSensoryChange();
  }
}

function hydrateSensoryStore(): void {
  if (typeof window === 'undefined') return;
  const nextPrefs = clientSnapshot.hydrated
    ? clientSnapshot.prefs
    : readStoredPrefsFromClient();
  const nextReduced = readSystemReducedMotion();
  const nextVib = detectVibrationApiSupport();
  updateSensoryStore((prev) => ({
    ...prev,
    prefs: nextPrefs,
    systemPrefersReducedMotion: nextReduced,
    isVibrationSupported: nextVib,
    hydrated: true,
  }));
}

function getSensorySnapshot(): SensoryExternalSnapshot {
  return clientSnapshot;
}

function getSensoryServerSnapshot(): SensoryExternalSnapshot {
  return SERVER_SNAPSHOT;
}

function subscribeSensoryStore(callback: () => void): () => void {
  storeListeners.add(callback);

  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  const handleMediaChange = (event: MediaQueryListEvent) => {
    updateSensoryStore((prev) => ({
      ...prev,
      systemPrefersReducedMotion: event.matches,
    }));
  };

  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === SENSORY_PREFERENCES_STORAGE_KEY &&
      !isSharedSessionActive(false)
    ) {
      const synced = parseStoredSensoryPreferences(event.newValue);
      updateSensoryStore((prev) => ({
        ...prev,
        prefs: synced,
      }));
    }
  };

  if (mediaQuery) {
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMediaChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(handleMediaChange);
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    storeListeners.delete(callback);
    if (mediaQuery) {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleMediaChange);
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener(handleMediaChange);
      }
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

const SensoryPreferencesContext =
  createContext<SensoryPreferencesContextValue | null>(null);

export function SensoryPreferencesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { isSharedDevice } = useSharedDevice();
  const externalState = useSyncExternalStore(
    subscribeSensoryStore,
    getSensorySnapshot,
    getSensoryServerSnapshot
  );
  const [isSensoryModalOpen, setIsSensoryModalOpen] = useState(false);
  const [feedbackNotice, setFeedbackNotice] =
    useState<SensoryFeedbackNotice | null>(null);

  const sharedDeviceRef = useRef(isSharedDevice);
  const noticeIdRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    sharedDeviceRef.current = isSharedDevice;
  }, [isSharedDevice]);

  const clearNoticeTimer = useCallback(() => {
    if (noticeTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  }, []);

  const dismissFeedbackNotice = useCallback(() => {
    clearNoticeTimer();
    setFeedbackNotice(null);
  }, [clearNoticeTimer]);

  const showFeedbackNotice = useCallback(
    (message: string, hapticDispatched: boolean, motionReduced: boolean) => {
      if (typeof window === 'undefined') return;
      const trimmed = message.trim();
      if (!trimmed) return;
      clearNoticeTimer();
      noticeIdRef.current += 1;
      setFeedbackNotice({
        id: noticeIdRef.current,
        message: trimmed,
        hapticDispatched,
        motionReduced,
      });
      noticeTimerRef.current = window.setTimeout(() => {
        setFeedbackNotice(null);
        noticeTimerRef.current = null;
      }, 4500);
    },
    [clearNoticeTimer]
  );

  const persistPreferences = useCallback(
    (next: StoredSensoryPreferences) => {
      if (
        typeof window === 'undefined' ||
        isSharedSessionActive(sharedDeviceRef.current)
      ) {
        return;
      }
      try {
        localStorage.setItem(
          SENSORY_PREFERENCES_STORAGE_KEY,
          JSON.stringify(next)
        );
      } catch {
        // Ignorar restricciones de localStorage en modo incógnito o entornos limitados
      }
    },
    []
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    hydrateSensoryStore();

    const handleEscapeOrClear = () => {
      setIsSensoryModalOpen(false);
      dismissFeedbackNotice();
    };

    window.addEventListener('alzavoz:escape', handleEscapeOrClear);
    window.addEventListener(SHARED_SESSION_CLEAR_EVENT, handleEscapeOrClear);

    return () => {
      clearNoticeTimer();
      window.removeEventListener('alzavoz:escape', handleEscapeOrClear);
      window.removeEventListener(
        SHARED_SESSION_CLEAR_EVENT,
        handleEscapeOrClear
      );
    };
  }, [clearNoticeTimer, dismissFeedbackNotice]);

  const resolved = useMemo(
    () =>
      resolveSensoryState(
        externalState.prefs,
        externalState.systemPrefersReducedMotion,
        externalState.isVibrationSupported
      ),
    [
      externalState.prefs,
      externalState.systemPrefersReducedMotion,
      externalState.isVibrationSupported,
    ]
  );

  useEffect(() => {
    if (!externalState.hydrated || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.motion = resolved.motionPreference;
    root.dataset.motionEffective = resolved.isMotionReduced
      ? 'reduced'
      : 'normal';
    root.dataset.vibration = !resolved.isVibrationSupported
      ? 'unsupported'
      : resolved.vibrationEnabled
        ? 'enabled'
        : 'disabled';
  }, [externalState.hydrated, resolved]);

  const triggerHaptic = useCallback(
    (durationMs: number = 40, feedbackMessage?: string): boolean => {
      const supportedNow = detectVibrationApiSupport();
      updateSensoryStore((prev) => ({
        ...prev,
        isVibrationSupported: supportedNow,
      }));

      const snapshot = clientSnapshot;
      const motionReducedNow =
        snapshot.prefs.motion === 'reduced' ||
        (snapshot.prefs.motion === 'system' &&
          snapshot.systemPrefersReducedMotion);

      let dispatched = false;
      if (snapshot.prefs.vibration && supportedNow) {
        try {
          const result = navigator.vibrate(durationMs);
          dispatched = result !== false;
        } catch {
          dispatched = false;
        }
      }

      if (feedbackMessage) {
        showFeedbackNotice(feedbackMessage, dispatched, motionReducedNow);
      }

      return dispatched;
    },
    [showFeedbackNotice]
  );

  const confirmAction = useCallback(
    (message: string, durationMs: number = 40) => {
      const hapticDispatched = triggerHaptic(durationMs, message);
      const snapshot = clientSnapshot;
      const motionReduced =
        snapshot.prefs.motion === 'reduced' ||
        (snapshot.prefs.motion === 'system' &&
          snapshot.systemPrefersReducedMotion);
      return { hapticDispatched, motionReduced };
    },
    [triggerHaptic]
  );

  const setMotionPreference = useCallback(
    (pref: MotionPreference) => {
      const next: StoredSensoryPreferences = {
        ...clientSnapshot.prefs,
        motion: pref,
      };
      updateSensoryStore((prev) => ({
        ...prev,
        prefs: next,
        hydrated: true,
      }));
      persistPreferences(next);

      const nextReduced =
        pref === 'reduced' ||
        (pref === 'system' && clientSnapshot.systemPrefersReducedMotion);
      const msg =
        pref === 'reduced'
          ? 'Animaciones reducidas activadas.'
          : pref === 'enabled'
            ? 'Animaciones activadas.'
            : nextReduced
              ? 'Animaciones ajustadas al dispositivo (reducidas).'
              : 'Animaciones ajustadas al dispositivo (activas).';
      showFeedbackNotice(msg, false, nextReduced);
    },
    [persistPreferences, showFeedbackNotice]
  );

  const toggleMotion = useCallback(() => {
    const snapshot = clientSnapshot;
    const currentlyReduced =
      snapshot.prefs.motion === 'reduced' ||
      (snapshot.prefs.motion === 'system' &&
        snapshot.systemPrefersReducedMotion);
    setMotionPreference(currentlyReduced ? 'enabled' : 'reduced');
  }, [setMotionPreference]);

  const setVibrationEnabled = useCallback(
    (enabled: boolean) => {
      const supportedNow = detectVibrationApiSupport();
      updateSensoryStore((prev) => ({
        ...prev,
        isVibrationSupported: supportedNow,
        hydrated: true,
      }));

      const snapshot = clientSnapshot;
      const motionReducedNow =
        snapshot.prefs.motion === 'reduced' ||
        (snapshot.prefs.motion === 'system' &&
          snapshot.systemPrefersReducedMotion);

      if (!supportedNow) {
        showFeedbackNotice(
          'La vibración no está disponible en este navegador; la confirmación visual y de texto sigue activa.',
          false,
          motionReducedNow
        );
        return;
      }

      const next: StoredSensoryPreferences = {
        ...snapshot.prefs,
        vibration: enabled,
      };
      updateSensoryStore((prev) => ({
        ...prev,
        prefs: next,
        hydrated: true,
      }));
      persistPreferences(next);

      if (enabled) {
        let dispatched = false;
        try {
          dispatched = navigator.vibrate(35) !== false;
        } catch {
          dispatched = false;
        }
        showFeedbackNotice(
          'Vibración activada. Confirmación visual y de texto también activa.',
          dispatched,
          motionReducedNow
        );
      } else {
        showFeedbackNotice(
          'Vibración desactivada. Confirmación visual y de texto activa.',
          false,
          motionReducedNow
        );
      }
    },
    [persistPreferences, showFeedbackNotice]
  );

  const toggleVibration = useCallback(() => {
    setVibrationEnabled(!clientSnapshot.prefs.vibration);
  }, [setVibrationEnabled]);

  const openSensoryModal = useCallback(() => {
    setIsSensoryModalOpen(true);
  }, []);

  const closeSensoryModal = useCallback(() => {
    setIsSensoryModalOpen(false);
  }, []);

  const value = useMemo<SensoryPreferencesContextValue>(
    () => ({
      motionPreference: resolved.motionPreference,
      isMotionReduced: resolved.isMotionReduced,
      systemPrefersReducedMotion: resolved.systemPrefersReducedMotion,
      vibrationEnabled: resolved.vibrationEnabled,
      isVibrationSupported: resolved.isVibrationSupported,
      canVibrateNow: resolved.canVibrateNow,
      hydrated: externalState.hydrated,
      isSensoryModalOpen,
      openSensoryModal,
      closeSensoryModal,
      feedbackNotice,
      dismissFeedbackNotice,
      setMotionPreference,
      toggleMotion,
      setVibrationEnabled,
      toggleVibration,
      triggerHaptic,
      confirmAction,
    }),
    [
      resolved,
      externalState.hydrated,
      isSensoryModalOpen,
      openSensoryModal,
      closeSensoryModal,
      feedbackNotice,
      dismissFeedbackNotice,
      setMotionPreference,
      toggleMotion,
      setVibrationEnabled,
      toggleVibration,
      triggerHaptic,
      confirmAction,
    ]
  );

  return (
    <SensoryPreferencesContext.Provider value={value}>
      {children}
    </SensoryPreferencesContext.Provider>
  );
}

export function useSensoryPreferences(): SensoryPreferencesContextValue {
  const context = useContext(SensoryPreferencesContext);
  if (!context) {
    throw new Error(
      'useSensoryPreferences debe ser utilizado dentro de un SensoryPreferencesProvider'
    );
  }
  return context;
}
