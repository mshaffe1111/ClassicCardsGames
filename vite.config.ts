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
  return `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}-g4`;
}

export default defineConfig(({ command }) => {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  const version = pkg.version ?? '2.0.0';
  const buildId = command === 'build' ? computeBuildId() : 'dev-local';

  return {
    base: './',
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_VERSION__: JSON.stringify(version),
    },
    plugins: [
      {
        name: 'the-classics-version-stamp',
        buildStart() {
          if (command === 'build') {
            const versionPath = path.resolve(__dirname, 'public/version.json');
            const payload = {
              buildId,
              version,
              builtAt: new Date().toISOString(),
            };
            fs.writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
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
          // Complete Hero First-Match Offline Precache (<= 7.5 MB total!):
          // App shell + Hero Pullman Express & Park Bench Tables + Vegas Strip Jumbo '74 Deck + Core Cast + Music/Ambience + Foley SFX
          globPatterns: [
            '**/*.{js,css,html,ico,svg,woff,woff2,webmanifest}',
            'models/{pullman_express_table,park_bench_table}.glb',
            'art/backdrops/pullman_express.webp',
            'art/worlds_v2/park_bench/*.webp',
            'art/decks_v3/vegas_jumbo_1974/{atlas_52,back}.webp',
            'art/characters/{sloppy_pig,sly_cat}/{north_base,north_grip_cap,west_3q,west_3q_blink_eyes,west_grip_cap,expr_core_2x2,avatar}.webp',
            'audio/ambience/{pullman_express,park_bench}.mp3',
            'audio/music/track_01.mp3',
            'audio/sfx/{ui_click,cedar_card_slap_01,cedar_card_slide_01,cedar_book_thump,card_snap_01,card_slide_01}.wav',
            'audio/sfx/{voice_barnaby_cheer,table_cam_whoosh,peel_tick,xray_sting,stolen_royal_chime}.mp3',
          ],
          globIgnores: ['**/version.json'],
          navigateFallbackDenylist: [/version\.json/, /\/audio\//, /\/(art|models|textures)\//],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: /version\.json$/,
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
    },
  };
});
