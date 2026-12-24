import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';

const root = dirname(fileURLToPath(import.meta.url));
const repo = resolve(root, '../..');
const realSocket = normalizePath(resolve(repo, 'src/socket.js'));
const mockSocket = resolve(root, 'mockSocket.js');

// Replace the actual template import, not the template source. This config is
// never loaded by the normal app. Reject accidental real transport imports.
export function isolateSocket() {
  return {
    name: 'room-preview-offline-socket',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === 'socket.io-client' || source.startsWith('socket.io-client/')) {
        throw new Error('房间预览不能导入真实 Socket 客户端');
      }
      const target = source.startsWith('.') && importer
        ? normalizePath(resolve(dirname(importer.split('?')[0]), source))
        : normalizePath(source);
      if (target === realSocket) return mockSocket;
    },
    generateBundle() {
      for (const id of this.getModuleIds()) {
        if (normalizePath(id) === realSocket || id.includes('/socket.io-client/')) {
          this.error('房间预览包含真实 Socket 客户端');
        }
      }
    },
  };
}

export default defineConfig({
  root,
  // No public audio, credentials, API proxy or normal application entry.
  publicDir: false,
  plugins: [isolateSocket(), react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    fs: { allow: [repo] },
  },
  build: { outDir: 'dist' },
});
