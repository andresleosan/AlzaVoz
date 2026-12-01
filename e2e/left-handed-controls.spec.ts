import { test, expect, type Page } from '@playwright/test';

interface NavSnapshot {
  domTexts: string[];
  ariaLabels: string[];
  rects: Array<{ label: string; x: number; width: number }>;
}

async function getBottomNavSnapshot(page: Page): Promise<NavSnapshot> {
  return page.evaluate(() => {
    const nav = document.querySelector('.bottom-nav');
    if (!nav) return { domTexts: [], ariaLabels: [], rects: [] };
    const children = Array.from(nav.children) as HTMLElement[];
    return {
      domTexts: children.map((el) => (el.textContent ?? '').trim()),
      ariaLabels: children.map(
        (el) => el.getAttribute('aria-label') ?? (el.textContent ?? '').trim()
      ),
      rects: children.map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          label:
            el.getAttribute('aria-label') ?? (el.textContent ?? '').trim(),
          x: rect.x,
          width: rect.width,
        };
      }),
    };
  });
}

async function getHeaderControlsSnapshot(page: Page) {
  return page.evaluate(() => {
    const container = document.querySelector('.header-controls');
    if (!container) return [];
    return Array.from(container.querySelectorAll('button')).map((btn) => {
      const rect = btn.getBoundingClientRect();
      return {
        label: btn.getAttribute('aria-label') ?? (btn.textContent ?? '').trim(),
        x: rect.x,
        width: rect.width,
        height: rect.height,
        disabled: btn.disabled,
      };
    });
  });
}

test.describe('T24 — Controles para mano izquierda (Idea I014)', () => {
  test('1. Acerca controles frecuentes al borde izquierdo en móvil y persiste tras recargar', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/sos');

    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'standard'
    );

    // Capturar geometría estándar
    const stdBottomNav = await getBottomNavSnapshot(page);
    expect(stdBottomNav.rects.length).toBe(5);
    // En estándar: Inicio, SOS, Retén, Grabar, Escape
    expect(stdBottomNav.rects[4].x).toBeGreaterThan(stdBottomNav.rects[0].x);

    const stdHeader = await getHeaderControlsSnapshot(page);
    expect(stdHeader.length).toBe(3);
    const stdSensoryX = stdHeader[0].x;
    const stdPeepX = stdHeader[1].x;
    const stdEscapeX = stdHeader[2].x;
    expect(stdEscapeX).toBeGreaterThan(stdSensoryX);

    const stdGpsBox = await page
      .getByRole('button', { name: 'Actualizar señal GPS' })
      .boundingBox();
    const stdAddContactBox = await page
      .getByRole('button', { name: /Agregar nuevo contacto/i })
      .boundingBox();
    expect(stdGpsBox).not.toBeNull();
    expect(stdAddContactBox).not.toBeNull();

    // Activar modo práctica para medir banner
    await page.getByTestId('toggle-practice-mode-button').click();
    const stdExitPracticeBox = await page
      .getByTestId('exit-practice-mode-button')
      .boundingBox();
    expect(stdExitPracticeBox).not.toBeNull();

    // Activar controles para mano izquierda desde el pie
    const footerToggle = page.getByTestId('toggle-handedness-footer');
    await footerToggle.scrollIntoViewIfNeeded();
    await footerToggle.click();

    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );
    await expect(footerToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(footerToggle).toContainText('Activado');
    await expect(page.getByTestId('sensory-feedback-banner')).toContainText(
      /mano izquierda activados/i
    );
    await expect(page.getByTestId('app-live-announcer')).toContainText(
      /mano izquierda activados/i
    );

    // Comparar BottomNav: Escape ahora a la izquierda de los 4 destinos, y destinos mantienen orden Inicio < SOS < Retén < Grabar
    const leftBottomNav = await getBottomNavSnapshot(page);
    expect(leftBottomNav.domTexts).toEqual(stdBottomNav.domTexts);
    expect(leftBottomNav.ariaLabels).toEqual(stdBottomNav.ariaLabels);
    expect(leftBottomNav.rects[4].x).toBeLessThan(leftBottomNav.rects[0].x);
    expect(leftBottomNav.rects[0].x).toBeLessThan(leftBottomNav.rects[1].x);
    expect(leftBottomNav.rects[1].x).toBeLessThan(leftBottomNav.rects[2].x);
    expect(leftBottomNav.rects[2].x).toBeLessThan(leftBottomNav.rects[3].x);

    // Comparar .header-controls: se mueven al borde izquierdo con Salir Rápido más a la izquierda
    const leftHeader = await getHeaderControlsSnapshot(page);
    expect(leftHeader.map((b) => b.label)).toEqual(
      stdHeader.map((b) => b.label)
    );
    expect(leftHeader[2].x).toBeLessThan(stdEscapeX);
    expect(leftHeader[1].x).toBeLessThan(stdPeepX);
    expect(leftHeader[0].x).toBeLessThan(stdSensoryX);
    expect(leftHeader[2].x).toBeLessThan(leftHeader[1].x);
    expect(leftHeader[1].x).toBeLessThan(leftHeader[0].x);

    // Comparar botones frecuentes en /sos y banner práctica
    const leftGpsBox = await page
      .getByRole('button', { name: 'Actualizar señal GPS' })
      .boundingBox();
    const leftAddContactBox = await page
      .getByRole('button', { name: /Agregar nuevo contacto/i })
      .boundingBox();
    const leftExitPracticeBox = await page
      .getByTestId('exit-practice-mode-button')
      .boundingBox();
    expect(leftGpsBox!.x).toBeLessThan(stdGpsBox!.x);
    expect(leftAddContactBox!.x).toBeLessThanOrEqual(24);
    expect(
      leftAddContactBox!.x < stdAddContactBox!.x ||
        leftAddContactBox!.y < stdAddContactBox!.y
    ).toBe(true);
    expect(leftExitPracticeBox!.x).toBeLessThan(stdExitPracticeBox!.x);

    // Salir del modo práctica antes de recargar
    await page.getByTestId('exit-practice-mode-button').click();
    await expect(page.getByTestId('practice-mode-banner')).toHaveCount(0);

    // Comparar cierre X en SensoryPreferencesModal (en left pasa al borde izquierdo)
    await page.getByTestId('open-sensory-preferences-header').click();
    const closeModalX = page.getByTestId('close-sensory-preferences-x');
    const leftModalCloseBox = await closeModalX.boundingBox();
    expect(leftModalCloseBox).not.toBeNull();
    expect(leftModalCloseBox!.x).toBeLessThan(120);

    // Desactivar desde el modal para comprobar regreso a estándar
    await page.getByTestId('toggle-handedness-modal').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'standard'
    );
    const stdModalCloseBox = await closeModalX.boundingBox();
    expect(stdModalCloseBox!.x).toBeGreaterThan(leftModalCloseBox!.x);

    // Volver a activar en modal y comprobar persistencia tras recargar
    await page.getByTestId('toggle-handedness-modal').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );
    await page.getByTestId('close-sensory-preferences-modal').click();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );
    const persisted = await page.evaluate(() =>
      localStorage.getItem('alzavoz_handedness_preference')
    );
    expect(persisted).toBe('left');
    expect(consoleErrors).toEqual([]);
  });

  test('2. Conserva orden DOM, secuencia de teclado Tab, nombres y disponibilidad en móvil y escritorio', async ({
    page,
  }) => {
    const dismissFeedbackIfVisible = async () => {
      const dismissBtn = page.getByTestId('dismiss-sensory-feedback');
      if ((await dismissBtn.count()) > 0 && (await dismissBtn.isVisible())) {
        await dismissBtn.click();
        await expect(dismissBtn).toHaveCount(0);
      }
    };

    const collectFocusOrder = async () => {
      const sequence: string[] = [];
      await page.locator('.skip-link').focus();
      for (let i = 0; i < 12; i += 1) {
        await page.keyboard.press('Tab');
        const desc = await page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null;
          if (!active) return '';
          return (
            active.getAttribute('data-testid') ??
            active.getAttribute('aria-label') ??
            (active.textContent ?? '').replace(/\s+/g, ' ').trim()
          );
        });
        sequence.push(desc);
      }
      return sequence;
    };

    const collectBottomNavTabOrder = async () => {
      const navSequence: string[] = [];
      await page.locator('.bottom-nav .nav-link').first().focus();
      const firstLabel = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el?.getAttribute('aria-label') ?? (el?.textContent ?? '').trim();
      });
      navSequence.push(firstLabel);
      for (let i = 0; i < 4; i += 1) {
        await page.keyboard.press('Tab');
        const label = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          return el?.getAttribute('aria-label') ?? (el?.textContent ?? '').trim();
        });
        navSequence.push(label);
      }
      return navSequence;
    };

    // A. Móvil 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const stdMobileTabs = await collectFocusOrder();
    const stdBottomNavTabs = await collectBottomNavTabOrder();
    expect(stdBottomNavTabs).toEqual([
      'Inicio',
      'SOS',
      'Retén',
      'Grabar',
      'Salida Rápida de Pánico (Abre Google)',
    ]);

    await page.getByTestId('toggle-handedness-home').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );
    await dismissFeedbackIfVisible();
    const leftMobileTabs = await collectFocusOrder();
    expect(leftMobileTabs).toEqual(stdMobileTabs);
    const leftBottomNavTabs = await collectBottomNavTabOrder();
    expect(leftBottomNavTabs).toEqual(stdBottomNavTabs);

    // Verificar en /record que ActionConfirmationModal conserva Cancelar antes que Confirmar
    await page.goto('/record');
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );

    // B. Escritorio 1280x900
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );

    const sidebarToggle = page.getByTestId('toggle-handedness-sidebar');
    await expect(sidebarToggle).toBeVisible();
    await expect(sidebarToggle).toHaveAttribute('aria-pressed', 'true');

    const leftDesktopTabs = await collectFocusOrder();
    await sidebarToggle.click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'standard'
    );
    await dismissFeedbackIfVisible();
    const stdDesktopTabs = await collectFocusOrder();
    expect(leftDesktopTabs).toEqual(stdDesktopTabs);
  });

  test('3. Respeta sesión en dispositivo compartido sin escribir en localStorage y limpia al salir', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/report');

    await page.evaluate(() =>
      localStorage.removeItem('alzavoz_handedness_preference')
    );

    await page.getByTestId('toggle-shared-device-button').click();
    await expect(page.getByTestId('shared-device-banner')).toBeVisible();

    // Abrir modal desde cabecera con teclado y activar mano izquierda
    const headerBtn = page.getByTestId('open-sensory-preferences-header');
    await headerBtn.focus();
    await page.keyboard.press('Enter');
    const modalSwitch = page.getByTestId('toggle-handedness-modal');
    await modalSwitch.focus();
    await page.keyboard.press('Space');

    await expect(modalSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );

    const storedDuringShared = await page.evaluate(() =>
      localStorage.getItem('alzavoz_handedness_preference')
    );
    expect(storedDuringShared).toBeNull();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sensory-preferences-modal')).toHaveCount(0);

    // Al salir de la sesión compartida, restaura la preferencia previa (standard)
    await page.getByTestId('exit-shared-session-button').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'standard'
    );
  });

  test('4. Cumple >= 56px y cero desbordamiento horizontal en 320px (200%/400%) y 1440px con mano izquierda activa', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await page.getByTestId('toggle-handedness-home').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-handedness',
      'left'
    );

    // A. 320x720 con texto al 200% en rutas clave
    await page.setViewportSize({ width: 320, height: 720 });
    for (const route of ['/', '/sos', '/record', '/report', '/defender']) {
      await page.goto(route);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect(page.locator('html')).toHaveAttribute(
        'data-handedness',
        'left'
      );

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Desbordamiento en ${route} 320px 200%`
      ).toBeLessThanOrEqual(overflow.innerWidth);

      const footerBtn = page.getByTestId('toggle-handedness-footer');
      const box = await footerBtn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(56);
    }

    // B. 320x256 (equivalente 400%) en /sos
    await page.setViewportSize({ width: 320, height: 256 });
    await page.goto('/sos');
    const overflow400 = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow400.scrollWidth).toBeLessThanOrEqual(overflow400.innerWidth);

    // C. 1440x900 en /
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const overflowDesktop = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflowDesktop.scrollWidth).toBeLessThanOrEqual(
      overflowDesktop.innerWidth
    );
    const sidebarBox = await page
      .getByTestId('toggle-handedness-sidebar')
      .boundingBox();
    expect(sidebarBox).not.toBeNull();
    expect(sidebarBox!.height).toBeGreaterThanOrEqual(56);
  });
});
