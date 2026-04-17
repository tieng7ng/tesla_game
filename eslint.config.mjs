import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  importPlugin.flatConfigs.recommended,
  prettierConfig,
  {
    languageOptions: {
      parserOptions: {
        project: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      'import/no-unresolved': 'off',
      'import/no-cycle': 'error',
      'import/order': ['warn', { 'newlines-between': 'always' }],
    },
    ignores: [
      '**/dist/',
      '**/node_modules/',
      '**/.husky/',
      '**/vite-env.d.ts'
    ]
  }
);
