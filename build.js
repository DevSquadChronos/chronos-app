import { buildSync } from 'esbuild';
import { copyFileSync, mkdirSync } from 'fs';

const dev = process.argv[2] === '--dev';

try {
    process.loadEnvFile('.env');
} catch {
    // no local .env, fall back to the default dev server port
}

const devServerPort = process.env.DEV_SERVER_PORT || '5174';

const options = {
    platform: 'node',
    bundle: true,
    target: 'node24',
    external: ['electron'],
    define: {
        'process.env.NODE_ENV': `"${dev ? 'development' : 'production'}"`,
        'process.platform': `"${process.platform}"`,
        'process.env.DEV_SERVER_PORT': `"${devServerPort}"`
    }
};

mkdirSync('dist', { recursive: true });

buildSync({
    entryPoints: ['src/main/main.ts'],
    outfile: 'dist/main.cjs',
    ...options,
    minify: !dev
});

buildSync({
    entryPoints: ['src/preload/preload.ts'],
    outfile: 'dist/preload.cjs',
    ...options,
    minify: !dev
});

copyFileSync('build/icon.png', 'dist/icon.png');
