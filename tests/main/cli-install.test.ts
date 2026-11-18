import {
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readlinkSync,
    rmSync,
    symlinkSync,
    writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cliLinkPath, cliShimPath, installCliLink } from '@/main/services/cli/install';

let root: string;
let home: string;
let resources: string;

describe('cli install', () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'chronos-install-'));
        home = join(root, 'home');
        resources = join(root, 'Chronos.app', 'Contents', 'Resources');
        mkdirSync(join(resources, 'bin'), { recursive: true });
        mkdirSync(home, { recursive: true });
        writeFileSync(cliShimPath(resources), '#!/bin/sh\n');
    });

    afterEach(() => {
        rmSync(root, { recursive: true, force: true });
    });

    it('links ~/.local/bin/chronos to the shim inside the app', () => {
        expect(installCliLink(resources, home)).toBe(true);
        expect(readlinkSync(cliLinkPath(home))).toBe(cliShimPath(resources));
    });

    it('does nothing when the link is already right', () => {
        installCliLink(resources, home);

        expect(installCliLink(resources, home)).toBe(false);
    });

    it('moves an old Chronos link to the current app', () => {
        mkdirSync(join(home, '.local', 'bin'), { recursive: true });
        symlinkSync('/Volumes/Old/Chronos.app/Contents/Resources/bin/chronos', cliLinkPath(home));

        expect(installCliLink(resources, home)).toBe(true);
        expect(readlinkSync(cliLinkPath(home))).toBe(cliShimPath(resources));
    });

    it('never replaces a chronos command the user put there', () => {
        mkdirSync(join(home, '.local', 'bin'), { recursive: true });
        writeFileSync(cliLinkPath(home), 'mine');

        expect(installCliLink(resources, home)).toBe(false);
        expect(lstatSync(cliLinkPath(home)).isSymbolicLink()).toBe(false);
    });

    it('skips when the app has no shim (dev builds)', () => {
        rmSync(cliShimPath(resources));

        expect(installCliLink(resources, home)).toBe(false);
    });

    it('never replaces a chronos link the user made to their own tool', () => {
        mkdirSync(join(home, '.local', 'bin'), { recursive: true });
        symlinkSync('/Users/me/tools/chronos/bin/chronos', cliLinkPath(home));

        expect(installCliLink(resources, home)).toBe(false);
        expect(readlinkSync(cliLinkPath(home))).toBe('/Users/me/tools/chronos/bin/chronos');
    });

    it('does not link from App Translocation, even when the shim is there', () => {
        const translocated = join(
            root,
            'AppTranslocation',
            'x',
            'd',
            'Chronos.app',
            'Contents',
            'Resources'
        );

        mkdirSync(join(translocated, 'bin'), { recursive: true });
        writeFileSync(cliShimPath(translocated), '#!/bin/sh\n');

        expect(installCliLink(translocated, home)).toBe(false);
        expect(() => lstatSync(cliLinkPath(home))).toThrow();
        expect(installCliLink(resources, home)).toBe(true);
    });
});
