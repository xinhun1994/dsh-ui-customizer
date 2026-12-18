// @AI-Begin mR2wZ 20261023 DSH
/**
 * dsh-ui-customizer 离线自测：不启动 DSH、不连浏览器。
 *
 *   1. 清单 / bundle patch / 导出形状；
 *   2. Client 半在假 `window.__ModuleLoader__` 中被求值：注册的 id、注入服务、
 *      zh/en 字典键集一致、面板与侧栏注册参数；
 *   3. Host 半用假 Cordis 上下文挂载，覆盖默认读取、字段钳制、上传（PNG 魔数）、
 *      图片服务、删除图片、非法载荷拒绝、非回环请求拒绝；
 *   4. AI 标记成对与 ID 唯一。
 */
// @AI-End mR2wZ 20261023 DSH

// @AI-Begin nS8kD 20261023 DSH
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const failures = [];
let checks = 0;

/**
 * Record one assertion.
 * @param label - assertion name.
 * @param run - assertion callback.
 */
function check(label, run) {
  checks += 1;
  try {
    run();
  } catch (error) {
    failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Record one async assertion.
 * @param label - assertion name.
 * @param run - async assertion callback.
 */
async function checkAsync(label, run) {
  checks += 1;
  try {
    await run();
  } catch (error) {
    failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Build a fake Node request backed by a real readable stream.
 * @param options - method, url, JSON body, headers and remote address.
 * @returns the fake request.
 */
function makeRequest(options = {}) {
  const method = options.method ?? 'GET';
  const url = options.url ?? '/';
  const payload = options.body === undefined ? null : Buffer.from(JSON.stringify(options.body), 'utf8');
  const stream = new Readable({
    read() {
      if (payload !== null) this.push(payload);
      this.push(null);
    },
  });
  stream.method = method;
  stream.url = url;
  stream.headers = { host: '127.0.0.1:49390', 'content-type': 'application/json', ...(options.headers ?? {}) };
  stream.socket = { remoteAddress: options.address ?? '127.0.0.1' };
  return stream;
}

/**
 * Build a fake Node response capturing status / headers / body.
 * @returns the fake response.
 */
function makeResponse() {
  return {
    status: 0,
    headers: {},
    body: Buffer.alloc(0),
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
    },
    end(chunk) {
      if (chunk !== undefined) this.body = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    },
  };
}
// @AI-End nS8kD 20261023 DSH

// @AI-Begin pT4yB 20261023 DSH
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const patchText = readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8');
check('manifest name', () => assert.equal(manifest.name, 'dsh-ui-customizer'));
check('manifest client platform', () => assert.equal(manifest.dsh.client.platform, 'web'));
check('manifest patch file exists', () => assert.ok(existsSync(path.join(ROOT, manifest.dsh.bundle.patch))));
check('patch inserts ui-customizer', () => {
  assert.match(patchText, /- id: ui-customizer/);
  assert.match(patchText, /name: 'dsh-ui-customizer'/);
});

const { apply: hostApply, inject: hostInject } = await import(pathToFileURL(path.join(ROOT, 'index.js')).href);
check('host exports apply', () => assert.equal(typeof hostApply, 'function'));
check('host injects webServer', () => assert.deepEqual(hostInject, ['webServer']));

const home = mkdtempSync(path.join(tmpdir(), 'dsh-ui-customizer-'));
process.env.DSH_HOME = home;
const routes = [];
const mockCtx = {
  webServer: {
    register(route) {
      routes.push(route);
      return () => {};
    },
  },
  effect(run) {
    return run();
  },
};
hostApply(mockCtx, { dataDir: path.join(home, 'ui-customizer'), maxImageBytes: 1024 * 1024 });
check('host registers four routes', () => assert.equal(routes.length, 4));
check('host routes cover settings/images/media/health', () => {
  const paths = routes.map((route) => `${route.kind}:${route.path}`);
  assert.deepEqual(paths.sort(), [
    'exact:/api/dsh-ui-customizer/health',
    'exact:/api/dsh-ui-customizer/images',
    'exact:/api/dsh-ui-customizer/settings',
    'prefix:/api/dsh-ui-customizer/media',
  ]);
});

/**
 * Dispatch one fake request through the registered route table.
 * @param method - HTTP method.
 * @param url - request URL.
 * @param body - optional JSON body.
 * @param address - remote address (defaults to loopback).
 * @returns the fake response.
 */
async function dispatch(method, url, body, address) {
  const pathname = new URL(url, 'http://127.0.0.1').pathname;
  const route = routes
    .filter((candidate) => (candidate.kind === 'exact' ? pathname === candidate.path : pathname === candidate.path || pathname.startsWith(`${candidate.path}/`)))
    .sort((left, right) => (left.kind === 'exact' ? -1 : 0) - (right.kind === 'exact' ? -1 : 0))[0];
  assert.ok(route !== undefined, `no route for ${method} ${url}`);
  const response = makeResponse();
  await route.handler(makeRequest({ method, url, body, address }), response);
  return response;
}

/**
 * Parse one JSON response body.
 * @param response - fake response.
 * @returns the parsed payload.
 */
function jsonOf(response) {
  return JSON.parse(response.body.toString('utf8'));
}
// @AI-End pT4yB 20261023 DSH

// @AI-Begin qU9eF 20261023 DSH
await checkAsync('settings default read', async () => {
  const response = await dispatch('GET', '/api/dsh-ui-customizer/settings');
  assert.equal(response.status, 200);
  const payload = jsonOf(response);
  assert.equal(payload.ok, true);
  assert.equal(payload.settings.version, 2);
  assert.equal(payload.settings.enabled, true);
  assert.equal(payload.settings.background.fit, 'cover');
  assert.equal(payload.settings.background.dim, 20);
  assert.equal(payload.settings.background.panelOpacity, 42);
  assert.equal(payload.settings.title.text, '');
  assert.equal(payload.settings.title.sidebar, true);
  // @AI-Begin kX5yD 20261110 DSH
  assert.equal(payload.settings.workspaces.sortByRecent, true);
  // @AI-End kX5yD 20261110 DSH
  // @AI-Begin cZ7yQ 20261111 DSH
  assert.equal(payload.settings.clarity.enabled, true);
  assert.equal(payload.settings.clarity.level, 'balanced');
  // @AI-End cZ7yQ 20261111 DSH
  assert.deepEqual(payload.images, []);
});

await checkAsync('settings save clamps and sanitises', async () => {
  const response = await dispatch('POST', '/api/dsh-ui-customizer/settings', {
    settings: {
      enabled: false,
      background: {
        color: { light: 'not-a-color', dark: '#123' },
        image: 'bg-doesnotexist',
        opacity: 900,
        blur: -5,
        dim: 500,
        panelOpacity: 12.6,
        fit: 'zigzag',
        position: 'somewhere',
      },
      accent: { enabled: true, light: '#abcdef', dark: 'zzz' },
      title: { text: '  我的\u0000工作台  ', keepSession: 'yes', sidebar: false },
      // @AI-Begin nR4kZ 20261110 DSH
      workspaces: { sortByRecent: false },
      // @AI-End nR4kZ 20261110 DSH
      // @AI-Begin tW4nM 20261111 DSH
      clarity: { enabled: 'yes', level: 'extreme' },
      // @AI-End tW4nM 20261111 DSH
    },
  });
  assert.equal(response.status, 200);
  const payload = jsonOf(response);
  assert.equal(payload.settings.enabled, false);
  assert.equal(payload.settings.background.color.light, '#eef1f7');
  assert.equal(payload.settings.background.color.dark, '#123');
  assert.equal(payload.settings.background.image, '');
  assert.equal(payload.settings.background.opacity, 100);
  assert.equal(payload.settings.background.blur, 0);
  assert.equal(payload.settings.background.dim, 90);
  assert.equal(payload.settings.background.panelOpacity, 12);
  assert.equal(payload.settings.background.fit, 'cover');
  assert.equal(payload.settings.background.position, 'center');
  assert.equal(payload.settings.accent.enabled, true);
  assert.equal(payload.settings.accent.light, '#abcdef');
  assert.equal(payload.settings.accent.dark, '#7c93ff');
  assert.equal(payload.settings.title.text, '我的 工作台');
  assert.equal(payload.settings.title.keepSession, true);
  assert.equal(payload.settings.title.sidebar, false);
  // @AI-Begin mP8tG 20261110 DSH
  assert.equal(payload.settings.workspaces.sortByRecent, false);
  // @AI-End mP8tG 20261110 DSH
  // @AI-Begin pL9xR 20261111 DSH
  assert.equal(payload.settings.clarity.enabled, true);
  assert.equal(payload.settings.clarity.level, 'balanced');
  // @AI-End pL9xR 20261111 DSH
});

// @AI-Begin wS5tY 20261123 Claude Code
await checkAsync('settings drop the legacy tabs field', async () => {
  const response = await dispatch('POST', '/api/dsh-ui-customizer/settings', {
    settings: { tabs: { enabled: false } },
  });
  assert.equal(response.status, 200);
  const payload = jsonOf(response);
  // 旧版遗留的 tabs 字段必须被规范化丢弃，且不再出现在响应里
  assert.equal(Object.prototype.hasOwnProperty.call(payload.settings, 'tabs'), false);
});
// @AI-End wS5tY 20261123 Claude Code

await checkAsync('settings reject non-loopback caller', async () => {
  const response = await dispatch('GET', '/api/dsh-ui-customizer/settings', undefined, '10.1.2.3');
  assert.equal(response.status, 403);
});

/** One valid 1×1 transparent PNG. */
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let uploadedId = '';

await checkAsync('image upload stores a real file', async () => {
  const response = await dispatch('POST', '/api/dsh-ui-customizer/images', {
    name: '测试背景.png',
    dataUrl: `data:image/png;base64,${PNG_BASE64}`,
  });
  assert.equal(response.status, 200);
  const payload = jsonOf(response);
  assert.equal(payload.ok, true);
  assert.equal(payload.images.length, 1);
  uploadedId = payload.images[0].id;
  assert.match(uploadedId, /^bg-[a-z0-9]{6,40}$/);
  assert.equal(payload.image.url, `/api/dsh-ui-customizer/media/${uploadedId}`);
  assert.equal(payload.image.type, 'image/png');
  const files = await readdir(path.join(home, 'ui-customizer', 'images'));
  assert.deepEqual(files, [`${uploadedId}.png`]);
  const settingsFile = JSON.parse(readFileSync(path.join(home, 'ui-customizer', 'settings.json'), 'utf8'));
  assert.equal(settingsFile.images.length, 1);
});

await checkAsync('media route serves bytes with the right type', async () => {
  const response = await dispatch('GET', `/api/dsh-ui-customizer/media/${uploadedId}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers['content-type'], 'image/png');
  assert.equal(response.body.toString('base64'), PNG_BASE64);
});

await checkAsync('media route 404s unknown ids', async () => {
  const response = await dispatch('GET', '/api/dsh-ui-customizer/media/bg-unknown0000');
  assert.equal(response.status, 404);
});

await checkAsync('upload rejects mislabelled content', async () => {
  const response = await dispatch('POST', '/api/dsh-ui-customizer/images', {
    name: 'fake.png',
    dataUrl: `data:image/png;base64,${Buffer.from('not a png').toString('base64')}`,
  });
  assert.equal(response.status, 400);
  assert.match(jsonOf(response).error, /does not match/);
});

await checkAsync('upload rejects SVG data URLs', async () => {
  const response = await dispatch('POST', '/api/dsh-ui-customizer/images', {
    name: 'x.svg',
    dataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`,
  });
  assert.equal(response.status, 400);
});

await checkAsync('selecting the image persists and survives reload', async () => {
  const response = await dispatch('POST', '/api/dsh-ui-customizer/settings', {
    settings: { background: { image: uploadedId }, title: { text: '背景测试' } },
  });
  assert.equal(response.status, 200);
  assert.equal(jsonOf(response).settings.background.image, uploadedId);
  const readBack = await dispatch('GET', '/api/dsh-ui-customizer/settings');
  assert.equal(jsonOf(readBack).settings.background.image, uploadedId);
  assert.equal(jsonOf(readBack).settings.title.text, '背景测试');
});

await checkAsync('deleting the image clears the active background', async () => {
  const response = await dispatch('DELETE', `/api/dsh-ui-customizer/images?id=${uploadedId}`);
  assert.equal(response.status, 200);
  const payload = jsonOf(response);
  assert.deepEqual(payload.images, []);
  assert.equal(payload.settings.background.image, '');
  assert.equal(existsSync(path.join(home, 'ui-customizer', 'images', `${uploadedId}.png`)), false);
});

await checkAsync('health route answers', async () => {
  const response = await dispatch('GET', '/api/dsh-ui-customizer/health');
  assert.equal(response.status, 200);
  const payload = jsonOf(response);
  assert.equal(payload.ok, true);
  assert.equal(payload.plugin, 'dsh-ui-customizer');
  assert.equal(payload.imageCount, 0);
});

await checkAsync('legacy v1 settings migrate to readable wallpaper defaults', async () => {
  const legacyHome = mkdtempSync(path.join(tmpdir(), 'dsh-ui-customizer-v1-'));
  const legacyDir = path.join(legacyHome, 'ui-customizer');
  await mkdir(path.join(legacyDir, 'images'), { recursive: true });
  writeFileSync(path.join(legacyDir, 'settings.json'), JSON.stringify({
    version: 1,
    settings: {
      version: 1,
      enabled: true,
      background: {
        color: { light: '#eef1f7', dark: '#15171d' },
        image: '',
        fit: 'cover',
        position: 'center',
        opacity: 100,
        blur: 0,
        dim: 35,
        panelOpacity: 62,
      },
      accent: { enabled: false, light: '#4a6cf7', dark: '#7c93ff' },
      title: { text: '', keepSession: true },
    },
    images: [],
  }, null, 2), 'utf8');
  const legacyRoutes = [];
  const legacyCtx = {
    webServer: {
      register(route) {
        legacyRoutes.push(route);
        return () => {};
      },
    },
    effect(run) {
      return run();
    },
  };
  hostApply(legacyCtx, { dataDir: legacyDir, maxImageBytes: 1024 * 1024 });
  const route = legacyRoutes.find((candidate) => candidate.path === '/api/dsh-ui-customizer/settings');
  const response = makeResponse();
  await route.handler(makeRequest({ method: 'GET', url: '/api/dsh-ui-customizer/settings' }), response);
  const payload = jsonOf(response);
  assert.equal(payload.settings.version, 2);
  assert.equal(payload.settings.background.panelOpacity, 42);
  assert.equal(payload.settings.background.dim, 20);
  assert.equal(payload.settings.title.sidebar, true);
  rmSync(legacyHome, { recursive: true, force: true });
});
// @AI-End qU9eF 20261023 DSH

// @AI-Begin rV6nH 20261023 DSH
/** Fake React surface: the client half only needs createElement at definition time. */
const reactStub = {
  createElement: (...args) => ({ args }),
  useState: () => [undefined, () => {}],
  useEffect: () => {},
  useRef: () => ({ current: null }),
  useLayoutEffect: () => {},
};
const registered = { id: '', factory: null };
let localeDictionaries = null;
let mainRegistration = null;
let sidebarRegistration = null;
globalThis.window = {
  __ModuleLoader__: {
    load(registration) {
      registered.id = registration.id;
      registered.factory = registration.factory;
    },
  },
  localStorage: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  },
  setTimeout,
  clearTimeout,
};
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ ok: true, settings: {}, images: [] }),
});
globalThis.document = undefined;

const clientModule = await import(pathToFileURL(path.join(ROOT, 'client.js')).href);
void clientModule;
check('client registers expected bundle id', () => assert.equal(registered.id, 'dsh-ui-customizer'));
check('client factory returned a plugin', () => assert.equal(typeof registered.factory, 'function'));

// @AI-Begin fY7pQ 20261111 DSH
const plugin = registered.factory((name) => {
  if (name === 'react-dom') return { createPortal: (element, host) => ({ element, host }) };
  assert.equal(name, 'react');
  return reactStub;
});
// @AI-End fY7pQ 20261111 DSH
// @AI-Begin hV2qM 20261123 Claude Code
check('client injects slots/locale/theme', () => assert.deepEqual(plugin.inject, ['slots', 'locale', 'theme']));
// @AI-End hV2qM 20261123 Claude Code

const fakeCtx = {
  effect(run) {
    return run();
  },
  get: () => undefined,
  on: () => () => {},
  locale: {
    register(namespace, dictionaries) {
      localeDictionaries = { namespace, dictionaries };
      return () => {};
    },
    bind: () => (key, params) => (params === undefined ? key : key),
  },
  slots: {
    inject() {},
    register(options) {
      return options;
    },
  },
  theme: undefined,
};
plugin.apply(fakeCtx);
await new Promise((resolve) => setTimeout(resolve, 20));

check('client locale namespace', () => assert.equal(localeDictionaries.namespace, 'dsh-ui-customizer'));
check('client dictionary key sets match', () => {
  const zhKeys = Object.keys(localeDictionaries.dictionaries.zh).sort();
  const enKeys = Object.keys(localeDictionaries.dictionaries.en).sort();
  assert.deepEqual(enKeys, zhKeys);
  assert.ok(zhKeys.length >= 70, `expected at least 70 keys, got ${zhKeys.length}`);
});
check('client fills every interpolation placeholder consistently', () => {
  for (const [key, value] of Object.entries(localeDictionaries.dictionaries.zh)) {
    const zhSlots = [...value.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]).sort();
    const enValue = localeDictionaries.dictionaries.en[key];
    const enSlots = [...enValue.matchAll(/\{([a-zA-Z]+)\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(enSlots, zhSlots, `placeholder mismatch on ${key}`);
  }
});
void mainRegistration;
void sidebarRegistration;
// @AI-End rV6nH 20261023 DSH

// @AI-Begin pL6wF 20261110 DSH
const orderHelpers = plugin.__orderHelpers;
check('client exposes the workspace order helpers', () => {
  assert.equal(typeof orderHelpers.desiredWorkspaceOrder, 'function');
  assert.equal(typeof orderHelpers.workspaceMoveSequence, 'function');
});

/** Two Workspace fixtures with one Session each. */
const orderFixtures = [
  { workspaceId: 'ws-old', sessionIds: ['s-old'] },
  { workspaceId: 'ws-new', sessionIds: ['s-new'] },
  { workspaceId: 'ws-idle', sessionIds: ['s-blank', 's-archived'] },
];
const orderSessions = {
  's-old': { updatedAt: 1000 },
  's-new': { updatedAt: 5000 },
  's-blank': { updatedAt: 9000, blank: true },
  's-archived': { updatedAt: 9500 },
};
const orderArchived = new Set(['s-archived']);

check('workspace order puts the latest task first and skips archived rows', () => {
  assert.deepEqual(
    orderHelpers.desiredWorkspaceOrder(orderFixtures, orderSessions, orderArchived),
    ['ws-idle', 'ws-new', 'ws-old'],
  );
});

check('workspace order keeps the current order on equal activity', () => {
  const tied = [
    { workspaceId: 'ws-a', sessionIds: ['s-a'] },
    { workspaceId: 'ws-b', sessionIds: ['s-b'] },
  ];
  assert.deepEqual(
    orderHelpers.desiredWorkspaceOrder(tied, { 's-a': { updatedAt: 7 }, 's-b': { updatedAt: 7 } }, new Set()),
    ['ws-a', 'ws-b'],
  );
});

check('workspace move sequence is empty for an identical order', () => {
  assert.deepEqual(orderHelpers.workspaceMoveSequence(['a', 'b', 'c'], ['a', 'b', 'c']), []);
});

check('workspace move sequence places the newest workspace first', () => {
  assert.deepEqual(orderHelpers.workspaceMoveSequence(['a', 'b', 'c'], ['c', 'a', 'b']), [
    { workspaceId: 'c', beforeWorkspaceId: 'a' },
  ]);
});

check('workspace move sequence sinks a workspace to the end', () => {
  assert.deepEqual(orderHelpers.workspaceMoveSequence(['a', 'b', 'c'], ['b', 'c', 'a']), [
    { workspaceId: 'b', beforeWorkspaceId: 'a' },
    { workspaceId: 'c', beforeWorkspaceId: 'a' },
  ]);
});

check('workspace move sequence ignores ids the host does not have', () => {
  assert.deepEqual(orderHelpers.workspaceMoveSequence(['a', 'b'], ['c', 'a', 'b']), []);
});

check('workspace move sequence reproduces a full reversal', () => {
  const moves = orderHelpers.workspaceMoveSequence(['a', 'b', 'c'], ['c', 'b', 'a']);
  assert.deepEqual(moves, [
    { workspaceId: 'c', beforeWorkspaceId: 'a' },
    { workspaceId: 'b', beforeWorkspaceId: 'a' },
  ]);
});
// @AI-End pL6wF 20261110 DSH

// @AI-Begin kP9rT 20261123 Claude Code
// 页签功能已整体移除，源码中不得再残留相关标识
check('client no longer ships the tab strip', () => {
  const source = readFileSync(path.join(ROOT, 'client.js'), 'utf8');
  assert.doesNotMatch(source, /ViewTabs|TABS_KEY|dui-tab|ui-customizer-tabs/);
});

// 中英字典都不得再提供页签相关文案键
check('locale dictionaries no longer carry tab keys', () => {
  for (const dictionary of [localeDictionaries.dictionaries.zh, localeDictionaries.dictionaries.en]) {
    const keys = Object.keys(dictionary);
    assert.equal(keys.includes('section.tabs'), false);
    assert.equal(keys.includes('tabs.enabled'), false);
  }
});
// @AI-End kP9rT 20261123 Claude Code

// @AI-Begin zW6kR 20261111 DSH
const clarityHelpers = plugin.__clarityHelpers;

/**
 * Minimal complete settings fixture for the clarity guard.
 * @param overrides - nested overrides for background / clarity.
 * @returns a complete settings object.
 */
function claritySettings(overrides = {}) {
  return {
    version: 2,
    enabled: true,
    background: {
      color: { light: '#eef1f7', dark: '#15171d' },
      image: 'bg-test0001',
      fit: 'cover',
      position: 'center',
      opacity: 100,
      blur: 0,
      dim: 0,
      panelOpacity: 20,
      ...(overrides.background ?? {}),
    },
    accent: { enabled: false, light: '#4a6cf7', dark: '#7c93ff' },
    title: { text: '', keepSession: true, sidebar: true },
    workspaces: { sortByRecent: true },
    clarity: { enabled: true, level: 'balanced', ...(overrides.clarity ?? {}) },
  };
}

/** A deliberately unreadable wallpaper sample: near-black tones under a light base. */
const darkWallpaper = {
  low: { r: 2, g: 2, b: 2 },
  mid: { r: 8, g: 8, b: 8 },
  high: { r: 14, g: 14, b: 14 },
  meanLuminance: 0.002,
  spread: 0.003,
};

/**
 * Read the alpha out of one CSS colour.
 * @param value - `rgb(...)` or `rgba(...)`.
 * @returns alpha in 0..1.
 */
function alphaOf(value) {
  const match = /rgba\([^)]*,\s*([\d.]+)\)/.exec(value);
  return match === null ? 1 : Number(match[1]);
}

check('client exposes the clarity helpers', () => {
  for (const name of ['contrastRatio', 'summarizePixels', 'minimumSurfaceAlpha', 'buildClarityPlan', 'buildTokenPairs']) {
    assert.equal(typeof clarityHelpers[name], 'function', `missing ${name}`);
  }
});

check('clarity summarises a pixel buffer into tone percentiles', () => {
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 255,
    255, 255, 255, 255,
    128, 128, 128, 255,
    0, 0, 0, 255,
  ]);
  const sample = clarityHelpers.summarizePixels(pixels);
  assert.ok(sample !== null);
  assert.ok(sample.low.r < 20, `low ${sample.low.r}`);
  assert.ok(sample.high.r > 235, `high ${sample.high.r}`);
  assert.ok(sample.spread > 0.8, `spread ${sample.spread}`);
});

check('clarity raises panel opacity when the wallpaper fights the labels', () => {
  const plan = clarityHelpers.buildClarityPlan(claritySettings(), darkWallpaper);
  assert.equal(plan.active, true);
  assert.equal(plan.analyzed, true);
  assert.ok(plan.requiredAlpha > 0.2, `expected a raised alpha, got ${plan.requiredAlpha}`);
  assert.ok(plan.alpha > plan.userAlpha);
  assert.equal(plan.raised, true);
});

check('clarity never lowers a user opacity', () => {
  const sample = { ...darkWallpaper, low: { r: 128, g: 128, b: 128 }, mid: { r: 128, g: 128, b: 128 }, high: { r: 128, g: 128, b: 128 } };
  const plan = clarityHelpers.buildClarityPlan(claritySettings({ background: { panelOpacity: 90 } }), sample);
  assert.ok(plan.alpha >= 0.9, `alpha ${plan.alpha}`);
});

check('clarity switch turns the guard off', () => {
  const plan = clarityHelpers.buildClarityPlan(claritySettings({ clarity: { enabled: false } }), darkWallpaper);
  assert.equal(plan.active, false);
  assert.equal(plan.alpha, 0.2);
});

check('clarity protects conservatively before the wallpaper is measured', () => {
  const plan = clarityHelpers.buildClarityPlan(claritySettings(), null);
  assert.equal(plan.active, true);
  assert.equal(plan.analyzed, false);
  assert.ok(plan.alpha >= 0.55, `alpha ${plan.alpha}`);
});

check('clarity token pairs carry the raised surface alpha', () => {
  const plan = clarityHelpers.buildClarityPlan(claritySettings(), darkWallpaper);
  const pairs = clarityHelpers.buildTokenPairs(claritySettings(), plan);
  assert.ok(alphaOf(pairs['--dsw-alias-bg-base'].light) >= 0.55);
  assert.ok(alphaOf(pairs['--dsw-alias-bg-base'].dark) >= 0.55);
});
// @AI-End zW6kR 20261111 DSH

// @AI-Begin sW3pK 20261023 DSH
check('client declares panel id, sidebar order and title observer', () => {
  const source = readFileSync(path.join(ROOT, 'client.js'), 'utf8');
  assert.match(source, /PANEL_ID = 'ui-customizer'/);
  assert.match(source, /name: 'main',\s*\n\s*key: PANEL_ID/);
  assert.match(source, /name: 'sidebar\.panellist',\s*\n\s*id: PANEL_ID,\s*\n\s*order: 30/);
  assert.match(source, /new MutationObserver/);
  assert.match(source, /overrideTokens\('dsh-ui-customizer'/);
  assert.match(source, /body::before/);
  assert.match(source, /data-dsh-ui-customizer/);
});

check('client projects the title onto the sidebar brand slot', () => {
  const source = readFileSync(path.join(ROOT, 'client.js'), 'utf8');
  assert.match(source, /BRAND_SLOT_SELECTOR = '\[data-slot="sidebar\.brand\.name"\]'/);
  assert.match(source, /data-dsh-ui-customizer-brand/);
  assert.match(source, /data-dui-brand-text/);
  assert.match(source, /function applyBrandTitle\(settings\)/);
  assert.match(source, /title\.sidebar/);
  assert.match(source, /deepseek HARNESS 字标/);
});

/**
 * Scan one file for balanced, unique AI markers.
 * @param file - absolute path.
 */
function assertMarkers(file) {
  const text = readFileSync(file, 'utf8');
  // @AI-Begin jB7xN 20261123 Claude Code
  // 工具名接受 1~2 个英文单词（DSH、Claude Code 等），换执行方后校验不会空转
  const begins = [...text.matchAll(/@AI-Begin ([A-Za-z0-9]{5}) (\d{8}) ([A-Za-z][A-Za-z]*(?: [A-Za-z]+)?)/g)];
  const ends = [...text.matchAll(/@AI-End ([A-Za-z0-9]{5}) (\d{8}) ([A-Za-z][A-Za-z]*(?: [A-Za-z]+)?)/g)];
  // @AI-End jB7xN 20261123 Claude Code
  assert.equal(begins.length, ends.length, `${path.basename(file)}: begin/end count differ`);
  assert.ok(begins.length > 0, `${path.basename(file)}: no markers`);
  const beginIds = new Set();
  for (const [, id] of begins) {
    assert.ok(!beginIds.has(id), `${path.basename(file)}: duplicate marker id ${id}`);
    beginIds.add(id);
  }
  for (const [, id] of ends) {
    assert.ok(beginIds.has(id), `${path.basename(file)}: end without begin ${id}`);
  }
  for (const [, id, date] of begins) {
    assert.match(date, /^2026\d{4}$/);
    assert.equal(id.length, 5);
  }
  // @AI-Begin uQ3vL 20261123 Claude Code
  // 同一个 id 的 Begin 与 End 必须使用相同的日期与工具名
  const beginMeta = new Map();
  for (const [, id, date, tname] of begins) {
    beginMeta.set(id, `${date} ${tname}`);
  }
  for (const [, id, date, tname] of ends) {
    const expected = beginMeta.get(id);
    if (expected !== undefined && `${date} ${tname}` !== expected) {
      assert.fail(`${path.basename(file)}: end marker ${id} metadata "${date} ${tname}" differs from begin "${expected}"`);
    }
  }
  // @AI-End uQ3vL 20261123 Claude Code
}

check('AI markers are balanced and unique', () => {
  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg']) {
    assertMarkers(path.join(ROOT, file));
  }
});
// @AI-End sW3pK 20261023 DSH

// @AI-Begin tX5mC 20261023 DSH
rmSync(home, { recursive: true, force: true });
if (failures.length > 0) {
  console.error(`dsh-ui-customizer smoke: ${failures.length} failure(s)`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`dsh-ui-customizer smoke: ok (${checks} checks)`);
// @AI-End tX5mC 20261023 DSH
