import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {EVENT_CONFIG, formatEventDocumentTitle} from './event/eventConfig';

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export default defineConfig(() => {
  const docTitle = formatEventDocumentTitle(EVENT_CONFIG);
  const metaDesc = `${docTitle} (${EVENT_CONFIG.eventDate}) online registration form.`;
  const ogDesc = `${EVENT_CONFIG.eventDate} ${EVENT_CONFIG.eventName} online registration.`;

  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'sync-event-html-meta',
        transformIndexHtml(html: string): string {
          return html
            .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(docTitle)}</title>`)
            .replace(
              /(<meta\s+name="description"\s+content=")[^"]*(")/i,
              `$1${escapeHtmlAttr(metaDesc)}$2`,
            )
            .replace(
              /(<meta\s+property="og:title"\s+content=")[^"]*(")/i,
              `$1${escapeHtmlAttr(docTitle)}$2`,
            )
            .replace(
              /(<meta\s+property="og:description"\s+content=")[^"]*(")/i,
              `$1${escapeHtmlAttr(ogDesc)}$2`,
            );
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
