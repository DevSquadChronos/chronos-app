// typescript-eslint cannot load TypeScript 7 (no JS compiler API); give it the TS 6 API package.
// Remove this file and @typescript/typescript6 once typescript-eslint supports TypeScript 7.
module.exports = {
    hooks: {
        readPackage(pkg) {
            if (
                /^(@typescript-eslint\/|typescript-eslint$)/.test(pkg.name) &&
                pkg.peerDependencies?.typescript
            ) {
                delete pkg.peerDependencies.typescript;
                pkg.dependencies = {
                    ...pkg.dependencies,
                    typescript: 'npm:@typescript/typescript6@^6.0.2'
                };
            }
            return pkg;
        }
    }
};
