import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
    test: {
        projects: [
            {
                test: {
                    name: 'node',
                    environment: 'node',
                    include: ['tests/main/**/*.test.ts', 'tests/preload/**/*.test.ts']
                }
            },
            {
                plugins: [react()],
                resolve: {
                    alias: {
                        '@': resolve(import.meta.dirname, 'src/renderer')
                    }
                },
                test: {
                    name: 'renderer',
                    environment: 'jsdom',
                    include: ['tests/renderer/**/*.test.jsx'],
                    setupFiles: ['./tests/renderer/setup.js']
                }
            }
        ]
    }
});
