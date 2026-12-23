import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
    root: 'renderer',
    base: './',
    plugins: [react()],
    define: { __APP_VERSION__: JSON.stringify(process.env.RUKN_MOBILE_VERSION || pkg.mobileVersion || '1.0.0') },
    build: {
        outDir: '../dist/renderer',
        emptyOutDir: true,
        target: 'chrome130',
        sourcemap: false,
        chunkSizeWarningLimit: 1500,
    },
    server: {
        port: 5173,
        strictPort: true,
    },
});
