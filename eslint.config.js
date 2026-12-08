import { builtinModules } from 'node:module';
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import prettier from 'eslint-config-prettier/flat';
import importPlugin from 'eslint-plugin-import';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const rendererFiles = ['src/renderer/**/*.{js,jsx}'];

const controlStatements = ['if', 'return', 'for', 'while', 'do', 'switch', 'try', 'throw'];
const paddingAroundControl = controlStatements.flatMap((statement) => [
    { blankLine: 'always', prev: '*', next: statement },
    { blankLine: 'always', prev: statement, next: '*' }
]);

const exposeInMainWorld = "CallExpression[callee.property.name='exposeInMainWorld']";
const channelMethods = '/^(invoke|send|sendSync|on|once|addListener|sendToHost)$/';

const rendererBridgeMessage = 'The renderer reaches native capability only through window.api.';

const rendererRestrictedImports = {
    paths: [
        { name: 'electron', message: rendererBridgeMessage },
        ...builtinModules
            .filter((name) => !name.startsWith('_'))
            .map((name) => ({ name, message: rendererBridgeMessage }))
    ],
    patterns: [{ group: ['electron/*', 'node:*'], message: rendererBridgeMessage }]
};

const rendererRestrictedSyntax = [
    {
        selector: "CallExpression[callee.name='require']",
        message: `${rendererBridgeMessage} Do not use require().`
    },
    {
        selector: 'ImportExpression[source.value=/^(electron(\\/.*)?|node:.*)$/]',
        message: rendererBridgeMessage
    },
    {
        selector: 'AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]',
        message: 'Do not write HTML strings into the DOM. Render through React.'
    },
    {
        selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
        message: 'Do not write HTML strings into the DOM. Render through React.'
    }
];

const preloadRestrictedSyntax = [
    {
        selector: `${exposeInMainWorld} > Identifier[name='ipcRenderer']`,
        message: 'Never expose raw ipcRenderer. Expose named methods.'
    },
    {
        selector: `${exposeInMainWorld} Property > Identifier.value[name='ipcRenderer']`,
        message: 'Never expose raw ipcRenderer. Expose named methods.'
    },
    {
        selector: `${exposeInMainWorld} Property > MemberExpression.value[object.name='ipcRenderer']`,
        message: 'Never expose an ipcRenderer method directly. Wrap it in a named method.'
    },
    {
        selector:
            `${exposeInMainWorld} Property > ArrowFunctionExpression.value > ` +
            `CallExpression[callee.object.name='ipcRenderer'][callee.property.name=${channelMethods}]` +
            '[arguments.0.type=/^(Identifier|TemplateLiteral|BinaryExpression)$/]',
        message: 'Exposed methods must use a fixed channel string, never a renderer-chosen one.'
    }
];

export default [
    {
        ignores: [
            'dist/',
            'release/',
            'coverage/',
            'node_modules/',
            '.ds/',
            '.claude/commands/',
            'src/renderer/components/ui/',
            'sidecar/ChronosActivityTracker/target/',
            'specs/'
        ]
    },
    { linterOptions: { reportUnusedDisableDirectives: 'error' } },
    js.configs.recommended,
    ...tseslint.configs.recommended.map((config) => ({ ...config, files: ['**/*.ts'] })),
    {
        // Best-effort I/O (storage, files, drag data) is allowed to fail silently
        rules: { 'no-empty': ['error', { allowEmptyCatch: true }] }
    },
    {
        // Omitting a key with `const { omitted, ...rest } = value` is the idiomatic way to drop it
        rules: { 'no-unused-vars': ['error', { ignoreRestSiblings: true }] }
    },
    {
        files: ['**/*.ts'],
        rules: {
            'no-unused-vars': 'off',
            '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
            // The contracts and IPC payload code type unknown shapes with any on purpose
            '@typescript-eslint/no-explicit-any': 'off',
            // vi.importActual<typeof import('...')>() is the standard way to type partial mocks
            '@typescript-eslint/consistent-type-imports': [
                'error',
                {
                    prefer: 'type-imports',
                    fixStyle: 'separate-type-imports',
                    disallowTypeAnnotations: false
                }
            ]
        }
    },
    {
        files: ['**/*.{js,jsx,ts}'],
        plugins: { import: importPlugin, '@stylistic': stylistic },
        settings: {
            'import/resolver': {
                typescript: { alwaysTryTypes: true, project: './tsconfig.json' },
                node: true
            }
        },
        rules: {
            'import/order': [
                'error',
                {
                    groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
                    alphabetize: { order: 'asc', caseInsensitive: true }
                }
            ],
            'import/consistent-type-specifier-style': ['error', 'prefer-top-level'],
            '@stylistic/padding-line-between-statements': ['error', ...paddingAroundControl]
        }
    },
    {
        files: [
            'src/main/**/*.ts',
            'src/preload/**/*.ts',
            'build.js',
            'vite.config.js',
            'vitest.config.ts',
            'eslint.config.js',
            '**/*.cjs'
        ],
        languageOptions: { globals: globals.node }
    },
    {
        files: ['src/preload/**/*.ts'],
        rules: { 'no-restricted-syntax': ['error', ...preloadRestrictedSyntax] }
    },
    { ...react.configs.flat.recommended, files: rendererFiles },
    { ...react.configs.flat['jsx-runtime'], files: rendererFiles },
    {
        files: rendererFiles,
        languageOptions: {
            globals: globals.browser,
            parserOptions: { ecmaFeatures: { jsx: true } }
        },
        plugins: { 'jsx-a11y': jsxA11y, 'react-hooks': reactHooks },
        settings: { react: { version: 'detect' } },
        rules: {
            ...jsxA11y.flatConfigs.recommended.rules,
            // Dialog and search inputs take focus on open on purpose; only plain DOM elements are checked
            'jsx-a11y/no-autofocus': ['error', { ignoreNonDOM: true }],
            // The renderer is plain JSX without PropTypes, and prose text uses literal quotes
            'react/prop-types': 'off',
            'react/no-unescaped-entities': 'off',
            // The React Compiler rules of react-hooks recommended are left out: the app does not use the compiler
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'error',
            'react/no-danger': 'error',
            'react/no-danger-with-children': 'error',
            'react/jsx-no-script-url': 'error',
            'no-restricted-imports': ['error', rendererRestrictedImports],
            'no-restricted-syntax': ['error', ...rendererRestrictedSyntax]
        }
    },
    {
        files: ['tests/main/**/*.{js,jsx,ts}', 'tests/preload/**/*.{js,jsx,ts}'],
        languageOptions: { globals: globals.node }
    },
    {
        files: ['tests/renderer/**/*.{js,jsx,ts}'],
        languageOptions: {
            globals: { ...globals.node, ...globals.browser },
            parserOptions: { ecmaFeatures: { jsx: true } }
        },
        plugins: { react },
        rules: { 'react/jsx-uses-vars': 'error' }
    },
    {
        // The tray title and the CLI output strip control characters (ESC would inject ANSI
        // styling), so the control-character regex is the point.
        files: ['src/main/native/tray/title.ts', 'src/cli/format.ts', 'tests/cli/format.test.ts'],
        rules: { 'no-control-regex': 'off' }
    },
    prettier,
    {
        files: ['**/*.{js,jsx,ts}'],
        plugins: { '@stylistic': stylistic },
        rules: {
            curly: ['error', 'all'],
            '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: false }]
        }
    }
];
