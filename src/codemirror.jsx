// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {
  useEffect,
  useLayoutEffect,
  useRef
} from 'react';

import {
  EditorState,
  Compartment,
  StateField,
  StateEffect,
  Transaction,
  Annotation
} from '@codemirror/state';

import {
  EditorView,
  keymap,
  showPanel
} from '@codemirror/view';

import {
  history,
  defaultKeymap,
  undo,
  redo,
  indentSelection
} from '@codemirror/commands';

import {
  searchKeymap
} from '@codemirror/search';

import {
  syntaxHighlighting,
  defaultHighlightStyle,
  bracketMatching
} from '@codemirror/language';

import {
  oneDarkTheme,
  oneDarkHighlightStyle
} from '@codemirror/theme-one-dark';

import {
  evaluateFirstForm
} from './evaluator.js';

import {
  copyInstance
} from './utilities.js';

/**********/
/* Themes */
/**********/

const lightTheme = [EditorView.theme({}), syntaxHighlighting(defaultHighlightStyle)];
const darkTheme = [oneDarkTheme, syntaxHighlighting(oneDarkHighlightStyle)];

function useColorScheme(editorViewRef, themeCompartmentRef, state) {
  const colorScheme = state.colorScheme;
  useEffect(() => {
    editorViewRef.current.dispatch({
      effects: themeCompartmentRef.current.reconfigure(colorScheme === 'light' ? lightTheme : darkTheme)
    });
  }, [editorViewRef, themeCompartmentRef, colorScheme]);
}

/***********************/
/* Buffer Transactions */
/***********************/

export function createBufferTransactions(contents, readOnlyAll, readOnlyEnd) {
  const extensions = [
    clearableHistory(),
    editorStateVersion.init(() => 0),
    editorStateReadOnlyAll.init(() => readOnlyAll),
    editorStateReadOnlyEnd.init(() => readOnlyEnd),
    editorStateFormHistory.init(() => ({forms: [], index: undefined})),
    EditorState.transactionExtender.of(transaction => ({annotations: originatingWindowId.of(originatingWindowIdVar)}))
  ];
  const editorState = EditorState.create({extensions: extensions, doc: ''});
  const changes = {from: 0, insert: contents};
  const annotations = [
    Transaction.addToHistory.of(false)
  ];
  const transactionSpec = {changes, annotations};
  return [editorState.update(transactionSpec)];
}

export function updateBufferTransactions(transactions, transaction) {
  const nextTransactions = transactions.slice();
  const editorState = transactions.at(-1).state;
  if (editorState.field(editorStateVersion) === transaction.startState.field(editorStateVersion)) {
    // rebase transaction to buffer editor state
    const changes = transaction.changes;
    const effects = transaction.effects.filter(effect => effect.is(setEditorStateReadOnlyAll) || effect.is(setEditorStateReadOnlyEnd));
    const transactionSpec = {changes, effects};
    nextTransactions.push(editorState.update(transactionSpec));
  } else {
    //console.log('Cannot update buffer transactions.');
  }
  return nextTransactions;
}

export function trimBufferTransactions(transactions) {
  transactions.splice(0, transactions.length - 1); // destructive
}

export function dumpBufferTransactions(transactions) {
  return transactions.map(transaction => `(${transaction.startState.field(editorStateVersion)},${transaction.state.field(editorStateVersion)})`);
}

export function applyBufferCommand(transactions, originatingWindowId, command) {
  const nextTransactions = transactions.slice();
  const editorState = transactions.at(-1).state;
  originatingWindowIdVar = originatingWindowId;
  command({
    state: editorState,
    dispatch: transaction => nextTransactions.push(transaction)
  });
  originatingWindowIdVar = undefined;
  return nextTransactions;
}

export function revertBuffer(transactions, contents) {
  const nextTransactions = transactions.slice();
  const editorState = transactions.at(-1).state;
  const changes = {from: 0, to: editorState.doc.length, insert: contents};
  const transactionSpec = {changes};
  nextTransactions.push(editorState.update(transactionSpec));
  return nextTransactions;
}

const listenerStartCode = '\u{E0001}\u{E0065}\u{E0076}\u{E006C}'; // f3a08081 f3a081a5 f3a081b6 f3a081ac
const listenerEndCode = '\u{E0001}\u{E007F}'; // f3a08081 f3a081bf

export function clearListener(transactions) {
  const nextTransactions = transactions.slice();
  const editorState = transactions.at(-1).state;
  const readOnlyEnd = editorState.field(editorStateReadOnlyEnd);
  const changes = {from: 0, to: readOnlyEnd, insert: '> ' + listenerStartCode};
  const effects = [
    clearHistory.of(true),
    clearFormHistory.of(true),
    setEditorStateReadOnlyEnd.of(2 + listenerStartCode.length)
  ];
  const userEvent = 'clearListener';
  const transactionSpec = {changes, effects, userEvent};
  nextTransactions.push(editorState.update(transactionSpec));
  return nextTransactions;
}

export function appendToListener(transactions, originatingWindowId, formStart, formEnd, text) {
  const nextTransactions = transactions.slice();
  const editorState = transactions.at(-1).state;
  const docLength = editorState.doc.length;
  const transactionSpec = {};
  if (text !== null) {
    transactionSpec.changes = {from: docLength, insert: listenerEndCode + '\n' + text + '\n> ' + listenerStartCode};
    transactionSpec.effects = [
      clearHistory.of(true),
      appendToFormHistory.of({start: formStart, end: formEnd}),
      setEditorStateReadOnlyAll.of(false),
      setEditorStateReadOnlyEnd.of(docLength + listenerEndCode.length + 1 + text.length + 3 + listenerStartCode.length)
    ];
    transactionSpec.userEvent = 'appendToListener';
  } else { // FOUND_NO_FORM
    transactionSpec.changes = {from: docLength, insert: '\n'};
    transactionSpec.effects = [
      setEditorStateReadOnlyAll.of(false)
    ];
    transactionSpec.userEvent = 'foundNoForm';
  }
  originatingWindowIdVar = originatingWindowId;
  nextTransactions.push(editorState.update(transactionSpec));
  originatingWindowIdVar = undefined;
  return nextTransactions;
}

/**************/
/* Extensions */
/**************/

const editorStateWindowId = StateField.define({
  create: () => null,
  update: (value, transaction) => value
});

const editorStateBufferType = StateField.define({
  create: () => null,
  update: (value, transaction) => value
});

const setEditorStateVersion = StateEffect.define();
const editorStateVersion = StateField.define({
  create: () => null,
  update: (value, transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(setEditorStateVersion)) {
        return effect.value;
      }
    }
    return versionChanged(transaction) ? value + 1 : value;
  }
});

function versionChanged(transaction) {
  if (transaction.docChanged) {
    return true;
  }
  const startState = transaction.startState;
  for (const effect of transaction.effects) {
    if (effect.is(setEditorStateReadOnlyAll) && startState.field(editorStateReadOnlyAll) !== effect.value) {
      return true;
    }
    if (effect.is(setEditorStateReadOnlyEnd) && startState.field(editorStateReadOnlyEnd) !== effect.value) {
      return true;
    }
  }
  return false;
}

const setEditorStateReadOnlyAll = StateEffect.define();
const editorStateReadOnlyAll = StateField.define({
  create: () => null,
  update: (value, transaction) => {
    return getEffectValue(transaction, setEditorStateReadOnlyAll) ?? value;
  }
});

const setEditorStateReadOnlyEnd = StateEffect.define();
const editorStateReadOnlyEnd = StateField.define({
  create: () => null,
  update: (value, transaction) => {
    return getEffectValue(transaction, setEditorStateReadOnlyEnd) ?? value;
  }
});

function getEffectValue(transaction, stateEffectType) {
  for (const effect of transaction.effects) {
    if (effect.is(stateEffectType)) {
      return effect.value;
    }
  }
  return undefined;
}

const originatingWindowId = Annotation.define();
let originatingWindowIdVar;

/****************/
/* Form History */
/****************/

const clearFormHistory = StateEffect.define();
const appendToFormHistory = StateEffect.define();
const setFormHistoryIndex = StateEffect.define();
const editorStateFormHistory = StateField.define({
  create: () => null,
  update: (value, transaction) => {
    for (const effect of transaction.effects) {
      if (effect.is(clearFormHistory) && effect.value) {
        return {forms: [], index: undefined};
      }
      if (effect.is(appendToFormHistory)) {
        return {forms: [...value.forms, effect.value], index: undefined};
      }
      if (effect.is(setFormHistoryIndex)) {
        return {forms: value.forms, index: effect.value};
      }
    }
    return value;
  }
});

function previousFormHistoryForm({state, dispatch}) {
  cycleFormHistoryForm(state, dispatch, (index, nforms) => {
    if (index === undefined || index === 0) {
      return nforms - 1;
    } else {
      return index - 1;
    }
  });
}

function nextFormHistoryForm({state, dispatch}) {
  cycleFormHistoryForm(state, dispatch, (index, nforms) => {
    if (index === undefined || index === nforms - 1) {
      return 0;
    } else {
      return index + 1;
    }
  });
}

function cycleFormHistoryForm(editorState, dispatch, newIndexFn) {
  const {forms, index} = editorState.field(editorStateFormHistory);
  const nforms = forms.length;
  if (nforms === 0) {
    return;
  }
  const newIndex = newIndexFn(index, nforms);
  const newFormStart = forms[newIndex].start;
  const newFormEnd = forms[newIndex].end;
  const readOnlyEnd = editorState.field(editorStateReadOnlyEnd);
  const docLength = editorState.doc.length;
  const changes = {from: readOnlyEnd, to: docLength, insert: editorState.doc.slice(newFormStart, newFormEnd)};
  const effects = [
    setFormHistoryIndex.of(newIndex)
  ];
  const userEvent = 'cycleFormHistoryForm';
  const transactionSpec = {changes, effects, userEvent};
  dispatch(editorState.update(transactionSpec));
}

/*********************/
/* Clearable History */
/*********************/

const clearHistory = StateEffect.define();

// https://code.haverbeke.berlin/codemirror/commands/src/branch/main/src/history.ts
function clearableHistory() {
  const historyExtension = history();
  const createF = historyExtension[0].createF;
  const updateF = historyExtension[0].updateF;
  historyExtension[0] = copyInstance(historyExtension[0], {
    updateF: (value, transaction) => {
      for (const effect of transaction.effects) {
        if (effect.is(clearHistory) && effect.value) {
          return createF(); // empty history
        }
      }
      return updateF(value, transaction);
    }
  });
  return historyExtension;
}

/*************/
/* Undo/Redo */
/*************/

function undoIfNotReadOnlyAll(arg) {
  if (!arg.state.field(editorStateReadOnlyAll)) {
    undo(arg);
  }
}

function redoIfNotReadOnlyAll(arg) {
  if (!arg.state.field(editorStateReadOnlyAll)) {
    redo(arg);
  }
}

/***************/
/* Debug Panel */
/***************/

function debugPanel () {
  return showPanel.of(editorView => {
    const dom = document.createElement('div');
    dom.style.backgroundColor = 'orange';
    dom.style.color = 'black';
    dom.textContent = debugInfo(editorView.state);
    return {
      dom: dom,
      update: viewUpdate => dom.textContent = debugInfo(viewUpdate.state)
    };
  });
}

function debugInfo(editorState) {
  const version = editorState.field(editorStateVersion);
  const all = editorState.field(editorStateReadOnlyAll);
  const end = editorState.field(editorStateReadOnlyEnd);
  const length = editorState.doc.length;
  const selectionFrom = editorState.selection.main.from;
  const selectionTo = editorState.selection.main.to;
  return `version=${version} all=${all} end=${end} length=${length} from=${selectionFrom} to=${selectionTo}`;
}

/***********************/
/* Window-Buffer Store */
/***********************/

const windowBufferStore = new Map();

function setWindowBufferParameters(windowId, bufferId, parameters) {
  let windowParameters = windowBufferStore.get(windowId);
  if (!windowParameters) {
    windowBufferStore.set(windowId, windowParameters = new Map());
  }
  let windowBufferParameters = windowParameters.get(bufferId);
  if (!windowBufferParameters) {
    windowParameters.set(bufferId, windowBufferParameters = {});
  }
  Object.assign(windowBufferParameters, parameters);
}

export function getWindowBufferParameters(windowId, bufferId) {
  let windowParameters = windowBufferStore.get(windowId);
  if (!windowParameters) {
    return {};
  }
  let windowBufferParameters = windowParameters.get(bufferId);
  if (!windowBufferParameters) {
    return {};
  }
  return windowBufferParameters;
}

/**************/
/* TextEditor */
/**************/

// Change initiated in one of the views
//
//          /----------------\         /------------------\         /----------------\
//          | view state n   |         | buffer state n   |         | view state n   |
//          \----------------/         \------------------/         \----------------/
//
//     /--------------------------\
//     |    /----------------\    |    /------------------\         /----------------\
// ----*--->| view state n+1 |    \--->| buffer state n+1 |         | view state n   |  updateEditorViewAndBufferTransactions
//          \----------------/         \------------------/         \----------------/
//
//          /----------------\         /------------------\         /----------------\
//          | view state n+1 |<--------| buffer state n+1 |-------->| view state n+1 |  useBufferTransactions
//          \----------------/         \------------------/         \----------------/

// Change initiated in the buffer
//
//          /----------------\         /------------------\         /----------------\
//          | view state n   |         | buffer state n   |         | view state n   |
//          \----------------/         \------------------/         \----------------/
//
//          /----------------\         /------------------\         /----------------\  revert buffer
//          | view state n   |     --->| buffer state n+1 |         | view state n   |  buffer command (undo, redo)
//          \----------------/         \------------------/         \----------------/  clear listener, append to listener
//
//          /----------------\         /------------------\         /----------------\
//          | view state n+1 |<--------| buffer state n+1 |-------->| view state n+1 |  useBufferTransactions
//          \----------------/         \------------------/         \----------------/


export function TextEditor({state, dispatch, window}) {
  const parentRef = useRef();
  const editorViewRef = useRef();
  const themeCompartmentRef = useRef();
  useTextEditor(parentRef, editorViewRef, themeCompartmentRef, state, dispatch, window);
  useBufferTransactions(editorViewRef, state, window);
  useColorScheme(editorViewRef, themeCompartmentRef, state);
  return (
    // https://discuss.codemirror.net/t/size-inside-flexbox/1359
    <div style={{width: '100%', height: '100%', position: 'relative'}}>
      <div style={{position: 'absolute', inset: '0'}} ref={parentRef}></div>
    </div>
  );
}

function useTextEditor(parentRef, editorViewRef, themeCompartmentRef, state, dispatch, window) {
  // the key of an IDEWindow is window.id + '.' + window.bufferId
  const windowId = window.id; // will never change for this component
  const bufferId = window.bufferId; // will never change for this component
  const buffer = state.buffers.get(bufferId);
  const bufferType = buffer.type();
  const bufferLanguage = buffer.language();
  useLayoutEffect(() => {
    const editorView = new EditorView({
      parent: parentRef.current,
      state: createTextEditorEditorState(themeCompartmentRef, dispatch, windowId, bufferId, bufferType, bufferLanguage),
      dispatch: (transaction, editorView) => updateEditorViewAndBufferTransactions(transaction, editorView, dispatch, bufferId)
    });
    editorViewRef.current = editorView;
    return () => {
      setWindowBufferParameters(windowId, bufferId, {
        anchor: editorView.state.selection.main.anchor,
        scrollSnapshot: editorView.scrollSnapshot()
      });
      editorView.destroy();
    };
  }, [parentRef, editorViewRef, themeCompartmentRef, dispatch, windowId, bufferId, bufferType, bufferLanguage]);
}

function testMultiStepUpdate(editorView) {
  editorView.dispatch(editorView.state.update({changes: {from: 0, insert: 'x'}}));
  editorView.dispatch(editorView.state.update({changes: {from: 0, insert: 'x'}}));
  editorView.dispatch(editorView.state.update({changes: {from: 0, insert: 'x'}}));
  return true;
}

function createTextEditorEditorState(themeCompartmentRef, dispatch, windowId, bufferId, bufferType, bufferLanguage) {
  themeCompartmentRef.current = new Compartment();
  const extensions = [
    //debugPanel(),
    themeCompartmentRef.current.of(lightTheme),
    keymap.of([
      //{key: 'x', run: testMultiStepUpdate},
      ...defaultKeymap,
      {
        linux: 'Ctrl-z',
        win: 'Ctrl-z',
        mac: 'Cmd-z',
        run: () => bufferCommand(dispatch, windowId, bufferId, undoIfNotReadOnlyAll),
        preventDefault: true
      },
      {
        linux: 'Ctrl-y',
        win: 'Ctrl-y',
        mac: 'Cmd-Shift-z',
        run: () => bufferCommand(dispatch, windowId, bufferId, redoIfNotReadOnlyAll),
        preventDefault: true
      },
      {
        linux: 'Ctrl-Shift-z',
        run: () => bufferCommand(dispatch, windowId, bufferId, redoIfNotReadOnlyAll),
        preventDefault: true
      },
      {
        key: 'Tab',
        run: indentSelection
      },
      ...searchKeymap
    ]),
    EditorView.lineWrapping,
    bufferLanguage,
    bracketMatching(),
    EditorView.contentAttributes.of({id: 'window' + windowId}),
    editorStateWindowId.init(() => windowId),
    editorStateBufferType.init(() => bufferType),
    editorStateVersion.init(() => -1),
    editorStateReadOnlyAll.init(() => false),
    editorStateReadOnlyEnd.init(() => 0)
  ];
  if (bufferType === 'ListenerBuffer') {
    extensions.unshift(keymap.of([
      {
        key: 'Enter',
        run: editorView => listenerEnter(dispatch, windowId, bufferId, editorView)
      },
      {
        linux: 'Ctrl-Alt-ArrowUp',
        win: 'Ctrl-Alt-ArrowUp',
        mac: 'Ctrl-Meta-ArrowUp',
        run: () => bufferCommand(dispatch, windowId, bufferId, previousFormHistoryForm),
        preventDefault: true
      },
      {
        linux: 'Ctrl-Alt-ArrowDown',
        win: 'Ctrl-Alt-ArrowDown',
        mac: 'Ctrl-Meta-ArrowDown',
        run: () => bufferCommand(dispatch, windowId, bufferId, nextFormHistoryForm),
        preventDefault: true
      }
    ]));
    extensions.push(EditorView.clipboardInputFilter.of(text => {
      return text.replaceAll(/[\u{E0000}-\u{E007F}]/gu, '');
    }));
    extensions.push(EditorView.clipboardOutputFilter.of(text => {
      return text.replaceAll(/[\u{E0000}-\u{E007F}]/gu, '');
    }));
  }
  return EditorState.create({extensions: extensions, doc: ''});
}

function bufferCommand(dispatch, windowId, bufferId, command) {
  dispatch({type: 'applyBufferCommand', bufferId: bufferId, originatingWindowId: windowId, command: command});
  return true;
}

function listenerEnter(dispatch, windowId, bufferId, editorView) {
  const editorState = editorView.state;
  const docLength = editorState.doc.length;
  const mainSelection = editorState.selection.main;
  const readOnlyAll = editorState.field(editorStateReadOnlyAll);
  const readOnlyEnd = editorState.field(editorStateReadOnlyEnd);
  if (!readOnlyAll && mainSelection.from === docLength && mainSelection.to === docLength) {
    const text = editorState.sliceDoc(readOnlyEnd);
    evaluateFirstForm(text).then(response => {
      dispatch({type: 'appendToListener', bufferId: bufferId, originatingWindowId: windowId, formStart: readOnlyEnd, formEnd: docLength, response: response});
    });
    const effects = [
      setEditorStateReadOnlyAll.of(true)
    ];
    const transactionSpec = {effects};
    editorView.dispatch(transactionSpec);
    return true;
  } else {
    return false;
  }
}

function updateEditorViewAndBufferTransactions(transaction, editorView, dispatch, bufferId) {
  const editorState = editorView.state;
  const readOnlyAll = editorState.field(editorStateReadOnlyAll);
  const readOnlyEnd = editorState.field(editorStateReadOnlyEnd);
  let discardTransaction = readOnlyAll;
  transaction.changes.iterChangedRanges((from, to) => discardTransaction = discardTransaction || from < readOnlyEnd);
  if (!discardTransaction) {
    editorView.update([transaction]);
    if (versionChanged(transaction)) {
      dispatch({type: 'updateBufferTransactions', bufferId: bufferId, transaction: transaction});
    }
  }
}

function useBufferTransactions(editorViewRef, state, window) {
  // the key of an IDEWindow is window.id + '.' + window.bufferId
  const windowId = window.id; // will never change for this component
  const bufferId = window.bufferId; // will never change for this component
  const buffer = state.buffers.get(bufferId);
  const bufferTransactions = buffer.transactions;
  useEffect(() => {
    const editorView = editorViewRef.current;
    const editorState = editorView.state;
    const version = editorState.field(editorStateVersion);
    if (version === -1) {
      const windowBufferParameters = getWindowBufferParameters(windowId, bufferId);
      setTextEditorEditorState(editorView, bufferTransactions, windowBufferParameters);
    } else if (version === bufferTransactions.at(-1).state.field(editorStateVersion)) {
      // up to date
    } else {
      const transactions = bufferTransactions.filter(t => t.startState.field(editorStateVersion) !== t.state.field(editorStateVersion));
      const index = transactions.findIndex(t => version === t.startState.field(editorStateVersion));
      if (index === -1) {
        //console.log('Cannot update editor state.');
        const windowBufferParameters = getWindowBufferParameters(windowId, bufferId);
        setTextEditorEditorState(editorView, bufferTransactions, windowBufferParameters);
      } else {
        const nSteps = transactions.length - index;
        if (nSteps !== 1) {
          //console.log(`nSteps = ${nSteps}`);
        }
        for (let i = index; i < transactions.length; i++) {
          rebaseTransactionToTextEditorEditorState(editorView, transactions[i]);
        }
      }
    }
  }, [editorViewRef, windowId, bufferId, bufferTransactions]);
}

function setTextEditorEditorState(editorView, bufferTransactions, windowBufferParameters) {
  const editorState = editorView.state;
  const bufferEditorState = bufferTransactions.at(-1).state;
  const changes = {from: 0, to: editorState.doc.length, insert: bufferEditorState.doc};
  const effects = [
    setEditorStateVersion.of(bufferEditorState.field(editorStateVersion)),
    setEditorStateReadOnlyAll.of(bufferEditorState.field(editorStateReadOnlyAll)),
    setEditorStateReadOnlyEnd.of(bufferEditorState.field(editorStateReadOnlyEnd))
  ];
  const transactionSpec = {changes, effects};
  editorView.update([editorState.update(transactionSpec)]);
  const editorState2 = editorView.state;
  const savedAnchor = windowBufferParameters.anchor;
  const savedScrollSnaphot = windowBufferParameters.scrollSnapshot;
  const defaultAnchor = editorState2.field(editorStateBufferType) === 'ListenerBuffer' ? editorState2.doc.length : 0;
  const anchor = (savedAnchor !== undefined && savedAnchor <= editorState2.doc.length) ? savedAnchor : defaultAnchor;
  editorView.update([editorState2.update({
    selection: {anchor: anchor},
    effects: savedScrollSnaphot || EditorView.scrollIntoView(anchor, {y: 'center'})
  })]);
}

function rebaseTransactionToTextEditorEditorState(editorView, transaction) {
  const editorState = editorView.state;
  const changes = transaction.changes;
  const effects = transaction.effects.filter(effect => effect.is(setEditorStateReadOnlyAll) || effect.is(setEditorStateReadOnlyEnd));
  const transactionSpec = {changes, effects};
  editorView.update([editorState.update(transactionSpec)]);
  const editorState2 = editorView.state;
  const rebasingToOriginatingWindow = transaction.annotation(originatingWindowId) === editorState2.field(editorStateWindowId);
  let selection;
  switch (transaction.annotation(Transaction.userEvent)) {
    case 'undo':
    case 'redo':
      if (rebasingToOriginatingWindow) {
        let changeFrom = null;
        let changeTo = null;
        transaction.changes.iterChangedRanges((fromA, toA, fromB, toB) => {changeFrom = fromB; changeTo = toB;});
        if (changeFrom !== null && changeTo !== null) {
          selection = {anchor: changeFrom, head: changeTo};
        }
      }
      break;
    case 'foundNoForm':
      if (rebasingToOriginatingWindow) {
        selection = {anchor: editorState2.doc.length};
      }
      break;
    case 'clearListener':
    case 'appendToListener':
      selection = {anchor: editorState2.doc.length};
      break;
    case 'cycleFormHistoryForm':
      if (rebasingToOriginatingWindow) {
        selection = {anchor: editorState2.doc.length};
      }
      break;
    default:
      break;
  }
  if (selection) {
    editorView.update([editorState2.update({
      selection: selection,
      effects: EditorView.scrollIntoView(selection.anchor, {y: 'center'})
    })]);
  }
}

/**************/
/* Minibuffer */
/**************/

export function Minibuffer({state}) {
  const parentRef = useRef();
  const editorViewRef = useRef();
  const themeCompartmentRef = useRef();
  useMinibuffer(parentRef, editorViewRef, themeCompartmentRef);
  useMessage(editorViewRef, state);
  useColorScheme(editorViewRef, themeCompartmentRef, state);
  return (
    <div id="minibuffer" ref={parentRef}></div>
  );
}

function useMinibuffer(parentRef, editorViewRef, themeCompartmentRef) {
  useLayoutEffect(() => {
    const editorView = new EditorView({
      parent: parentRef.current,
      state: createMinibufferEditorState(themeCompartmentRef)
    });
    editorViewRef.current = editorView;
    return () => {
      editorView.destroy();
    };
  }, [parentRef, editorViewRef, themeCompartmentRef]);
}

function createMinibufferEditorState(themeCompartmentRef) {
  themeCompartmentRef.current = new Compartment();
  const extensions = [
    themeCompartmentRef.current.of(lightTheme),
    EditorView.editable.of(false)
  ];
  return EditorState.create({extensions: extensions, doc: ''});
}

function useMessage(editorViewRef, state) {
  const message = state.message;
  useEffect(() => {
    const editorView = editorViewRef.current;
    setMinibufferEditorState(editorView, message[0]);
    const id = setTimeout(() => {
      setMinibufferEditorState(editorView, '');
    }, 5000);
    return () => clearTimeout(id);
  }, [editorViewRef, message]);
}

function setMinibufferEditorState(editorView, message) {
  const editorState = editorView.state;
  const changes = {from: 0, to: editorState.doc.length, insert: message};
  const transactionSpec = {changes};
  editorView.update([editorState.update(transactionSpec)]);
}
