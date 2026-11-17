// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {
  UAParser
} from 'ua-parser-js';

import {
  default as JSZip
} from 'jszip';

import {
  unifiedPathnamePathname,
  getFileSystemCapabilities,
  getFileContents,
  putFileContents
} from './ufs.js';

import {
  createBufferTransactions,
  updateBufferTransactions,
  trimBufferTransactions,
  dumpBufferTransactions,
  applyBufferCommand,
  revertBuffer,
  clearListener,
  appendToListener,
  getWindowBufferParameters
} from './codemirror.jsx';

import {
  EditorView
} from '@codemirror/view';

import {
  xml
} from '@codemirror/lang-xml';

import {
  html
} from '@codemirror/lang-html';

import {
  css
} from '@codemirror/lang-css';

import {
  javascript
} from '@codemirror/lang-javascript';

import {
  evlambda,
  findForm
} from './lang-evlambda.js';

import {
  evlistener
} from './lang-evlistener.js';

import {
  createEvaluator,
  evaluateFirstForm,
  evaluateAllForms,
  convertEVLToHTML,
  formatForListener,
  formatForMinibuffer,
  abortEvaluation
} from './evaluator.js';

import {
  copyInstance,
  copyMap,
  mapHTMLTags,
  getLocalStorage
} from './utilities.js';

/*********************/
/* Browser Detection */
/*********************/

const {os, device} = UAParser();

// device.type: 'console', 'embedded', 'mobile', 'smarttv', 'tablet', 'wearable', 'xr'

/**********/
/* Buffer */
/**********/

const xmlLanguage = xml();
const htmlLanguage = html();
const cssLanguage = css();
const javascriptLanguage = javascript();
const evlambdaLanguage = evlambda();
const evlistenerLanguage = evlistener();

class Buffer {
  static #id = 0;
  constructor(contents, readOnlyAll = false, readOnlyEnd = 0) {
    this.id = Buffer.#id++;
    this.transactions = createBufferTransactions(contents, readOnlyAll, readOnlyEnd);
    this.cleanDoc = this.transactions.at(-1).state.doc;
    this.clean = true;
  }
  editorState() {
    return this.transactions.at(-1).state;
  }
  defaultHTMLMode() {
    return false;
  }
}

class FileBuffer extends Buffer {
  constructor(unifiedPathname, contents) {
    super(contents);
    this.unifiedPathname = unifiedPathname;
  }
  bufferMenuEntry() {
    return this.unifiedPathname + (this.clean ? '' : '*');
  }
  statusbarMessage() {
    //return this.unifiedPathname + (this.clean ? '' : '*') + ' ' + dumpBufferTransactions(this.transactions);
    return this.unifiedPathname + (this.clean ? '' : '*');
  }
}

function isFileBuffer(buffer) {
  return buffer instanceof FileBuffer;
}

class AllCapsBuffer extends FileBuffer {
  defaultHTMLMode() {
    return true;
  }
  htmlContents(state, windowId) {
    return new Promise((resolve, reject) => {
      const cssURL = createFileBufferURL(state, '/system/common.css', 'text/css');
      const jsURL = createFileBufferURL(state, '/system/common.js', 'text/javascript');
      let htmlContents = this.editorState().sliceDoc();
      const savedAnchor = getWindowBufferParameters(windowId, this.id).anchor;
      if (savedAnchor !== undefined) {
        let anchor;
        mapHTMLTags(htmlContents, (stack, isStartTag, isEndTag, isEmptyElementTag, elementName, index) => {
          if (stack.length !== 0 && stack[stack.length - 1] === 'body' && isStartTag && index <= savedAnchor) {
            anchor = index;
          }
        });
        if (anchor !== undefined) {
          htmlContents = htmlContents.substring(0, anchor) + '<a id="scrollintoview"></a>' + htmlContents.substring(anchor);
        }
      }
      htmlContents = htmlContents.replace(/<html>|___cssURL___|___jsURL___/g, string => {
        switch (string) {
          case '<html>':
            return `<html class="${state.colorScheme}" style="font-size: ${state.fontSize};">`;
          case '___cssURL___':
            return cssURL;
          case  '___jsURL___':
            return jsURL;
        }
      });
      const htmlBlob = new Blob([htmlContents], {type: 'text/html'});
      const htmlURL = URL.createObjectURL(htmlBlob);
      resolve([htmlURL, cssURL, jsURL]);
    });
  }
  type() {
    return 'AllCapsBuffer';
  }
  language() {
    return htmlLanguage;
  }
}

function isAllCapsBuffer(buffer) {
  return buffer instanceof AllCapsBuffer;
}

class EVLBuffer extends FileBuffer {
  defaultHTMLMode() {
    return true;
  }
  htmlContents(state, windowId) {
    return new Promise((resolve, reject) => {
      const xslt = findFileBuffer(state, '/system/evl2html.xslt').editorState().sliceDoc();
      const cssURL = createFileBufferURL(state, '/system/common.css', 'text/css');
      const jsURL = createFileBufferURL(state, '/system/common.js', 'text/javascript');
      const text = this.editorState().sliceDoc();
      const savedAnchor = getWindowBufferParameters(windowId, this.id).anchor;
      convertEVLToHTML(text, savedAnchor, xslt, state.colorScheme, state.fontSize, cssURL, jsURL)
        .then(htmlContents => {
          const htmlBlob = new Blob([htmlContents], {type: 'text/html'});
          const htmlURL = URL.createObjectURL(htmlBlob);
          resolve([htmlURL, cssURL, jsURL]);
        });
    });
  }
  type() {
    return 'EVLBuffer';
  }
  language() {
    return evlambdaLanguage;
  }
}

function isEVLBuffer(buffer) {
  return buffer instanceof EVLBuffer;
}

class XSLTBuffer extends FileBuffer {
  type() {
    return 'XSLTBuffer';
  }
  language() {
    return xmlLanguage;
  }
}

function isXSLTBuffer(buffer) {
  return buffer instanceof XSLTBuffer;
}

class CSSBuffer extends FileBuffer {
  type() {
    return 'CSSBuffer';
  }
  language() {
    return cssLanguage;
  }
}

function isCSSBuffer(buffer) {
  return buffer instanceof CSSBuffer;
}

class JSBuffer extends FileBuffer {
  type() {
    return 'JSBuffer';
  }
  language() {
    return javascriptLanguage;
  }
}

function isJSBuffer(buffer) {
  return buffer instanceof JSBuffer;
}

function createFileBuffer(unifiedPathname, contents) {
  if (/\/[A-Z-]+$/.test(unifiedPathname)) {
    return new AllCapsBuffer(unifiedPathname, contents);
  }
  const index = unifiedPathname.lastIndexOf('.');
  if (index == -1) {
    throw new Error('Unknown file type.');
  }
  const fileType  = unifiedPathname.substring(index + 1);
  switch (fileType) {
    case 'evl':
      return new EVLBuffer(unifiedPathname, contents);
    case 'xslt':
      return new XSLTBuffer(unifiedPathname, contents);
    case 'css':
      return new CSSBuffer(unifiedPathname, contents);
    case 'js':
      return new JSBuffer(unifiedPathname, contents);
    default:
      throw new Error('Unknown file type.');
  }
}

function findFileBuffer(state, unifiedPathname) {
  for (const buffer of state.buffers.values()) {
    if (buffer instanceof FileBuffer && buffer.unifiedPathname === unifiedPathname) {
      return buffer;
    }
  }
  return null;
}

function createFileBufferURL(state, unifiedPathname, type) {
  const buffer = findFileBuffer(state, unifiedPathname);
  const doc = buffer.editorState().doc;
  const blob = new Blob(doc, {type: type});
  return URL.createObjectURL(blob);
}

class ListenerBuffer extends Buffer {
  constructor(name) {
    let contents = '';
    contents += 'Welcome aboard EVLambda.\n';
    contents += 'EVLambda is provided \'as is\' and without any warranties.\n';
    contents += 'See LICENSE and Terms of Service for details.\n';
    contents += '\n';
    contents += '> \u{E0001}\u{E0065}\u{E0076}\u{E006C}';
    super(contents, false, contents.length);
    this.name = name;
  }
  bufferMenuEntry() {
    return this.name;
  }
  statusbarMessage() {
    //return this.name + ' ' + dumpBufferTransactions(this.transactions);
    return this.name;
  }
  type() {
    return 'ListenerBuffer';
  }
  language() {
    return evlistenerLanguage;
  }
}

function isListenerBuffer(buffer) {
  return buffer instanceof ListenerBuffer;
}

function createListenerBuffer(name) {
  return new ListenerBuffer(name);
}

function findListenerBuffer(state, name) {
  for (const buffer of state.buffers.values()) {
    if (buffer instanceof ListenerBuffer && buffer.name === name) {
      return buffer;
    }
  }
  return null;
}

/**********/
/* Window */
/**********/

class Window {
  static #id = 0;
  constructor(position, bufferId, htmlMode) {
    this.id = Window.#id++;
    this.position = position;
    this.bufferId = bufferId;
    this.htmlMode = htmlMode;
  }
}

function createWindow(position, buffer) {
  return new Window(position, buffer.id, buffer.defaultHTMLMode());
}

function comparePositions(x, y) {
  // order is left to right, top to bottom
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const xi = x.at(i);
    const yi = y.at(i);
    if (xi === yi) {
      continue;
    } else if (xi === 'L' || xi === 'T') {
      return -1;
    } else {
      return 1;
    }
  }
  return 0;
}

function getSortedWindowPositions(state) {
  const positions = Array.from(state.windows.values()).map(window => window.position);
  positions.sort(comparePositions);
  return positions;
}

function getPreviousWindowId(state, windowId) {
  const window = state.windows.get(windowId);
  const position = window.position;
  const positions = getSortedWindowPositions(state);
  const index = positions.indexOf(position);
  const previousPosition = positions[index > 0 ? index - 1 : positions.length - 1];
  for (const window of state.windows.values()) {
    if (window.position === previousPosition) {
      return window.id;
    }
  }
}

function getNextWindowId(state, windowId) {
  const window = state.windows.get(windowId);
  const position = window.position;
  const positions = getSortedWindowPositions(state);
  const index = positions.indexOf(position);
  const nextPosition = positions[index < positions.length - 1 ? index + 1 : 0];
  for (const window of state.windows.values()) {
    if (window.position === nextPosition) {
      return window.id;
    }
  }
}

/*****************/
/* Initial State */
/*****************/

const systemFiles = [
  'USER-MANUAL',
  'TUTORIAL',
  'REFERENCE-MANUAL',
  'IMPLEMENTATION-NOTES',
  'BIBLIOGRAPHY',
  'LICENSE',
  'core.js',
  'mantle.evl',
  //'docgen-sample.evl',
  'evl2html.xslt',
  'common.css',
  'common.js'
];

let fileSystemIsWritable;
let zippedSystemFiles;

export function createInitialState() {
  const state = {
    selectedEvaluator: 'trampolinepp',
    selectedWindowId: 1,
    focusedWindowId: [1],
    maximizedState: false,
    needTrimming: 0
  };
  loadSettings(state);
  const url = new URL('/fs/system/get-capabilities', window.location.href);
  return fetch(url)
    .then(response => {
      if (response.ok) {
        return response.json();
      } else {
        throw new Error('/fs/system/get-capabilities');
      }
    })
    .then(json => {
      fileSystemIsWritable = json.writable;
      if (fileSystemIsWritable) {
        return Promise.all(systemFiles.map(systemFile => {
          const url = new URL('/fs/system/get-file-contents', window.location.href);
          url.searchParams.set('pathname', '/' + systemFile);
          return fetch(url)
            .then(response => {
              if (response.ok) {
                return response.text();
              } else {
                throw new Error('/fs/system/get-file-contents');
              }
            })
            .then(text => {
              return text;
            });
        }));
      } else {
        const url = new URL('/ide/system-files.zip', window.location.href);
        return fetch(url)
          .then(response => {
            if (response.ok) {
              return response.arrayBuffer();
            } else {
              throw new Error('/ide/system-files.zip');
            }
          })
          .then(arrayBuffer => {
            return JSZip.loadAsync(arrayBuffer);
          })
          .then(zip => {
            zippedSystemFiles = zip;
            return Promise.all(systemFiles.map(systemFile =>
              zippedSystemFiles.file(systemFile).async('string')
            ));
          });
      }
    })
    .then(systemFilesContents => {
      state.buffers = new Map();
      for (let i = 0; i < systemFiles.length; i++) {
        const buffer = createFileBuffer('/system/' + systemFiles[i], systemFilesContents[i]);
        state.buffers.set(buffer.id, buffer);
      }
      for (const name of ['Listener 1']) {
        const buffer = createListenerBuffer(name);
        state.buffers.set(buffer.id, buffer);
      }
      state.windows = new Map();
      for (const [position, buffer] of [
        ['L', findFileBuffer(state, '/system/USER-MANUAL')],
        ['R', findListenerBuffer(state, 'Listener 1')]
      ]) {
        const window = createWindow(position, buffer);
        state.windows.set(window.id, window);
      }
      return createEvaluator(coreFile(state), evlFiles(state), state.selectedEvaluator);
    })
    .then(response => {
      state.message = [formatForMinibuffer(response)];
      return state;
    });
}

function loadSettings(state) {
  let settings = {};
  const storage = getLocalStorage();
  if (storage) {
    const json = storage.getItem('org.evlambda.ide.settings');
    if (json) {
      try {
        settings = JSON.parse(json);
      } catch(error) {
        // SyntaxError
      }
    }
  }
  state.colorScheme = settings.colorScheme ?? 'light';
  state.fontSize = settings.fontSize ?? '16px';
}

function coreFile(state) {
  return findFileBuffer(state, '/system/core.js').editorState().sliceDoc();
}

function evlFiles(state) {
  return Array.from(state.buffers.values()).filter(isEVLBuffer).map(buffer => buffer.editorState().sliceDoc());
}

/***********/
/* Reducer */
/***********/

export const actions = {};

export function reducer(state, action) {
  return actions[action.type].next(state, action);
}

// IDEBufferView.onFocus
// IDEStatusbar.onClick
// iframe.onFocus
actions.selectWindow = {
  next: (state, action) => {
    const {windowId, focus} = action;
    if (state.windows.has(windowId)) {
      if (focus) {
        return copyInstance(state, {
          selectedWindowId: windowId,
          focusedWindowId: [windowId]
        });
      } else {
        return copyInstance(state, {
          selectedWindowId: windowId
        });
      }
    } else {
      return state;
    }
  }
};

actions.saveBuffer = {
  init: state => {
    const window = state.windows.get(state.selectedWindowId);
    const buffer = state.buffers.get(window.bufferId);
    if (isFileBuffer(buffer) && fileSystemIsWritable && !window.htmlMode) {
      return {
        type: 'saveBuffer',
        bufferId: buffer.id,
        unifiedPathname: buffer.unifiedPathname,
        doc: buffer.editorState().doc
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    const {unifiedPathname, doc} = action;
    putFileContents(unifiedPathname, doc.toString())
      .then(() => {
        dispatch(action);
      })
      .catch(error => {
        dispatch(copyInstance(action, {
          error: error
        }));
      });
  },
  next: (state, action) => {
    const {bufferId, unifiedPathname, doc, error} = action;
    if (state.buffers.has(bufferId)) {
      if (!error) {
        const buffer = state.buffers.get(bufferId);
        return copyInstance(state, {
          buffers: copyMap(state.buffers, bufferId, copyInstance(buffer, {
            cleanDoc: doc,
            clean: buffer.editorState().doc.eq(doc)
          })),
          message: [`Saved '${unifiedPathname}'.`]
        });
      } else {
        return copyInstance(state, {
          message: [error.message]
        });
      }
    } else {
      return state;
    }
  },
  shortcut: os.name === 'Mac OS' ? 'Meta+s' : 'Ctrl+s'
};

actions.revertBuffer = {
  init: state => {
    const window = state.windows.get(state.selectedWindowId);
    const buffer = state.buffers.get(window.bufferId);
    if (isFileBuffer(buffer) && !window.htmlMode) {
      return {
        type: 'revertBuffer',
        bufferId: buffer.id,
        unifiedPathname: buffer.unifiedPathname
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    const {unifiedPathname} = action;
    if (fileSystemIsWritable) {
      getFileContents(unifiedPathname)
        .then(contents => {
          dispatch(copyInstance(action, {
            contents: contents
          }));
        })
        .catch(error => {
          dispatch(copyInstance(action, {
            error: error
          }));
        });
    } else {
      zippedSystemFiles
        .file(unifiedPathnamePathname(unifiedPathname).substring(1))
        .async('string')
        .then(contents => {
          dispatch(copyInstance(action, {
            contents: contents
          }));
        })
        .catch(error => {
          dispatch(copyInstance(action, {
            error: error
          }));
        });
    }
  },
  next: (state, action) => {
    const {bufferId, unifiedPathname, contents, error} = action;
    if (state.buffers.has(bufferId)) {
      if (!error) {
        const buffer = state.buffers.get(bufferId);
        const nextTransactions = revertBuffer(buffer.transactions, contents);
        return copyInstance(state, {
          buffers: copyMap(state.buffers, bufferId, copyInstance(buffer, {
            transactions: nextTransactions,
            cleanDoc: nextTransactions.at(-1).state.doc,
            clean: true
          })),
          needTrimming: state.needTrimming + 1,
          message: [`Reverted '${unifiedPathname}'.`]
        });
      } else {
        return copyInstance(state, {
          message: [error.message]
        });
      }
    } else {
      return state;
    }
  }
};

actions.toggleHTMLMode = {
  init: state => {
    const window = state.windows.get(state.selectedWindowId);
    const buffer = state.buffers.get(window.bufferId);
    if (isAllCapsBuffer(buffer) || isEVLBuffer(buffer)) {
      return {
        type: 'toggleHTMLMode',
        windowId: window.id,
        bufferId: buffer.id,
        htmlMode: !window.htmlMode
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {windowId, bufferId, htmlMode} = action;
    if (state.windows.has(windowId)) {
      const window = state.windows.get(windowId);
      if (window.bufferId === bufferId) {
        return copyInstance(state, {
          windows: copyMap(state.windows, windowId, copyInstance(window, {
            htmlMode: htmlMode
          })),
          focusedWindowId: [windowId]
        });
      } else {
        return state;
      }
    } else {
      return state;
    }
  },
  shortcut: os.name === 'Mac OS' ? 'Ctrl+Meta+h' : 'Ctrl+Alt+h'
};

actions.clearListener = {
  init: state => {
    const window = state.windows.get(state.selectedWindowId);
    const buffer = state.buffers.get(window.bufferId);
    if (isListenerBuffer(buffer)) {
      return {
        type: 'clearListener',
        bufferId: buffer.id
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {bufferId} = action;
    if (state.buffers.has(bufferId)) {
      const buffer = state.buffers.get(bufferId);
      const nextTransactions = clearListener(buffer.transactions);
      return copyInstance(state, {
        buffers: copyMap(state.buffers, bufferId, copyInstance(buffer, {
          transactions: nextTransactions,
          clean: nextTransactions.at(-1).state.doc.eq(buffer.cleanDoc)
        })),
        needTrimming: state.needTrimming + 1
      });
    } else {
      return state;
    }
  }
};

actions.changeSettings = {
  init: state => {
    return {
      type: 'changeSettings'
    };
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {colorScheme, fontSize} = action;
    return copyInstance(state, {
      colorScheme: colorScheme,
      fontSize: fontSize
    });
  }
};

actions.evaluateForm = {
  init: state => {
    const window = state.windows.get(state.selectedWindowId);
    const buffer = state.buffers.get(window.bufferId);
    if (isEVLBuffer(buffer) && !window.htmlMode) {
      return {
        type: 'evaluateForm',
        windowId: window.id
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    const {windowId} = action;
    const element = document.getElementById('window' + windowId);
    if (element) {
      const editorView = EditorView.findFromDOM(element);
      if (editorView) {
        const editorState = editorView.state;
        const form = findForm(editorState, editorState.selection.main.anchor);
        if (form) {
          const text = editorState.sliceDoc(form.from, form.to);
          evaluateFirstForm(text)
            .then(response => {
              dispatch(copyInstance(action, {
                response: response
              }));
            });
        }
      }
    }
  },
  next: (state, action) => {
    const {response} = action;
    return copyInstance(state, {
      message: [formatForMinibuffer(response)]
    });
  },
  shortcut: os.name === 'Mac OS' ? 'Ctrl+Meta+e' : 'Ctrl+Alt+e'
};

actions.loadBuffer = {
  init: state => {
    const window = state.windows.get(state.selectedWindowId);
    const buffer = state.buffers.get(window.bufferId);
    if (isEVLBuffer(buffer) && !window.htmlMode) {
      return {
        type: 'loadBuffer',
        text: buffer.editorState().sliceDoc()
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    const {text} = action;
    evaluateAllForms(text)
      .then(response => {
        dispatch(copyInstance(action, {
          response: response
        }));
      });
  },
  next: (state, action) => {
    const {response} = action;
    return copyInstance(state, {
      message: [formatForMinibuffer(response)]
    });
  },
  shortcut: os.name === 'Mac OS' ? 'Ctrl+Meta+l' : 'Ctrl+Alt+l'
};

actions.abortEvaluation = {
  init: state => {
    return {
      type: 'abortEvaluation'
    };
  },
  exec: (dispatch, action) => {
    abortEvaluation();
  }
};

actions.restartEvaluator = {
  init: state => {
    return {
      type: 'restartEvaluator',
      coreFile: coreFile(state),
      evlFiles: evlFiles(state)
    };
  },
  exec: (dispatch, action) => {
    const {coreFile, evlFiles, selectedEvaluator} = action;
    createEvaluator(coreFile, evlFiles, selectedEvaluator)
      .then(response => {
        dispatch(copyInstance(action, {
          response: response
        }));
      });
  },
  next: (state, action) => {
    const {selectedEvaluator, response} = action;
    return copyInstance(state, {
      selectedEvaluator: selectedEvaluator,
      message: [formatForMinibuffer(response)]
    });
  }
};

actions.selectPreviousWindow = {
  init: state => {
    if (!state.maximizedState && state.windows.size > 1) {
      return {
        type: 'selectPreviousWindow',
        windowId: state.selectedWindowId
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {windowId} = action;
    if (state.windows.has(windowId) && !state.maximizedState && state.windows.size > 1) {
      const previousWindowId = getPreviousWindowId(state, windowId);
      return copyInstance(state, {
        selectedWindowId: previousWindowId,
        focusedWindowId: [previousWindowId]
      });
    } else {
      return state;
    }
  },
  shortcut: os.name === 'Mac OS' ? 'Ctrl+Meta+ArrowLeft' : 'Ctrl+Alt+ArrowLeft'
};

actions.selectNextWindow = {
  init: state => {
    if (!state.maximizedState && state.windows.size > 1) {
      return {
        type: 'selectNextWindow',
        windowId: state.selectedWindowId
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {windowId} = action;
    if (state.windows.has(windowId) && !state.maximizedState && state.windows.size > 1) {
      const nextWindowId = getNextWindowId(state, windowId);
      return copyInstance(state, {
        selectedWindowId: nextWindowId,
        focusedWindowId: [nextWindowId]
      });
    } else {
      return state;
    }
  },
  shortcut: os.name === 'Mac OS' ? 'Ctrl+Meta+ArrowRight' : 'Ctrl+Alt+ArrowRight'
};

actions.toggleMaximizedState = {
  init: state => {
    if (state.windows.size > 1) {
      return {
        type: 'toggleMaximizedState',
        maximizedState: !state.maximizedState
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {maximizedState} = action;
    if (state.windows.size > 1) {
      return copyInstance(state, {
        maximizedState: maximizedState
      });
    } else {
      return state;
    }
  },
  shortcut: os.name === 'Mac OS' ? 'Ctrl+Meta+m' : 'Ctrl+Alt+m'
};

actions.deleteThisWindow = {
  init: state => {
    if (!state.maximizedState && state.windows.size > 1) {
      return {
        type: 'deleteThisWindow',
        windowId: state.selectedWindowId
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {windowId} = action;
    if (state.windows.has(windowId) && !state.maximizedState && state.windows.size > 1) {
      const window = state.windows.get(windowId);
      const position = window.position;
      const positionLength = position.length;
      const positionPrefix = position.substring(0, positionLength - 1);
      let selectedWindowId;
      switch (position.at(-1)) {
        case 'L':
        case 'T':
          selectedWindowId = getNextWindowId(state, windowId);
          break;
        case 'R':
        case 'B':
          selectedWindowId = getPreviousWindowId(state, windowId);
          break;
      }
      const nextState = copyInstance(state, {
        windows: new Map()
      });
      for (const window of state.windows.values()) {
        if (window.id === windowId) {
          // delete window
        } else if (window.position.startsWith(positionPrefix)) {
          nextState.windows.set(window.id, copyInstance(window, {
            position: positionPrefix + window.position.substring(positionLength)
          }));
        } else {
          nextState.windows.set(window.id, window);
        }
      }
      nextState.selectedWindowId = selectedWindowId;
      nextState.focusedWindowId = [selectedWindowId];
      return nextState;
    } else {
      return state;
    }
  }
  //shortcut: [os.name === 'Mac OS' ? 'Ctrl+Meta+x' : 'Ctrl+Alt+x', '0']
};

actions.deleteOtherWindows = {
  init: state => {
    if (!state.maximizedState && state.windows.size > 1) {
      return {
        type: 'deleteOtherWindows',
        windowId: state.selectedWindowId
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {windowId} = action;
    if (state.windows.has(windowId) && !state.maximizedState && state.windows.size > 1) {
      const nextState = copyInstance(state, {
        windows: new Map()
      });
      for (const window of state.windows.values()) {
        if (window.id === windowId) {
          nextState.windows.set(window.id, copyInstance(window, {
            position: ''
          }));
        } else {
          // delete window
        }
      }
      return nextState;
    } else {
      return state;
    }
  }
  //shortcut: [os.name === 'Mac OS' ? 'Ctrl+Meta+x' : 'Ctrl+Alt+x', '1']
};

actions.splitWindowVertically = {
  init: state => {
    if (!state.maximizedState) {
      return {
        type: 'splitWindowVertically',
        windowId: state.selectedWindowId
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {windowId} = action;
    if (state.windows.has(windowId) && !state.maximizedState) {
      const window = state.windows.get(windowId);
      const buffer = state.buffers.get(window.bufferId);
      const position = window.position;
      const windows = Array.from(state.windows.values());
      const index = windows.findIndex(window => window.id === windowId);
      windows[index] = copyInstance(windows[index], {
        position: position + 'T'
      });
      windows.splice(index + 1, 0, createWindow(position + 'B', buffer));
      return copyInstance(state, {
        windows: new Map(windows.map(window => [window.id, window]))
      });
    } else {
      return state;
    }
  }
  //shortcut: [os.name === 'Mac OS' ? 'Ctrl+Meta+x' : 'Ctrl+Alt+x', '2']
};

actions.splitWindowHorizontally = {
  init: state => {
    if (!state.maximizedState) {
      return {
        type: 'splitWindowHorizontally',
        windowId: state.selectedWindowId
      };
    } else {
      return null;
    }
  },
  exec: (dispatch, action) => {
    dispatch(action);
  },
  next: (state, action) => {
    const {windowId} = action;
    if (state.windows.has(windowId) && !state.maximizedState) {
      const window = state.windows.get(windowId);
      const buffer = state.buffers.get(window.bufferId);
      const position = window.position;
      const windows = Array.from(state.windows.values());
      const index = windows.findIndex(window => window.id === windowId);
      windows[index] = copyInstance(windows[index], {
        position: position + 'L'
      });
      windows.splice(index + 1, 0, createWindow(position + 'R', buffer));
      return copyInstance(state, {
        windows: new Map(windows.map(window => [window.id, window]))
      });
    } else {
      return state;
    }
  }
  //shortcut: [os.name === 'Mac OS' ? 'Ctrl+Meta+x' : 'Ctrl+Alt+x', '3']
};

actions.switchBuffer = {
  next: (state, action) => {
    const {windowId, bufferId} = action;
    if (state.windows.has(windowId) && state.buffers.has(bufferId)) {
      const window = state.windows.get(windowId);
      const buffer = state.buffers.get(bufferId);
      return copyInstance(state, {
        windows: copyMap(state.windows, windowId, copyInstance(window, {
          bufferId: bufferId,
          htmlMode: buffer.defaultHTMLMode()
        })),
        focusedWindowId: [windowId]
      });
    } else {
      return state;
    }
  }
};

actions.updateBufferTransactions = {
  next: (state, action) => {
    const {bufferId, transaction} = action;
    if (state.buffers.has(bufferId)) {
      const buffer = state.buffers.get(bufferId);
      const nextTransactions = updateBufferTransactions(buffer.transactions, transaction);
      return copyInstance(state, {
        buffers: copyMap(state.buffers, bufferId, copyInstance(buffer, {
          transactions: nextTransactions,
          clean: nextTransactions.at(-1).state.doc.eq(buffer.cleanDoc)
        })),
        needTrimming: state.needTrimming + 1
      });
    } else {
      return state;
    }
  }
};

actions.trimBufferTransactions = {
  next: (state, action) => {
    // buffer transactions are trimmed in place
    for (const buffer of state.buffers.values()) {
      trimBufferTransactions(buffer.transactions);
    }
    return state;
  }
};

actions.applyBufferCommand = {
  next: (state, action) => {
    const {bufferId, originatingWindowId, command} = action;
    if (state.buffers.has(bufferId)) {
      const buffer = state.buffers.get(bufferId);
      const nextTransactions = applyBufferCommand(buffer.transactions, originatingWindowId, command);
      return copyInstance(state, {
        buffers: copyMap(state.buffers, bufferId, copyInstance(buffer, {
          transactions: nextTransactions,
          clean: nextTransactions.at(-1).state.doc.eq(buffer.cleanDoc)
        })),
        needTrimming: state.needTrimming + 1
      });
    } else {
      return state;
    }
  }
};

actions.appendToListener = {
  next: (state, action) => {
    const {bufferId, originatingWindowId, formStart, formEnd, response} = action;
    if (state.buffers.has(bufferId)) {
      const buffer = state.buffers.get(bufferId);
      const nextTransactions = appendToListener(buffer.transactions, originatingWindowId, formStart, formEnd, formatForListener(response));
      return copyInstance(state, {
        buffers: copyMap(state.buffers, bufferId, copyInstance(buffer, {
          transactions: nextTransactions,
          clean: nextTransactions.at(-1).state.doc.eq(buffer.cleanDoc)
        })),
        needTrimming: state.needTrimming + 1
      });
    } else {
      return state;
    }
  }
};
