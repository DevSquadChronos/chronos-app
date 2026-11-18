import { runCli } from './run';

process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') {
        process.exit(0);
    }
});

void runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
});
