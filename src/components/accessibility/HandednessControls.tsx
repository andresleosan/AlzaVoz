'use client';

import { Hand } from 'lucide-react';
import { useHandedness } from '@/context/HandednessContext';
import { formatHandednessLabel } from '@/lib/accessibility/handedness';

export type HandednessButtonVariant = 'sidebar' | 'footer' | 'home' | 'modal';

export function HandednessToggleButton({
  variant = 'footer',
  className = '',
  ariaLabelledBy,
}: {
  variant?: HandednessButtonVariant;
  className?: string;
  ariaLabelledBy?: string;
}) {
  const { handedness, isLeftHanded, toggleHandedness } = useHandedness();
  const stateLabel = formatHandednessLabel(handedness);

  if (variant === 'modal') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isLeftHanded}
        aria-labelledby={ariaLabelledBy}
        data-testid="toggle-handedness-modal"
        onClick={toggleHandedness}
        className={`touch-target-min inline-flex min-h-[56px] w-full sm:w-auto sm:min-w-[140px] max-w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
          isLeftHanded
            ? 'border-cyan-400 bg-cyan-950/70 text-cyan-100 hover:bg-cyan-900/70'
            : 'border-gray-600 bg-gray-800 text-gray-100 hover:bg-gray-700'
        } ${className}`}
      >
        <span>{stateLabel}</span>
      </button>
    );
  }

  const styleByVariant: Record<
    Exclude<HandednessButtonVariant, 'modal'>,
    string
  > = {
    home: isLeftHanded
      ? 'w-full justify-between border-cyan-400 bg-cyan-950/60 px-4 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-900/60'
      : 'w-full justify-between border-cyan-400/50 bg-[#0B0F19] px-4 py-3 text-sm font-semibold text-cyan-100 hover:bg-gray-800',
    sidebar: isLeftHanded
      ? 'w-full justify-between border-cyan-400 bg-cyan-950/60 px-3.5 py-2.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-900/60'
      : 'w-full justify-between border-gray-700 bg-[#0B0F19] px-3.5 py-2.5 text-xs font-semibold text-gray-100 hover:bg-gray-800',
    footer: isLeftHanded
      ? 'w-full sm:w-auto justify-center border-cyan-400 bg-cyan-950/60 px-4 py-2.5 text-xs sm:text-sm font-semibold text-cyan-100 hover:bg-cyan-900/60'
      : 'w-full sm:w-auto justify-center border-gray-700 bg-[#111827] px-4 py-2.5 text-xs sm:text-sm font-semibold text-gray-100 hover:bg-gray-800',
  };

  return (
    <button
      type="button"
      onClick={toggleHandedness}
      aria-pressed={isLeftHanded}
      data-testid={`toggle-handedness-${variant}`}
      className={`touch-target-min inline-flex min-h-[56px] min-w-[56px] max-w-full items-center gap-2 rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${styleByVariant[variant]} ${className}`}
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <Hand
          size={16}
          className="shrink-0 text-cyan-300"
          aria-hidden="true"
        />
        <span className="min-w-0 text-left leading-snug break-words">
          Controles para mano izquierda
        </span>
      </span>
      <span className="shrink-0 rounded-lg border border-cyan-400/40 bg-[#0B0F19] px-2 py-0.5 text-xs font-bold text-cyan-200">
        {stateLabel}
      </span>
    </button>
  );
}
