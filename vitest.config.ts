import { resolve } from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        projects: [
            {
                resolve: {
                    alias: {
                        '@': resolve(import.meta.dirname, 'src')
                    }
                },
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
                        '@': resolve(import.meta.dirname, 'src')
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
