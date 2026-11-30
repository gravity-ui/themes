import {chromium} from '@playwright/test';
import sharp from 'sharp';

// The viewport fits the Table sample at its natural width; the captured
// 555x375 card frame is stored as a 740x500 PNG.
const VIEWPORT = {width: 740, height: 375};
const PNG_WIDTH = 740;
const PNG_HEIGHT = 500;

/**
 * @param {import('../lib/schema').ThemePayload} payload
 * @returns {Promise<Record<import('../lib/schema').ThemePreviewMode, Buffer>>}
 */
export async function renderPreviews(payload) {
    const browser = await chromium.launch({
        args: ['--font-render-hinting=none', '--force-color-profile=srgb', '--disable-lcd-text'],
    });
    /**
     * @param {import('../lib/schema').ThemePreviewMode} mode
     * @returns {Promise<Buffer>}
     */
    const capture = async (mode) => {
        const context = await browser.newContext({
            viewport: VIEWPORT,
            deviceScaleFactor: 2,
        });
        // Theme values are validated; also block any renderer-initiated external network access.
        await context.route('**/*', (route) =>
            new URL(route.request().url()).origin === 'http://127.0.0.1:3010'
                ? route.continue()
                : route.abort(),
        );
        const page = await context.newPage();
        await page.emulateMedia({colorScheme: mode, reducedMotion: 'reduce'});
        await page.goto('http://127.0.0.1:3010', {waitUntil: 'networkidle'});
        await page.waitForFunction(() => typeof window.renderTheme === 'function');
        await page.evaluate(
            (data) => {
                if (!window.renderTheme) {
                    throw new Error('Renderer is not ready');
                }
                window.renderTheme(data);
            },
            {payload, mode},
        );
        await page.waitForFunction(
            () => document.documentElement.dataset.themePreviewReady === '1',
        );
        const raw = await page.locator('#capture-root').screenshot({type: 'png'});
        const png = await sharp(raw)
            .resize(PNG_WIDTH, PNG_HEIGHT, {fit: 'cover', position: 'left top', kernel: 'lanczos3'})
            .png({compressionLevel: 9, adaptiveFiltering: true})
            .toBuffer();
        await context.close();
        return png;
    };
    try {
        return {light: await capture('light'), dark: await capture('dark')};
    } finally {
        await browser.close();
    }
}
