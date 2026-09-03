# Project Rules Index

Before planning or editing, find the row whose globs match the file's path and read that rule file.
Also skim `.ds/memory/constitution.md` — these rules capture settled traps; the constitution is the policy.
Activate the matching `.ai/skills/ds-electron-*` skill for the same domain.

| Applies to                                | Rule file               | Skill                        |
| ----------------------------------------- | ----------------------- | ---------------------------- |
| `src/main/**/*.ts`, `src/preload/**/*.ts` | `.ai/rules/ipc.md`      | `ds-electron-ipc`            |
| `src/renderer/**/*.{js,jsx,css,html}`     | `.ai/rules/renderer.md` | `ds-electron-renderer`       |
| security review / new native capability   | (checklist in skill)    | `ds-electron-security-audit` |
