import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';

const dev = process.argv[2] === '--dev';

try {
    process.loadEnvFile('.env');
} catch {
    // no local .env, fall back to the default dev server port
}

const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
const appVersion = packageJson.version;
const repositoryField = packageJson.repository;
const repositoryUrl = (
    typeof repositoryField === 'string' ? repositoryField : (repositoryField?.url ?? '')
)
    .replace(/^git\+/, '')
    .replace(/\.git$/, '');

if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repositoryUrl)) {
    throw new Error('package.json "repository" must be an https://github.com/<owner>/<repo> url');
}

const devServerPort = process.env.DEV_SERVER_PORT || '5174';
const dttAdminApiUrl = process.env.DTT_ADMIN_API_URL || 'http://localhost:8000';
const syncHeartbeatIntervalMs = process.env.SYNC_HEARTBEAT_INTERVAL_MS || '60000';
const reverbAppKey = process.env.REVERB_APP_KEY || '';
const reverbHost = process.env.REVERB_HOST || '';
const reverbPort = process.env.REVERB_PORT || '';
const reverbScheme = process.env.REVERB_SCHEME || 'https';
const skipScreenRecordingCheck = process.env.SKIP_SCREEN_RECORDING_CHECK || 'false';

const options = {
    platform: 'node',
    bundle: true,
    target: 'node24',
    external: ['electron', 'electron-updater'],
    alias: {
        '@': resolve(import.meta.dirname, 'src')
    },
    define: {
        'process.env.CHRONOS_APP_VERSION': `"${appVersion}"`,
        'process.env.CHRONOS_REPOSITORY_URL': `"${repositoryUrl}"`,
        'process.env.NODE_ENV': `"${dev ? 'development' : 'production'}"`,
        'process.platform': `"${process.platform}"`,
        'process.env.DEV_SERVER_PORT': `"${devServerPort}"`,
        'process.env.DTT_ADMIN_API_URL': `"${dttAdminApiUrl}"`,
        'process.env.SYNC_HEARTBEAT_INTERVAL_MS': `"${syncHeartbeatIntervalMs}"`,
        'process.env.REVERB_APP_KEY': `"${reverbAppKey}"`,
        'process.env.REVERB_HOST': `"${reverbHost}"`,
        'process.env.REVERB_PORT': `"${reverbPort}"`,
        'process.env.REVERB_SCHEME': `"${reverbScheme}"`,
        'process.env.SKIP_SCREEN_RECORDING_CHECK': `"${skipScreenRecordingCheck}"`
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

buildSync({
    entryPoints: ['src/preload/about-preload.ts'],
    outfile: 'dist/about-preload.cjs',
    ...options,
    minify: !dev
});

buildSync({
    entryPoints: ['src/cli/index.ts'],
    outfile: 'dist/cli.cjs',
    ...options,
    minify: !dev
});

copyFileSync('build/icon.png', 'dist/icon.png');

mkdirSync('dist/tray', { recursive: true });

for (const file of readdirSync('src/main/assets/tray')) {
    copyFileSync(`src/main/assets/tray/${file}`, `dist/tray/${file}`);
}
