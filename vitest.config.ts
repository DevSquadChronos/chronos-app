import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        silent: 'passed-only',
        coverage: {
            provider: 'v8',
            reporter: ['text', 'html', 'lcov'],
            include: ['src/**'],
            exclude: [
                'src/renderer/components/ui/**',
                'src/renderer/index.jsx',
                'src/renderer/tray.jsx'
            ]
        },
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
                    isolate: false,
                    include: ['tests/renderer/**/*.test.jsx'],
                    setupFiles: ['./tests/renderer/setup.js']
                }
            }
        ]
    }
});
