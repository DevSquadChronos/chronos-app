import type { KnownRepository } from '@/main/types/git-remotes';

const knownByConfigPath = new Map<string, KnownRepository>();

export function getKnown(configPath: string): KnownRepository | undefined {
    return knownByConfigPath.get(configPath);
}

export function setKnown(configPath: string, repository: KnownRepository): void {
    knownByConfigPath.set(configPath, repository);
}

export function forgetKnown(configPath: string): void {
    knownByConfigPath.delete(configPath);
}

export function clearKnown(): void {
    knownByConfigPath.clear();
}
