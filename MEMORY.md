# MEMORY: ALZAVOZ & ALZA BOT (MEDELLÍN)

## Contexto técnico
- Next.js App Router 16.4.5, React 19.3, TypeScript estricto, Tailwind v4 y pnpm. Wrangler 4.158.0 fijado para preview remoto compatible.
- Ciudadanos sin cuenta. DESIGN.md define UX bajo estrés; PLANIFICACION.md es el contrato común local.
- DeepSeek integrado en producción: DEEPSEEK_API_KEY cifrada en Pages, deepseek-flash sin thinking; consultas libres IA, presets locales inmediatos, fallback local ante errores.
- Firebase Auth (T9) verificado con tokens RS256 Web Crypto sin SDKs pesados de Node. Despliegue final T10 espera al resto.

## Estado y continuidad
- T5–T9 verificadas: /record (WebM, SHA-256, R2), /report (limpieza EXIF/GPS/XMP/IPTC/tEXt/WAV, voz Web Audio, `ALZ-` D1/R2), /community (AudioWorklet 15 s, RMS dBFS, agregados 30 d), /search (4 categorías D1, pistas privadas, DeepSeek, afiche QR), /admin (Firebase Auth RS256, visor R2, oficios DeepSeek).
- T11–T15 verificadas: contacto seguro COT en `/report`/`/admin` (`T011.md`); vista previa antes de compartir en `/sos`/`/report` (`T012.md`); `MediaCaptureContext` + `MediaCaptureIndicator` (`T013.md`); modo de práctica `SIM-` sin envíos (`T014.md`); sesión en dispositivo compartido con limpieza (`T015.md`).
- T16–T18 verificadas: límites salida rápida (`T016.md`, 138/138 Next, 26/26 Pages); ubicación COT con edad viva y precisión (`±Xm`) sin lat/lon a D1 ni React `#418` (`T017.md`, 144/144 Next, 56/56 Pages); comprobación previa `/device-check` sin red (`T018.md`, 151/151 Next, 67/67 Pages).
- T19 implementada y verificada: `ActionConfirmationModal` (`data-sensitive="true"`, `>= 56px`) antes de descartar/eliminar/publicar (`T019.md`, 157/157 Next, 72/72 Pages).
- T20 implementada y verificada: lectura voluntaria local (`window.speechSynthesis`, 0 red) acotada a `/defender` (`T020.md`, 166/166 Next, 26/26 Pages).
- T21 implementada y verificada: `useDialogFocusTrap`, `app-live-announcer`, landmarks/`<h1>` únicos y errores accesibles (`T021.md`, 171/171 Next, 43/43 Pages).
- T22 implementada y verificada: escala `rem`, `.app-sticky-chrome`, `@media (max-height: 480px)` y regiones 2D enfocables (`T022.md`, 175/175 Next, 44/44 Pages).
- T23 implementada y verificada: `SensoryPreferencesContext`, desacoplamiento de `navigator.vibrate`, `SensoryPreferencesModal` y `SensoryFeedbackBanner` (`T023.md`, 179/179 Next, 44/44 Pages).
- T24 implementada y verificada (2026-12-01): Controles para mano izquierda (I014). `handedness.ts`, `HandednessContext` (`useSyncExternalStore`, `dataset.handedness`, sin persistir en sesión compartida), `HandednessToggleButton` (`>= 56px`) en Inicio/pie/barra/modal y CSS `:root[data-handedness="left"]` que acerca `.nav-escape` (`grid-column: 1`), `.header-controls`, `Detener captura`/`lectura`, `Salir de práctica`, GPS/`Agregar` y cierres `X` sin alterar DOM, nombres ni secuencia `Tab` (`docs/planes/T024.md`). 183/183 en Next (`e2e/left-handed-controls.spec.ts` 4/4), 48/48 en `PLAYWRIGHT_PAGES=1` y subagente `browser`.
- T25 implementada y verificada (2026-12-07): Alternativas sin hablar (I015). `nonVoice.ts`, `SilentSosCard.tsx` (`>= 56px`, `data-sensitive="true"`), integración en `preview.ts`/`SosEmergencyPanel`/`SosSharePreviewModal` (WhatsApp, vista previa, copia y práctica) y en `/report` (`EvidenceSanitizerSection` y `ConfidentialReportPanel`: frases breves Paso 1/3, nota escrita sin micrófono Paso 2, fallback permiso denegado, tope `2000` caracteres, sesión compartida y fix cabecera escritorio `1440px`) (`docs/planes/T025.md`). 187/187 en Next (`e2e/non-voice-alternatives.spec.ts` 4/4 con 0 `getUserMedia`/`speechSynthesis`), 49/49 en `PLAYWRIGHT_PAGES=1` y subagente `browser`.
- Pruebas locales: pnpm build; pnpm test. Prueba manual: node scripts/recording-test-server.mjs; añadir --remote usa D1 y R2 reales de pruebas. Puertos 3000/8787 libres; nunca evidencia real.
- Límites: Chromium probado con dispositivos y medios sintéticos; no Safari/iOS ni hardware físico real. No se promete anonimato absoluto ni impedir identificación forense de voz.
- Publicación continua: Pages ejecuta pnpm build:pages → out; backend pnpm deploy:recordings → workers/recordings/wrangler.production.jsonc. Secretos cifrados solo en Cloudflare, binding privado RECORDINGS; sin URL pública del Worker.
- Preferencia permanente: trabajar directamente en main y hacer push a origin/main; no crear ramas salvo petición expresa. Regla persistida en AGENTS.md.
- Próxima elegible: T26: Teclado y controles de apoyo (I016). Operación completa por teclado/pulsadores y alternativas a arrastres o pulsaciones prolongadas. Recomendación: GPT-6.1-Sol (High).
- Plan local ampliado: 111 tareas T0–T110, ahora 25 completadas y 86 pendientes. Las 100 mejoras T11–T110 son planificación, no implementación.
- Se preserva organización previa sin commit: workflows, PLANIFICACION.md, catálogo, plantilla y documentación. El panel local conserva las 111 tareas y sus referencias.
- Panel local seguimiento.html y seguimiento-data.js: regenerar con node scripts/actualizar-seguimiento.mjs y comprobar con --check tras actualizar TASKS/MEMORY.
- Cada avanzar ejecuta primera pendiente elegible, crea su plan con PLANTILLA.md y aplica brainstorming/writing-plans/grilling, diseño/seguridad, anti-slop/ponytail/performance y verificación final.
- Alias: antislop→anti-slop; taste/redesign→design-taste-frontend; grill-me→grilling. Skills instaladas; no duplicarlas.
