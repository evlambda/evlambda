// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

/************************/
/* Immutability Helpers */
/************************/

export function copyInstance(instance, properties = {}) {
  return Object.assign(Object.create(Object.getPrototypeOf(instance)), instance, properties);
}

export function copyMap(map, key, value) {
  const newMap = new Map(map);
  newMap.set(key, value);
  return newMap;
}

/********/
/* HTML */
/********/

export function htmlEscape(string) {
  return string.replace(/[<>&'"]/g, char => {
    switch (char) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '\'':
        return '&apos;';
      case '"':
        return '&quot;';
    }
  });
}

// https://html.spec.whatwg.org/multipage/syntax.html#void-elements
const voidElements = [
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr'
];

export function mapHTMLTags(contents, fn) {
  const stack = [];
  for (const match of contents.matchAll(/<(\/?)(\w+)(?:\s+\w+\s*=\s*'[^']*'|\s+\w+\s*=\s*"[^"]*")*\s*(\/?)>/g)) {
    const elementName = match[2];
    const isVoidElement = voidElements.includes(elementName);
    const isStartTag = !isVoidElement && (match[1] === '' && match[3] === '');
    const isEndTag = !isVoidElement && (match[1] === '/' && match[3] === '');
    const isEmptyElementTag = isVoidElement || (match[1] === '' && match[3] === '/');
    const index = match.index;
    fn(stack, isStartTag, isEndTag, isEmptyElementTag, elementName, index);
    if (isStartTag) {
      stack.push(elementName);
    }
    if (isEndTag) {
      stack.pop();
    }
  }
}

/*****************/
/* Local Storage */
/*****************/

export function getLocalStorage() {
  try {
    return window.localStorage;
  } catch(error) {
    return undefined;
  }
}
