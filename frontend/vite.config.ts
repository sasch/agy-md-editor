import { cpSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Core Excalidraw fonts (~512 KB total) bundled locally for offline Wails builds,
// excluding the 13 MB Xiaolai CJK subset pack to keep the desktop binary lean.
const BUNDLED_EXCALIDRAW_FONT_DIRS = [
  'Assistant',
  'Cascadia',
  'ComicShanns',
  'Excalifont',
  'Liberation',
  'Lilita',
  'Nunito',
  'Virgil',
];

function excalidrawAssetsPlugin(): Plugin {
  const srcFontsDir = resolve(__dirname, 'node_modules/@excalidraw/excalidraw/dist/prod/fonts');
  const outDistDir = resolve(__dirname, 'dist');

  return {
    name: 'excalidraw-offline-assets',
    configureServer(server) {
      server.middlewares.use('/excalidraw-assets/fonts/', (req, res, next) => {
        const rel = decodeURIComponent((req.url || '').split('?')[0]).replace(/^\/+/, '');
        if (!rel || rel.includes('..')) {
          next();
          return;
        }
        const filePath = join(srcFontsDir, rel);
        if (existsSync(filePath) && statSync(filePath).isFile()) {
          const ext = extname(filePath).toLowerCase();
          if (ext === '.woff2') res.setHeader('Content-Type', 'font/woff2');
          else if (ext === '.css') res.setHeader('Content-Type', 'text/css');
          res.end(readFileSync(filePath));
          return;
        }
        next();
      });
    },
    closeBundle() {
      if (!existsSync(srcFontsDir)) return;
      const targetFontsDir = join(outDistDir, 'excalidraw-assets', 'fonts');
      mkdirSync(targetFontsDir, { recursive: true });
      for (const dirName of BUNDLED_EXCALIDRAW_FONT_DIRS) {
        const from = join(srcFontsDir, dirName);
        if (existsSync(from)) {
          cpSync(from, join(targetFontsDir, dirName), { recursive: true });
        }
      }
    },
  };
}

// hunspell-asm@4.0.2 and emscripten-wasm-loader@3.0.3 use legacy namespace
// imports (`import * as ...`) targeting CJS and nanoid@2. Under strict ESM
// (Rollup/Vite) and nanoid@3 (pinned via overrides for npm audit), calling the
// resulting namespace objects throws TypeError at runtime and breaks spellcheck.
function patchHunspellAsmInterop(id: string, code: string): string | null {
  const normalized = id.replace(/\\/g, '/');

  if (normalized.endsWith('/hunspell-asm/dist/esm/loadModule.js')) {
    return code.replace(
      /import\s+\*\s+as\s+runtime\s+from\s+['"]\.\/lib\/node\/hunspell['"];?/,
      `import runtimeMod from './lib/browser/hunspell';\nconst runtime = typeof runtimeMod === 'function' ? runtimeMod : runtimeMod.default;`
    );
  }

  if (
    normalized.endsWith('/hunspell-asm/dist/esm/hunspellLoader.js') ||
    normalized.endsWith('/emscripten-wasm-loader/dist/esm/path/mountBuffer.js')
  ) {
    return code.replace(
      /import\s+\*\s+as\s+nanoid\s+from\s+['"]nanoid['"];?/,
      `import { nanoid } from 'nanoid';`
    );
  }

  return null;
}

function hunspellAsmInteropPlugin(): Plugin {
  return {
    name: 'hunspell-asm-esm-interop',
    transform(code, id) {
      const patched = patchHunspellAsmInterop(id, code);
      if (patched !== null && patched !== code) {
        return { code: patched, map: null };
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [hunspellAsmInteropPlugin(), excalidrawAssetsPlugin(), react()],
  optimizeDeps: {
    esbuildOptions: {
      plugins: [
        {
          name: 'hunspell-asm-esm-interop-esbuild',
          setup(build) {
            build.onLoad(
              {
                filter:
                  /(?:hunspell-asm[\\/]dist[\\/]esm[\\/](?:loadModule|hunspellLoader)|emscripten-wasm-loader[\\/]dist[\\/]esm[\\/]path[\\/]mountBuffer)\.js$/,
              },
              (args) => {
                const source = readFileSync(args.path, 'utf8');
                const patched = patchHunspellAsmInterop(args.path, source);
                if (patched !== null) {
                  return { contents: patched, loader: 'js' };
                }
                return null;
              }
            );
          },
        },
      ],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
