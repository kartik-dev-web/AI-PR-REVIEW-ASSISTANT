// Single flat config for the whole monorepo so every workspace is linted by
// the same rules. Type-aware linting is on because the rules that catch real
// bugs (floating promises, unsafe any) need type information.
import js from '@eslint/js';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      'no-console': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      // Numbers in template strings are unambiguous; the rule's other checks
      // (objects, undefined, unknown) stay on.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // A leading underscore marks a parameter that must exist for the
      // signature (e.g. Express error middleware) but is intentionally unused.
      // Destructuring with a rest element is the idiomatic way to drop a
      // property, so its unused siblings are allowed.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  // Next.js rules apply to the dashboard only; `rootDir` tells the plugin where
  // the app lives because ESLint runs from the repository root.
  ...nextCoreWebVitals.map((config) => ({
    ...config,
    files: ['apps/web/**/*.{ts,tsx}'],
    settings: { ...config.settings, next: { rootDir: 'apps/web' } },
  })),
  {
    // Plain JS config files are not part of any tsconfig project.
    files: ['**/*.{js,mjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
