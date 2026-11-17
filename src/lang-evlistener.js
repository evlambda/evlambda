// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {
  parser
} from './lezer/evlistener.js';

import {
  parserWithMetadata as evlambdaParser
} from './lang-evlambda.js';

import {
  styleTags,
  tags
} from '@lezer/highlight';

import {
  parseMixed
} from '@lezer/common';

import {
  LRLanguage,
  LanguageSupport
} from '@codemirror/language';

const parserWithMetadata = parser.configure({
  props: [
    styleTags({
      Banner: tags.string
    })
  ],
  wrap: parseMixed(node => {
    return node.name === 'Code' ? {parser: evlambdaParser} : null;
  })
});

const evlistenerLanguage = LRLanguage.define({
  parser: parserWithMetadata
});

export function evlistener() {
  return new LanguageSupport(evlistenerLanguage);
}
