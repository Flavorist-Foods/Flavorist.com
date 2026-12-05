import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies unbundled root PWA files (manifest.json, service-worker.js, icons/)
      // and src/assets into dist/ so GitHub Pages & production builds resolve relative paths cleanly.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = import.meta.dirname;
          const distDir = path.resolve(rootDir, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          for (const file of ['manifest.json', 'service-worker.js']) {
            const srcFile = path.resolve(rootDir, file);
            const distFile = path.resolve(distDir, file);
            if (fs.existsSync(srcFile)) {
              fs.copyFileSync(srcFile, distFile);
            }
          }
          for (const folder of ['icons', 'images']) {
            const srcFolder = path.resolve(rootDir, folder);
            const distFolder = path.resolve(distDir, folder);
            if (fs.existsSync(srcFolder)) {
              fs.cpSync(srcFolder, distFolder, {recursive: true, force: true});
            }
          }
          const distIndexHtml = path.resolve(distDir, 'index.html');
          if (fs.existsSync(distIndexHtml)) {
            const updatedHtml = fs
              .readFileSync(distIndexHtml, 'utf8')
              .replace(/href="\.\/assets\/manifest-[^"]+\.json"/g, 'href="manifest.json"')
              .replace(/href="\.\/assets\/icon-192-[^"]+\.png"/g, 'href="icons/icon-192.png"');
            fs.writeFileSync(distIndexHtml, updatedHtml, 'utf8');
          }
          // Clean up any hashed manifest/icon duplicates emitted into dist/assets/
          const distBuiltAssets = path.resolve(distDir, 'assets');
          if (fs.existsSync(distBuiltAssets)) {
            for (const entry of fs.readdirSync(distBuiltAssets)) {
              if (/^(?:manifest-.*\.json|icon-192-.*\.png)$/.test(entry)) {
                fs.unlinkSync(path.resolve(distBuiltAssets, entry));
              }
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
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
