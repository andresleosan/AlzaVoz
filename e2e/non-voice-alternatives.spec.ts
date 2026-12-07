import { test, expect, type Page } from '@playwright/test';

async function installVoiceSpies(page: Page) {
  await page.addInitScript(() => {
    const win = window as unknown as {
      __alzavozMicCalls?: number;
      __alzavozSpeechCalls?: number;
    };
    win.__alzavozMicCalls = 0;
    win.__alzavozSpeechCalls = 0;

    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (constraints: MediaStreamConstraints) => {
        win.__alzavozMicCalls = (win.__alzavozMicCalls ?? 0) + 1;
        return originalGetUserMedia(constraints);
      };
    }

    if (typeof window.speechSynthesis !== 'undefined' && typeof window.speechSynthesis.speak === 'function') {
      const originalSpeak = window.speechSynthesis.speak.bind(window.speechSynthesis);
      window.speechSynthesis.speak = (utterance: SpeechSynthesisUtterance) => {
        win.__alzavozSpeechCalls = (win.__alzavozSpeechCalls ?? 0) + 1;
        return originalSpeak(utterance);
      };
    }
  });
}

async function readVoiceSpyCounts(page: Page) {
  return page.evaluate(() => {
    const win = window as unknown as {
      __alzavozMicCalls?: number;
      __alzavozSpeechCalls?: number;
    };
    return {
      getUserMediaCalls: win.__alzavozMicCalls ?? 0,
      speechSpeakCalls: win.__alzavozSpeechCalls ?? 0,
    };
  });
}

test.describe('T25 — Alternativas cuando no se puede hablar (Idea I015)', () => {
  test('1. /sos permite seleccionar frases breves y nota escrita sin activar micrófono ni síntesis de voz', async ({
    context,
    page,
  }) => {
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    } catch {
      // Ignorar si el navegador no soporta permisos de portapapeles
    }

    await installVoiceSpies(page);
    await page.goto('/sos');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    const silentCard = page.getByTestId('sos-silent-card');
    await expect(silentCard).toBeVisible();

    const phraseNoTalk = page.getByTestId('sos-silent-phrase-no-puedo-hablar');
    const phrasePolice = page.getByTestId('sos-silent-phrase-necesito-policia');
    await expect(phraseNoTalk).toBeVisible();
    await expect(phrasePolice).toBeVisible();

    for (const locator of [phraseNoTalk, phrasePolice]) {
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.height).toBeGreaterThanOrEqual(56);
        expect(box.width).toBeGreaterThanOrEqual(56);
      }
    }

    await phraseNoTalk.click();
    await phrasePolice.click();
    await expect(phraseNoTalk).toHaveAttribute('aria-pressed', 'true');
    await expect(phrasePolice).toHaveAttribute('aria-pressed', 'true');

    const customNote = 'Apto 402 bloque B, puerta cerrada, por favor no llamen.';
    const noteInput = page.getByTestId('sos-silent-note-input');
    await expect(noteInput).toHaveAttribute('data-sensitive', 'true');
    await expect(noteInput).toHaveAttribute('autocomplete', 'off');
    await noteInput.fill(customNote);

    await expect(page.getByTestId('sos-silent-active-summary')).toContainText('2 frase(s) + nota escrita');

    // El enlace directo de Alerta Silenciosa WhatsApp debe codificar las frases y la nota
    const silentWaBtn = page.locator('a:has-text("Alerta Silenciosa WhatsApp")');
    await expect(silentWaBtn).toBeVisible();
    const waHref = (await silentWaBtn.getAttribute('href')) ?? '';
    expect(waHref).toContain(encodeURIComponent('ALERTA DE EMERGENCIA ALZAVOZ MEDELLÍN'));
    expect(waHref).toContain(encodeURIComponent('No puedo hablar ahora'));
    expect(waHref).toContain(encodeURIComponent('Policía 123 urgente'));
    expect(waHref).toContain(encodeURIComponent(customNote));

    // Abrir vista previa de lo que se comparte y comprobar payload en vivo
    await page.getByTestId('sos-silent-open-preview-btn').click();
    const dialog = page.getByTestId('sos-share-preview-dialog');
    await expect(dialog).toBeVisible();

    const payloadText = page.getByTestId('sos-preview-payload-text');
    await expect(payloadText).toContainText('Situación indicada (sin hablar):');
    await expect(payloadText).toContainText('No puedo hablar ahora; por favor comunícate solo por mensaje de texto');
    await expect(payloadText).toContainText('Necesito presencia de la Policía 123 urgente');
    await expect(payloadText).toContainText(customNote);

    // Al cambiar a "Sin Ubicación", se omite la ubicación pero se conservan frases y nota escrita
    await page.getByTestId('precision-none-btn').click();
    await expect(payloadText).toContainText('Omitida por seguridad personal del ciudadano');
    await expect(payloadText).toContainText('No puedo hablar ahora; por favor comunícate solo por mensaje de texto');
    await expect(payloadText).toContainText(customNote);

    // Cerrar vista previa sin enviar
    await page.getByTestId('sos-preview-cancel-btn').click();
    await expect(dialog).not.toBeVisible();

    // Copiar mensaje preparado
    await page.getByTestId('sos-silent-copy-btn').click();
    await expect(page.getByTestId('sos-silent-live-status')).toContainText('copiado al portapapeles');

    const counts = await readVoiceSpyCounts(page);
    expect(counts.getUserMediaCalls).toBe(0);
    expect(counts.speechSpeakCalls).toBe(0);

    // Salida rápida / evento de limpieza debe borrar selecciones y nota escrita en memoria
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('alzavoz:escape'));
    });
    await expect(phraseNoTalk).toHaveAttribute('aria-pressed', 'false');
    await expect(noteInput).toHaveValue('');
  });

  test('2. /sos en modo de práctica incluye frases y nota escrita sin abrir enlaces externos', async ({
    page,
  }) => {
    await installVoiceSpies(page);
    await page.goto('/sos');

    await page.getByTestId('toggle-practice-mode-button').first().click();
    await expect(page.getByTestId('practice-mode-banner')).toBeVisible();

    await page.getByTestId('sos-silent-phrase-llamar-123-por-mi').click();
    await page.getByTestId('sos-silent-note-input').fill('Estoy escondida en el segundo piso.');

    await page.getByRole('button', { name: /Alerta Silenciosa WhatsApp \(Simulación\)/i }).click();

    const modal = page.getByTestId('practice-simulation-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('por favor llama al 123 por mí con esta ubicación');
    await expect(modal).toContainText('Estoy escondida en el segundo piso.');

    await page.getByTestId('close-simulation-modal-button').click();
    await expect(modal).toHaveCount(0);

    const counts = await readVoiceSpyCounts(page);
    expect(counts.getUserMediaCalls).toBe(0);
    expect(counts.speechSpeakCalls).toBe(0);
  });

  test('3. /report completa Pasos 1, 2 y 3 solo por texto y radica en D1 sin activar micrófono', async ({
    page,
  }) => {
    await installVoiceSpies(page);
    await page.goto('/report');

    // Paso 1: seleccionar frases breves sin dictar ni grabar voz
    const summaryPhrase1 = page.getByTestId('report-summary-phrase-sin-hablar');
    const summaryPhrase2 = page.getByTestId('report-summary-phrase-riesgo-activo');
    await expect(summaryPhrase1).toBeVisible();
    await summaryPhrase1.click();
    await summaryPhrase2.click();
    await expect(summaryPhrase1).toHaveAttribute('aria-pressed', 'true');
    await expect(summaryPhrase2).toHaveAttribute('aria-pressed', 'true');

    // Alternar una frase fuera y volver a incluirla para comprobar idempotencia
    await summaryPhrase2.click();
    await expect(summaryPhrase2).toHaveAttribute('aria-pressed', 'false');
    await summaryPhrase2.click();
    await expect(summaryPhrase2).toHaveAttribute('aria-pressed', 'true');

    await expect(page.locator('#report-summary')).toHaveValue(/No puedo hablar por teléfono/);
    await expect(page.locator('#report-summary')).toHaveValue(/agresión, amenaza o intimidación/);

    await page.getByRole('button', { name: 'Continuar a evidencias y voz' }).click();

    // Paso 2: usar alternativa escrita sin micrófono
    const silentNoteSection = page.getByTestId('report-silent-note-section');
    await expect(silentNoteSection).toBeVisible();
    await page.getByTestId('report-silent-note-phrase-sin-nota-voz').click();
    const noteText = 'Detalles adicionales escritos sin audio.';
    const currentVal = await page.getByTestId('report-silent-note-input').inputValue();
    await page.getByTestId('report-silent-note-input').fill(`${currentVal} ${noteText}`);

    await page.getByRole('button', { name: 'Continuar a privacidad y envío' }).click();

    // Paso 3: elegir contacto seguro con indicaciones rápidas de solo texto
    await page.locator('#contact-pref-safe').click();
    await page.selectOption('#safe-channel-select', 'phone_call');
    await expect(page.getByTestId('safe-contact-voice-hint')).toBeVisible();

    await page.selectOption('#safe-channel-select', 'whatsapp');
    await page.fill('#safe-contact-value-input', '+57 300 1112233');
    await page.getByTestId('safe-contact-phrase-solo-texto-no-llamar').click();
    await expect(page.locator('#safe-notes-textarea')).toHaveValue(/Solo mensajes de texto, no llamar\./);

    // La vista previa de Paso 3 y el texto de WhatsApp reflejan la nota escrita sin micrófono
    await expect(page.getByTestId('report-preview-silent-note')).toContainText(noteText);
    await expect(page.getByTestId('whatsapp-preview-text')).toContainText('[Nota escrita sin micrófono]:');
    await expect(page.getByTestId('whatsapp-preview-text')).toContainText(noteText);

    await page.check('#report-privacy-ack');

    let capturedPayload: Record<string, unknown> | null = null;
    page.on('request', (req) => {
      if (req.url().endsWith('/api/reports') && req.method() === 'POST') {
        capturedPayload = req.postDataJSON() as Record<string, unknown>;
      }
    });

    const createResponsePromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/reports') && res.request().method() === 'POST'
    );
    await page.getByRole('button', { name: 'Radicar denuncia en bóveda D1' }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status()).toBe(201);

    await expect(page.getByTestId('report-receipt-card')).toBeVisible();
    const code = (await page.getByTestId('report-code').textContent())?.trim() ?? '';
    expect(code).toMatch(/^ALZ-\d{4}-/);

    expect(capturedPayload).not.toBeNull();
    const payload = capturedPayload as unknown as {
      summary: string;
      expectedAttachments: number;
      safeContact: { safetyNotes?: string };
    };
    expect(payload.expectedAttachments).toBe(0);
    expect(payload.summary).toContain('No puedo hablar por teléfono');
    expect(payload.summary).toContain('[Nota escrita sin micrófono]:');
    expect(payload.summary).toContain(noteText);
    expect(payload.safeContact.safetyNotes).toContain('Solo mensajes de texto, no llamar.');

    const counts = await readVoiceSpyCounts(page);
    expect(counts.getUserMediaCalls).toBe(0);
    expect(counts.speechSpeakCalls).toBe(0);
  });

  test('4. Fallback de micrófono denegado, límite > 2000 caracteres, sesión compartida y reflow 320px al 200%', async ({
    page,
  }) => {
    // Mock de getUserMedia denegado para probar la ruta de recuperación hacia nota escrita
    await page.addInitScript(() => {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException('Permission denied', 'NotAllowedError');
        };
      }
    });

    await page.goto('/report');
    await page.fill(
      '#report-summary',
      'Relato inicial de prueba para verificar alternativa escrita cuando el micrófono falla.'
    );
    await page.getByRole('button', { name: 'Continuar a evidencias y voz' }).click();

    await page.getByRole('button', { name: 'Grabar nota de voz con micrófono' }).click();
    await expect(page.locator('main [role="alert"]')).toContainText('No pudimos acceder al micrófono');
    const focusFallbackBtn = page.getByTestId('focus-silent-note-from-mic-error');
    await expect(focusFallbackBtn).toBeVisible();
    await focusFallbackBtn.click();
    await expect(page.getByTestId('report-silent-note-input')).toBeFocused();

    // Validar límite combinado > 2000 caracteres sin truncar ni enviar
    await page.getByRole('button', { name: 'Volver a hechos' }).click();
    await page.fill('#report-summary', 'A'.repeat(1800));
    await page.getByRole('button', { name: 'Continuar a evidencias y voz' }).click();
    await page.getByTestId('report-silent-note-input').fill('B'.repeat(300));
    await expect(page.getByTestId('report-combined-length-warning')).toBeVisible();

    await page.getByRole('button', { name: 'Continuar a privacidad y envío' }).click();
    await page.check('#report-privacy-ack');

    let postAttempts = 0;
    page.on('request', (req) => {
      if (req.url().endsWith('/api/reports') && req.method() === 'POST') {
        postAttempts += 1;
      }
    });

    await page.getByRole('button', { name: 'Radicar denuncia en bóveda D1' }).click();
    await expect(page.locator('#report-form-error')).toContainText('supera el límite de 2000 caracteres');
    expect(postAttempts).toBe(0);

    // Privacidad en sesión compartida: no guardar borrador ni nota escrita y limpiar al salir
    await page.getByTestId('toggle-shared-device-button').first().click();
    await page.getByRole('button', { name: 'Cancelar y volver a hechos' }).click();
    await page.getByRole('button', { name: 'Continuar a evidencias y voz' }).click();
    await page.getByTestId('report-silent-note-input').fill('Nota sensible temporal en dispositivo compartido.');
    const storedDraft = await page.evaluate(() => sessionStorage.getItem('alzavoz_report_draft'));
    expect(storedDraft).toBeNull();

    await page.getByTestId('exit-shared-session-button').click();
    await expect(page.getByTestId('shared-device-exit-modal')).toBeVisible();
    await page.getByTestId('close-shared-exit-modal-button').click();
    await expect(page.getByTestId('shared-device-exit-modal')).toHaveCount(0);
    await expect(page.locator('#report-summary')).toHaveValue('');
    await page.getByRole('button', { name: /2\. Evidencias/ }).click();
    await expect(page.getByTestId('report-silent-note-input')).toHaveValue('');

    // Reflow móvil 320×720 al 200% sin desbordamiento horizontal en /sos y /report
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/sos');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const sosOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(sosOverflow).toBe(true);

    await page.goto('/report');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const reportStep1Overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(reportStep1Overflow).toBe(true);

    await page.getByTestId('report-summary-phrase-sin-hablar').click();
    await page.getByRole('button', { name: 'Continuar a evidencias y voz' }).click();
    const reportStep2Overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(reportStep2Overflow).toBe(true);

    await page.getByRole('button', { name: 'Continuar a privacidad y envío' }).click();
    await page.locator('#contact-pref-safe').click();
    const reportStep3Overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(reportStep3Overflow).toBe(true);
  });
});
