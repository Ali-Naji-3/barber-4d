import { type HtmlTagDescriptor, type Plugin, type Rolldown, defineConfig } from 'vite';
import { LOGO } from './src/film/logo';

const outline = LOGO.map((points) => `M${points.map(([x, y]) => `${(x * 100).toFixed(1)} ${(-y * 100).toFixed(1)}`).join('L')}Z`).join('');

/** What the first picture waits for. Naming it in the page lets it all download at once, not one file after another. The rest comes later. */
function preload(file: string): HtmlTagDescriptor | null {
  const tag = (attrs: Record<string, string | boolean>): HtmlTagDescriptor => ({ tag: 'link', attrs: { ...attrs, href: `/${file}` }, injectTo: 'head' });
  if (/film-[^/]*\.js$/.test(file)) return tag({ rel: 'modulepreload', crossorigin: true });
  if (/arabic-(700|wght)-normal[^/]*\.woff2$/.test(file)) return tag({ rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true });
  return null;
}

/** Puts the styles into the page itself, so the opening screen is there with the first answer from the server. */
function styled(html: string, bundle: Rolldown.OutputBundle | undefined): string {
  if (!bundle) return html;
  return html.replace(/<link rel="stylesheet"[^>]*href="\/([^"]+)">/, (_, file: string) => {
    const sheet = bundle[file];
    if (sheet?.type !== 'asset') throw new Error(`No styles called ${file}`);
    return `<style>${sheet.source.toString()}</style>`;
  });
}

const page: Plugin = {
  name: 'opening-screen',
  transformIndexHtml: { order: 'post', handler: (html, { bundle }) => ({
    html: styled(html, bundle).replaceAll('%LOGO%', outline),
    tags: Object.keys(bundle ?? {}).map(preload).filter((tag) => tag !== null),
  }) },
};

export default defineConfig({ plugins: [page] });
