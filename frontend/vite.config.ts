import {writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {gzip} from 'node:zlib';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig, type Plugin} from 'vite';

const gzipAsync = promisify(gzip);

/**
 * Writes a gzipped copy next to each JS, CSS and HTML file of the build. The
 * hub sends the copy to clients that accept gzip.
 */
function gzipCopies(): Plugin {
  return {
    name: 'gzip-copies',
    apply: 'build',
    async writeBundle(options, bundle) {
      const dir = options.dir ?? 'dist';
      const files = Object.values(bundle).filter(file =>
        /\.(js|css|html)$/.test(file.fileName),
      );
      await Promise.all(
        files.map(async file => {
          const source = file.type === 'chunk' ? file.code : file.source;
          const gzipped = await gzipAsync(source, {level: 9});
          await writeFile(join(dir, `${file.fileName}.gz`), gzipped);
        }),
      );
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({mode}) => ({
  plugins: [react(), tailwindcss(), mode === 'hub' && gzipCopies()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, './src'),
    },
  },
}));
