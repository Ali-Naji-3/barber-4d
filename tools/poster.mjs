/**
 * Draws the first shot as a still, which visitors see while the film loads.
 *   npx vite --port 4191    and in another terminal    node tools/poster.mjs
 * Needs Playwright, and ffmpeg to write WebP. Run it again when the street changes.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all([['wide', 1600, 900], ['tall', 780, 1690]].map(async ([name, width, height]) => {
  // The tall one is drawn at two pixels to one, the way a phone does.
  const scale = name === 'tall' ? 2 : 1, page = await browser.newPage({ viewport: { width: width / scale, height: height / scale }, deviceScaleFactor: scale });
  await page.route('**/src/main.ts*', (route) => route.fulfill({ contentType: 'text/javascript', body: "import '/node_modules/@fontsource/aref-ruqaa/arabic-700.css'; import '/node_modules/@fontsource-variable/readex-pro/index.css'; import '/src/style.css';" }));
  await page.goto('http://localhost:4191/');
  const url = await page.evaluate(async () => {
    const { Film } = await import('/src/film/film.ts');
    await Promise.all([document.fonts.load('700 40px "Aref Ruqaa"', 'الوقت'), document.fonts.load('300 17px "Readex Pro Variable"', 'الوقت')]);
    const canvas = document.getElementById('view'), film = await Film.open(canvas, () => {}), w = canvas.clientWidth, h = canvas.clientHeight;
    film.quality = 1; film.bloom.enabled = true; film.resize();
    const top = document.querySelector('.cap').getBoundingClientRect().top;
    // The same framing as in src/main.ts.
    const frame = w >= 900 ? { x: w * 0.36, y: h * 0.5 } : { x: w / 2, y: Math.max(h * 0.32, Math.min(top, h * 0.8) * 0.5) };
    film.render({ f: 0, dt: 0, tau: 0, rate: 0, turn: 0 }, frame, { x: 0, y: 0 });
    return canvas.toDataURL('image/png');
  });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', '-', '-c:v', 'libwebp', '-quality', '74', `src/data/poster-${name}.webp`], { input: Buffer.from(url.split(',')[1], 'base64') });
}));
await browser.close();
