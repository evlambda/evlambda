// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {
  htmlEscape,
  mapHTMLTags
} from './utilities.js';

const FOUND_NO_FORM = 0;
const SUCCESS = 1;
const ERROR = 2;
const ABORTED = 3;
const TERMINATED = 4;

const INITIALIZE = 0;
const EVALUATE_FIRST_FORM = 1;
const EVALUATE_ALL_FORMS = 2;
const CONVERT_EVL_TO_XML = 3;

export const evaluators = new Map([
  ['directstyle', 'Direct Style'],
  ['cps', 'Continuation Passing Style'],
  ['oocps', 'Object-Oriented CPS'],
  ['sboocps', 'Stack-Based Object-Oriented CPS'],
  ['trampoline', 'Trampoline'],
  ['trampolinepp', 'Trampoline++']
]);

let evaluator;
let jobId = 0;
const jobs = new Map();
const abortSignalBuffer = new SharedArrayBuffer(1);
const abortSignalArray = new Uint8Array(abortSignalBuffer);

abortSignalArray[0] = 0;

// => {id, action, input}
// <= {id, status, output}

function sendRequest(action, input) {
  return new Promise((resolve, rejected) => {
    const id = jobId++;
    jobs.set(id, resolve);
    evaluator.postMessage({id: id, action: action, input: input});
  });
}

export function createEvaluator(coreFile, evlFiles, selectedEvaluator) {
  if (evaluator) {
    evaluator.terminate();
  }
  for (const [id, resolve] of jobs) {
    resolve({id: id, status: TERMINATED});
  }
  jobs.clear();
  const blob = new Blob([coreFile], {type: 'text/javascript'});
  const url = URL.createObjectURL(blob);
  evaluator = new Worker(url);
  URL.revokeObjectURL(url);
  evaluator.onerror = event => {
    //console.log(`ERROR CREATING EVALUATOR ${event.lineno} ${event.colno} ${event.message}`);
  };
  evaluator.onmessage = event => {
    const resolve = jobs.get(event.data.id);
    if (resolve) {
      jobs.delete(event.data.id);
      resolve(event.data);
    }
  };
  return sendRequest(INITIALIZE, {abortSignalBuffer, selectedEvaluator, evlFiles});
}

export function evaluateFirstForm(text) {
  return sendRequest(EVALUATE_FIRST_FORM, text);
}

export function evaluateAllForms(text) {
  return sendRequest(EVALUATE_ALL_FORMS, text);
}

export function convertEVLToHTML(text, savedAnchor, xslt, colorScheme, fontSize, cssURL, jsURL) {
  return sendRequest(CONVERT_EVL_TO_XML, {text: text, anchor: savedAnchor})
    .then(response => {
      let result;
      try {
        switch (response.status) {
          case SUCCESS:
            const parser = new DOMParser();
            const processor = new XSLTProcessor();
            const serializer = new XMLSerializer();
            processor.importStylesheet(parser.parseFromString(xslt, 'application/xml'));
            processor.setParameter(null, 'colorScheme', colorScheme);
            processor.setParameter(null, 'fontSize', fontSize);
            processor.setParameter(null, 'cssURL', cssURL);
            processor.setParameter(null, 'jsURL', jsURL);
            let xmlContents = response.output.xmlContents;
            if (savedAnchor !== undefined) {
              const adjustedSavedAnchor = response.output.anchor;
              let anchor;
              mapHTMLTags(xmlContents, (stack, isStartTag, isEndTag, isEmptyElementTag, elementName, index) => {
                if (stack.length !== 0 && ['chapter', 'section'].includes(stack[stack.length - 1]) && isStartTag && elementName !== 'title' && index <= adjustedSavedAnchor) {
                  anchor = index;
                }
              });
              if (anchor !== undefined) {
                xmlContents = xmlContents.substring(0, anchor) + '<a id="scrollintoview"></a>' + xmlContents.substring(anchor);
              }
            }
            const xmlDocument = parser.parseFromString(xmlContents, 'application/xml');
            const htmlDocument = processor.transformToDocument(xmlDocument);
            const htmlContents = serializer.serializeToString(htmlDocument);
            //console.log(xmlContents);
            //console.log(htmlContents);
            result = htmlContents;
            break;
          case ERROR:
            result = errorPage(response.output, colorScheme, fontSize, cssURL, jsURL);
            break;
          case ABORTED:
            result = errorPage('ABORTED', colorScheme, fontSize, cssURL, jsURL);
            break;
          case TERMINATED:
            result = errorPage('TERMINATED', colorScheme, fontSize, cssURL, jsURL);
            break;
        }
      } catch(error) {
        result = errorPage(error.message, colorScheme, fontSize, cssURL, jsURL);
      }
      return result;
    });
}

function errorPage(message, colorScheme, fontSize, cssURL, jsURL) {
  let html = '';
  html += '<!doctype html>';
  html += `<html class="${colorScheme}" style="font-size: ${fontSize};">`;
  html += '<head>';
  html += '<meta charset="utf-8">';
  html += `<link rel="stylesheet" href="${cssURL}"/>`;
  html += `<script src="${jsURL}"></script>`;
  html += '</head>';
  html += '<body>';
  html += `<p>${htmlEscape(message)}</p>`;
  html += '</body>';
  html += '</html>';
  return html;
}

export function formatForListener(response) {
  switch (response.status) {
    case FOUND_NO_FORM:
      return null;
    case SUCCESS:
      let text = '';
      for (const value of response.output) {
        text = text + value + '\n';
      }
      return text;
    case ERROR:
      return response.output + '\n';
    case ABORTED:
      return 'ABORTED\n';
    case TERMINATED:
      return 'TERMINATED\n';
  }
}

export function formatForMinibuffer(response) {
  switch (response.status) {
    case FOUND_NO_FORM:
      return 'FOUND NO FORM';
    case SUCCESS:
      let text = '';
      let first = true;
      for (const value of response.output) {
        if (first) {
          first = false;
        } else {
          text = text + ', ';
        }
        text = text + value.replaceAll('\n', '\u2424'); // symbol for newline
      }
      return text;
    case ERROR:
      return response.output;
    case ABORTED:
      return 'ABORTED';
    case TERMINATED:
      return 'TERMINATED';
  }
}

export function abortEvaluation() {
  abortSignalArray[0] = 1;
}
