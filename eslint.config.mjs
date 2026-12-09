// Root ESLint flat config for every TypeScript package in the workspace.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/reports/**', '**/coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Browser scripts of the demo dashboard (ECharts is loaded as a global by index.html).
    files: ['services/dashboard/public/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, echarts: 'readonly' } },
  },
  {
    // Node-RED loads its settings as CommonJS.
    files: ['infra/node-red/settings.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    languageOptions: { globals: globals.node },
    rules: {
      // Dependency rule (CLAUDE.md §6.1): never import another component's src/.
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/contracts/src/**', '**/device-types/src/**', '**/services/*/src/**'], message: 'Use the package public interface (include/) instead.' }] },
      ],
    },
  },
);
