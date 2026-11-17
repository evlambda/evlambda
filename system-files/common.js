// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

/******************/
/* Event Handlers */
/******************/

window.addEventListener('load', () => {
  const formElements = document.getElementsByClassName('form');
  for (const formElement of formElements) {
    if (formElement.nodeName === 'SPAN') {
      formElement.addEventListener('mouseenter', (event) => {
        event.target.classList.add('selected');
      });
      formElement.addEventListener('mouseleave', (event) => {
        event.target.classList.remove('selected');
      });
      formElement.addEventListener('click', (event) => {
        let form = event.target.innerText;
        if (form.startsWith('> ')) {
          form = form.substring(2);
        }
        if (form.endsWith('\u23CE')) {
          form = form.substring(0, form.length - 1);
        }
        navigator.clipboard.writeText(form);
      });
    }
  }
});

window.addEventListener('focus', () => {
  window.parent.dispatchEvent(new CustomEvent('selectWindow', {detail: {windowId: parseInt(window.frameElement.id.substring(6)), focus: false}}));
});

const mac = navigator.platform.startsWith("Mac");

const hotkeys = [
  {ctrl: !mac, shift: false, alt: false, meta: mac, key: 's'},
  {ctrl: true, shift: false, alt: !mac, meta: mac, key: 'h'},
  {ctrl: true, shift: false, alt: !mac, meta: mac, key: 'e'},
  {ctrl: true, shift: false, alt: !mac, meta: mac, key: 'l'},
  {ctrl: true, shift: false, alt: !mac, meta: mac, key: 'ArrowLeft'},
  {ctrl: true, shift: false, alt: !mac, meta: mac, key: 'ArrowRight'},
  {ctrl: true, shift: false, alt: !mac, meta: mac, key: 'm'}
];

window.addEventListener('keydown', event => {
  for (const {key, ctrl, shift, alt, meta} of hotkeys) {
    if (event.key === key && event.ctrlKey === ctrl && event.shiftKey === shift && event.altKey === alt && event.metaKey === meta) {
      window.parent.dispatchEvent(new CustomEvent('iframeKeydown', {detail: event}));
      event.preventDefault();
      break;
    }
  }
});

/***********/
/* MathJax */
/***********/

const origin = document.location.origin;

window.MathJax = {
  options: {
    skipHtmlTags: {'[-]': ['code']}
  },
  loader: {
    load: ['[tex]/texhtml', '[tex]/mathtools']
  },
  tex: {
    packages: {'[+]': ['texhtml', 'mathtools']},
    allowTexHTML: true,
    inlineMath: {'[+]': [['$', '$']]},
    macros: {
      code: ['<tex-html><code>#1</code></tex-html>', 1],
      mlvar: ['\\textit{#1}', 1],
      metavar: ['\\langle\\textrm{#1}\\rangle', 1],
      var: '\\mlvar{var}',
      obj: '\\mlvar{obj}',
      arg: '\\mlvar{arg}',
      env: '\\mlvar{env}',
      lexenv: '\\mlvar{lexenv}',
      dynenv: '\\mlvar{dynenv}',
      ns: '\\mlvar{ns}',
      vbind: '\\rightarrow_\\textrm{v}',
      vbinding: ['\\code{#1}\\vbind\\code{#2}', 2],
      fbind: '\\rightarrow_\\textrm{f}',
      fbinding: ['\\code{#1}\\fbind\\code{#2}', 2],
      object: '\\mlvar{object}',
      void: '\\mlvar{void}',
      boolean: '\\mlvar{boolean}',
      number: '\\mlvar{number}',
      character: '\\mlvar{character}',
      string: '\\mlvar{string}',
      symbol: '\\mlvar{symbol}',
      keyword: '\\mlvar{keyword}',
      variable: '\\mlvar{variable}',
      list: '\\mlvar{list}',
      emptylist: '\\mlvar{empty-list}',
      cons: '\\mlvar{cons}',
      vector: '\\mlvar{vector}',
      function: '\\mlvar{function}',
      primitivefunction: '\\mlvar{primitive-function}',
      closure: '\\mlvar{closure}'
    }
  },
  output: {
    //font: 'mathjax-newcm',
    font: 'mathjax-stix2',
    fontPath: origin + '/ide/%%FONT%%-font',
    displayAlign: 'left',
    displayIndent: '2em',
    displayOverflow: 'linebreak',
    linebreaks: {
      inline: true
    }
  }
};

(function () {
  var script = document.createElement('script');
  script.src = origin + '/ide/mathjax/tex-chtml-nofont.js';
  script.defer = true;
  document.head.appendChild(script);
})();
