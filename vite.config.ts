import { type HtmlTagDescriptor, type Plugin, defineConfig } from 'vite';
import { LOGO } from './src/film/logo';

const outline = LOGO.map((points) => `M${points.map(([x, y]) => `${(x * 100).toFixed(1)} ${(-y * 100).toFixed(1)}`).join('L')}Z`).join('');

/** What the opening screen waits for. Naming it in the page lets it all download at once, not one file after another. */
function preload(file: string): HtmlTagDescriptor | null {
  const tag = (attrs: Record<string, string | boolean>): HtmlTagDescriptor => ({ tag: 'link', attrs: { ...attrs, href: `/${file}` }, injectTo: 'head' });
  if (/film-[^/]*\.js$/.test(file)) return tag({ rel: 'modulepreload', crossorigin: true });
  if (/\.(bin|mp3)$/.test(file)) return tag({ rel: 'preload', as: 'fetch', crossorigin: true });
  if (/arabic-(700|wght)-normal[^/]*\.woff2$/.test(file)) return tag({ rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true });
  return null;
}

const page: Plugin = {
  name: 'opening-screen',
  transformIndexHtml: { order: 'post', handler: (html, { bundle }) => ({
    html: html.replaceAll('%LOGO%', outline),
    tags: Object.keys(bundle ?? {}).map(preload).filter((tag) => tag !== null),
  }) },
};

export default defineConfig({ plugins: [page] });
