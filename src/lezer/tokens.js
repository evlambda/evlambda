// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {
  ExternalTokenizer
} from '@lezer/lr';

import {
  LanguageKeyword
} from './evlambda.terms.js';

import {
  Banner,
  Code,
  Data
} from './evlistener.terms.js';

const specialOperators = [
  'quote',
  'progn',
  'if',
  '_for-each',
  '_vlambda',
  '_mlambda',
  '_flambda',
  '_dlambda',
  'vref',
  'vset!',
  'fref',
  'fset!',
  'dref',
  'dset!',
  'block',
  'return-from',
  'catch',
  'throw',
  '_handler-bind',
  'unwind-protect',
  'apply',
  'multiple-value-call',
  'multiple-value-apply'
];

const macros = [
  'when',
  'cond',
  'econd',
  'loop',
  'vlambda',
  'mlambda',
  'flambda',
  'dlambda',
  'destructuring-bind',
  'multiple-value-bind',
  'vdef',
  'fdef',
  'mdef',
  'vlet',
  'flet',
  'mlet',
  'dlet',
  'vlet*',
  'flet*',
  'dlet*',
  'fletrec',
  'ignore-errors'
];

const languageKeywords = new Map();

for (const specialOperator of specialOperators) {
  languageKeywords.set(specialOperator, true);
}

for (const macro of macros) {
  languageKeywords.set(macro, true);
}

export function specializeSymbol(symbol) {
  return languageKeywords.has(symbol) ? LanguageKeyword : -1;
}

const greaterThanSign = 62;
const space = 32;
const languageTag = 0xDB40; // '\u{E0001}' = '\uDB40\uDC01'

export const listenerBannerOrData = new ExternalTokenizer((input, stack) => {
  const token = input.pos === 0 ? Banner : Data;
  while (input.next !== -1) {
    if (input.peek(0) === greaterThanSign && input.peek(1) === space && input.peek(2) === languageTag) {
      break;
    }
    input.advance();
  }
  input.acceptToken(token);
}, {});

export const listenerCode = new ExternalTokenizer((input, stack) => {
  while (input.next !== -1 && input.next !== 0xDB40) {
    input.advance();
  }
  input.acceptToken(Code);
}, {});
