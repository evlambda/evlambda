// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from 'react';

import {
  createRoot
} from 'react-dom/client';

import {
  useHotkeys,
  getHotkeyManager,
  areHotkeysEqual
} from '@tanstack/react-hotkeys';

import {
  createTheme,
  ThemeProvider,
  GlobalStyles,
  getContrastRatio
} from '@mui/system';

import {
  color as oneDarkColors
} from '@codemirror/theme-one-dark';

import {
  default as Box
} from '@mui/system/Box';

import {
  Menubar,
  Menu,
  MenuItem,
  MenuActionItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuLinkItem,
  MenuSeparator,
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogButtons,
  DialogButton,
  Infobar,
  InfobarItem,
  Statusbar,
  HTMLViewer
} from './components.jsx';

import {
  TextEditor,
  Minibuffer
} from './codemirror.jsx';

import {
  createInitialState,
  actions,
  reducer
} from './state.js';

import {
  evaluators
} from './evaluator.js';

import {
  copyInstance,
  htmlEscape,
  getLocalStorage
} from './utilities.js';

/************/
/* Palettes */
/************/

const lightPalette = {
  background: 'hsl(0, 0%, 100%)',
  onBackground: 'hsl(0, 0%, 0%)',
  barBackground: 'hsl(0, 0%, 95%)',
  onBarBackground: 'hsl(0, 0%, 0%)',
  lowEmphasis: 'hsl(0, 0%, 90%)',
  onLowEmphasis: 'hsl(0, 0%, 0%)',
  mediumEmphasis: 'hsl(0, 0%, 85%)',
  onMediumEmphasis: 'hsl(0, 0%, 0%)',
  highEmphasis: 'hsl(0, 0%, 80%)',
  onHighEmphasis: 'hsl(0, 0%, 0%)',
  disabled: 'rgba(0, 0, 0, 0.38)',
  border: 'hsl(0, 0%, 0%)',
  divider:  'hsl(0, 0%, 0%)',
  scrim: 'rgba(0, 0, 0, 0.2)',
  focus: 'blue'
};

// https://github.com/codemirror/theme-one-dark/blob/main/src/one-dark.ts
const darkPalette = {
  background: 'hsl(220, 13%, 18%)', // oneDarkColors.background = #282C34 = hsl(220, 13%, 18%)
  onBackground: 'hsl(219, 14%, 71%)', // oneDarkColors.ivory = #ABB2BF = hsl(219, 14%, 71%)
  barBackground: 'hsl(220, 13%, 25%)',
  onBarBackground: 'hsl(219, 14%, 67%)',
  lowEmphasis: 'hsl(220, 13%, 30%)',
  onLowEmphasis: 'hsl(219, 14%, 73%)',
  mediumEmphasis: 'hsl(220, 13%, 35%)',
  onMediumEmphasis: 'hsl(219, 14%, 80%)',
  highEmphasis: 'hsl(220, 13%, 40%)',
  onHighEmphasis: 'hsl(219, 14%, 88%)',
  disabled: 'rgba(255, 255, 255, 0.38)',
  border: 'hsl(219, 14%, 71%)',
  divider: 'hsl(219, 14%, 71%)',
  scrim: 'rgba(255, 255, 255, 0.2)',
  focus: oneDarkColors.cursor
};

/******************/
/* ActiveElements */
/******************/

function activeElements() {
  const activeElements = {
    main: document.activeElement
  };
  const frames = window.frames;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    activeElements[frame.frameElement.id] = frame.document.activeElement;
  }
  return activeElements;
}

//document.activeElements = activeElements;

/*******/
/* IDE */
/*******/

const lineHeight = 1.4;
const minibufferMaxLines = 3;

function IDE({initialLightPalette, initialDarkPalette, initialState}) {
  //console.log(`${Date.now()} IDE`);
  const [lightPalette, setLightPalette] = useState(initialLightPalette);
  const lightTheme = useMemo(() => createTheme({palette: lightPalette}), [lightPalette]);
  const [darkPalette, setDarkPalette] = useState(initialDarkPalette);
  const darkTheme = useMemo(() => createTheme({palette: darkPalette}), [darkPalette]);
  const [state, dispatch] = useReducer(reducer, initialState);
  useShortcuts(state, dispatch);
  useIframeKeydown();
  useSelectWindow(dispatch);
  useBeforeUnload();
  useFocusedWindowId(state);
  useNeedTrimming(state, dispatch);
  useSettings(state);
  return (
    <ThemeProvider theme={state.colorScheme === 'light' ? lightTheme : darkTheme}>
      <GlobalStyles
        styles={theme => ({
          body: {
            scrollbarColor: `${theme.palette.highEmphasis} ${theme.palette.barBackground}`,
            fontFamily: 'Arial, sans-serif',
            fontSize: `${state.fontSize}`,
            lineHeight: lineHeight,
            margin: 0,
            padding: 0
          },
          '*': {
            userSelect: 'none'
          },
          button: {
            all: 'unset'
          },
          ':focus': {
            outline: `2px solid ${theme.palette.focus}`
          },
          '.cm-scroller:focus': {
            outline: 'none'
          },
          '.cm-editor.cm-focused': {
            outline: `1px dotted ${theme.palette.onBackground}`
          },
          '.cm-editor': {
            height: '100%'
          },
          '#minibuffer .cm-editor': {
            maxHeight: `${minibufferMaxLines * Math.ceil(parseInt(state.fontSize) * lineHeight) + 2 * 4}px`
          },
          '.cm-panels': {
            zIndex: '0 !important'
          }
        })}
      />
      <Box
        sx={{
          width: '100vw',
          height: '100vh',
          display: 'flex',
          flexDirection: 'row'
        }}
      >
        <Box
          sx={{
            flex: '1 0 auto',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <TopArea state={state} dispatch={dispatch}/>
          <MainArea state={state} dispatch={dispatch}/>
          <BottomArea state={state}/>
        </Box>
        <PaletteBuilder lightPalette={lightPalette} setLightPalette={setLightPalette} darkPalette={darkPalette} setDarkPalette={setDarkPalette} colorScheme={state.colorScheme}/>
      </Box>
    </ThemeProvider>
  );
}

function useShortcuts(state, dispatch) {
  const hotkeys = [];
  for (const {init, exec, shortcut} of Object.values(actions)) {
    if (shortcut) {
      const action = init(state);
      hotkeys.push({
        hotkey: shortcut,
        callback: () => exec(dispatch, action),
        options: {enabled: action !== null, preventDefault: 'always'}
      });
    }
  }
  useHotkeys(hotkeys);
}

function useIframeKeydown() {
  useEffect(() => {
    function handleIframeKeydown(event) {
      const iframeEvent = event.detail;
      const key = iframeEvent.key;
      const ctrl = iframeEvent.ctrlKey;
      const shift = iframeEvent.shiftKey;
      const alt = iframeEvent.altKey;
      const meta = iframeEvent.metaKey;
      const hotkey = {key, ctrl, shift, alt, meta};
      const hotkeyManager = getHotkeyManager();
      for (const [id, registration] of hotkeyManager.registrations.state) {
        if (areHotkeysEqual(registration.hotkey, hotkey)) {
          if (registration.options.enabled) {
            registration.callback();
          }
          break;
        }
      }
    }
    window.addEventListener('iframeKeydown', handleIframeKeydown);
    return () => window.removeEventListener('iframeKeydown', handleIframeKeydown);
  }, []);
}

function useSelectWindow(dispatch) {
  useEffect(() => {
    function handleSelectWindow(event) {
      dispatch({type: 'selectWindow', windowId: event.detail.windowId, focus: event.detail.focus});
    }
    window.addEventListener('selectWindow', handleSelectWindow);
    return () => window.removeEventListener('selectWindow', handleSelectWindow);
  }, [dispatch]);
}

function useBeforeUnload() {
  useEffect(() => {
    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);
}

function useFocusedWindowId(state) {
  const focusedWindowId = state.focusedWindowId;
  useEffect(() => {
    const element = document.getElementById('window' + focusedWindowId[0]);
    if (element) {
      element.focus();
    }
  }, [focusedWindowId]);
}

function useNeedTrimming(state, dispatch) {
  const needTrimming = state.needTrimming;
  useEffect(() => {
    dispatch({type: 'trimBufferTransactions'});
  }, [dispatch, needTrimming]);
}

function useSettings(state) {
  const colorScheme = state.colorScheme;
  const fontSize = state.fontSize;
  useEffect(() => {
    const storage = getLocalStorage();
    if (storage) {
      const settings = {colorScheme, fontSize};
      try {
        storage.setItem('org.evlambda.ide.settings', JSON.stringify(settings));
      } catch(error) {
        // QuotaExceededError
      }
    }
  }, [colorScheme, fontSize]);
}

/******************/
/* PaletteBuilder */
/******************/

function PaletteBuilder({lightPalette, setLightPalette, darkPalette, setDarkPalette, colorScheme}) {
  return null;
  const palette = colorScheme === 'light' ? lightPalette : darkPalette;
  const setPalette = colorScheme === 'light' ? setLightPalette : setDarkPalette;
  return (
    <Box
      sx={{
        flex: '0 0 auto',
        backgroundColor: palette.lowEmphasis,
        color: palette.onLowEmphasis
      }}
    >
      <Box sx={{
        padding: '5px',
        display: 'grid',
        gridTemplateColumns: 'auto auto auto auto',
        alignItems: 'baseline'
      }}
      >
        <ColorLightness color="background" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="onBackground" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="barBackground" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="onBarBackground" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="lowEmphasis" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="onLowEmphasis" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="mediumEmphasis" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="onMediumEmphasis" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="highEmphasis" palette={palette} setPalette={setPalette}/>
        <ColorLightness color="onHighEmphasis" palette={palette} setPalette={setPalette}/>
      </Box>
      <Swatch color={palette.background} onColor={palette.onBackground}/>
      <Swatch color={palette.barBackground} onColor={palette.onBarBackground}/>
      <Swatch color={palette.lowEmphasis} onColor={palette.onLowEmphasis}/>
      <Swatch color={palette.mediumEmphasis} onColor={palette.onMediumEmphasis}/>
      <Swatch color={palette.highEmphasis} onColor={palette.onHighEmphasis}/>
    </Box>
  );
}

function parseHSL(hsl) {
  const result = hsl.match(/^hsl\((\d+), (\d+)%, (\d+)%\)$/);
  return {h: result[1], s: result[2], l: result[3]};
}

function formatHSL(h, s, l) {
  return `hsl(${h}, ${s}%, ${l}%)`;
}

function ColorLightness({color, palette, setPalette}) {
  const hsl = parseHSL(palette[color]);
  function onChange(event) {
    setPalette(copyInstance(palette, {
      [color]: formatHSL(hsl.h, hsl.s, event.target.value)
    }));
  }
  return (
    <>
      <label htmlFor={color + '.l'}>{color}:&nbsp;</label>
      <Box component="input" type="number" id={color + '.h'} min="0" max="100" value={hsl.h} disabled={true} sx={{width: '50px'}}/>
      <Box component="input" type="number" id={color + '.s'} min="0" max="100" value={hsl.s} disabled={true} sx={{width: '50px'}}/>
      <Box component="input" type="number" id={color + '.l'} min="0" max="100" value={hsl.l} onChange={onChange} sx={{width: '50px'}}/>
    </>
  );
}

function Swatch({color, onColor}) {
  return (
    <Box sx={{padding: '5px', height: '50px', backgroundColor: color, color: onColor}}>
      asdf asdf asdf {getContrastRatio(color, onColor)}
    </Box>
  );
}

/***********/
/* TopArea */
/***********/

function TopArea({state, dispatch}) {
  return (
    <Box
      sx={{
        flex: '0 0 auto',
        backgroundColor: 'barBackground',
        display: 'flex',
        flexDirection: 'row',
        justifyContent: 'space-between'
      }}
    >
      <IDEMenubar state={state} dispatch={dispatch}/>
      <IDEInfobar state={state}/>
    </Box>
  );
}

/**************/
/* IDEMenubar */
/**************/

function IDEMenubar({state, dispatch}) {
  return (
    <Box
      sx={{
        flex: '0 0 auto'
      }}
    >
      <Menubar>
        <FileMenu state={state} dispatch={dispatch}/>
        <EditMenu state={state} dispatch={dispatch}/>
        <EvalMenu state={state} dispatch={dispatch}/>
        <ViewMenu state={state} dispatch={dispatch}/>
        <BufferMenu state={state} dispatch={dispatch}/>
        <HelpMenu state={state}/>
      </Menubar>
    </Box>
  );
}

function RadioGroup({name, values, valueToLabel, selectedValue, setSelectedValue}) {
  return (
    <Box
      component="ul"
      sx={{
        listStyleType: 'none',
        margin: '1em 0',
        padding: 0
      }}
    >
      {values.map(value =>
        <li key={value}>
          <label>
            <Box
              component="input"
              type="radio"
              name={name}
              value={value}
              checked={value === selectedValue}
              onChange={() => setSelectedValue(value)}
              sx={{
                marginRight: '10px'
              }}
            />
            {valueToLabel(value)}
          </label>
        </li>
      )}
    </Box>
  );
}

/************/
/* FileMenu */
/************/

function FileMenu({state, dispatch}) {
  const revertBufferActionRef = useRef();
  const [revertBufferDialogOpen, setRevertBufferDialogOpen] = useState(false);
  return (
    <>
      <Menu state={state} trigger="File">
        <MenuActionItem state={state}
                        dispatch={dispatch}
                        actionType={'saveBuffer'}>
          Save Buffer
        </MenuActionItem>
        <MenuActionItem state={state}
                        actionType={'revertBuffer'}
                        actionRef={revertBufferActionRef}
                        onClick={() => setRevertBufferDialogOpen(true)}>
          Revert Buffer&hellip;
        </MenuActionItem>
      </Menu>
      <RevertBufferDialog dispatch={dispatch}
                          actionRef={revertBufferActionRef}
                          dialogOpen={revertBufferDialogOpen}
                          setDialogOpen={setRevertBufferDialogOpen}/>
    </>
  );
}

function RevertBufferDialog({dispatch, actionRef, dialogOpen, setDialogOpen}) {
  const initialFocusRef = useRef();
  return (
    <Dialog open={dialogOpen}
            onOpenChange={setDialogOpen}
            initialFocus={initialFocusRef}>
      <DialogTitle>
        Revert Buffer
      </DialogTitle>
      <DialogDescription>
        Revert buffer?
      </DialogDescription>
      <DialogButtons>
        <DialogButton
          onClick={() => {
            setDialogOpen(false);
          }}
        >
          Cancel
        </DialogButton>
        <DialogButton
          ref={initialFocusRef}
          onClick={() => {
            const action = actionRef.current;
            actions.revertBuffer.exec(dispatch, action);
            setDialogOpen(false);
          }}
        >
          Revert
        </DialogButton>
      </DialogButtons>
    </Dialog>
  );
}

/************/
/* EditMenu */
/************/

function EditMenu({state, dispatch}) {
  const clearListenerActionRef = useRef();
  const [clearListenerDialogOpen, setClearListenerDialogOpen] = useState(false);
  const changeSettingsActionRef = useRef();
  const [changeSettingsDialogOpen, setChangeSettingsDialogOpen] = useState(false);
  return (
    <>
      <Menu state={state} trigger="Edit">
        <MenuActionItem state={state}
                        dispatch={dispatch}
                        actionType={'toggleHTMLMode'}>
          Toggle HTML Mode
        </MenuActionItem>
        <MenuActionItem state={state}
                        actionType={'clearListener'}
                        actionRef={clearListenerActionRef}
                        onClick={() => setClearListenerDialogOpen(true)}>
          Clear Listener&hellip;
        </MenuActionItem>
        <MenuSeparator/>
        <MenuActionItem state={state}
                        actionType={'changeSettings'}
                        actionRef={changeSettingsActionRef}
                        onClick={() => setChangeSettingsDialogOpen(true)}>
          Settings&hellip;
        </MenuActionItem>
      </Menu>
      <ClearListenerDialog dispatch={dispatch}
                           actionRef={clearListenerActionRef}
                           dialogOpen={clearListenerDialogOpen}
                           setDialogOpen={setClearListenerDialogOpen}/>
      <ChangeSettingsDialog state={state}
                            dispatch={dispatch}
                            actionRef={changeSettingsActionRef}
                            dialogOpen={changeSettingsDialogOpen}
                            setDialogOpen={setChangeSettingsDialogOpen}/>
    </>
  );
}

function ClearListenerDialog({dispatch, actionRef, dialogOpen, setDialogOpen}) {
  const initialFocusRef = useRef();
  return (
    <Dialog open={dialogOpen}
            onOpenChange={setDialogOpen}
            initialFocus={initialFocusRef}>
      <DialogTitle>
        Clear Listener
      </DialogTitle>
      <DialogDescription>
        Clear listener?
      </DialogDescription>
      <DialogButtons>
        <DialogButton
          onClick={() => {
            setDialogOpen(false);
          }}
        >
          Cancel
        </DialogButton>
        <DialogButton
          ref={initialFocusRef}
          onClick={() => {
            const action = actionRef.current;
            actions.clearListener.exec(dispatch, action);
            setDialogOpen(false);
          }}
        >
          Clear
        </DialogButton>
      </DialogButtons>
    </Dialog>
  );
}

const fontSizes = Array.from({length: 23}, (element, index) => (index + 10) + 'px');

function ChangeSettingsDialog({state, dispatch, actionRef, dialogOpen, setDialogOpen}) {
  const [selectedColorScheme, setSelectedColorScheme] = useState(state.colorScheme);
  const [selectedFontSize, setSelectedFontSize] = useState(state.fontSize);
  return (
    <Dialog open={dialogOpen}
            onOpenChange={setDialogOpen}>
      <DialogTitle>
        Settings
      </DialogTitle>
      <form>
        <p>Color Scheme:</p>
        <RadioGroup name="colorScheme"
                    values={['light', 'dark']}
                    valueToLabel={value => value === 'light' ? 'Light Mode' : 'Dark Mode'}
                    selectedValue={selectedColorScheme}
                    setSelectedValue={setSelectedColorScheme}/>
        <hr/>
        <p>
          <label htmlFor="fontSize">Font Size: </label>
          <select id="fontSize"
                  name="fontSize"
                  value={selectedFontSize}
                  onChange={event => setSelectedFontSize(event.target.value)}>
            {fontSizes.map(fontSize =>
              <option key={fontSize} value={fontSize}>
                {fontSize}
              </option>
            )}
          </select>
        </p>
        <DialogButtons>
          <DialogButton
            onClick={() => {
              setSelectedColorScheme(state.colorScheme);
              setSelectedFontSize(state.fontSize);
              setDialogOpen(false);
            }}
          >
            Cancel
          </DialogButton>
          <DialogButton
            type="submit"
            onClick={event => {
              event.preventDefault();
              const action = copyInstance(actionRef.current, {
                colorScheme: selectedColorScheme,
                fontSize: selectedFontSize
              });
              actions.changeSettings.exec(dispatch, action);
              setDialogOpen(false);
            }}
          >
            Apply
          </DialogButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}

/************/
/* EvalMenu */
/************/

function EvalMenu({state, dispatch}) {
  const restartEvaluatorActionRef = useRef();
  const [restartEvaluatorDialogOpen, setRestartEvaluatorDialogOpen] = useState(false);
  return (
    <>
      <Menu state={state} trigger="Eval">
        <MenuActionItem state={state}
                        dispatch={dispatch}
                        actionType={'evaluateForm'}>
          Evaluate Form
        </MenuActionItem>
        <MenuActionItem state={state}
                        dispatch={dispatch}
                        actionType={'loadBuffer'}>
          Load Buffer
        </MenuActionItem>
        <MenuSeparator/>
        <MenuActionItem state={state}
                        dispatch={dispatch}
                        actionType={'abortEvaluation'}>
          Abort Evaluation
        </MenuActionItem>
        <MenuActionItem state={state}
                        actionType={'restartEvaluator'}
                        actionRef={restartEvaluatorActionRef}
                        onClick={() => setRestartEvaluatorDialogOpen(true)}>
          Restart Evaluator&hellip;
        </MenuActionItem>
      </Menu>
      <RestartEvaluatorDialog state={state}
                              dispatch={dispatch}
                              actionRef={restartEvaluatorActionRef}
                              dialogOpen={restartEvaluatorDialogOpen}
                              setDialogOpen={setRestartEvaluatorDialogOpen}/>
    </>
  );
}

function RestartEvaluatorDialog({state, dispatch, actionRef, dialogOpen, setDialogOpen}) {
  const initialFocusRef = useRef();
  const [selectedEvaluator, setSelectedEvaluator] = useState(state.selectedEvaluator);
  return (
    <Dialog open={dialogOpen}
            onOpenChange={setDialogOpen}
            initialFocus={initialFocusRef}>
      <DialogTitle>
        Restart Evaluator
      </DialogTitle>
      <form>
        <p>Evaluator:</p>
        <RadioGroup name="evaluator"
                    values={Array.from(evaluators.keys())}
                    valueToLabel={value => evaluators.get(value)}
                    selectedValue={selectedEvaluator}
                    setSelectedValue={setSelectedEvaluator}/>
        <DialogButtons>
          <DialogButton
            onClick={() => {
              setSelectedEvaluator(state.selectedEvaluator);
              setDialogOpen(false);
            }}
          >
            Cancel
          </DialogButton>
          <DialogButton
            ref={initialFocusRef}
            type="submit"
            onClick={event => {
              event.preventDefault();
              const action = copyInstance(actionRef.current, {
                selectedEvaluator: selectedEvaluator
              });
              actions.restartEvaluator.exec(dispatch, action);
              setDialogOpen(false);
            }}
          >
            Restart
          </DialogButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}

/************/
/* ViewMenu */
/************/

function ViewMenu({state, dispatch}) {
  return (
    <Menu state={state} trigger="View">
      <MenuActionItem state={state}
                      dispatch={dispatch}
                      actionType={'selectPreviousWindow'}>
        Select Previous Window
      </MenuActionItem>
      <MenuActionItem state={state}
                      dispatch={dispatch}
                      actionType={'selectNextWindow'}>
        Select Next Window
      </MenuActionItem>
      <MenuActionItem state={state}
                      dispatch={dispatch}
                      actionType={'toggleMaximizedState'}>
        Toggle Maximized State
      </MenuActionItem>
      <MenuSeparator/>
      <MenuActionItem state={state}
                      dispatch={dispatch}
                      actionType={'deleteThisWindow'}>
        Delete This Window
      </MenuActionItem>
      <MenuActionItem state={state}
                      dispatch={dispatch}
                      actionType={'deleteOtherWindows'}>
        Delete Other Windows
      </MenuActionItem>
      <MenuActionItem state={state}
                      dispatch={dispatch}
                      actionType={'splitWindowVertically'}>
        Split Window Vertically
      </MenuActionItem>
      <MenuActionItem state={state}
                      dispatch={dispatch}
                      actionType={'splitWindowHorizontally'}>
        Split Window Horizontally
      </MenuActionItem>
    </Menu>
  );
}

/**************/
/* BufferMenu */
/**************/

function BufferMenu({state, dispatch}) {
  return (
    <Menu state={state} trigger="Buffers">
      <MenuRadioGroup value={state.windows.get(state.selectedWindowId).bufferId}
                      onValueChange={value => dispatch({type: 'switchBuffer', windowId: state.selectedWindowId, bufferId: value})}>
        {Array.from(state.buffers.values()).map(buffer =>
          <MenuRadioItem key={buffer.id} value={buffer.id}>
            {buffer.bufferMenuEntry()}
          </MenuRadioItem>
        )}
      </MenuRadioGroup>
    </Menu>
  );
}

/************/
/* HelpMenu */
/************/

function HelpMenu({state}) {
  return (
    <Menu state={state} trigger="Help">
      <MenuLinkItem href="https://evlambda.org">
        Home
      </MenuLinkItem>
      <MenuLinkItem href="https://evlambda.org/ide/contents/toc.php">
        Contents
      </MenuLinkItem>
      <MenuLinkItem href="https://evlambda.org/changelog.php">
        Changelog
      </MenuLinkItem>
      <MenuLinkItem href="https://evlambda.org/contact.php">
        Contact
      </MenuLinkItem>
      <MenuLinkItem href="https://evlambda.org/my-account/login.php">
        My Account
      </MenuLinkItem>
      <MenuSeparator/>
      <MenuLinkItem href="https://evlambda.org/gitweb/gitweb.cgi?p=evlambda.git">
        Git Repository
      </MenuLinkItem>
      <MenuLinkItem href="https://discourse.evlambda.org">
        Discussions
      </MenuLinkItem>
      <MenuLinkItem href="https://discourse.evlambda.org/issues">
        Issues
      </MenuLinkItem>
      <MenuSeparator/>
      <MenuLinkItem href="https://evlambda.org/cookie-policy.php">
        Cookie Policy
      </MenuLinkItem>
      <MenuLinkItem href="https://evlambda.org/privacy-policy.php">
        Privacy Policy
      </MenuLinkItem>
      <MenuLinkItem href="https://evlambda.org/terms-of-service.php">
        Terms of Service
      </MenuLinkItem>
      <MenuLinkItem href="https://evlambda.org/credits.php">
        Credits
      </MenuLinkItem>
      <MenuSeparator/>
      <MenuLinkItem href="/ide/bom.html">
        Bill of Materials
      </MenuLinkItem>
    </Menu>
  );
}

/**************/
/* IDEInfobar */
/**************/

function IDEInfobar({state}) {
  return (
    <Box
      sx={{
        flex: '0 0 auto'
      }}
    >
      <Infobar>
        <InfobarItem>
          {state.selectedEvaluator}
        </InfobarItem>
      </Infobar>
    </Box>
  );
}

/************/
/* MainArea */
/************/

function MainArea({state, dispatch}) {
  const windows = Array.from(state.windows.values());
  const nGridColumns = state.maximizedState ? 1 : nGridDivisions(windows, nHorizontalSplits);
  const nGridRows = state.maximizedState ? 1 : nGridDivisions(windows, nVerticalSplits);
  const gridTemplateColumns = Array(nGridColumns).fill('1fr').join(' ');
  const gridTemplateRows = Array(nGridRows).fill('1fr').join(' ');
  return (
    <Box
      sx={{
        flex: '1 0 auto',
        display: 'grid',
        gridTemplateColumns: gridTemplateColumns,
        gridTemplateRows: gridTemplateRows,
        // create a one pixel border above, below, and between windows
        backgroundColor: 'border',
        padding: '1px 0',
        gap: '1px'
      }}
    >
      {windows.map(window =>
        <IDEWindow key={window.id + '.' + window.bufferId} state={state} dispatch={dispatch} window={window} nGridColumns={nGridColumns} nGridRows={nGridRows}/>
      )}
    </Box>
  );
}

function nHorizontalSplits(string) {
  let n = 0;
  for (const char of string) if (char === 'L' || char === 'R') n++;
  return n;
}

function nVerticalSplits(string) {
  let n = 0;
  for (const char of string) if (char === 'T' || char === 'B') n++;
  return n;
}

function nGridDivisions(windows, nSplits) {
  return Math.pow(2, windows.map(window => window.position).map(nSplits).reduce((x, y) => Math.max(x, y), 0));
}

/*************/
/* IDEWindow */
/*************/

function IDEWindow({state, dispatch, window, nGridColumns, nGridRows}) {
  let sx;
  if (state.maximizedState) {
    if (window.id === state.selectedWindowId) {
      sx = {
        gridColumn: '1 / 2',
        gridRow: '1 / 2',
        display: 'flex',
        flexDirection: 'column'
      };
    } else {
      sx = {
        gridColumn: '1 / 2',
        gridRow: '1 / 2',
        display: 'none'
      };
    }
  } else {
    sx = {
      ...gridArea(window.position, nGridColumns, nGridRows),
      display: 'flex',
      flexDirection: 'column'
    };
  }
  return (
    <Box sx={sx}>
      <IDEBufferView state={state} dispatch={dispatch} window={window}/>
      <IDEStatusbar state={state} window={window}/>
    </Box>
  );
}

function gridArea(position, nGridColumns, nGridRows) {
  // top-left corner = (x0, y0)
  // bottom-right corner = (x1, y1)
  let x0 = 0;
  let y0 = 0;
  let x1 = nGridColumns;
  let y1 = nGridRows;
  for (const char of position) {
    switch (char) {
      case 'T':
        y1 = y0 + (y1 - y0) / 2;
        break;
      case 'B':
        y0 = y0 + (y1 - y0) / 2;
        break;
      case 'L':
        x1 = x0 + (x1 - x0) / 2;
        break;
      case 'R':
        x0 = x0 + (x1 - x0) / 2;
        break;
    }
  }
  return {
    gridColumnStart: x0 + 1,
    gridColumnEnd: x1 + 1,
    gridRowStart: y0 + 1,
    gridRowEnd: y1 + 1
  };
}

/*****************/
/* IDEBufferView */
/*****************/

function IDEBufferView({state, dispatch, window}) {
  function onFocus() {
    document.defaultView.dispatchEvent(new CustomEvent('selectWindow', {detail: {windowId: window.id, focus: false}}));
  }
  if (window.htmlMode) {
    return (
      <Box
        onFocus={onFocus}
        sx={{
          flex: '1 0 auto',
          backgroundColor: 'background'
        }}
      >
        <HTMLViewer state={state} window={window}/>
      </Box>
    );
  } else {
    return (
      <Box
        onFocus={onFocus}
        sx={{
          flex: '1 0 auto',
          backgroundColor: 'background',
          // keep CodeMirror focus outline inside buffer view
          padding: '1px'
        }}
      >
        <TextEditor state={state} dispatch={dispatch} window={window}/>
      </Box>
    );
  }
}

/****************/
/* IDEStatusbar */
/****************/

function IDEStatusbar({state, window}) {
  return (
    <Box
      onClick={() => document.defaultView.dispatchEvent(new CustomEvent('selectWindow', {detail: {windowId: window.id, focus: true}}))}
      sx={{
        flex: '0 0 auto'
      }}
    >
      <Statusbar selected={window.id === state.selectedWindowId}>
        {state.buffers.get(window.bufferId).statusbarMessage()}
      </Statusbar>
    </Box>
  );
}

/**************/
/* BottomArea */
/**************/

function BottomArea({state}) {
  return (
    <Box
      sx={{
        flex: '0 0 auto',
        backgroundColor: 'background',
        // keep CodeMirror focus outline inside bottom area
        padding: '1px'
      }}
    >
      <Minibuffer state={state}/>
    </Box>
  );
}

/******************/
/* Initialization */
/******************/

const rootElement = document.getElementById('root');

createInitialState()
  .then(state => {
    createRoot(rootElement).render(<IDE initialLightPalette={lightPalette} initialDarkPalette={darkPalette} initialState={state}/>);
  })
  .catch(error => {
    rootElement.innerHTML = `<p>The application failed to initialize: ${htmlEscape(error.message)}</p>`;
  });
