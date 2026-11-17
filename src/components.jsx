// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import {
  useEffect,
  useEffectEvent,
  useRef
} from 'react';

import {
  formatForDisplay
} from '@tanstack/react-hotkeys';

import {
  styled
} from '@mui/system';

import {
  default as Box
} from '@mui/system/Box';

import {
  Check as CheckIcon
} from '@mui/icons-material';

import {
  Button as BUIButton
} from '@base-ui/react/button';

import {
  Menubar as BUIMenubar
} from '@base-ui/react/menubar';

import {
  Menu as BUIMenu
} from '@base-ui/react/menu';

import {
  Dialog as BUIDialog
} from '@base-ui/react/dialog';

import {
  actions
} from './state.js';

/**********/
/* Button */
/**********/

const StyledBUIButton = styled(BUIButton)(({theme, type}) => ({
  border: `1px solid ${theme.palette.border}`,
  padding: '3px 5px',
  backgroundColor: type === 'submit' ? theme.palette.highEmphasis : theme.palette.lowEmphasis,
  color: type === 'submit' ? theme.palette.onHighEmphasis : theme.palette.onLowEmphasis
}));

export function Button({children, ...otherProps}) {
  return (
    <StyledBUIButton {...otherProps}>
      {children}
    </StyledBUIButton>
  );
}

/***********/
/* Menubar */
/***********/

const StyledBUIMenubar = styled(BUIMenubar)(({theme}) => ({
  padding: '3px',
  backgroundColor: theme.palette.barBackground,
  display: 'flex',
  flexDirection: 'row',
  gap: '10px'
}));

export function Menubar({children}) {
  return (
    <StyledBUIMenubar>
      {children}
    </StyledBUIMenubar>
  );
}

const StyledBUIMenuTrigger = styled(BUIMenu.Trigger)(({theme}) => ({
  flex: '0 0 auto',
  outline: 'none',
  padding: '0 5px',
  backgroundColor: theme.palette.barBackground,
  color: theme.palette.onBarBackground,
  '&:hover': {
    backgroundColor: theme.palette.highEmphasis,
    color: theme.palette.onHighEmphasis
  }
}));

const StyledBUIMenuPopup = styled(BUIMenu.Popup)(({theme}) => ({
  outline: 'none',
  boxShadow: `0 0 0 1px ${theme.palette.border}`,
  padding: '3px',
  backgroundColor: theme.palette.background
}));

export function Menu({state, trigger, children}) {
  function onOpenChange(open, eventDetails) {
    //console.log(`${Date.now()} ${open} ${eventDetails.reason}`);
    if (!open && !['list-navigation', 'sibling-open'].includes(eventDetails.reason)) {
      // give the focus back to the selected window
      const element = document.getElementById('window' + state.selectedWindowId);
      if (element) {
        element.focus();
      }
    }
  }
  return (
    <BUIMenu.Root onOpenChange={onOpenChange}>
      <StyledBUIMenuTrigger>
        {trigger}
      </StyledBUIMenuTrigger>
      <BUIMenu.Portal>
        <BUIMenu.Positioner>
          <StyledBUIMenuPopup>
            {children}
          </StyledBUIMenuPopup>
        </BUIMenu.Positioner>
      </BUIMenu.Portal>
    </BUIMenu.Root>
  );
}

const StyledBUIMenuItem = styled(BUIMenu.Item)(({theme}) => ({
  outline: 'none',
  padding: '3px 5px',
  backgroundColor: theme.palette.background,
  color: theme.palette.onBackground,
  '&[data-highlighted]': {
    backgroundColor: theme.palette.highEmphasis,
    color: theme.palette.onHighEmphasis
  },
  '&[data-disabled]': {
    backgroundColor: theme.palette.background,
    color: theme.palette.disabled
  },
  display: 'flex',
  flexDirection: 'row'
}));

export function MenuItem({disabled, hint, onClick, children}) {
  return (
    <StyledBUIMenuItem disabled={disabled} onClick={onClick} closeOnClick={true}>
      <Box>
        {children}
      </Box>
      {hint &&
       <Box
         sx={{
           marginLeft: 'auto',
           paddingLeft: '20px'
         }}
       >
         {hint}
       </Box>
      }
    </StyledBUIMenuItem>
  );
}

export function MenuActionItem({state, dispatch, actionType, actionRef, onClick, children}) {
  const {init, exec, shortcut} = actions[actionType];
  const action = init(state);
  if (actionRef) {
    actionRef.current = action;
  }
  const disabled = action === null;
  const hint = shortcut && formatForDisplay(shortcut);
  const onClick2 = onClick || (() => exec(dispatch, action));
  return (
    <MenuItem disabled={disabled} hint={hint} onClick={onClick2}>
      {children}
    </MenuItem>
  );
}

export function MenuRadioGroup({value, onValueChange, children}) {
  return (
    <BUIMenu.RadioGroup value={value} onValueChange={onValueChange}>
      {children}
    </BUIMenu.RadioGroup>
  );
}

const StyledBUIMenuRadioItem = styled(BUIMenu.RadioItem)(({theme}) => ({
  outline: 'none',
  padding: '3px 5px',
  backgroundColor: theme.palette.background,
  color: theme.palette.onBackground,
  '&[data-highlighted]': {
    backgroundColor: theme.palette.highEmphasis,
    color: theme.palette.onHighEmphasis
  },
  '&[data-disabled]': {
    backgroundColor: theme.palette.background,
    color: theme.palette.disabled
  },
  display: 'grid',
  gridTemplateColumns: '16px 1fr',
  gap: '5px'
}));

export function MenuRadioItem({disabled, value, children}) {
  return (
    <StyledBUIMenuRadioItem disabled={disabled} value={value} closeOnClick={true}>
      <BUIMenu.RadioItemIndicator sx={{gridColumnStart: 1}}>
        <CheckIcon sx={{fontSize: '16px'}}/>
      </BUIMenu.RadioItemIndicator>
      <Box sx={{gridColumnStart: 2}}>
        {children}
      </Box>
    </StyledBUIMenuRadioItem>
  );
}

const StyledBUIMenuLinkItem = styled(BUIMenu.LinkItem)(({theme}) => ({
  display: 'block',
  outline: 'none',
  padding: '3px 5px',
  backgroundColor: theme.palette.background,
  color: theme.palette.onBackground,
  '&[data-highlighted]': {
    backgroundColor: theme.palette.highEmphasis,
    color: theme.palette.onHighEmphasis
  },
  textDecoration: 'none'
}));

export function MenuLinkItem({href, children}) {
  return (
    <StyledBUIMenuLinkItem href={href} target="_blank" closeOnClick={true}>
      {children}
    </StyledBUIMenuLinkItem>
  );
}

const StyledBUIMenuSeparator = styled(BUIMenu.Separator)(({theme}) => ({
  margin: '4px 0',
  height: '1px',
  backgroundColor: theme.palette.divider
}));

export function MenuSeparator() {
  return (
    <StyledBUIMenuSeparator/>
  );
}

/**********/
/* Dialog */
/**********/

const StyledBUIDialogBackdrop = styled(BUIDialog.Backdrop)(({theme}) => ({
  position: 'fixed',
  inset: 0,
  backgroundColor: theme.palette.scrim
}));

const StyledBUIDialogPopup = styled(BUIDialog.Popup)(({theme}) => ({
  position: 'fixed',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%,-50%)',
  padding: '1em',
  backgroundColor: theme.palette.background,
  color: theme.palette.onBackground
}));

export function Dialog({open, onOpenChange, initialFocus, children}) {
  return (
    <BUIDialog.Root open={open} onOpenChange={onOpenChange}>
      <BUIDialog.Portal>
        <StyledBUIDialogBackdrop/>
        <StyledBUIDialogPopup initialFocus={initialFocus}>
          {children}
        </StyledBUIDialogPopup>
      </BUIDialog.Portal>
    </BUIDialog.Root>
  );
}

export function DialogTitle({children}) {
  return (
    <BUIDialog.Title>
      {children}
    </BUIDialog.Title>
  );
}

export function DialogDescription({children}) {
  return (
    <BUIDialog.Description>
      {children}
    </BUIDialog.Description>
  );
}

export function DialogButtons({children}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'row',
        justifyContent: 'end',
        gap: '10px'
      }}
    >
      {children}
    </Box>
  );
}

export function DialogButton({children, ...otherProps}) {
  return (
    <Button
      {...otherProps}
      sx={{
        flex: '0 0 auto'
      }}
    >
      {children}
    </Button>
  );
}

/***********/
/* Infobar */
/***********/

const StyledInfobarRoot = styled('div')(({theme}) => ({
  padding: '3px',
  backgroundColor: theme.palette.barBackground,
  display: 'flex',
  flexDirection: 'row',
  gap: '10px'
}));

export function Infobar({children}) {
  return (
    <StyledInfobarRoot>
      {children}
    </StyledInfobarRoot>
  );
}

const StyledInfobarItem = styled('div')(({theme}) => ({
  flex: '0 0 auto',
  padding: '0 5px',
  backgroundColor: theme.palette.highEmphasis,
  color: theme.palette.onHighEmphasis
}));

export function InfobarItem({children}) {
  return (
    <StyledInfobarItem>
      {children}
    </StyledInfobarItem>
  );
}

/*************/
/* Statusbar */
/*************/

const StyledStatusbarRoot = styled('div')(({theme, selected}) => ({
  padding: '3px 5px',
  backgroundColor: selected ? theme.palette.highEmphasis : theme.palette.lowEmphasis,
  color: selected ? theme.palette.onHighEmphasis : theme.palette.onLowEmphasis
}));

export function Statusbar({selected, children}) {
  return (
    <StyledStatusbarRoot selected={selected}>
      {children}
    </StyledStatusbarRoot>
  );
}

/**************/
/* HTMLViewer */
/**************/

export function HTMLViewer({state, window}) {
  const currentState = useEffectEvent(() => state);
  const currentWindow = useEffectEvent(() => window);
  useEffect(() => {
    let ignore = false;
    let urls = [];
    function loadIframe() {
      const state = currentState();
      const window = currentWindow();
      const buffer = state.buffers.get(window.bufferId);
      buffer
        .htmlContents(state, window.id)
        .then(urls => {
          if (!ignore) {
            iframeRef.current.src = urls[0] + '#scrollintoview';
          } else {
            urls.map(URL.revokeObjectURL);
          }
        });
    }
    loadIframe();
    return () => {
      ignore = true;
      urls.map(URL.revokeObjectURL);
    };
  }, []);
  const colorScheme = state.colorScheme;
  useEffect(() => {
    const html = iframeRef.current.contentDocument.getElementsByTagName('html')[0];
    html.className = colorScheme;
  }, [colorScheme]);
  const fontSize = state.fontSize;
  useEffect(() => {
    const html = iframeRef.current.contentDocument.getElementsByTagName('html')[0];
    html.style.fontSize = fontSize;
  }, [fontSize]);
  const iframeRef = useRef();
  return (
    <Box
      ref={iframeRef}
      component="iframe"
      id={'window' + window.id}
      sx={{
        border: 'none',
        width: '100%',
        height: '100%'
      }}
    />
  );
}
