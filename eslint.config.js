// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {defineConfig, globalIgnores} from 'eslint/config';
import {fixupPluginRules} from '@eslint/compat';
import babelParser from '@babel/eslint-parser';
import babelPlugin from '@babel/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import stylistic from '@stylistic/eslint-plugin';

export default defineConfig([
  globalIgnores([
    'src/lezer/evlambda.js',
    'src/lezer/evlambda.terms.js',
    'src/lezer/evlistener.js',
    'src/lezer/evlistener.terms.js'
  ]),
  {
    files: [
      '**/*.{js,jsx}'
    ],
    languageOptions: {
      parser: babelParser
    },
    plugins: {
      babel: babelPlugin,
      'react-hooks': fixupPluginRules(reactHooks),
      '@stylistic': stylistic
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@stylistic/arrow-parens': ['error', 'as-needed'],
      '@stylistic/comma-dangle': ['error', 'never'],
      '@stylistic/quotes': ['error', 'single'],
      '@stylistic/semi': ['error', 'always']
    }
  }
]);
