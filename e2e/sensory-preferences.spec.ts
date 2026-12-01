import { test, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    __vibrateCalls?: Array<number | number[]>;
  }
}

async function installVibrateSpy(page: Page) {
  await page.addInitScript(() => {
    window.__vibrateCalls = [];
    Object.defineProperty(Navigator.prototype, 'vibrate', {
      configurable: true,
      writable: true,
      value: (pattern: number | number[]) => {
        window.__vibrateCalls?.push(pattern);
        return true;
      },
    });
  });
}

async function getVibrateCallsCount(page: Page): Promise<number> {
  return page.evaluate(() => window.__vibrateCalls?.length ?? 0);
}

async function clearVibrateCalls(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__vibrateCalls = [];
  });
}

test.describe('T23 — Movimiento y vibración a elección (Idea I013)', () => {
  test('1. Las 4 combinaciones de movimiento y vibración operan independientemente con confirmación visual/textual', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await installVibrateSpy(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/sos');

    const headerBtn = page.getByTestId('open-sensory-preferences-header');
    await expect(headerBtn).toBeVisible();

    const combinations: Array<{
      label: string;
      wantMotionEnabled: boolean;
      wantVibrationEnabled: boolean;
    }> = [
      { label: 'Animaciones ON + Vibración ON', wantMotionEnabled: true, wantVibrationEnabled: true },
      { label: 'Animaciones ON + Vibración OFF', wantMotionEnabled: true, wantVibrationEnabled: false },
      { label: 'Animaciones OFF + Vibración ON', wantMotionEnabled: false, wantVibrationEnabled: true },
      { label: 'Animaciones OFF + Vibración OFF', wantMotionEnabled: false, wantVibrationEnabled: false },
    ];

    let expectedTestCount = 0;

    for (const combo of combinations) {
      await headerBtn.click();
      const modal = page.getByTestId('sensory-preferences-modal');
      await expect(modal, combo.label).toBeVisible();

      const motionSwitch = page.getByTestId('toggle-motion-preference');
      const vibrationSwitch = page.getByTestId('toggle-vibration-preference');

      const currentMotion = (await motionSwitch.getAttribute('aria-checked')) === 'true';
      if (currentMotion !== combo.wantMotionEnabled) {
        const vibBefore = await vibrationSwitch.getAttribute('aria-checked');
        await motionSwitch.click();
        await expect(motionSwitch).toHaveAttribute(
          'aria-checked',
          String(combo.wantMotionEnabled)
        );
        // Cambiar movimiento nunca modifica vibración
        await expect(vibrationSwitch).toHaveAttribute('aria-checked', vibBefore ?? 'true');
      }

      const currentVibration = (await vibrationSwitch.getAttribute('aria-checked')) === 'true';
      if (currentVibration !== combo.wantVibrationEnabled) {
        const motionBefore = await motionSwitch.getAttribute('aria-checked');
        await vibrationSwitch.click();
        await expect(vibrationSwitch).toHaveAttribute(
          'aria-checked',
          String(combo.wantVibrationEnabled)
        );
        // Cambiar vibración nunca modifica movimiento
        await expect(motionSwitch).toHaveAttribute('aria-checked', motionBefore ?? 'true');
      }

      await expect(page.locator('html')).toHaveAttribute(
        'data-motion-effective',
        combo.wantMotionEnabled ? 'normal' : 'reduced'
      );
      await expect(page.locator('html')).toHaveAttribute(
        'data-vibration',
        combo.wantVibrationEnabled ? 'enabled' : 'disabled'
      );

      // Comprobar CSS real de transición en el botón Antiespía
      const transitionDuration = await page
        .locator('header button[title*="Antiespía"]')
        .evaluate((el) => getComputedStyle(el).transitionDuration);
      if (combo.wantMotionEnabled) {
        expect(transitionDuration, combo.label).not.toBe('0s');
      } else {
        expect(transitionDuration, combo.label).toBe('0s');
      }

      // Probar confirmación dentro del modal
      await clearVibrateCalls(page);
      await page.getByTestId('test-sensory-feedback-button').click();
      expectedTestCount += 1;

      const testConfirmation = page.getByTestId('sensory-test-confirmation');
      await expect(testConfirmation).toBeVisible();
      await expect(testConfirmation).toContainText(`Confirmación #${expectedTestCount} recibida`);
      await expect(page.getByTestId('sensory-feedback-banner')).toBeVisible();

      if (combo.wantVibrationEnabled) {
        expect(await getVibrateCallsCount(page), combo.label).toBeGreaterThanOrEqual(1);
        await expect(testConfirmation).toContainText(/pulso de vibración/i);
      } else {
        expect(await getVibrateCallsCount(page), combo.label).toBe(0);
        await expect(testConfirmation).toContainText(/sin vibración/i);
      }

      await page.getByTestId('close-sensory-preferences-modal').click();
      await expect(modal).toHaveCount(0);

      // Probar acción real en /sos: Antiespía + práctica SOS 123
      await clearVibrateCalls(page);
      const peepToggle = page.locator('header button[title*="Antiespía"]');
      await peepToggle.click();
      await expect(page.getByTestId('sensory-feedback-banner')).toContainText(/Modo antiespía/i);

      if (combo.wantVibrationEnabled) {
        expect(await getVibrateCallsCount(page), `Antiespía en ${combo.label}`).toBe(1);
      } else {
        expect(await getVibrateCallsCount(page), `Antiespía en ${combo.label}`).toBe(0);
      }
    }

    // Dejar en Animaciones OFF + Vibración ON y comprobar persistencia tras recargar
    await headerBtn.click();
    await page.getByTestId('toggle-vibration-preference').click();
    await expect(page.getByTestId('toggle-vibration-preference')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('toggle-motion-preference')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('close-sensory-preferences-modal').click();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-motion-effective', 'reduced');
    await expect(page.locator('html')).toHaveAttribute('data-vibration', 'enabled');

    // En sesión compartida no escribe nuevas preferencias en localStorage
    await page.goto('/report');
    await page.evaluate(() => localStorage.removeItem('alzavoz_sensory_preferences'));
    await page.getByTestId('toggle-shared-device-button').click();
    await expect(page.getByTestId('shared-device-banner')).toBeVisible();

    await page.getByTestId('open-sensory-preferences-header').click();
    await page.getByTestId('toggle-vibration-preference').click();
    await expect(page.locator('html')).toHaveAttribute('data-vibration', 'disabled');
    const persistedInShared = await page.evaluate(() =>
      localStorage.getItem('alzavoz_sensory_preferences')
    );
    expect(persistedInShared).toBeNull();

    expect(consoleErrors).toEqual([]);
  });

  test('2. prefers-reduced-motion solo define el defecto de movimiento y deja la vibración independiente', async ({
    page,
  }) => {
    await installVibrateSpy(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    await expect(page.locator('html')).toHaveAttribute('data-motion', 'system');
    await expect(page.locator('html')).toHaveAttribute('data-motion-effective', 'reduced');
    await expect(page.locator('html')).toHaveAttribute('data-vibration', 'enabled');

    // CSS anula transiciones al respetar prefers-reduced-motion
    const transitionWithSystemReduce = await page
      .locator('header button[title*="Antiespía"]')
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(transitionWithSystemReduce).toBe('0s');

    await page.getByTestId('open-sensory-preferences-home').click();
    const modal = page.getByTestId('sensory-preferences-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('toggle-motion-preference')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('toggle-vibration-preference')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('motion-system-status')).toContainText(/movimiento reducido activo/i);

    // Aunque prefers-reduced-motion esté activo, vibración funciona independientemente
    await clearVibrateCalls(page);
    await page.getByTestId('test-sensory-feedback-button').click();
    expect(await getVibrateCallsCount(page)).toBe(1);
    await expect(page.getByTestId('sensory-test-confirmation')).toContainText(/pulso de vibración/i);

    // El usuario puede anular prefers-reduced-motion y luego volver al ajuste del dispositivo
    await page.getByTestId('toggle-motion-preference').click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'enabled');
    await expect(page.locator('html')).toHaveAttribute('data-motion-effective', 'normal');
    const transitionWhenForcedOn = await page
      .locator('header button[title*="Antiespía"]')
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(transitionWhenForcedOn).not.toBe('0s');

    const resetBtn = page.getByTestId('reset-motion-system');
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'system');
    await expect(page.locator('html')).toHaveAttribute('data-motion-effective', 'reduced');

    // Cambio dinámico en el sistema operativo actualiza mientras siga en 'system'
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('html')).toHaveAttribute('data-motion-effective', 'normal');
  });

  test('3. Ausencia de navigator.vibrate se informa sin errores y conserva confirmaciones visuales', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'vibrate', {
        configurable: true,
        writable: true,
        value: undefined,
      });
    });

    await page.goto('/sos');
    await expect(page.locator('html')).toHaveAttribute('data-vibration', 'unsupported');

    await page.getByTestId('open-sensory-preferences-header').click();
    const vibrationSwitch = page.getByTestId('toggle-vibration-preference');
    await expect(vibrationSwitch).toBeDisabled();
    await expect(vibrationSwitch).toContainText('No disponible');
    await expect(page.getByTestId('vibration-unsupported-notice')).toBeVisible();

    // Animaciones siguen siendo configurables independientemente
    const motionSwitch = page.getByTestId('toggle-motion-preference');
    await expect(motionSwitch).toBeEnabled();
    await motionSwitch.click();
    await expect(page.locator('html')).toHaveAttribute('data-motion-effective', 'reduced');

    // Confirmación de prueba y Antiespía funcionan sin lanzar errores
    await page.getByTestId('test-sensory-feedback-button').click();
    await expect(page.getByTestId('sensory-test-confirmation')).toContainText(/sin vibración/i);
    await expect(page.getByTestId('sensory-feedback-banner')).toBeVisible();
    await page.getByTestId('close-sensory-preferences-modal').click();

    await page.locator('header button[title*="Antiespía"]').click();
    await expect(page.getByTestId('sensory-feedback-banner')).toContainText(/Modo antiespía activado/i);

    expect(consoleErrors).toEqual([]);
  });

  test('4. Teclado, trampa de foco, controles >= 56px y reflow 320px (200% texto y 320x256)', async ({
    page,
  }) => {
    await installVibrateSpy(page);

    // A. Trampa de foco y retorno en escritorio
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');

    const headerBtn = page.getByTestId('open-sensory-preferences-header');
    await headerBtn.focus();
    await page.keyboard.press('Enter');

    const modal = page.getByTestId('sensory-preferences-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('toggle-motion-preference')).toBeFocused();

    // Shift+Tab desde primer control enfocable del modal o Tab circular no sale del diálogo
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      const insideModal = await page.evaluate(() => {
        const dialog = document.querySelector('[data-testid="sensory-preferences-modal"]');
        return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
      });
      expect(insideModal).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await expect(headerBtn).toBeFocused();

    // B. 320x720 con texto al 200% y controles >= 56px sin overflow horizontal
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/sos');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });

    const headerBox = await headerBtn.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeGreaterThanOrEqual(56);
    expect(headerBox!.width).toBeGreaterThanOrEqual(56);

    await headerBtn.click();
    await expect(modal).toBeVisible();
    await page.getByTestId('test-sensory-feedback-button').click();
    await expect(page.getByTestId('sensory-feedback-banner')).toBeVisible();

    const overflow200 = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow200.scrollWidth).toBeLessThanOrEqual(overflow200.innerWidth);

    for (const testId of [
      'toggle-motion-preference',
      'toggle-vibration-preference',
      'test-sensory-feedback-button',
      'close-sensory-preferences-modal',
    ]) {
      const box = await page.getByTestId(testId).boundingBox();
      expect(box, `boundingBox faltante para ${testId}`).not.toBeNull();
      expect(box!.height, `altura < 56px en ${testId}`).toBeGreaterThanOrEqual(56);
    }

    await page.getByTestId('close-sensory-preferences-modal').click();

    // C. Zoom 400% equivalente (320x256)
    await page.setViewportSize({ width: 320, height: 256 });
    await page.goto('/');
    await page.getByTestId('open-sensory-preferences-header').click();
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('close-sensory-preferences-x')).toBeVisible();
    const overflow400 = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow400.scrollWidth).toBeLessThanOrEqual(overflow400.innerWidth);
  });
});
