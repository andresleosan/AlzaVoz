'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  DEFAULT_HANDEDNESS,
  HANDEDNESS_STORAGE_KEY,
  formatHandednessAnnouncement,
  parseStoredHandedness,
  type HandednessPreference,
} from '@/lib/accessibility/handedness';
import {
  SHARED_DEVICE_STORAGE_KEY,
  SHARED_SESSION_CLEAR_EVENT,
  useSharedDevice,
} from '@/context/SharedDeviceContext';
import { useSensoryPreferences } from '@/context/SensoryPreferencesContext';

export interface HandednessContextValue {
  handedness: HandednessPreference;
  isLeftHanded: boolean;
  hydrated: boolean;
  setHandedness: (pref: HandednessPreference) => void;
  toggleHandedness: () => void;
}

interface HandednessExternalSnapshot {
  handedness: HandednessPreference;
  hydrated: boolean;
}

const SERVER_SNAPSHOT: HandednessExternalSnapshot = {
  handedness: DEFAULT_HANDEDNESS,
  hydrated: false,
};

let clientSnapshot: HandednessExternalSnapshot = SERVER_SNAPSHOT;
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

function readStoredHandednessFromClient(): HandednessPreference {
  if (typeof window === 'undefined') {
    return DEFAULT_HANDEDNESS;
  }
  try {
    return parseStoredHandedness(
      localStorage.getItem(HANDEDNESS_STORAGE_KEY)
    );
  } catch {
    return DEFAULT_HANDEDNESS;
  }
}

function snapshotsEqual(
  a: HandednessExternalSnapshot,
  b: HandednessExternalSnapshot
): boolean {
  return a.hydrated === b.hydrated && a.handedness === b.handedness;
}

function emitHandednessChange(): void {
  for (const listener of storeListeners) {
    listener();
  }
}

function updateHandednessStore(
  updater: (prev: HandednessExternalSnapshot) => HandednessExternalSnapshot
): void {
  const next = updater(clientSnapshot);
  if (!snapshotsEqual(clientSnapshot, next)) {
    clientSnapshot = next;
    emitHandednessChange();
  }
}

function hydrateHandednessStore(forceStorageReload = false): void {
  if (typeof window === 'undefined') return;
  const nextHandedness =
    !clientSnapshot.hydrated || forceStorageReload
      ? readStoredHandednessFromClient()
      : clientSnapshot.handedness;
  updateHandednessStore(() => ({
    handedness: nextHandedness,
    hydrated: true,
  }));
}

function getHandednessSnapshot(): HandednessExternalSnapshot {
  return clientSnapshot;
}

function getHandednessServerSnapshot(): HandednessExternalSnapshot {
  return SERVER_SNAPSHOT;
}

function subscribeHandednessStore(callback: () => void): () => void {
  storeListeners.add(callback);

  const handleStorage = (event: StorageEvent) => {
    if (
      (event.key === HANDEDNESS_STORAGE_KEY || event.key === null) &&
      !isSharedSessionActive(false)
    ) {
      const synced = parseStoredHandedness(event.newValue);
      updateHandednessStore((prev) => ({
        ...prev,
        handedness: synced,
      }));
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    storeListeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

const HandednessContext = createContext<HandednessContextValue | null>(null);

export function HandednessProvider({ children }: { children: ReactNode }) {
  const { isSharedDevice } = useSharedDevice();
  const { confirmAction } = useSensoryPreferences();
  const externalState = useSyncExternalStore(
    subscribeHandednessStore,
    getHandednessSnapshot,
    getHandednessServerSnapshot
  );

  const sharedDeviceRef = useRef(isSharedDevice);

  useEffect(() => {
    sharedDeviceRef.current = isSharedDevice;
  }, [isSharedDevice]);

  const persistHandedness = useCallback((next: HandednessPreference) => {
    if (
      typeof window === 'undefined' ||
      isSharedSessionActive(sharedDeviceRef.current)
    ) {
      return;
    }
    try {
      localStorage.setItem(HANDEDNESS_STORAGE_KEY, next);
    } catch {
      // Ignorar restricciones de localStorage en entornos limitados
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    hydrateHandednessStore();

    const handleSharedClear = () => {
      hydrateHandednessStore(true);
    };

    window.addEventListener(SHARED_SESSION_CLEAR_EVENT, handleSharedClear);
    return () => {
      window.removeEventListener(SHARED_SESSION_CLEAR_EVENT, handleSharedClear);
    };
  }, []);

  useEffect(() => {
    if (!externalState.hydrated || typeof document === 'undefined') return;
    document.documentElement.dataset.handedness = externalState.handedness;
  }, [externalState.hydrated, externalState.handedness]);

  const setHandedness = useCallback(
    (pref: HandednessPreference) => {
      updateHandednessStore(() => ({
        handedness: pref,
        hydrated: true,
      }));
      persistHandedness(pref);
      confirmAction(formatHandednessAnnouncement(pref), 35);
    },
    [confirmAction, persistHandedness]
  );

  const toggleHandedness = useCallback(() => {
    const next: HandednessPreference =
      clientSnapshot.handedness === 'left' ? 'standard' : 'left';
    setHandedness(next);
  }, [setHandedness]);

  const value = useMemo<HandednessContextValue>(
    () => ({
      handedness: externalState.handedness,
      isLeftHanded: externalState.handedness === 'left',
      hydrated: externalState.hydrated,
      setHandedness,
      toggleHandedness,
    }),
    [
      externalState.handedness,
      externalState.hydrated,
      setHandedness,
      toggleHandedness,
    ]
  );

  return (
    <HandednessContext.Provider value={value}>
      {children}
    </HandednessContext.Provider>
  );
}

export function useHandedness(): HandednessContextValue {
  const context = useContext(HandednessContext);
  if (!context) {
    throw new Error(
      'useHandedness debe ser utilizado dentro de un HandednessProvider'
    );
  }
  return context;
}
