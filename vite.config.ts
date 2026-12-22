import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function computeBuildId() {
  if (process.env.APP_BUILD_ID) return process.env.APP_BUILD_ID;
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const id = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}-g4`;
  // Pin once per Vite process so multi-pass plugins (VitePWA) never drift buildId!
  process.env.APP_BUILD_ID = id;
  return id;
}

export default defineConfig(({ command }) => {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  const version = pkg.version ?? '2.0.0';
  const buildId = command === 'build' ? computeBuildId() : 'dev-local';
  let resolvedOutDir = path.resolve(__dirname, 'dist');

  return {
    base: './',
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_VERSION__: JSON.stringify(version),
    },
    plugins: [
      {
        name: 'the-classics-version-stamp',
        configResolved(config) {
          resolvedOutDir = path.resolve(config.root, config.build.outDir);
        },
        closeBundle() {
          if (command === 'build') {
            // [BUG-RA-P0-01] Write version.json directly to THIS build's outDir after public/ copy
            // (never mutating shared public/version.json where concurrent scratch builds can race!)
            const payload = {
              buildId,
              version,
              builtAt: new Date().toISOString(),
            };
            fs.mkdirSync(resolvedOutDir, { recursive: true });
            fs.writeFileSync(
              path.join(resolvedOutDir, 'version.json'),
              `${JSON.stringify(payload, null, 2)}\n`,
              'utf8',
            );
          }
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        // Exclude manifest.webmanifest here because globPatterns '**/*.{...,webmanifest}' already precaches it once!
        includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
        manifest: false, // We ship public/manifest.webmanifest directly for ./ relative paths
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          // Lean Offline App-Shell Precache (strictly < 5.5 MB total, keeping cold boot < 8 MB!):
          // All venue rooms, GLB tables, character plates, decks, music & ambience stream lazily and cache via NetworkFirst.
          globPatterns: [
            '**/*.{js,css,html,ico,svg,woff,woff2,webmanifest}',
            'art/decks_v3/vegas_jumbo_1974/back.webp',
            'audio/sfx/ui_click.wav',
          ],
          globIgnores: ['**/version.json'],
          navigateFallbackDenylist: [/version\.json/, /\/audio\//, /\/(art|models|textures)\//],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: /version\.json(\?.*)?$/,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/(models|art|textures|audio)\//,
              handler: 'NetworkFirst',
              options: {
                cacheName: `classics-parlor-assets-${buildId}`,
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 240,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
              },
            },
          ],
        },
      }),
    ],
    esbuild: {
      legalComments: 'none',
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      cssMinify: true,
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/three/')) return 'vendor-three';
            if (id.includes('/src/games/MultiGameController')) return 'game-engines';
            if (id.includes('/src/ui/ParlorBanterEngine')) return 'parlor-banter';
            return undefined;
          },
        },
      },
    },
  };
});
