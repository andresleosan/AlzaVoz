export const MAX_SOS_SILENT_NOTE_CHARS = 240;
export const MAX_REPORT_SILENT_NOTE_CHARS = 500;
export const MAX_REPORT_SUMMARY_CHARS = 2000;
export const MIN_REPORT_SUMMARY_CHARS = 15;
export const MAX_SAFE_CONTACT_NOTES_CHARS = 200;
export const REPORT_SILENT_NOTE_PREFIX = '[Nota escrita sin micrófono]:';

export interface BriefResponseOption {
  readonly id: string;
  readonly shortLabel: string;
  readonly phrase: string;
}

export interface SilentSosContent {
  readonly selectedPhraseIds: readonly string[];
  readonly customNote: string;
}

export const SOS_SILENT_PHRASES: readonly BriefResponseOption[] = [
  {
    id: 'no-puedo-hablar',
    shortLabel: 'No puedo hablar',
    phrase: 'No puedo hablar ahora; por favor comunícate solo por mensaje de texto y no llames.',
  },
  {
    id: 'necesito-policia',
    shortLabel: 'Necesito policía',
    phrase: 'Necesito presencia de la Policía 123 urgente en mi ubicación.',
  },
  {
    id: 'violencia-hogar',
    shortLabel: 'Violencia en casa',
    phrase: 'Estoy en una situación de violencia en el hogar y necesito protección urgente.',
  },
  {
    id: 'necesito-ambulancia',
    shortLabel: 'Persona lesionada',
    phrase: 'Hay una persona lesionada o en urgencia médica; necesito ambulancia 125.',
  },
  {
    id: 'me-siguen',
    shortLabel: 'Me siguen o amenazan',
    phrase: 'Me están siguiendo o amenazando en la vía pública.',
  },
  {
    id: 'llamar-123-por-mi',
    shortLabel: 'Llama al 123 por mí',
    phrase: 'Estoy resguardado(a) en silencio; por favor llama al 123 por mí con esta ubicación.',
  },
];

export const REPORT_SUMMARY_BRIEF_PHRASES: readonly BriefResponseOption[] = [
  {
    id: 'sin-hablar',
    shortLabel: 'No puedo hablar ahora',
    phrase: 'No puedo hablar por teléfono en este momento; solo puedo comunicarme por texto.',
  },
  {
    id: 'riesgo-activo',
    shortLabel: 'Amenaza o agresión reciente',
    phrase: 'Ocurrió una situación de agresión, amenaza o intimidación en el lugar indicado.',
  },
  {
    id: 'procedimiento-irregular',
    shortLabel: 'Procedimiento irregular',
    phrase: 'Se presentó un presunto abuso de autoridad o procedimiento irregular sin identificación clara.',
  },
  {
    id: 'personas-vulnerables',
    shortLabel: 'Menores o personas en riesgo',
    phrase: 'Hay menores de edad o personas en situación de vulnerabilidad que requieren protección.',
  },
  {
    id: 'orientacion-juridica',
    shortLabel: 'Necesito orientación',
    phrase: 'Requiero orientación jurídica o acompañamiento seguro por parte del equipo.',
  },
  {
    id: 'reserva-sin-llamadas',
    shortLabel: 'Reserva, sin llamadas',
    phrase: 'Prefiero mantener reserva de mi identidad y no recibir llamadas telefónicas.',
  },
];

export const REPORT_SILENT_NOTE_PHRASES: readonly BriefResponseOption[] = [
  {
    id: 'sin-nota-voz',
    shortLabel: 'Sin audio por seguridad',
    phrase: 'No puedo grabar nota de voz en este momento por seguridad personal.',
  },
  {
    id: 'solo-texto',
    shortLabel: 'Solo comunicación escrita',
    phrase: 'No puedo atender llamadas; cualquier seguimiento autorizado debe ser por texto.',
  },
  {
    id: 'evidencia-visual',
    shortLabel: 'Tengo evidencia visual',
    phrase: 'Adjunto o conservo fotos o capturas sin audio para respaldar este reporte.',
  },
  {
    id: 'ampliar-despues',
    shortLabel: 'Ampliaré detalles luego',
    phrase: 'Puedo ampliar detalles por escrito más adelante usando mi clave privada.',
  },
];

export const SAFE_CONTACT_SILENT_PHRASES: readonly BriefResponseOption[] = [
  {
    id: 'solo-texto-no-llamar',
    shortLabel: 'Solo texto, no llamar',
    phrase: 'Solo mensajes de texto, no llamar.',
  },
  {
    id: 'sin-buzon-voz',
    shortLabel: 'No dejar buzón de voz',
    phrase: 'No dejar notas ni buzón de voz.',
  },
  {
    id: 'preguntas-si-no',
    shortLabel: 'Preguntas breves sí/no',
    phrase: 'No puedo hablar; usar mensajes cortos o preguntas sí/no.',
  },
  {
    id: 'solo-franja',
    shortLabel: 'Solo en franja autorizada',
    phrase: 'Escribir únicamente dentro de la franja horaria autorizada.',
  },
];

export function stripControlChars(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function cleanWrittenNote(raw: string, maxLength: number): string {
  const safeMax = Math.max(0, Math.floor(maxLength));
  return stripControlChars(raw)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, safeMax);
}

export function getSelectedSosPhrases(
  selectedIds: readonly string[]
): BriefResponseOption[] {
  if (selectedIds.length === 0) return [];
  const selectedSet = new Set(selectedIds);
  return SOS_SILENT_PHRASES.filter((item) => selectedSet.has(item.id));
}

export function hasSilentSosContent(content?: SilentSosContent): boolean {
  if (!content) return false;
  return (
    getSelectedSosPhrases(content.selectedPhraseIds).length > 0 ||
    cleanWrittenNote(content.customNote, MAX_SOS_SILENT_NOTE_CHARS).length > 0
  );
}

export function formatSilentSosSection(content?: SilentSosContent): string {
  if (!content) return '';
  const selectedPhrases = getSelectedSosPhrases(content.selectedPhraseIds);
  const cleanNote = cleanWrittenNote(content.customNote, MAX_SOS_SILENT_NOTE_CHARS);

  if (selectedPhrases.length === 0 && !cleanNote) {
    return '';
  }

  const parts: string[] = [];
  if (selectedPhrases.length > 0) {
    parts.push(
      `🔇 *Situación indicada (sin hablar):*\n${selectedPhrases
        .map((item) => `• ${item.phrase}`)
        .join('\n')}`
    );
  }
  if (cleanNote) {
    parts.push(`📝 *Nota escrita:* ${cleanNote}`);
  }
  return parts.join('\n');
}

export function isPhraseIncludedInText(text: string, phrase: string): boolean {
  const normalizedText = stripControlChars(text);
  const normalizedPhrase = stripControlChars(phrase).trim();
  if (!normalizedPhrase) return false;
  return normalizedText.includes(normalizedPhrase);
}

export function togglePhraseInText(
  currentText: string,
  phrase: string,
  maxLength: number
): { nextText: string; added: boolean; truncated: boolean } {
  const normalizedPhrase = stripControlChars(phrase).trim();
  if (!normalizedPhrase) {
    return { nextText: currentText, added: false, truncated: false };
  }

  const normalizedCurrent = stripControlChars(currentText);
  if (normalizedCurrent.includes(normalizedPhrase)) {
    const removed = normalizedCurrent
      .replace(normalizedPhrase, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { nextText: removed, added: false, truncated: false };
  }

  const trimmedCurrent = normalizedCurrent.trim();
  const candidate = trimmedCurrent
    ? `${trimmedCurrent} ${normalizedPhrase}`
    : normalizedPhrase;

  if (candidate.length > maxLength) {
    return { nextText: currentText, added: false, truncated: true };
  }

  return { nextText: candidate, added: true, truncated: false };
}

export function composeReportSummaryWithSilentNote(
  summary: string,
  silentNote: string
): {
  combined: string;
  length: number;
  exceedsMax: boolean;
  isTooShort: boolean;
  hasSilentNote: boolean;
} {
  const cleanSummary = stripControlChars(summary).trim();
  const cleanNote = stripControlChars(silentNote).trim();

  let combined = cleanSummary;
  if (cleanNote) {
    combined = cleanSummary
      ? `${cleanSummary}\n\n${REPORT_SILENT_NOTE_PREFIX} ${cleanNote}`
      : `${REPORT_SILENT_NOTE_PREFIX} ${cleanNote}`;
  }

  return {
    combined,
    length: combined.length,
    exceedsMax: combined.length > MAX_REPORT_SUMMARY_CHARS,
    isTooShort: combined.length < MIN_REPORT_SUMMARY_CHARS,
    hasSilentNote: cleanNote.length > 0,
  };
}
