/**
 * Client half of the `dsh-ui-customizer` bundle.
 *
 * Registers one global sidebar entry plus the matching `main` panel, and — even
 * when the panel is closed — applies the saved appearance to the shell:
 *
 *   - background colour: alias tokens are re-derived per colour scheme and
 *     stacked through `ctx.theme.overrideTokens`, so light/dark keep working;
 *   - background image: a fixed `body::before` layer under the app frame, with
 *     fill / opacity / blur / scrim controls; panels become translucent through
 *     the same token layer when an image is active;
 *   - page title: a MutationObserver rewrites `document.title`, keeping the
 *     session title suffix when the user asks for it.
 *
 * Every visible string goes through the Client locale service and every marker
 * colour is a `--dsw-alias-*` / `--dsw-specific-*` theme token.
 */
window.__ModuleLoader__.load({
  id: 'dsh-ui-customizer',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    // @AI-Begin aC6mK 20261023 DSH
    /** Locale namespace owned by this plugin. */
    const NS = 'dsh-ui-customizer';
    /** Sidebar entry id and `main` panel key: the shell pairs them by id. */
    const PANEL_ID = 'ui-customizer';
    /** Host routes consumed by the panel. */
    const API = {
      settings: '/api/dsh-ui-customizer/settings',
      images: '/api/dsh-ui-customizer/images',
      media: '/api/dsh-ui-customizer/media',
    };
    /** Product title the shell uses when no session title is shown. */
    const PRODUCT_TITLE = 'DeepSeek Harness';
    /** localStorage key holding the last applied settings, for a first-paint preview. */
    const CACHE_KEY = 'dsh-ui-customizer:settings';
    /** Root attribute that scopes every injected backdrop rule. */
    const ROOT_ATTR = 'data-dsh-ui-customizer';
    /** Root attribute that turns on the sidebar brand-title replacement. */
    const BRAND_ATTR = 'data-dsh-ui-customizer-brand';
    /** Attribute carrying the replacement text on the sidebar brand-name slot. */
    const BRAND_TEXT_ATTR = 'data-dui-brand-text';
    /** Semantic hook the sidebar renders around the brand wordmark. */
    const BRAND_SLOT_SELECTOR = '[data-slot="sidebar.brand.name"]';
    /** Id of the injected stylesheet, so a reload cannot stack copies. */
    const STYLE_ID = 'dsh-ui-customizer-style';
    /** Debounce before a panel edit is written to the Host. */
    const SAVE_DELAY_MS = 450;
    /** Built-in appearance defaults; mirrors the Host normaliser. */
    const DEFAULT_SETTINGS = {
      version: 2,
      enabled: true,
      background: {
        color: { light: '#eef1f7', dark: '#15171d' },
        image: '',
        fit: 'cover',
        position: 'center',
        opacity: 100,
        blur: 0,
        dim: 20,
        panelOpacity: 42,
      },
      accent: { enabled: false, light: '#4a6cf7', dark: '#7c93ff' },
      title: { text: '', keepSession: true, sidebar: true },
      // @AI-Begin zK9pV 20261110 DSH
      workspaces: { sortByRecent: true },
      // @AI-End zK9pV 20261110 DSH
      // @AI-Begin c7Kq2 20261111 DSH
      clarity: { enabled: true, level: 'balanced' },
      // @AI-End c7Kq2 20261111 DSH
    };

    // @AI-Begin tR5wB 20261111 DSH
    /** Clarity levels exposed by the panel: WCAG AA and the enhanced AAA ratio. */
    const CLARITY_LEVELS = ['balanced', 'strict'];
    /** Contrast target per clarity level (body-text ratio). */
    const CLARITY_TARGETS = { balanced: 4.5, strict: 7 };
    /** Root attribute that scopes the automatic clarity-protection rules. */
    const CLARITY_ATTR = 'data-dui-clarity';
    /** Wallpaper tone samples keyed by image id; `null` means "could not be read". */
    const claritySamples = new Map();
    /** Wallpaper id currently being decoded and measured. */
    let clarityAnalyzing = '';
    /** localStorage key mirroring the clarity guard, so an older Host that drops the field still remembers it. */
    const CLARITY_KEY = 'dsh-ui-customizer:clarity';
    // @AI-End tR5wB 20261111 DSH

    /** One-click palettes shown at the top of the panel. */
    const PRESETS = [
      { id: 'default', light: '#eef1f7', dark: '#15171d', accentOn: false, accentLight: '#4a6cf7', accentDark: '#7c93ff' },
      { id: 'ocean', light: '#e6f0fa', dark: '#0f1a26', accentOn: true, accentLight: '#1f7ad4', accentDark: '#5aa9ff' },
      { id: 'sakura', light: '#fbeff4', dark: '#241419', accentOn: true, accentLight: '#d9557d', accentDark: '#f08fb0' },
      { id: 'forest', light: '#eaf4ea', dark: '#122018', accentOn: true, accentLight: '#2f8a5b', accentDark: '#66c295' },
      { id: 'dusk', light: '#ececf6', dark: '#14122a', accentOn: true, accentLight: '#6a5acd', accentDark: '#a99bff' },
      { id: 'mono', light: '#f0f0f2', dark: '#111113', accentOn: true, accentLight: '#3f3f46', accentDark: '#d4d4d8' },
    ];

    /** Fill modes exposed by the panel. */
    const FIT_OPTIONS = ['cover', 'contain', 'tile'];
    /** Background positions exposed by the panel. */
    const POSITION_OPTIONS = ['center', 'top', 'bottom', 'left', 'right'];
    // @AI-End aC6mK 20261023 DSH

    // @AI-Begin bD9nP 20261023 DSH
    /** Simplified Chinese copy (key-set source of truth). */
    const zh = {
      'panel.label': '界面定制',
      'panel.title': '界面定制',
      'panel.subtitle': '换背景、加背景图、改页面标题。设置保存在本机，刷新后保持。',
      'status.loading': '读取配置…',
      'status.ready': '已保存',
      'status.dirty': '未保存',
      'status.saving': '保存中…',
      'status.error': '读取失败：{error}',
      'status.saveError': '保存失败：{error}',
      'status.off': '已关闭换肤',
      'status.retry': '重试',
      'action.reset': '重置全部',
      'action.resetArmed': '再次点击确认重置',
      'section.preset': '主题预设',
      'section.presetHint': '一键换一套底色和强调色；背景图片不受影响。',
      'preset.default': '原生',
      'preset.ocean': '海盐',
      'preset.sakura': '樱粉',
      'preset.forest': '森林',
      'preset.dusk': '暮紫',
      'preset.mono': '素墨',
      'section.color': '背景颜色',
      'section.colorHint': '浅色 / 深色模式分别生效；文字与边界颜色按底色亮度自动适配。',
      'color.light': '浅色模式底色',
      'color.dark': '深色模式底色',
      'section.accent': '强调色',
      'section.accentHint': '按钮、选中态与链接高亮使用的颜色；关闭则跟随主题。',
      'accent.enable': '自定义强调色',
      'accent.light': '浅色模式强调色',
      'accent.dark': '深色模式强调色',
      'section.image': '背景图片',
      'section.imageHint': '支持 PNG / JPEG / WebP / GIF，单张不超过 12 MB；图片垫在界面之下。',
      'image.none': '还没有背景图',
      'image.upload': '上传图片',
      'image.uploading': '上传中…',
      'image.apply': '设为背景',
      'image.applied': '使用中',
      'image.delete': '删除这张图片',
      'image.deleteArmed': '再次点击确认删除',
      'image.clear': '移除背景图',
      'image.fit': '填充方式',
      'fit.cover': '铺满裁切',
      'fit.contain': '完整显示',
      'fit.tile': '平铺',
      'image.position': '对齐位置',
      'pos.center': '居中',
      'pos.top': '顶部',
      'pos.bottom': '底部',
      'pos.left': '左侧',
      'pos.right': '右侧',
      'image.opacity': '图片不透明度',
      'image.blur': '图片模糊',
      'image.dim': '遮罩浓度',
      'image.panelOpacity': '面板不透明度',
      'image.panelOpacityHint': '100% 时面板完全遮住背景图；调低可看到图片。',
      'image.dimHint': '在图片上叠一层当前底色，保证前景文字可读。',
      'section.title': '页面标题',
      'section.titleHint': '同时用于窗口标题（任务栏 / 浏览器标签页）和左上角侧栏标题；留空恢复默认「{product}」。',
      'title.text': '标题文字',
      'title.placeholder': '例如：我的 DeepSeek Harness',
      'title.keepSession': '保留会话标题',
      'title.keepSessionHint': '开启时窗口标题显示为「标题 — 当前会话名」。',
      'title.sidebar': '替换左上角侧栏标题',
      'title.sidebarHint': '开启后左上角的 deepseek HARNESS 字标会换成上面的标题文字。',
      'title.sessionPlaceholder': '会话标题',
      'title.preview': '窗口标题：{value}',
      'title.previewSidebar': '侧栏标题：{value}',
      'title.reset': '恢复默认标题',
      // @AI-Begin aN4wF 20261110 DSH
      'section.workspaces': '工作区排序',
      'section.workspacesHint': '侧栏「工作区」按各自最近一次任务的活动时间从新到旧排列；与手动拖拽共用同一份工作区顺序。',
      'workspaces.sortByRecent': '按最近任务时间排序',
      'workspaces.sortByRecentHint': '关闭后保持当前顺序、不再自动调整；重新开启后下一次任务活动会再次排序。',
      // @AI-End aN4wF 20261110 DSH
      // @AI-Begin gB6tY 20261111 DSH
      'section.clarity': '自动清晰度保护',
      'section.clarityHint': '按背景图的明暗自动提高面板不透明度，并给文字加一圈同底色描边，保证标题与正文在图片上依然清晰。',
      'clarity.enable': '自动清晰度保护',
      'clarity.enableHint': '只会提高面板不透明度，不会调低你手动设置的值；图片较暗、不影响阅读时保持原样。',
      'clarity.level': '保护强度',
      'clarity.level.balanced': '标准（正文 4.5:1）',
      'clarity.level.strict': '严格（正文 7:1）',
      'clarity.status.noImage': '未设置背景图，无需保护。',
      'clarity.status.off': '已关闭；背景图可能影响文字与标题的对比度。',
      'clarity.status.analyzing': '正在分析背景图…（分析完成前按保守值保护）',
      'clarity.status.raised': '检测到背景图会影响可读性：面板不透明度已从 {from}% 自动提升到 {to}%，文字与标题保持清晰。',
      'clarity.status.ok': '当前背景图下 {alpha}% 的面板不透明度已满足 {target}:1 对比度，未做额外调整。',
      // @AI-End gB6tY 20261111 DSH
      'section.off': '当前已关闭换肤',
      'section.offHint': '打开顶部的「启用换肤」后，下面的设置才会应用到界面。',
      'toggle.enable': '启用换肤',
      'error.unknown': '未知错误',
      'error.uploadType': '只支持 PNG / JPEG / WebP / GIF 图片',
      'error.uploadSize': '图片超过 12 MB，请换一张小一点的',
      'footer.hint': '设置只存在这台机器上；换肤对所有已打开的 DSH 页面生效。',
      'aria.imageCard': '背景图 {name}',
    };

    /** English copy mirroring every key in {@link zh}. */
    const en = {
      'panel.label': 'UI customizer',
      'panel.title': 'UI customizer',
      'panel.subtitle': 'Change the background, add a wallpaper, and rename the page title. Settings stay on this device.',
      'status.loading': 'Loading settings…',
      'status.ready': 'Saved',
      'status.dirty': 'Unsaved',
      'status.saving': 'Saving…',
      'status.error': 'Load failed: {error}',
      'status.saveError': 'Save failed: {error}',
      'status.off': 'Theme override off',
      'status.retry': 'Retry',
      'action.reset': 'Reset everything',
      'action.resetArmed': 'Click again to confirm reset',
      'section.preset': 'Presets',
      'section.presetHint': 'One click swaps the base colour and accent; the wallpaper is kept.',
      'preset.default': 'Native',
      'preset.ocean': 'Ocean',
      'preset.sakura': 'Sakura',
      'preset.forest': 'Forest',
      'preset.dusk': 'Dusk',
      'preset.mono': 'Mono',
      'section.color': 'Background colour',
      'section.colorHint': 'Applied separately in light and dark mode; label and border colours adapt to the base luminance.',
      'color.light': 'Light-mode background',
      'color.dark': 'Dark-mode background',
      'section.accent': 'Accent',
      'section.accentHint': 'Used by primary buttons, selection and links; turn it off to follow the theme.',
      'accent.enable': 'Custom accent',
      'accent.light': 'Light-mode accent',
      'accent.dark': 'Dark-mode accent',
      'section.image': 'Wallpaper',
      'section.imageHint': 'PNG / JPEG / WebP / GIF, up to 12 MB; the image sits below the app surface.',
      'image.none': 'No wallpaper yet',
      'image.upload': 'Upload image',
      'image.uploading': 'Uploading…',
      'image.apply': 'Use as wallpaper',
      'image.applied': 'In use',
      'image.delete': 'Delete this image',
      'image.deleteArmed': 'Click again to delete',
      'image.clear': 'Remove wallpaper',
      'image.fit': 'Fill mode',
      'fit.cover': 'Cover',
      'fit.contain': 'Contain',
      'fit.tile': 'Tile',
      'image.position': 'Alignment',
      'pos.center': 'Center',
      'pos.top': 'Top',
      'pos.bottom': 'Bottom',
      'pos.left': 'Left',
      'pos.right': 'Right',
      'image.opacity': 'Image opacity',
      'image.blur': 'Image blur',
      'image.dim': 'Scrim',
      'image.panelOpacity': 'Panel opacity',
      'image.panelOpacityHint': '100% hides the wallpaper behind panels; lower it to see the image.',
      'image.dimHint': 'Paints the current base colour over the image so foreground text stays readable.',
      'section.title': 'Page title',
      'section.titleHint': 'Used for the window title (taskbar / browser tab) and the top-left sidebar title; leave empty to restore “{product}”.',
      'title.text': 'Title text',
      'title.placeholder': 'e.g. My DeepSeek Harness',
      'title.keepSession': 'Keep session title',
      'title.keepSessionHint': 'When on, the window title reads “Title — current session”.',
      'title.sidebar': 'Replace the sidebar title',
      'title.sidebarHint': 'When on, the top-left “deepseek HARNESS” wordmark is replaced by the title text above.',
      'title.sessionPlaceholder': 'Session title',
      'title.preview': 'Window title: {value}',
      'title.previewSidebar': 'Sidebar title: {value}',
      'title.reset': 'Restore default title',
      // @AI-Begin bU6rH 20261110 DSH
      'section.workspaces': 'Workspace order',
      'section.workspacesHint': 'Lists sidebar Workspaces newest-task-first, by each group’s latest activity. It edits the same durable order that manual dragging does.',
      'workspaces.sortByRecent': 'Sort by latest task time',
      'workspaces.sortByRecentHint': 'Off keeps the current order and stops re-sorting; turning it back on re-sorts at the next task activity.',
      // @AI-End bU6rH 20261110 DSH
      // @AI-Begin uH5rW 20261111 DSH
      'section.clarity': 'Automatic clarity protection',
      'section.clarityHint': 'Raises the panel opacity from the wallpaper’s own brightness and adds a base-coloured halo behind glyphs, so titles and body text stay crisp over the image.',
      'clarity.enable': 'Automatic clarity protection',
      'clarity.enableHint': 'It only raises panel opacity and never overrides a value you set yourself; a dark wallpaper that already reads well is left alone.',
      'clarity.level': 'Protection strength',
      'clarity.level.balanced': 'Balanced (4.5:1 body text)',
      'clarity.level.strict': 'Strict (7:1 body text)',
      'clarity.status.noImage': 'No wallpaper set, nothing to protect.',
      'clarity.status.off': 'Off — the wallpaper may reduce text and title contrast.',
      'clarity.status.analyzing': 'Measuring the wallpaper… (protected with a conservative value meanwhile)',
      'clarity.status.raised': 'The wallpaper would hurt readability: panel opacity was raised from {from}% to {to}% so text and titles stay crisp.',
      'clarity.status.ok': 'At this wallpaper, {alpha}% panel opacity already meets {target}:1 contrast; nothing was changed.',
      // @AI-End uH5rW 20261111 DSH
      'section.off': 'Theme override is off',
      'section.offHint': 'Turn on “Enable override” at the top to apply the settings below.',
      'toggle.enable': 'Enable override',
      'error.unknown': 'Unknown error',
      'error.uploadType': 'Only PNG / JPEG / WebP / GIF images are accepted',
      'error.uploadSize': 'The image is larger than 12 MB',
      'footer.hint': 'Settings live on this machine and apply to every open DSH page.',
      'aria.imageCard': 'Wallpaper {name}',
    };
    // @AI-End bD9nP 20261023 DSH

    // @AI-Begin cE4rT 20261023 DSH
    /** Translator bound to {@link NS}, replaced once the dictionary registers. */
    let boundTranslate = null;
    /** Client root context captured by {@link apply}. */
    let boundContext = null;

    /**
     * Translate one key through the plugin namespace.
     * @param key - dictionary key.
     * @param params - interpolation values.
     * @returns the localized string, or the key before the dictionary loads.
     */
    function t(key, params) {
      if (boundTranslate === null) return key;
      return params === undefined ? boundTranslate(key) : boundTranslate(key, params);
    }

    /** Panel-facing state shared by the panel component and the appearance layer. */
    let state = {
      phase: 'loading',
      settings: null,
      images: [],
      error: null,
      saving: false,
      saveError: null,
      lastSavedAt: 0,
      uploading: false,
      uploadError: null,
      dirty: false,
    };
    /** Subscribers re-rendered when {@link state} changes. */
    const listeners = new Set();
    /** Local edit revision, used to drop stale save responses. */
    let revision = 0;
    /** Pending debounced save timer. */
    let saveTimer = undefined;
    /** Disposer for the current theme token override layer. */
    let themeDisposer = null;
    /** CSS fragment used when the theme service is unavailable (inline-style fallback). */
    let fallbackTokenCss = '';
    /** Title controller: observer plus the last app title we saw. */
    let titleController = null;
    /** Observer that re-projects the sidebar brand title after React swaps the node. */
    let brandObserver = null;
    /** Microtask guard for the brand observer during streaming mutations. */
    let brandSyncScheduled = false;

    /**
     * Replace the module state and notify subscribers.
     * @param patch - partial state fields.
     */
    function setState(patch) {
      state = { ...state, ...patch };
      for (const listener of listeners) {
        try {
          listener();
        } catch {
          // A broken subscriber must not block the appearance update.
        }
      }
    }

    /**
     * Subscribe the panel to state changes.
     * @param listener - re-render callback.
     * @returns the unsubscribe disposer.
     */
    function subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
    // @AI-End cE4rT 20261023 DSH

    // @AI-Begin dF8wY 20261023 DSH
    /**
     * Fetch one JSON route, normalising HTTP and payload errors into one message.
     * @param url - same-origin route.
     * @param options - optional method and JSON body.
     * @returns the parsed response body.
     * @throws on a non-2xx response or an `ok:false` payload.
     */
    async function requestJson(url, options) {
      const init = {
        method: options !== undefined && typeof options.method === 'string' ? options.method : 'GET',
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      };
      if (options !== undefined && options.body !== undefined) {
        init.headers['content-type'] = 'application/json';
        init.body = JSON.stringify(options.body);
      }
      const response = await fetch(url, init);
      const text = await response.text();
      let payload = null;
      try {
        payload = text === '' ? {} : JSON.parse(text);
      } catch {
        payload = null;
      }
      if (!response.ok || payload === null || payload.ok === false) {
        const message = payload !== null && typeof payload.error === 'string'
          ? payload.error
          : `HTTP ${response.status}`;
        throw new Error(message);
      }
      return payload;
    }

    /**
     * Format one error for display.
     * @param error - thrown value.
     * @returns the message text.
     */
    function errorText(error) {
      if (error instanceof Error && error.message !== '') return error.message;
      return t('error.unknown');
    }

    /**
     * Deep-merge a loose settings payload onto {@link DEFAULT_SETTINGS}.
     * @param input - candidate settings.
     * @returns a fresh, complete settings object.
     */
    function normalizeClientSettings(input) {
      const source = input !== null && typeof input === 'object' ? input : {};
      const background = source.background !== null && typeof source.background === 'object' ? source.background : {};
      const color = background.color !== null && typeof background.color === 'object' ? background.color : {};
      const accent = source.accent !== null && typeof source.accent === 'object' ? source.accent : {};
      const title = source.title !== null && typeof source.title === 'object' ? source.title : {};
      // @AI-Begin cJ2yL 20261110 DSH
      const workspaces = source.workspaces !== null && typeof source.workspaces === 'object' ? source.workspaces : {};
      // @AI-End cJ2yL 20261110 DSH
      // @AI-Begin qF2sT 20261111 DSH
      const clarity = source.clarity !== null && typeof source.clarity === 'object' ? source.clarity : {};
      // @AI-End qF2sT 20261111 DSH
      const colorOr = (value, fallback) => (typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim()) ? value.trim() : fallback);
      const intOr = (value, min, max, fallback) => (typeof value === 'number' && Number.isFinite(value)
        ? Math.min(max, Math.max(min, Math.trunc(value)))
        : fallback);
      const boolOr = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
      return {
        version: 2,
        enabled: boolOr(source.enabled, DEFAULT_SETTINGS.enabled),
        background: {
          color: {
            light: colorOr(color.light, DEFAULT_SETTINGS.background.color.light),
            dark: colorOr(color.dark, DEFAULT_SETTINGS.background.color.dark),
          },
          image: typeof background.image === 'string' ? background.image : '',
          fit: FIT_OPTIONS.includes(background.fit) ? background.fit : DEFAULT_SETTINGS.background.fit,
          position: POSITION_OPTIONS.includes(background.position) ? background.position : DEFAULT_SETTINGS.background.position,
          opacity: intOr(background.opacity, 5, 100, DEFAULT_SETTINGS.background.opacity),
          blur: intOr(background.blur, 0, 40, DEFAULT_SETTINGS.background.blur),
          dim: intOr(background.dim, 0, 90, DEFAULT_SETTINGS.background.dim),
          panelOpacity: intOr(background.panelOpacity, 0, 100, DEFAULT_SETTINGS.background.panelOpacity),
        },
        accent: {
          enabled: boolOr(accent.enabled, DEFAULT_SETTINGS.accent.enabled),
          light: colorOr(accent.light, DEFAULT_SETTINGS.accent.light),
          dark: colorOr(accent.dark, DEFAULT_SETTINGS.accent.dark),
        },
        title: {
          text: typeof title.text === 'string' ? title.text.slice(0, 120) : DEFAULT_SETTINGS.title.text,
          keepSession: boolOr(title.keepSession, DEFAULT_SETTINGS.title.keepSession),
          sidebar: boolOr(title.sidebar, DEFAULT_SETTINGS.title.sidebar),
        },
        // @AI-Begin dG8tM 20261110 DSH
        workspaces: {
          sortByRecent: boolOr(workspaces.sortByRecent, DEFAULT_SETTINGS.workspaces.sortByRecent),
        },
        // @AI-End dG8tM 20261110 DSH
        // @AI-Begin wY6pC 20261111 DSH
        clarity: {
          enabled: boolOr(clarity.enabled, readClarityOverride()?.enabled ?? DEFAULT_SETTINGS.clarity.enabled),
          level: CLARITY_LEVELS.includes(clarity.level)
            ? clarity.level
            : readClarityOverride()?.level ?? DEFAULT_SETTINGS.clarity.level,
        },
        // @AI-End wY6pC 20261111 DSH
      };
    }

    /**
     * Clone one settings object (two nested levels are all this plugin owns).
     * @param input - settings object.
     * @returns an independent copy.
     */
    function cloneSettings(input) {
      return {
        ...input,
        background: {
          ...input.background,
          color: { ...input.background.color },
        },
        accent: { ...input.accent },
        title: { ...input.title },
        // @AI-Begin eQ6wN 20261110 DSH
        workspaces: { ...input.workspaces },
        // @AI-End eQ6wN 20261110 DSH
        // @AI-Begin bV9mE 20261111 DSH
        clarity: { ...input.clarity },
        // @AI-End bV9mE 20261111 DSH
      };
    }
    // @AI-End dF8wY 20261023 DSH

    // @AI-Begin eG2sV 20261023 DSH
    /**
     * Parse one hex colour into RGB channels.
     * @param hex - `#rgb` or `#rrggbb`.
     * @returns RGB object, or black on malformed input.
     */
    function hexToRgb(hex) {
      const value = typeof hex === 'string' ? hex.trim().replace('#', '') : '';
      const expanded = value.length === 3
        ? value.split('').map((part) => part + part).join('')
        : value;
      if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return { r: 0, g: 0, b: 0 };
      return {
        r: parseInt(expanded.slice(0, 2), 16),
        g: parseInt(expanded.slice(2, 4), 16),
        b: parseInt(expanded.slice(4, 6), 16),
      };
    }

    /**
     * Format an RGB object plus alpha as a CSS colour.
     * @param rgb - RGB channels.
     * @param alpha - 0..1 alpha (omitted for 1).
     * @returns the CSS colour string.
     */
    function rgba(rgb, alpha) {
      if (typeof alpha !== 'number' || alpha >= 1) return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      const safe = Math.max(0, Math.min(1, alpha));
      return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(safe.toFixed(3))})`;
    }

    /**
     * Linear mix of two RGB colours.
     * @param from - starting colour.
     * @param to - target colour.
     * @param ratio - 0..1 amount of `to`.
     * @returns the mixed RGB object.
     */
    function mixRgb(from, to, ratio) {
      const amount = Math.max(0, Math.min(1, ratio));
      return {
        r: Math.round(from.r + (to.r - from.r) * amount),
        g: Math.round(from.g + (to.g - from.g) * amount),
        b: Math.round(from.b + (to.b - from.b) * amount),
      };
    }

    /**
     * Relative luminance of one RGB colour (WCAG weights, gamma-corrected).
     * @param rgb - RGB channels.
     * @returns luminance in 0..1.
     */
    function luminance(rgb) {
      const channel = (value) => {
        const scaled = value / 255;
        return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
    }

    // @AI-Begin nL5dA 20261111 DSH
    /**
     * WCAG contrast ratio between two relative luminances.
     * @param a - first luminance (0..1).
     * @param b - second luminance (0..1).
     * @returns the ratio, 1..21.
     */
    function contrastRatio(a, b) {
      const high = Math.max(a, b);
      const low = Math.min(a, b);
      return (high + 0.05) / (low + 0.05);
    }

    /**
     * Summarise one RGBA pixel buffer into tone percentiles. Each percentile keeps
     * the sRGB colour of the pixel sitting at that rank, so the clarity guard can
     * reason about real composite colours instead of luminance alone.
     * @param data - RGBA bytes from `getImageData`.
     * @returns `{ low, mid, high, meanLuminance, spread }`, or null when empty.
     */
    function summarizePixels(data) {
      const samples = [];
      let total = 0;
      for (let index = 0; index + 3 < data.length; index += 4) {
        if (data[index + 3] < 32) continue;
        const rgb = { r: data[index], g: data[index + 1], b: data[index + 2] };
        const value = luminance(rgb);
        total += value;
        samples.push({ rgb, value });
      }
      if (samples.length === 0) return null;
      samples.sort((left, right) => left.value - right.value);
      /** Pick the sample at one 0..1 rank. */
      const pick = (rank) => {
        const position = Math.min(samples.length - 1, Math.max(0, Math.round((samples.length - 1) * rank)));
        return samples[position];
      };
      const low = pick(0.05);
      const mid = pick(0.5);
      const high = pick(0.95);
      return {
        low: { ...low.rgb },
        mid: { ...mid.rgb },
        high: { ...high.rgb },
        meanLuminance: total / samples.length,
        spread: high.value - low.value,
      };
    }

    /**
     * Smallest surface alpha (base colour painted over the wallpaper) that keeps
     * `ink` at the requested contrast against the resulting surface.
     * @param inkRgb - label colour.
     * @param baseRgb - base surface colour.
     * @param toneRgb - wallpaper tone already blended with the scrim.
     * @param target - required contrast ratio.
     * @returns alpha in 0..1.
     */
    function minimumSurfaceAlpha(inkRgb, baseRgb, toneRgb, target) {
      const inkLuminance = luminance(inkRgb);
      /** Contrast of the blended surface at one alpha. */
      const at = (alpha) => contrastRatio(inkLuminance, luminance(mixRgb(toneRgb, baseRgb, alpha)));
      if (at(1) < target) return 1;
      if (at(0) >= target) return 0;
      let low = 0;
      let high = 1;
      for (let step = 0; step < 14; step += 1) {
        const mid = (low + high) / 2;
        if (at(mid) >= target) high = mid;
        else low = mid;
      }
      return high;
    }

    /**
     * Build the automatic clarity guard for one settings snapshot plus wallpaper
     * sample. It never lowers a user-chosen opacity: it raises the surface alpha
     * to the smallest value that keeps every wallpaper tone readable, and falls
     * back to a conservative floor while the wallpaper is still unmeasured.
     * @param settings - complete settings object.
     * @param sample - wallpaper tone sample, or null.
     * @returns the plan consumed by the token and stylesheet builders.
     */
    function buildClarityPlan(settings, sample) {
      const background = settings.background;
      const clarity = settings.clarity === undefined || settings.clarity === null ? DEFAULT_SETTINGS.clarity : settings.clarity;
      const imageActive = settings.enabled === true && background.image !== '';
      const level = CLARITY_LEVELS.includes(clarity.level) ? clarity.level : DEFAULT_SETTINGS.clarity.level;
      const target = CLARITY_TARGETS[level];
      const userAlpha = Math.max(0.06, background.panelOpacity / 100);
      const userDim = background.dim / 100;
      const imageOpacity = Math.max(0.05, background.opacity / 100);
      const plan = {
        active: imageActive && clarity.enabled !== false,
        level,
        target,
        analyzed: sample !== null && sample !== undefined,
        userAlpha,
        alpha: userAlpha,
        dim: userDim,
        requiredAlpha: userAlpha,
        raised: false,
      };
      if (!plan.active) return plan;
      if (!plan.analyzed) {
        plan.requiredAlpha = 0.55;
        plan.alpha = Math.max(userAlpha, plan.requiredAlpha);
        plan.raised = plan.alpha > userAlpha + 0.005;
        return plan;
      }
      const lightBase = hexToRgb(background.color.light);
      const darkBase = hexToRgb(background.color.dark);
      const lightInk = luminance(lightBase) < 0.45 ? { r: 255, g: 255, b: 255 } : { r: 27, g: 31, b: 39 };
      const darkInk = luminance(darkBase) < 0.45 ? { r: 242, g: 245, b: 251 } : { r: 24, g: 27, b: 32 };
      /** Worst-case required alpha for one scheme across the sampled tones. */
      const requiredFor = (baseRgb, inkRgb) => {
        let needed = 0;
        for (const tone of [sample.low, sample.mid, sample.high]) {
          const overBase = mixRgb(baseRgb, tone, imageOpacity);
          const afterScrim = mixRgb(overBase, baseRgb, userDim);
          needed = Math.max(needed, minimumSurfaceAlpha(inkRgb, baseRgb, afterScrim, target));
        }
        return needed;
      };
      plan.requiredAlpha = Math.min(1, Math.max(requiredFor(lightBase, lightInk), requiredFor(darkBase, darkInk)));
      plan.alpha = Math.min(1, Math.max(userAlpha, plan.requiredAlpha));
      plan.raised = plan.alpha > userAlpha + 0.005;
      return plan;
    }
    // @AI-End nL5dA 20261111 DSH

    /**
     * Build the alias-token override pair for the two schemes from one settings
     * snapshot. Both palettes are derived from the user's base colour: surfaces
     * step up from the base, labels pick a readable ink, borders derive from the
     * ink at fixed alphas, and the accent optional layer tints the primary slots.
     * @param settings - complete settings object.
     * @param clarity - precomputed clarity plan (optional).
     * @returns token name → `{ light, dark }` map.
     */
    function buildTokenPairs(settings, clarity) {
      const background = settings.background;
      const imageActive = background.image !== '';
      // @AI-Begin kS3gH 20261111 DSH
      const plan = clarity === undefined ? buildClarityPlan(settings, null) : clarity;
      // The clarity guard may have raised the surface alpha so labels keep their
      // contrast over a busy wallpaper; the user's slider value never wins here.
      const alpha = imageActive ? Math.max(0.06, plan.alpha) : 1;
      // @AI-End kS3gH 20261111 DSH
      const layerAlpha = imageActive ? Math.min(1, alpha + 0.16) : 1;
      const overlayAlpha = imageActive ? Math.max(0.88, alpha) : 1;
      const inputAlpha = imageActive ? Math.min(1, alpha + 0.22) : 1;
      const lightBase = hexToRgb(background.color.light);
      const darkBase = hexToRgb(background.color.dark);
      const white = { r: 255, g: 255, b: 255 };
      const black = { r: 0, g: 0, b: 0 };
      const lightInkRgb = luminance(lightBase) < 0.45 ? white : { r: 27, g: 31, b: 39 };
      const darkInkRgb = luminance(darkBase) < 0.45 ? { r: 242, g: 245, b: 251 } : { r: 24, g: 27, b: 32 };

      /** One scheme's palette. */
      const palette = (baseRgb, inkRgb, scheme) => {
        const ink = rgba(inkRgb, 1);
        const secondary = rgba(mixRgb(inkRgb, baseRgb, 0.32), 1);
        const tertiary = rgba(mixRgb(inkRgb, baseRgb, 0.48), 1);
        const tokens = {
          '--dsw-alias-bg-base': rgba(baseRgb, alpha),
          '--dsw-alias-bg-layer-1': rgba(mixRgb(baseRgb, scheme === 'light' ? black : white, 0.04), layerAlpha),
          '--dsw-alias-bg-layer-2': rgba(mixRgb(baseRgb, scheme === 'light' ? black : white, 0.07), layerAlpha),
          '--dsw-alias-bg-layer-3': rgba(mixRgb(baseRgb, scheme === 'light' ? black : white, 0.1), layerAlpha),
          '--dsw-alias-bg-module-platform': rgba(mixRgb(baseRgb, scheme === 'light' ? black : white, 0.07), layerAlpha),
          '--dsw-alias-bg-overlay': rgba(mixRgb(baseRgb, scheme === 'light' ? white : black, 0.05), overlayAlpha),
          '--dsw-specific-sidebar-fill': rgba(mixRgb(baseRgb, scheme === 'light' ? white : black, 0.02), alpha),
          '--dsw-specific-input-major': rgba(mixRgb(baseRgb, scheme === 'light' ? white : black, 0.06), inputAlpha),
          '--dsw-alias-label-primary': ink,
          '--dsw-alias-label-secondary': secondary,
          '--dsw-alias-label-tertiary': tertiary,
          '--dsw-alias-label-primary-dimmed': secondary,
          '--dsw-alias-border-l1': rgba(inkRgb, 0.1),
          '--dsw-alias-border-l2': rgba(inkRgb, 0.16),
          '--dsw-alias-border-l3': rgba(inkRgb, 0.24),
        };
        if (settings.accent.enabled) {
          const accent = hexToRgb(scheme === 'light' ? settings.accent.light : settings.accent.dark);
          const accentHover = mixRgb(accent, scheme === 'light' ? black : white, 0.12);
          tokens['--dsw-alias-brand-primary'] = rgba(accent, 1);
          tokens['--dsw-alias-button-primary-fill'] = rgba(accent, 1);
          tokens['--dsw-alias-button-primary-hover'] = rgba(accentHover, 1);
          tokens['--dsw-alias-interactive-bg-hover'] = rgba(accent, 0.12);
          tokens['--dsw-alias-interactive-bg-active'] = rgba(accent, 0.18);
        }
        return tokens;
      };

      const lightTokens = palette(lightBase, lightInkRgb, 'light');
      const darkTokens = palette(darkBase, darkInkRgb, 'dark');
      const pairs = {};
      for (const name of Object.keys(lightTokens)) {
        pairs[name] = {
          light: lightTokens[name],
          dark: darkTokens[name] ?? lightTokens[name],
        };
      }
      return pairs;
    }

    /**
     * Render the alias-token pairs as plain CSS rules with `!important`, used only
     * when the theme service is unavailable (the presenter writes inline styles).
     * @param pairs - token name → `{ light, dark }` map.
     * @returns CSS text.
     */
    function buildFallbackTokenCss(pairs) {
      const lightRules = [];
      const darkRules = [];
      for (const [name, modes] of Object.entries(pairs)) {
        lightRules.push(`${name}: ${modes.light} !important`);
        darkRules.push(`${name}: ${modes.dark} !important`);
      }
      if (lightRules.length === 0) return '';
      return `body:not([data-ds-dark-theme]) { ${lightRules.join(';')} }\nbody[data-ds-dark-theme] { ${darkRules.join(';')} }`;
    }
    // @AI-End eG2sV 20261023 DSH

    // @AI-Begin fH5tW 20261023 DSH
    /**
     * Build the injected stylesheet for the current settings: the backdrop layer,
     * the scrim, the transparent root, and every `.dui-*` panel rule.
     * @param settings - complete settings object.
     * @param fallbackTokens - fallback token CSS from {@link buildFallbackTokenCss}.
     * @param clarity - precomputed clarity plan (optional).
     * @returns CSS text.
     */
    function buildStylesheet(settings, fallbackTokens, clarity) {
      const background = settings.background;
      const imageActive = settings.enabled && background.image !== '';
      // @AI-Begin pX7cR 20261111 DSH
      const plan = clarity === undefined ? buildClarityPlan(settings, null) : clarity;
      const alpha = imageActive ? Math.max(0.06, plan.alpha) : 1;
      // @AI-End pX7cR 20261111 DSH
      const blur = background.blur;
      const inset = blur > 0 ? '-32px' : '0px';
      const size = background.fit === 'contain' ? 'contain' : background.fit === 'tile' ? 'auto' : 'cover';
      const repeat = background.fit === 'tile' ? 'repeat' : 'no-repeat';
      const dimAlpha = background.dim / 100;
      const lightBase = hexToRgb(background.color.light);
      const darkBase = hexToRgb(background.color.dark);
      const black = { r: 0, g: 0, b: 0 };
      const white = { r: 255, g: 255, b: 255 };
      const lightScrim = rgba(lightBase, dimAlpha);
      const darkScrim = rgba(darkBase, dimAlpha);
      // Dialogs live on the same layer tokens as cards, but their text must stay
      // readable over a wallpaper, so they get a near-opaque surface of their own.
      const dialogAlpha = imageActive ? Math.max(0.94, alpha + 0.4) : 1;
      const lightDialog = rgba(mixRgb(lightBase, black, 0.05), dialogAlpha);
      const darkDialog = rgba(mixRgb(darkBase, white, 0.05), dialogAlpha);
      const imageUrl = imageActive ? `${API.media}/${background.image}` : '';
      const rules = [
        `html[${ROOT_ATTR}="on"] { background-color: ${rgba(hexToRgb(settings.enabled ? background.color.light : '#eef1f7'), 1)}; }`,
        `html[${ROOT_ATTR}="on"]:has(body[data-ds-dark-theme]) { background-color: ${rgba(hexToRgb(settings.enabled ? background.color.dark : '#15171d'), 1)}; }`,
        `html[${ROOT_ATTR}="on"] body { background: transparent !important; }`,
        `html[${ROOT_ATTR}="on"] #root { background: transparent !important; }`,
        `html[${ROOT_ATTR}="on"] body::before { content: ""; position: fixed; inset: ${inset}; z-index: -1; pointer-events: none;`
          + ` background-image: ${imageUrl === '' ? 'none' : `url("${imageUrl}")`};`
          + ` background-size: ${size}; background-repeat: ${repeat}; background-position: ${background.position};`
          + ` opacity: ${(background.opacity / 100).toFixed(2)}; filter: ${blur > 0 ? `blur(${blur}px)` : 'none'};`
          + ' transition: opacity 180ms ease, filter 180ms ease; }',
        `html[${ROOT_ATTR}="on"] body::after { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none;`
          + ` background: ${imageActive ? lightScrim : 'transparent'}; }`,
        `html[${ROOT_ATTR}="on"]:has(body[data-ds-dark-theme]) body::after { background: ${imageActive ? darkScrim : 'transparent'}; }`,
        `html[${ROOT_ATTR}="on"] [role="dialog"] { background-color: ${lightDialog} !important; }`,
        `html[${ROOT_ATTR}="on"]:has(body[data-ds-dark-theme]) [role="dialog"] { background-color: ${darkDialog} !important; }`,
        `html[${ROOT_ATTR}="on"][${BRAND_ATTR}="on"] ${BRAND_SLOT_SELECTOR} > svg { display: none !important; }`,
        `html[${ROOT_ATTR}="on"][${BRAND_ATTR}="on"] ${BRAND_SLOT_SELECTOR}::after { content: attr(${BRAND_TEXT_ATTR});`
          + ` display: inline-block; vertical-align: middle; max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`
          + ` padding-left: 6px; font-family: var(--dsw-font-family-brand, 'Montserrat', sans-serif); font-size: 15px;`
          + ` line-height: 20px; font-weight: 600; letter-spacing: .02em; color: var(--dsw-alias-label-primary, #1f2328); }`,
      ];
      // @AI-Begin sJ4mK 20261111 DSH
      // Automatic clarity protection: a crisp one-pixel halo behind every glyph
      // keeps text and titles readable where the wallpaper shows through, and
      // headings get a slightly wider halo. The halo uses the scheme's own base
      // colour, so it is invisible on fully opaque cards and never blurs glyphs.
      if (plan.active) {
        const haloAlpha = plan.level === 'strict' ? 0.96 : 0.9;
        const haloLight = rgba(lightBase, haloAlpha);
        const haloDark = rgba(darkBase, haloAlpha);
        const bodyHalo = (color) => `0 0 1px ${color}, 0 1px 2px ${color}`;
        const headingHalo = (color) => `0 0 1px ${color}, 0 0 3px ${color}, 0 1px 2px ${color}`;
        const clarityScope = `html[${ROOT_ATTR}="on"][${CLARITY_ATTR}="on"]`;
        rules.push(
          `${clarityScope} body { text-shadow: ${bodyHalo(haloLight)}; }`,
          `${clarityScope}:has(body[data-ds-dark-theme]) body { text-shadow: ${bodyHalo(haloDark)}; }`,
          `${clarityScope} :is(h1, h2, h3, h4, h5, h6) { text-shadow: ${headingHalo(haloLight)}; }`,
          `${clarityScope}:has(body[data-ds-dark-theme]) :is(h1, h2, h3, h4, h5, h6) { text-shadow: ${headingHalo(haloDark)}; }`,
        );
      }
      // @AI-End sJ4mK 20261111 DSH
      if (fallbackTokens !== '') rules.push(fallbackTokens);

      // Panel surface.
      rules.push(
        '.dui-page { box-sizing: border-box; height: 100%; overflow: auto; padding: 28px 32px 44px; color: var(--dsw-alias-label-primary, #1f2328);'
          + ' background: transparent; scrollbar-width: thin; }',
        '.dui-scroll { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }',
        '.dui-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; }',
        '.dui-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; }',
        '.dui-subtitle { margin: 6px 0 0; max-width: 620px; color: var(--dsw-alias-label-secondary, #6b7280); font-size: 13px; line-height: 20px; }',
        '.dui-headActions { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex: none; }',
        '.dui-status { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #9ca3af); }',
        '.dui-status[data-dui-state="saving"] { color: var(--dsw-alias-state-business-primary, #4a6cf7); }',
        '.dui-status[data-dui-state="error"] { color: var(--dsw-alias-state-error-primary, #d43f3f); }',
        '.dui-statusButton { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; padding: 0 0 0 6px; text-decoration: underline; }',
        '.dui-card { border: .5px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1)); border-radius: 12px; padding: 16px 18px;'
          + ' background: var(--dsw-alias-bg-layer-1, rgba(255,255,255,.7)); }',
        '.dui-cardHead { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 4px; }',
        '.dui-cardTitle { margin: 0; font-size: 14px; line-height: 22px; font-weight: 600; }',
        '.dui-cardHint { margin: 0 0 12px; color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12px; line-height: 18px; }',
        '.dui-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 8px 0; }',
        '.dui-row + .dui-row { border-top: .5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06)); }',
        '.dui-rowLabel { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary, #1f2328); }',
        '.dui-rowValue { color: var(--dsw-alias-label-tertiary, #9ca3af); font-size: 12px; margin-left: 6px; }',
        '.dui-field { display: flex; align-items: center; gap: 10px; }',
        '.dui-color { width: 38px; height: 28px; padding: 0; border: .5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16));'
          + ' border-radius: 7px; background: transparent; cursor: pointer; }',
        '.dui-hex { width: 92px; border: .5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16)); border-radius: 8px;'
          + ' background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 12px; padding: 5px 8px; }',
        '.dui-slider { width: 190px; accent-color: var(--dsw-alias-brand-primary, #4a6cf7); }',
        '.dui-select { border: .5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16)); border-radius: 8px;'
          + ' background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 13px; padding: 5px 8px; }',
        '.dui-switch { position: relative; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font-size: 13px; }',
        '.dui-switch input { position: absolute; opacity: 0; width: 0; height: 0; }',
        '.dui-switchTrack { width: 36px; height: 20px; border-radius: 999px; background: var(--dsw-alias-bg-layer-3, rgba(0,0,0,.18));'
          + ' position: relative; transition: background 160ms ease; flex: none; }',
        '.dui-switchTrack::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;'
          + ' background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform 160ms ease; }',
        '.dui-switch input:checked + .dui-switchTrack { background: var(--dsw-alias-brand-primary, #4a6cf7); }',
        '.dui-switch input:checked + .dui-switchTrack::after { transform: translateX(16px); }',
        '.dui-switch input:focus-visible + .dui-switchTrack { outline: 2px solid var(--dsw-alias-state-business-primary, #4a6cf7); outline-offset: 2px; }',
        '.dui-presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 10px; }',
        '.dui-preset { border: .5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16)); border-radius: 10px; padding: 0; overflow: hidden;'
          + ' background: transparent; cursor: pointer; text-align: left; color: inherit; font: inherit; }',
        '.dui-preset[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary, #4a6cf7); border-color: transparent; }',
        '.dui-presetSwatch { height: 34px; border-bottom: .5px solid var(--dsw-alias-border-l1, rgba(0,0,0,.06)); }',
        '.dui-presetLabel { display: block; padding: 6px 9px; font-size: 12px; line-height: 16px; }',
        '.dui-images { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 10px; margin-bottom: 12px; }',
        '.dui-imageCard { position: relative; border: .5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16)); border-radius: 10px;'
          + ' padding: 0; overflow: hidden; background: var(--dsw-alias-bg-layer-2, rgba(0,0,0,.04)); aspect-ratio: 16 / 10; cursor: pointer; }',
        '.dui-imageCard[data-dui-selected="1"] { box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary, #4a6cf7); border-color: transparent; }',
        '.dui-imageCard img { width: 100%; height: 100%; object-fit: cover; display: block; }',
        '.dui-imageName { position: absolute; inset: auto 0 0 0; padding: 4px 8px; font-size: 11px; line-height: 14px; color: #fff;'
          + ' background: linear-gradient(transparent, rgba(0,0,0,.65)); text-align: left; }',
        '.dui-imageBadge { position: absolute; top: 6px; left: 6px; padding: 2px 6px; border-radius: 999px; font-size: 10px;'
          + ' background: var(--dsw-alias-brand-primary, #4a6cf7); color: #fff; }',
        '.dui-imageDelete { position: absolute; top: 5px; right: 5px; width: 20px; height: 20px; border-radius: 50%; border: 0;'
          + ' background: rgba(0,0,0,.55); color: #fff; cursor: pointer; font-size: 12px; line-height: 20px; padding: 0; }',
        '.dui-upload { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }',
        '.dui-button { border: .5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16)); border-radius: 8px; background: transparent;'
          + ' color: inherit; cursor: pointer; padding: 6px 12px; font: inherit; font-size: 13px; }',
        '.dui-button:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05)); }',
        '.dui-button:disabled { opacity: .5; cursor: default; }',
        '.dui-button--primary { background: var(--dsw-alias-button-primary-fill, #4a6cf7); border-color: transparent;'
          + ' color: var(--dsw-alias-label-primary-foreground, #fff); }',
        '.dui-button--danger { color: var(--dsw-alias-state-error-primary, #d43f3f); border-color: currentColor; }',
        '.dui-empty { color: var(--dsw-alias-label-tertiary, #9ca3af); font-size: 12px; line-height: 18px; padding: 12px 0; }',
        '.dui-titleInput { width: min(420px, 100%); border: .5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16)); border-radius: 8px;'
          + ' background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 13px; padding: 7px 10px; box-sizing: border-box; }',
        '.dui-preview { margin-top: 8px; color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12px; word-break: break-all; }',
        '.dui-footer { color: var(--dsw-alias-label-tertiary, #9ca3af); font-size: 12px; line-height: 18px; padding: 4px 2px 0; }',
        '.dui-offBanner { border: .5px dashed var(--dsw-alias-border-l3, rgba(0,0,0,.16)); border-radius: 10px; padding: 12px 14px;'
          + ' color: var(--dsw-alias-label-secondary, #6b7280); font-size: 13px; line-height: 20px; }',
        '.dui-error { color: var(--dsw-alias-state-error-primary, #d43f3f); font-size: 12px; line-height: 18px; }',
      );
      return rules.join('\n');
    }

    /**
     * Install or refresh the plugin stylesheet in the document head.
     * @param settings - complete settings object.
     * @param fallbackTokens - fallback token CSS.
     * @param clarity - precomputed clarity plan (optional).
     */
    function installStylesheet(settings, fallbackTokens, clarity) {
      if (typeof document === 'undefined') return;
      let style = document.getElementById(STYLE_ID);
      if (style === null) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        document.head.appendChild(style);
      }
      style.textContent = buildStylesheet(settings, fallbackTokens, clarity);
    }
    // @AI-End fH5tW 20261023 DSH

    // @AI-Begin gJ7yZ 20261023 DSH
    /**
     * Stack (or retract) the alias-token layer for one settings snapshot.
     * @param settings - complete settings object.
     * @param clarity - precomputed clarity plan (optional).
     */
    function applyTokens(settings, clarity) {
      if (themeDisposer !== null) {
        try {
          themeDisposer();
        } catch {
          // A disposed layer is gone either way.
        }
        themeDisposer = null;
      }
      if (!settings.enabled) {
        fallbackTokenCss = '';
        return;
      }
      const pairs = buildTokenPairs(settings, clarity);
      const theme = boundContext === null ? undefined : boundContext.get('theme');
      if (theme !== undefined && theme !== null && typeof theme.overrideTokens === 'function') {
        try {
          themeDisposer = theme.overrideTokens('dsh-ui-customizer', pairs);
          fallbackTokenCss = '';
          return;
        } catch {
          // Fall back to the stylesheet layer below.
        }
      }
      fallbackTokenCss = buildFallbackTokenCss(pairs);
    }

    /**
     * Derive the session part of the shell title.
     * @param title - current `document.title`.
     * @returns the session title, or an empty string.
     */
    function sessionPart(title) {
      const suffix = ` — ${PRODUCT_TITLE}`;
      return title.endsWith(suffix) ? title.slice(0, -suffix.length) : '';
    }

    /**
     * Compute the title this plugin wants for the current settings.
     * @param settings - complete settings object.
     * @returns the desired title, or null to leave the shell title alone.
     */
    function desiredTitle(settings) {
      if (settings === null || !settings.enabled) return null;
      const text = settings.title.text.trim();
      if (text === '') return null;
      if (!settings.title.keepSession) return text;
      const base = titleController !== null && titleController.base !== null ? titleController.base : document.title;
      const session = sessionPart(base);
      return session !== '' && session !== text ? `${text} — ${session}` : text;
    }

    /**
     * Lazily create the title observer. It keeps the shell's own intent
     * (`base`, the last title the app wrote) and rewrites only our own changes.
     * @returns the controller.
     */
    function ensureTitleController() {
      if (titleController !== null) return titleController;
      titleController = { active: false, base: null, written: null, observer: null };
      if (typeof document === 'undefined' || document.head === null) return titleController;
      titleController.observer = new MutationObserver(() => {
        const controller = titleController;
        if (controller === null) return;
        const now = document.title;
        if (!controller.active) {
          controller.base = now;
          return;
        }
        if (now === controller.written) return;
        controller.base = now;
        const desired = desiredTitle(state.settings);
        if (desired === null) return;
        const next = desired;
        controller.written = next;
        if (document.title !== next) document.title = next;
      });
      titleController.observer.observe(document.head, { childList: true, subtree: true, characterData: true });
      return titleController;
    }

    /**
     * Project the configured page title onto `document.title`, restoring the
     * shell's own title when the custom title is cleared or the feature is off.
     * @param settings - complete settings object.
     */
    function applyTitle(settings) {
      const controller = ensureTitleController();
      const desired = desiredTitle(settings);
      if (desired !== null) {
        controller.active = true;
        if (controller.base === null) controller.base = document.title;
        controller.written = desired;
        if (document.title !== desired) document.title = desired;
        return;
      }
      if (!controller.active) return;
      controller.active = false;
      const restore = controller.base;
      const wasOurs = controller.written !== null && document.title === controller.written;
      controller.written = null;
      if (wasOurs && restore !== null) document.title = restore;
    }
    // @AI-End gJ7yZ 20261023 DSH

    // @AI-Begin nG4qT 20261023 DSH
    /**
     * Text the sidebar should show instead of the shipped wordmark, or an empty
     * string when the feature is off, disabled, or has no text.
     * @param settings - complete settings object.
     * @returns the replacement title.
     */
    function brandTitleText(settings) {
      if (settings === null || !settings.enabled || settings.title.sidebar === false) return '';
      return settings.title.text.trim();
    }

    /**
     * Project the custom title onto the sidebar brand-name slot. The sidebar
     * renders a semantic `data-slot` wrapper around the wordmark; the injected
     * stylesheet hides the wordmark and draws our text there, so the visible
     * top-left title follows the same setting as the window title.
     * @param settings - complete settings object.
     */
    function applyBrandTitle(settings) {
      if (typeof document === 'undefined') return;
      const text = brandTitleText(settings);
      document.documentElement.setAttribute(BRAND_ATTR, text === '' ? 'off' : 'on');
      const slot = document.querySelector(BRAND_SLOT_SELECTOR);
      if (slot === null) return;
      if (text === '') slot.removeAttribute(BRAND_TEXT_ATTR);
      else slot.setAttribute(BRAND_TEXT_ATTR, text);
    }

    /**
     * Watch the sidebar for the brand-name slot appearing or being replaced by a
     * re-render. Only childList is observed and the attribute writes in the sync
     * cannot retrigger it, so this cannot loop; a microtask guard keeps a busy
     * transcript from running the lookup per mutation.
     */
    function ensureBrandObserver() {
      if (brandObserver !== null || typeof document === 'undefined' || document.body === null) return;
      brandObserver = new MutationObserver(() => {
        if (brandSyncScheduled) return;
        brandSyncScheduled = true;
        Promise.resolve().then(() => {
          brandSyncScheduled = false;
          applyBrandTitle(state.settings);
        });
      });
      brandObserver.observe(document.body, { childList: true, subtree: true });
    }
    // @AI-End nG4qT 20261023 DSH

    // @AI-Begin mZ8vL 20261111 DSH
    /**
     * Measure one wallpaper on a 48×48 canvas so the clarity guard can reason
     * about its tones. Same-origin media never taints the canvas; a load or read
     * failure is cached as `null` and treated as "unmeasurable", and the panel is
     * re-rendered so its status line catches up.
     * @param imageId - wallpaper id served by the media route.
     */
    function requestClaritySample(imageId) {
      if (typeof document === 'undefined' || imageId === '' || clarityAnalyzing === imageId) return;
      if (claritySamples.has(imageId)) return;
      clarityAnalyzing = imageId;
      /** Cache one measurement (or failure) and repaint the guard. */
      const finish = (sample) => {
        if (clarityAnalyzing === imageId) clarityAnalyzing = '';
        claritySamples.set(imageId, sample);
        if (claritySamples.size > 8) {
          for (const key of claritySamples.keys()) {
            if (key !== imageId) {
              claritySamples.delete(key);
              break;
            }
          }
        }
        if (state.settings !== null) {
          applyAppearance(state.settings);
          setState({});
        }
      };
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        let sample = null;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 48;
          canvas.height = 48;
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (context !== null) {
            context.drawImage(image, 0, 0, 48, 48);
            sample = summarizePixels(context.getImageData(0, 0, 48, 48).data);
          }
        } catch {
          sample = null;
        }
        finish(sample);
      };
      image.onerror = () => finish(null);
      image.src = `${API.media}/${imageId}`;
    }
    // @AI-End mZ8vL 20261111 DSH

    // @AI-Begin hK3pC 20261023 DSH
    /**
     * Project one settings snapshot onto the live document: stylesheet, theme
     * tokens, root flag and page title. Safe to call on every slider tick.
     * @param settings - complete settings object.
     */
    function applyAppearance(settings) {
      if (typeof document === 'undefined') return;
      document.documentElement.setAttribute(ROOT_ATTR, settings.enabled ? 'on' : 'off');
      // @AI-Begin vC8wF 20261111 DSH
      // Measure the active wallpaper once, then derive the clarity plan from the
      // cached sample. A missing sample means the guard works conservatively.
      const activeImage = settings.background.image;
      const sample = activeImage === '' ? null : claritySamples.get(activeImage);
      const clarity = buildClarityPlan(settings, sample === undefined ? null : sample);
      if (clarity.active && !claritySamples.has(activeImage)) requestClaritySample(activeImage);
      document.documentElement.setAttribute(CLARITY_ATTR, clarity.active ? 'on' : 'off');
      // @AI-End vC8wF 20261111 DSH
      applyTokens(settings, clarity);
      installStylesheet(settings, fallbackTokenCss, clarity);
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
      } catch {
        // A blocked storage only costs the cached first paint.
      }
      applyTitle(settings);
      ensureBrandObserver();
      applyBrandTitle(settings);
    }

    /**
     * Read the settings cached by the previous page load so the applied look does
     * not flash before the Host answers.
     * @returns cached settings, or null.
     */
    function readCachedSettings() {
      try {
        const raw = window.localStorage.getItem(CACHE_KEY);
        if (raw === null || raw === '') return null;
        return normalizeClientSettings(JSON.parse(raw));
      } catch {
        return null;
      }
    }

    /**
     * Load settings and images from the Host, then apply them.
     * @returns the resolved state.
     */
    async function loadFromHost() {
      try {
        const payload = await requestJson(API.settings);
        const settings = normalizeClientSettings(payload.settings);
        cancelPendingSave();
        setState({
          phase: 'ready',
          settings,
          images: Array.isArray(payload.images) ? payload.images : [],
          error: null,
        });
        applyAppearance(settings);
        return state;
      } catch (error) {
        // Keep the cached/default look usable and surface the error with a retry.
        const fallback = state.settings ?? normalizeClientSettings(DEFAULT_SETTINGS);
        setState({ phase: 'ready', settings: fallback, error: errorText(error) });
        applyAppearance(fallback);
        return state;
      }
    }

    /**
     * Persist one settings snapshot to the Host.
     * @param snapshot - settings object to send.
     */
    async function saveSettings(snapshot) {
      const localRevision = revision;
      setState({ saving: true, saveError: null, dirty: false });
      try {
        const payload = await requestJson(API.settings, { method: 'POST', body: { settings: snapshot } });
        const persisted = normalizeClientSettings(payload.settings);
        if (revision !== localRevision) {
          // A newer local edit is waiting: keep the draft, only adopt the save state.
          setState({ saving: false, lastSavedAt: Date.now() });
          return;
        }
        setState({
          saving: false,
          saveError: null,
          settings: persisted,
          images: Array.isArray(payload.images) ? payload.images : state.images,
          lastSavedAt: Date.now(),
        });
        applyAppearance(persisted);
      } catch (error) {
        setState({ saving: false, saveError: errorText(error), dirty: true });
      }
    }

    /**
     * Cancel one pending debounced save (used when the Host snapshot wins).
     */
    function cancelPendingSave() {
      if (saveTimer !== undefined) {
        window.clearTimeout(saveTimer);
        saveTimer = undefined;
      }
    }

    /**
     * Schedule one debounced save of the current draft.
     */
    function scheduleSave() {
      if (saveTimer !== undefined) window.clearTimeout(saveTimer);
      const snapshot = cloneSettings(state.settings);
      saveTimer = window.setTimeout(() => {
        saveTimer = undefined;
        void saveSettings(snapshot);
      }, SAVE_DELAY_MS);
    }

    /**
     * Mutate the local settings draft, apply it immediately, then save.
     * @param mutate - callback receiving the mutable draft.
     */
    function updateSettings(mutate) {
      if (state.settings === null) return;
      const next = cloneSettings(state.settings);
      // @AI-Begin nQ4vT 20261111 DSH
      const previousClarity = JSON.stringify(state.settings.clarity ?? null);
      // @AI-End nQ4vT 20261111 DSH
      mutate(next);
      // @AI-Begin pW7mB 20261111 DSH
      if (JSON.stringify(next.clarity ?? null) !== previousClarity) writeClarityOverride(next.clarity);
      // @AI-End pW7mB 20261111 DSH
      revision += 1;
      setState({ settings: next, dirty: true, saveError: null });
      applyAppearance(next);
      scheduleSave();
    }

    /**
     * Read one file as a data URL.
     * @param file - browser File.
     * @returns the data URL.
     */
    function readFileAsDataUrl(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('failed to read the selected file'));
        reader.readAsDataURL(file);
      });
    }

    /**
     * Upload one image and select it as the background.
     * @param file - browser File.
     */
    async function uploadImage(file) {
      const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
      if (!allowed.includes(file.type)) {
        setState({ uploadError: t('error.uploadType') });
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        setState({ uploadError: t('error.uploadSize') });
        return;
      }
      setState({ uploading: true, uploadError: null });
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const payload = await requestJson(API.images, { method: 'POST', body: { dataUrl, name: file.name } });
        setState({
          uploading: false,
          images: Array.isArray(payload.images) ? payload.images : state.images,
        });
        if (payload.image !== undefined && typeof payload.image.id === 'string') {
          updateSettings((draft) => {
            draft.background.image = payload.image.id;
          });
        }
      } catch (error) {
        setState({ uploading: false, uploadError: errorText(error) });
      }
    }

    /**
     * Delete one uploaded image; the Host also clears it from the active settings.
     * @param id - image id.
     */
    async function deleteImage(id) {
      try {
        const payload = await requestJson(`${API.images}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        const settings = normalizeClientSettings(payload.settings);
        cancelPendingSave();
        revision += 1;
        setState({
          settings,
          images: Array.isArray(payload.images) ? payload.images : state.images,
          dirty: false,
          saveError: null,
        });
        applyAppearance(settings);
      } catch (error) {
        setState({ saveError: errorText(error) });
      }
    }

    /**
     * Select one uploaded image as the background.
     * @param id - image id, or an empty string to clear the background.
     */
    function selectImage(id) {
      updateSettings((draft) => {
        draft.background.image = id;
      });
    }

    /**
     * Apply one preset palette.
     * @param preset - entry from {@link PRESETS}.
     */
    function applyPreset(preset) {
      updateSettings((draft) => {
        draft.background.color.light = preset.light;
        draft.background.color.dark = preset.dark;
        draft.accent.enabled = preset.accentOn;
        draft.accent.light = preset.accentLight;
        draft.accent.dark = preset.accentDark;
        draft.enabled = true;
      });
    }

    /**
     * Reset every appearance setting to the built-in defaults.
     */
    function resetAll() {
      revision += 1;
      const settings = normalizeClientSettings(DEFAULT_SETTINGS);
      // @AI-Begin rT2cN 20261111 DSH
      writeClarityOverride(null);
      // @AI-End rT2cN 20261111 DSH
      setState({ settings, dirty: true, saveError: null });
      applyAppearance(settings);
      scheduleSave();
    }
    // @AI-End hK3pC 20261023 DSH

    // @AI-Begin fH3rW 20261110 DSH
    /** Debounce before one automatic workspace order write. */
    const WORKSPACE_SORT_DELAY_MS = 600;
    /** Pending debounced workspace sort timer. */
    let workspaceSortTimer = undefined;
    /** Desired order whose write was refused; skipped until the desired order changes. */
    let workspaceSortSuppressedKey = '';

    /**
     * Latest task activity of one Workspace: the newest `updatedAt` among its
     * known, unarchived Sessions. A provisional blank Session counts too, so a
     * Workspace whose New Session was just opened floats up immediately.
     * @param workspace - Workspace view from the `useWorkspaces` snapshot.
     * @param sessionsById - Session summaries keyed by id.
     * @param archived - archived Session ids.
     * @returns the newest timestamp, or `-Infinity` when nothing qualifies.
     */
    function workspaceActivity(workspace, sessionsById, archived) {
      const memberIds = Array.isArray(workspace.sessionIds) ? workspace.sessionIds : [];
      let newest = Number.NEGATIVE_INFINITY;
      for (const sessionId of memberIds) {
        const summary = sessionsById !== null && typeof sessionsById === 'object' ? sessionsById[sessionId] : undefined;
        if (summary === null || summary === undefined) continue;
        if (archived !== undefined && archived.has(sessionId)) continue;
        if (typeof summary.updatedAt === 'number' && Number.isFinite(summary.updatedAt)) {
          newest = Math.max(newest, summary.updatedAt);
        }
      }
      return newest;
    }

    /**
     * Desired Workspace order: newest activity first; Workspaces without activity
     * sink to the bottom and equal ranks keep their current relative order.
     * @param workspaces - Workspace views in their current display order.
     * @param sessionsById - Session summaries keyed by id.
     * @param archived - archived Session ids.
     * @returns Workspace ids in the desired order.
     */
    function desiredWorkspaceOrder(workspaces, sessionsById, archived) {
      const ranked = workspaces.map((workspace, index) => ({
        workspaceId: workspace.workspaceId,
        activity: workspaceActivity(workspace, sessionsById, archived),
        index,
      }));
      ranked.sort((left, right) => {
        if (left.activity !== right.activity) return right.activity - left.activity;
        return left.index - right.index;
      });
      return ranked.map((row) => row.workspaceId);
    }

    /**
     * Minimal list of moves that turns the host order into the desired order.
     * Walks the target from the front: the prefix left of `index` is already
     * final, so moving the wanted id in front of the current row at `index`
     * places it exactly there. A wanted id with no successor appends.
     * @param currentIds - Workspace ids in their current display order.
     * @param desiredIds - Workspace ids in the desired order.
     * @returns ordered moves; an empty list means the order already matches.
     */
    function workspaceMoveSequence(currentIds, desiredIds) {
      const order = [...currentIds];
      const moves = [];
      // Keep the target aligned with the host's actual membership: an id the
      // host does not know cannot be positioned and must not shift the walk.
      const target = desiredIds.filter((id) => order.includes(id));
      for (let index = 0; index < target.length; index += 1) {
        const wanted = target[index];
        if (order[index] === wanted) continue;
        const from = order.indexOf(wanted);
        const anchor = index < order.length ? order[index] : undefined;
        if (anchor === wanted) continue;
        moves.push({ workspaceId: wanted, beforeWorkspaceId: anchor });
        order.splice(from, 1);
        const at = anchor === undefined ? order.length : order.indexOf(anchor);
        order.splice(at, 0, wanted);
      }
      return moves;
    }

    /**
     * Compare the live Workspace order with the desired one and apply the
     * difference through the Client Workspace service (same durable order the
     * sidebar's manual drag writes). A refused write is remembered per desired
     * order so a Host that forbids reordering is not hammered.
     * @param ctx - Client root context.
     * @param sessionsById - Session summaries keyed by id.
     * @param workspaces - Workspace views in their current display order.
     * @param archived - archived Session ids.
     * @returns true when at least one move was accepted.
     */
    async function sortWorkspacesByActivity(ctx, sessionsById, workspaces, archived) {
      if (ctx === null) return false;
      const service = typeof ctx.get === 'function' ? ctx.get('workspaces') : undefined;
      if (service === null || service === undefined || typeof service.insertBefore !== 'function') return false;
      const currentIds = workspaces.map((workspace) => workspace.workspaceId);
      const desiredIds = desiredWorkspaceOrder(workspaces, sessionsById, archived);
      const moves = workspaceMoveSequence(currentIds, desiredIds);
      if (moves.length === 0) return false;
      const key = desiredIds.join('\u0001');
      if (key === workspaceSortSuppressedKey) return false;
      try {
        for (const move of moves) {
          const result = await service.insertBefore(move.workspaceId, move.beforeWorkspaceId);
          if (result !== null && result !== undefined && result.ok === false) {
            workspaceSortSuppressedKey = key;
            return false;
          }
        }
        workspaceSortSuppressedKey = '';
        return true;
      } catch (error) {
        workspaceSortSuppressedKey = key;
        console.warn('[dsh-ui-customizer] workspace reorder rejected', error);
        return false;
      }
    }

    /**
     * Renderless occupant of `shell.overlay`: while the option is on, it keeps
     * the sidebar Workspace groups ordered by latest task activity. All state
     * comes from the shell's standard Session / Workspace hooks.
     * @param props - standard slot props carrying `useSessions` / `useWorkspaces`.
     * @returns nothing.
     */
    function WorkspaceOrderSorter(props) {
      const [, setTick] = React.useState(0);
      React.useEffect(() => subscribe(() => setTick((count) => count + 1)), []);
      // The hook identity is stable for the lifetime of a mount; older Hosts
      // without the standard hooks simply get a no-op snapshot source.
      const useSessionSnapshot = typeof props.useSessions === 'function' ? props.useSessions : noopSnapshotHook;
      const useWorkspaceSnapshot = typeof props.useWorkspaces === 'function' ? props.useWorkspaces : noopSnapshotHook;
      const sessions = useSessionSnapshot((snapshot) => snapshot);
      const workspaceSnapshot = useWorkspaceSnapshot((snapshot) => snapshot);
      const enabled = state.settings !== null
        && state.settings.workspaces !== undefined
        && state.settings.workspaces.sortByRecent === true;
      React.useEffect(() => {
        if (!enabled) return undefined;
        if (sessions === null || sessions === undefined) return undefined;
        if (workspaceSnapshot === null || workspaceSnapshot === undefined) return undefined;
        if (workspaceSnapshot.phase !== 'ready' || workspaceSnapshot.state === 'loading') return undefined;
        const workspaces = Array.isArray(workspaceSnapshot.items) ? workspaceSnapshot.items : [];
        if (workspaces.length < 2) return undefined;
        const archived = new Set(Array.isArray(workspaceSnapshot.archivedSessionIds) ? workspaceSnapshot.archivedSessionIds : []);
        const sessionsById = sessions.byId !== null && typeof sessions.byId === 'object' ? sessions.byId : {};
        workspaceSortTimer = window.setTimeout(() => {
          workspaceSortTimer = undefined;
          void sortWorkspacesByActivity(boundContext, sessionsById, workspaces, archived);
        }, WORKSPACE_SORT_DELAY_MS);
        return () => {
          if (workspaceSortTimer !== undefined) {
            window.clearTimeout(workspaceSortTimer);
            workspaceSortTimer = undefined;
          }
        };
      }, [enabled, sessions, workspaceSnapshot]);
      return null;
    }

    /**
     * Placeholder hook used when a Host predates the standard snapshot hooks.
     * @returns undefined.
     */
    function noopSnapshotHook() {
      return undefined;
    }
    // @AI-End fH3rW 20261110 DSH

    // @AI-Begin kJ8wQ 20261111 DSH
    /**
     * Read the browser's clarity-guard fallback. A running Host half that predates
     * the field drops it from every save response, so the browser keeps its own
     * copy until the next profile reload adopts it.
     * @returns `{ enabled, level }` with only the known fields, or null.
     */
    function readClarityOverride() {
      try {
        const raw = window.localStorage.getItem(CLARITY_KEY);
        if (raw === null || raw === '') return null;
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object') return null;
        return {
          enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : undefined,
          level: CLARITY_LEVELS.includes(parsed.level) ? parsed.level : undefined,
        };
      } catch {
        return null;
      }
    }

    /**
     * Mirror the clarity guard into browser storage.
     * @param clarity - `{ enabled, level }`, or null to forget it.
     */
    function writeClarityOverride(clarity) {
      try {
        if (clarity === null || clarity === undefined) {
          window.localStorage.removeItem(CLARITY_KEY);
          return;
        }
        window.localStorage.setItem(CLARITY_KEY, JSON.stringify({
          enabled: clarity.enabled !== false,
          level: CLARITY_LEVELS.includes(clarity.level) ? clarity.level : DEFAULT_SETTINGS.clarity.level,
        }));
      } catch {
        // Blocked storage keeps the in-memory value.
      }
    }
    // @AI-End kJ8wQ 20261111 DSH


    // @AI-Begin iL6vN 20261023 DSH
    /**
     * Controlled switch used by the panel.
     * @param props - checked flag, change handler and accessible label.
     * @returns the switch element.
     */
    function Switch({ checked, onChange, label, disabled, ...rest }) {
      return h('label', { className: 'dui-switch' },
        h('input', {
          type: 'checkbox',
          checked: checked === true,
          disabled: disabled === true,
          onChange: (event) => onChange(event.target.checked),
          ...rest,
        }),
        h('span', { className: 'dui-switchTrack', 'aria-hidden': true }),
        h('span', null, label));
    }

    /**
     * Label + control row.
     * @param props - label text, optional value hint and the control.
     * @returns the row element.
     */
    function Row({ label, value, children }) {
      return h('div', { className: 'dui-row' },
        h('div', { className: 'dui-rowLabel' }, label, value === undefined ? null : h('span', { className: 'dui-rowValue' }, value)),
        h('div', { className: 'dui-field' }, children));
    }

    /**
     * Hex colour input with a paired text field.
     * @param props - label, colour value, change handler.
     * @returns the colour field.
     */
    function ColorField({ label, value, onChange }) {
      const [draft, setDraft] = React.useState(value);
      React.useEffect(() => {
        setDraft(value);
      }, [value]);
      const commit = (next) => {
        if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(next)) onChange(next);
        else setDraft(value);
      };
      return h(Row, { label },
        h('input', {
          className: 'dui-color',
          type: 'color',
          value,
          'aria-label': label,
          onChange: (event) => onChange(event.target.value),
        }),
        h('input', {
          className: 'dui-hex',
          type: 'text',
          value: draft,
          spellCheck: false,
          onChange: (event) => setDraft(event.target.value),
          onBlur: () => commit(draft.trim()),
          onKeyDown: (event) => {
            if (event.key === 'Enter') commit(draft.trim());
          },
        }));
    }

    /**
     * Range slider row with a live numeric read-out.
     * @param props - label, bounds, unit, value and change handler.
     * @returns the slider row.
     */
    function RangeRow({ label, min, max, step, value, unit, onChange, hint }) {
      return h('div', null,
        h(Row, { label, value: `${value}${unit}` },
          h('input', {
            className: 'dui-slider',
            type: 'range',
            min,
            max,
            step: step ?? 1,
            value,
            'aria-label': label,
            onChange: (event) => onChange(Number(event.target.value)),
          })),
        hint === undefined ? null : h('div', { className: 'dui-cardHint', style: { margin: '-2px 0 4px' } }, hint));
    }

    /**
     * Section card shell.
     * @param props - title, hint and children.
     * @returns the card.
     */
    function Card({ title, hint, children }) {
      return h('section', { className: 'dui-card' },
        h('div', { className: 'dui-cardHead' }, h('h2', { className: 'dui-cardTitle' }, title)),
        hint === undefined ? null : h('p', { className: 'dui-cardHint' }, hint),
        children);
    }
    // @AI-End iL6vN 20261023 DSH

    // @AI-Begin jM8xQ 20261023 DSH
    /**
     * Preset swatch grid.
     * @param props - current settings and the preset apply handler.
     * @returns the preset section content.
     */
    function PresetGrid({ settings, onApply }) {
      const activeId = (() => {
        for (const preset of PRESETS) {
          const sameColors = preset.light.toLowerCase() === settings.background.color.light.toLowerCase()
            && preset.dark.toLowerCase() === settings.background.color.dark.toLowerCase();
          const sameAccent = preset.accentOn === settings.accent.enabled;
          if (sameColors && sameAccent) return preset.id;
        }
        return '';
      })();
      return h('div', { className: 'dui-presets' }, PRESETS.map((preset) => h('button', {
        key: preset.id,
        type: 'button',
        className: 'dui-preset',
        'aria-pressed': activeId === preset.id ? 'true' : 'false',
        onClick: () => onApply(preset),
      },
        h('span', {
          className: 'dui-presetSwatch',
          'aria-hidden': true,
          style: { background: `linear-gradient(110deg, ${preset.light} 0 50%, ${preset.dark} 50% 100%)` },
        }),
        h('span', { className: 'dui-presetLabel' }, t(`preset.${preset.id}`)))));
    }

    /**
     * Uploaded wallpaper picker plus the fill controls.
     * @param props - current settings, image list and state handlers.
     * @returns the wallpaper section content.
     */
    function WallpaperSection({ settings, images, uploading, uploadError, onUpload, onSelect, onDelete, onUpdate }) {
      const [armedId, setArmedId] = React.useState('');
      const inputRef = React.useRef(null);
      const current = settings.background.image;
      const cardFor = (image) => h('div', {
        key: image.id,
        className: 'dui-imageCard',
        'data-dui-selected': image.id === current ? '1' : '0',
        role: 'button',
        tabIndex: 0,
        'aria-label': t('aria.imageCard', { name: image.name }),
        title: image.name,
        onClick: () => onSelect(image.id),
        onKeyDown: (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect(image.id);
          }
        },
      },
        h('img', { src: image.url, alt: image.name, loading: 'lazy' }),
        image.id === current ? h('span', { className: 'dui-imageBadge' }, t('image.applied')) : null,
        h('span', { className: 'dui-imageName' }, image.name),
        h('button', {
          type: 'button',
          className: 'dui-imageDelete',
          title: armedId === image.id ? t('image.deleteArmed') : t('image.delete'),
          'aria-label': armedId === image.id ? t('image.deleteArmed') : t('image.delete'),
          onClick: (event) => {
            event.stopPropagation();
            if (armedId === image.id) {
              setArmedId('');
              onDelete(image.id);
            } else {
              setArmedId(image.id);
            }
          },
        }, armedId === image.id ? '!' : '×'));
      return h(Card, { title: t('section.image'), hint: t('section.imageHint') },
        images.length === 0
          ? h('div', { className: 'dui-empty' }, t('image.none'))
          : h('div', { className: 'dui-images' }, images.map(cardFor)),
        h('div', { className: 'dui-upload' },
          h('button', {
            type: 'button',
            className: 'dui-button dui-button--primary',
            disabled: uploading,
            onClick: () => {
              if (inputRef.current !== null) inputRef.current.click();
            },
          }, uploading ? t('image.uploading') : t('image.upload')),
          h('input', {
            ref: inputRef,
            type: 'file',
            accept: 'image/png,image/jpeg,image/webp,image/gif',
            style: { display: 'none' },
            'data-dui-upload': 'input',
            onChange: (event) => {
              const file = event.target.files !== null && event.target.files.length > 0 ? event.target.files[0] : undefined;
              event.target.value = '';
              if (file !== undefined) void onUpload(file);
            },
          }),
          current === '' ? null : h('button', {
            type: 'button',
            className: 'dui-button',
            onClick: () => onSelect(''),
          }, t('image.clear'))),
        uploadError === null ? null : h('div', { className: 'dui-error' }, uploadError),
        h('div', { style: { marginTop: '10px' } },
          h(Row, { label: t('image.fit') },
            h('select', {
              className: 'dui-select',
              value: settings.background.fit,
              'aria-label': t('image.fit'),
              onChange: (event) => onUpdate((draft) => {
                draft.background.fit = event.target.value;
              }),
            }, FIT_OPTIONS.map((fit) => h('option', { key: fit, value: fit }, t(`fit.${fit}`))))),
          h(Row, { label: t('image.position') },
            h('select', {
              className: 'dui-select',
              value: settings.background.position,
              'aria-label': t('image.position'),
              onChange: (event) => onUpdate((draft) => {
                draft.background.position = event.target.value;
              }),
            }, POSITION_OPTIONS.map((position) => h('option', { key: position, value: position }, t(`pos.${position}`))))),
          h(RangeRow, {
            label: t('image.opacity'),
            min: 5,
            max: 100,
            value: settings.background.opacity,
            unit: '%',
            onChange: (value) => onUpdate((draft) => {
              draft.background.opacity = value;
            }),
          }),
          h(RangeRow, {
            label: t('image.blur'),
            min: 0,
            max: 40,
            value: settings.background.blur,
            unit: 'px',
            onChange: (value) => onUpdate((draft) => {
              draft.background.blur = value;
            }),
          }),
          h(RangeRow, {
            label: t('image.dim'),
            min: 0,
            max: 90,
            value: settings.background.dim,
            unit: '%',
            hint: t('image.dimHint'),
            onChange: (value) => onUpdate((draft) => {
              draft.background.dim = value;
            }),
          }),
          h(RangeRow, {
            label: t('image.panelOpacity'),
            min: 0,
            max: 100,
            value: settings.background.panelOpacity,
            unit: '%',
            hint: t('image.panelOpacityHint'),
            onChange: (value) => onUpdate((draft) => {
              draft.background.panelOpacity = value;
            }),
          })));
    }
    // @AI-End jM8xQ 20261023 DSH

    // @AI-Begin rJ7xN 20261111 DSH
    /**
     * Automatic clarity protection: the switch, the strength selector and a live
     * status line that reports what the guard measured and whether it had to lift
     * the panel opacity.
     * @param props - current settings, computed plan and the settings mutator.
     * @returns the clarity card.
     */
    function ClaritySection({ settings, plan, onUpdate }) {
      const clarity = settings.clarity === undefined || settings.clarity === null ? DEFAULT_SETTINGS.clarity : settings.clarity;
      const level = CLARITY_LEVELS.includes(clarity.level) ? clarity.level : DEFAULT_SETTINGS.clarity.level;
      const status = (() => {
        // @AI-Begin zT8kM 20261111 DSH
        if (!settings.enabled) return t('clarity.status.off');
        // @AI-End zT8kM 20261111 DSH
        if (settings.background.image === '') return t('clarity.status.noImage');
        if (clarity.enabled === false) return t('clarity.status.off');
        if (!plan.analyzed) return t('clarity.status.analyzing');
        if (plan.raised) {
          return t('clarity.status.raised', {
            from: Math.round(plan.userAlpha * 100),
            to: Math.round(plan.alpha * 100),
          });
        }
        return t('clarity.status.ok', {
          alpha: Math.round(plan.alpha * 100),
          target: plan.target,
        });
      })();
      return h(Card, { title: t('section.clarity'), hint: t('section.clarityHint') },
        h(Switch, {
          checked: clarity.enabled !== false,
          label: t('clarity.enable'),
          onChange: (checked) => onUpdate((draft) => {
            draft.clarity = { ...draft.clarity, enabled: checked };
          }),
        }),
        h('div', { className: 'dui-cardHint', style: { marginTop: '4px' } }, t('clarity.enableHint')),
        h(Row, { label: t('clarity.level') },
          h('select', {
            className: 'dui-select',
            value: level,
            'aria-label': t('clarity.level'),
            onChange: (event) => onUpdate((draft) => {
              draft.clarity = { ...draft.clarity, level: event.target.value };
            }),
          }, CLARITY_LEVELS.map((value) => h('option', { key: value, value }, t(`clarity.level.${value}`))))),
        h('div', { className: 'dui-preview', 'data-dui-clarity-status': '1' }, status));
    }
    // @AI-End rJ7xN 20261111 DSH

    // @AI-Begin kP4bR 20261023 DSH
    /**
     * The `main` panel: every appearance control plus the save status.
     * @returns the panel page.
     */
    function CustomizerPage() {
      const [, forceRender] = React.useState(0);
      React.useEffect(() => subscribe(() => forceRender((count) => count + 1)), []);
      const [resetArmed, setResetArmed] = React.useState(false);

      if (state.phase === 'loading' || state.settings === null) {
        return h('section', { className: 'dui-page' },
          h('div', { className: 'dui-scroll' },
            h('h1', { className: 'dui-title' }, t('panel.title')),
            h('p', { className: 'dui-subtitle' }, t('status.loading'))));
      }

      const settings = state.settings;
      // @AI-Begin qA3wE 20261111 DSH
      const claritySample = settings.background.image === '' ? null : claritySamples.get(settings.background.image);
      const clarityPlan = buildClarityPlan(settings, claritySample === undefined ? null : claritySample);
      // @AI-End qA3wE 20261111 DSH
      const statusKey = state.saving ? 'status.saving' : state.saveError !== null ? 'status.saveError' : state.dirty ? 'status.dirty' : 'status.ready';
      const statusState = state.saveError !== null ? 'error' : state.saving ? 'saving' : 'idle';
      const statusText = state.saveError !== null
        ? t('status.saveError', { error: state.saveError })
        : !settings.enabled
          ? t('status.off')
          : t(statusKey);
      const previewTitle = (() => {
        if (settings.title.text.trim() === '') return PRODUCT_TITLE;
        if (!settings.title.keepSession) return settings.title.text.trim();
        return `${settings.title.text.trim()} — ${t('title.sessionPlaceholder')}`;
      })();

      const statusNode = h('div', { className: 'dui-status', 'data-dui-state': statusState, 'data-dui-status': '1' },
        statusText,
        state.error === null ? null : h('button', {
          type: 'button',
          className: 'dui-statusButton',
          onClick: () => {
            void loadFromHost();
          },
        }, t('status.retry')));

      return h('section', { className: 'dui-page', 'aria-label': t('panel.title') },
        h('div', { className: 'dui-scroll' },
          h('header', { className: 'dui-head' },
            h('div', null,
              h('h1', { className: 'dui-title' }, t('panel.title')),
              h('p', { className: 'dui-subtitle' }, t('panel.subtitle'))),
            h('div', { className: 'dui-headActions' },
              statusNode,
              h(Switch, {
                checked: settings.enabled,
                label: t('toggle.enable'),
                onChange: (checked) => updateSettings((draft) => {
                  draft.enabled = checked;
                }),
              }))),

          settings.enabled ? null : h('div', { className: 'dui-offBanner' },
            h('strong', null, t('section.off')),
            h('div', null, t('section.offHint'))),

          h(Card, { title: t('section.preset'), hint: t('section.presetHint') },
            h(PresetGrid, { settings, onApply: applyPreset })),

          h(Card, { title: t('section.color'), hint: t('section.colorHint') },
            h(ColorField, {
              label: t('color.light'),
              value: settings.background.color.light,
              onChange: (value) => updateSettings((draft) => {
                draft.background.color.light = value;
              }),
            }),
            h(ColorField, {
              label: t('color.dark'),
              value: settings.background.color.dark,
              onChange: (value) => updateSettings((draft) => {
                draft.background.color.dark = value;
              }),
            })),

          h(Card, { title: t('section.accent'), hint: t('section.accentHint') },
            h(Switch, {
              checked: settings.accent.enabled,
              label: t('accent.enable'),
              onChange: (checked) => updateSettings((draft) => {
                draft.accent.enabled = checked;
              }),
            }),
            settings.accent.enabled
              ? h('div', { style: { marginTop: '8px' } },
                h(ColorField, {
                  label: t('accent.light'),
                  value: settings.accent.light,
                  onChange: (value) => updateSettings((draft) => {
                    draft.accent.light = value;
                  }),
                }),
                h(ColorField, {
                  label: t('accent.dark'),
                  value: settings.accent.dark,
                  onChange: (value) => updateSettings((draft) => {
                    draft.accent.dark = value;
                  }),
                }))
              : null),

          h(WallpaperSection, {
            settings,
            images: state.images,
            uploading: state.uploading,
            uploadError: state.uploadError,
            onUpload: uploadImage,
            onSelect: selectImage,
            onDelete: deleteImage,
            onUpdate: updateSettings,
          }),

          // @AI-Begin yR5tK 20261111 DSH
          h(ClaritySection, { settings, plan: clarityPlan, onUpdate: updateSettings }),
          // @AI-End yR5tK 20261111 DSH

          h(Card, { title: t('section.title'), hint: t('section.titleHint', { product: PRODUCT_TITLE }) },
            h(Row, { label: t('title.text') },
              h('input', {
                className: 'dui-titleInput',
                type: 'text',
                maxLength: 120,
                placeholder: t('title.placeholder'),
                value: settings.title.text,
                'aria-label': t('title.text'),
                onChange: (event) => updateSettings((draft) => {
                  draft.title.text = event.target.value;
                }),
              })),
            h(Row, { label: t('title.keepSession') },
              h(Switch, {
                checked: settings.title.keepSession,
                label: '',
                'aria-label': t('title.keepSession'),
                onChange: (checked) => updateSettings((draft) => {
                  draft.title.keepSession = checked;
                }),
              })),
            h('div', { className: 'dui-cardHint', style: { marginBottom: '4px' } }, t('title.keepSessionHint')),
            h(Row, { label: t('title.sidebar') },
              h(Switch, {
                checked: settings.title.sidebar !== false,
                label: '',
                'aria-label': t('title.sidebar'),
                onChange: (checked) => updateSettings((draft) => {
                  draft.title.sidebar = checked;
                }),
              })),
            h('div', { className: 'dui-cardHint', style: { marginBottom: '4px' } }, t('title.sidebarHint')),
            h('div', { className: 'dui-preview', 'data-dui-title-preview': '1' }, t('title.preview', { value: previewTitle })),
            settings.title.text.trim() === '' || settings.title.sidebar === false
              ? null
              : h('div', { className: 'dui-preview', 'data-dui-title-sidebar-preview': '1' }, t('title.previewSidebar', { value: settings.title.text.trim() })),
            h('div', { style: { marginTop: '10px' } },
              h('button', {
                type: 'button',
                className: 'dui-button',
                onClick: () => updateSettings((draft) => {
                  draft.title.text = '';
                }),
              }, t('title.reset')))),

          // @AI-Begin gV4sY 20261110 DSH
          h(Card, { title: t('section.workspaces'), hint: t('section.workspacesHint') },
            h(Switch, {
              checked: settings.workspaces.sortByRecent,
              label: t('workspaces.sortByRecent'),
              onChange: (checked) => updateSettings((draft) => {
                draft.workspaces.sortByRecent = checked;
              }),
            }),
            h('div', { className: 'dui-cardHint', style: { marginTop: '4px' } }, t('workspaces.sortByRecentHint'))),
          // @AI-End gV4sY 20261110 DSH

          h('div', { className: 'dui-row', style: { justifyContent: 'flex-start', gap: '10px' } },
            h('button', {
              type: 'button',
              className: resetArmed ? 'dui-button dui-button--danger' : 'dui-button',
              'data-dui-action': 'reset',
              onClick: () => {
                if (resetArmed) {
                  setResetArmed(false);
                  resetAll();
                } else {
                  setResetArmed(true);
                  window.setTimeout(() => setResetArmed(false), 4000);
                }
              },
            }, resetArmed ? t('action.resetArmed') : t('action.reset'))),

          h('p', { className: 'dui-footer' }, t('footer.hint'))));
    }

    /**
     * Decorative palette glyph for the sidebar row; the sidebar owns the label.
     * @param props - the sidebar's requested icon edge and selection flag.
     * @returns an inline SVG.
     */
    function CustomizerIcon({ size }) {
      const edge = typeof size === 'number' && Number.isFinite(size) ? size : 18;
      return h('svg', {
        width: edge,
        height: edge,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('path', { d: 'M8 1.8a6.2 6.2 0 1 0 0 12.4c.9 0 1.4-.6 1.4-1.3 0-.5-.2-.8-.2-1.2 0-.7.6-1.1 1.3-1.1h1.1c1.4 0 2.6-1.1 2.6-2.6C14.2 4.2 11.5 1.8 8 1.8Z' }),
        h('circle', { cx: 5.4, cy: 6.3, r: 0.9, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 8.6, cy: 4.8, r: 0.9, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 4.6, cy: 9.5, r: 0.9, fill: 'currentColor', stroke: 'none' }));
    }
    // @AI-End kP4bR 20261023 DSH

    // @AI-Begin lQ7wS 20261023 DSH
    /**
     * Mount the plugin surfaces: locale dictionaries, the global stylesheet, the
     * Host-backed appearance state, the `main` panel, and its sidebar entry.
     * @param ctx - Client root context.
     */
    function apply(ctx) {
      boundContext = ctx;
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-customizer: dictionaries');
      boundTranslate = ctx.locale.bind(NS);

      // Paint the cached appearance immediately, then reconcile with the Host.
      const cached = readCachedSettings();
      if (cached !== null) {
        setState({ settings: cached });
        applyAppearance(cached);
      }
      void loadFromHost();

      ctx.effect(() => {
        if (typeof document === 'undefined') return undefined;
        installStylesheet(cached ?? DEFAULT_SETTINGS, '');
        return () => {
          if (themeDisposer !== null) {
            try {
              themeDisposer();
            } catch {
              // Already disposed by the theme runtime.
            }
            themeDisposer = null;
          }
          if (titleController !== null && titleController.observer !== null) {
            titleController.observer.disconnect();
          }
          titleController = null;
          if (brandObserver !== null) brandObserver.disconnect();
          brandObserver = null;
          brandSyncScheduled = false;
          const brandSlot = document.querySelector(BRAND_SLOT_SELECTOR);
          if (brandSlot !== null) brandSlot.removeAttribute(BRAND_TEXT_ATTR);
          const style = document.getElementById(STYLE_ID);
          if (style !== null) style.remove();
          document.documentElement.removeAttribute(ROOT_ATTR);
          document.documentElement.removeAttribute(BRAND_ATTR);
          // @AI-Begin zD2nP 20261111 DSH
          document.documentElement.removeAttribute(CLARITY_ATTR);
          // @AI-End zD2nP 20261111 DSH
          try {
            window.localStorage.removeItem(CACHE_KEY);
          } catch {
            // Ignore blocked storage.
          }
        };
      }, 'ui-customizer: styles and appearance');

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, CustomizerPage));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 30,
        locale: NS,
        label: () => (boundTranslate === null ? 'ui-customizer' : boundTranslate('panel.label')),
      }, CustomizerIcon));
      // @AI-Begin hP7vK 20261110 DSH
      // Renderless: keeps the sidebar Workspace groups ordered by latest task
      // activity. A Host without the frame-wide overlay seat keeps everything else.
      try {
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'ui-customizer-workspace-order',
          order: 900,
          locale: NS,
        }, WorkspaceOrderSorter));
      } catch (error) {
        console.warn('[dsh-ui-customizer] shell.overlay seat unavailable', error);
      }
      // @AI-End hP7vK 20261110 DSH
    }
    // @AI-End lQ7wS 20261023 DSH

    return {
      // @AI-Begin aT7kR 20261123 Claude Code
      // 面板只需要 slots / locale / theme 三个服务；uiWorkspace 仍通过 ctx.get 惰性获取，
      // 这样没有该服务的旧 Host 也能加载全部外观功能。
      inject: ['slots', 'locale', 'theme'],
      // @AI-End aT7kR 20261123 Claude Code
      apply,
      // @AI-Begin jW2cB 20261110 DSH
      // Pure helpers exposed for the offline smoke test; the loader only reads
      // `inject` and `apply`.
      __orderHelpers: { desiredWorkspaceOrder, workspaceMoveSequence },
      // @AI-End jW2cB 20261110 DSH
      // @AI-Begin kF7mB 20261111 DSH
      // Pure clarity helpers exposed for the offline smoke test; the loader only
      // reads `inject` and `apply`.
      __clarityHelpers: { contrastRatio, summarizePixels, minimumSurfaceAlpha, buildClarityPlan, buildTokenPairs },
      // @AI-End kF7mB 20261111 DSH
    };
  },
});
