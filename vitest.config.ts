import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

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
                    include: [
                        'tests/main/**/*.test.ts',
                        'tests/preload/**/*.test.ts',
                        'tests/cli/**/*.test.ts'
                    ]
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
