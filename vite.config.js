import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, import.meta.dirname, '');

    return {
        root: 'src/renderer/',
        base: './',
        plugins: [react(), tailwindcss()],
        server: {
            port: Number(env.DEV_SERVER_PORT) || 5174,
            strictPort: true
        },
        resolve: {
            alias: {
                '@': resolve(import.meta.dirname, 'src')
            }
        },
        build: {
            outDir: '../../dist/app/',
            assetsDir: '.',
            emptyOutDir: true,
            rollupOptions: {
                input: {
                    main: resolve(import.meta.dirname, 'src/renderer/index.html'),
                    tray: resolve(import.meta.dirname, 'src/renderer/tray.html')
                }
            }
        }
    };
});
