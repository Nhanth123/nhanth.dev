import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UTTERANCES_ORIGIN,
  UTTERANCES_SCRIPT_SRC,
  DEFAULT_UTTERANCES_REPO,
  DEFAULT_UTTERANCES_ISSUE_TERM,
  DEFAULT_UTTERANCES_LABEL,
  resolveUtterancesTheme,
  buildUtterancesScriptAttributes,
  mountUtterances,
  syncUtterancesTheme,
  createUtterancesController,
} from '../src/lib/utterances.ts';

function createFakeScript() {
  const attrs = new Map();
  return {
    tagName: 'SCRIPT',
    async: false,
    src: '',
    attrs,
    setAttribute(key, value) {
      attrs.set(key, String(value));
    },
    getAttribute(key) {
      return attrs.get(key) ?? null;
    },
  };
}

function createFakeIframe() {
  const messages = [];
  const loadListeners = new Set();
  return {
    messages,
    contentWindow: {
      postMessage(payload, targetOrigin) {
        messages.push({ payload, targetOrigin });
      },
    },
    addEventListener(event, cb) {
      if (event === 'load') loadListeners.add(cb);
    },
    removeEventListener(event, cb) {
      if (event === 'load') loadListeners.delete(cb);
    },
    triggerLoad() {
      for (const cb of [...loadListeners]) cb();
    },
  };
}

function createFakeContainer() {
  const children = [];
  let iframe = null;
  return {
    children,
    get firstChild() {
      return children[0] ?? null;
    },
    appendChild(node) {
      children.push(node);
      return node;
    },
    querySelector(selector) {
      return selector === 'iframe.utterances-frame' ? iframe : null;
    },
    setIframe(nextIframe) {
      iframe = nextIframe;
    },
  };
}

test('resolveUtterancesTheme maps dark to github-dark and all other values to github-light', () => {
  assert.equal(resolveUtterancesTheme('dark'), 'github-dark');
  assert.equal(resolveUtterancesTheme('light'), 'github-light');
  assert.equal(resolveUtterancesTheme(undefined), 'github-light');
  assert.equal(resolveUtterancesTheme(null), 'github-light');
  assert.equal(resolveUtterancesTheme(''), 'github-light');
  assert.equal(resolveUtterancesTheme('sepia'), 'github-light');
});

test('buildUtterancesScriptAttributes builds pinned Utterances attributes and omits empty label', () => {
  const withLabel = buildUtterancesScriptAttributes(
    {
      repo: DEFAULT_UTTERANCES_REPO,
      issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM,
      label: DEFAULT_UTTERANCES_LABEL,
    },
    'dark'
  );
  assert.deepEqual(withLabel, {
    src: UTTERANCES_SCRIPT_SRC,
    repo: 'Nhanth123/nhanth.dev',
    'issue-term': 'pathname',
    theme: 'github-dark',
    crossorigin: 'anonymous',
    label: 'comment',
  });

  const withoutLabel = buildUtterancesScriptAttributes(
    { repo: DEFAULT_UTTERANCES_REPO, issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM, label: '  ' },
    'light'
  );
  assert.equal('label' in withoutLabel, false);
  assert.equal(withoutLabel.theme, 'github-light');
});

test('mountUtterances injects async client script once and skips duplicate mounts', () => {
  const container = createFakeContainer();
  const config = {
    repo: DEFAULT_UTTERANCES_REPO,
    issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM,
    label: DEFAULT_UTTERANCES_LABEL,
  };

  const first = mountUtterances(container, config, 'light', createFakeScript);
  assert.equal(first, true);
  assert.equal(container.children.length, 1);

  const script = container.children[0];
  assert.equal(script.async, true);
  assert.equal(script.src, UTTERANCES_SCRIPT_SRC);
  assert.equal(script.getAttribute('repo'), 'Nhanth123/nhanth.dev');
  assert.equal(script.getAttribute('issue-term'), 'pathname');
  assert.equal(script.getAttribute('label'), 'comment');
  assert.equal(script.getAttribute('theme'), 'github-light');
  assert.equal(script.getAttribute('crossorigin'), 'anonymous');

  const second = mountUtterances(container, config, 'dark', createFakeScript);
  assert.equal(second, false);
  assert.equal(container.children.length, 1);
});

test('syncUtterancesTheme no-ops safely before iframe exists and posts set-theme when ready', () => {
  const container = createFakeContainer();
  assert.equal(syncUtterancesTheme(container, 'dark'), false);

  const iframe = createFakeIframe();
  container.setIframe(iframe);

  assert.equal(syncUtterancesTheme(container, 'dark'), true);
  assert.deepEqual(iframe.messages, [
    { payload: { type: 'set-theme', theme: 'github-dark' }, targetOrigin: UTTERANCES_ORIGIN },
  ]);
});

test('createUtterancesController syncs on theme change, re-syncs on late iframe load, and cleans up on destroy', () => {
  const container = createFakeContainer();
  let theme = 'light';
  let notifyThemeChange = null;
  let themeDisconnected = false;
  let notifyIframeMounted = null;
  let iframeObserverDisconnected = false;

  const controller = createUtterancesController({
    container,
    config: {
      repo: DEFAULT_UTTERANCES_REPO,
      issueTerm: DEFAULT_UTTERANCES_ISSUE_TERM,
      label: DEFAULT_UTTERANCES_LABEL,
    },
    getTheme: () => theme,
    createScriptElement: createFakeScript,
    observeTheme: (cb) => {
      notifyThemeChange = cb;
      return () => {
        themeDisconnected = true;
      };
    },
    observeIframeMount: (_container, cb) => {
      notifyIframeMounted = cb;
      return () => {
        iframeObserverDisconnected = true;
      };
    },
  });

  // Toggle theme before iframe has mounted/loaded
  theme = 'dark';
  notifyThemeChange();

  // Iframe mounts and finishes loading -> should immediately receive latest theme ('github-dark')
  const iframe = createFakeIframe();
  container.setIframe(iframe);
  notifyIframeMounted(iframe);
  iframe.triggerLoad();

  assert.deepEqual(iframe.messages, [
    { payload: { type: 'set-theme', theme: 'github-dark' }, targetOrigin: UTTERANCES_ORIGIN },
  ]);

  // Subsequent toggle updates iframe directly
  theme = 'light';
  notifyThemeChange();
  assert.equal(iframe.messages.length, 2);
  assert.deepEqual(iframe.messages[1], {
    payload: { type: 'set-theme', theme: 'github-light' },
    targetOrigin: UTTERANCES_ORIGIN,
  });

  // Destroy disconnects both observers and removes iframe load listener
  controller.destroy();
  assert.equal(themeDisconnected, true);
  assert.equal(iframeObserverDisconnected, true);

  iframe.triggerLoad();
  assert.equal(iframe.messages.length, 2);
});
