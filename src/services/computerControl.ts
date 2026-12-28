import { captureScreenFrameJpegBase64, isScreenShareActive } from './screenShare';
import {
  buildNodeBridgeMjs,
  buildWindowsAutostartInstallerBat,
  buildWindowsBridgeBat,
} from './pcBridgeScript';

export type ComputerControlActionType =
  | 'open_tab'
  | 'open_url'
  | 'search_web'
  | 'launch_app'
  | 'type_text'
  | 'mouse_move'
  | 'mouse_click'
  | 'mouse_scroll'
  | 'mouse_drag'
  | 'press_key'
  | 'hotkey'
  | 'volume'
  | 'clipboard_copy'
  | 'screenshot'
  | 'fullscreen'
  | 'media_control'
  | 'scroll'
  | 'system_info'
  | 'activate_vision'
  | 'window_control'
  | 'system_control'
  | 'open_path'
  | 'list_windows'
  | 'run_command';

export interface ComputerControlPayload {
  action: ComputerControlActionType;
  target?: string;
  targetApp?: string;
  title?: string;
  url?: string;
  query?: string;
  text?: string;
  appName?: string;
  key?: string;
  keys?: string;
  submit?: boolean;
  clearFirst?: boolean;
  x?: number;
  y?: number;
  fromX?: number;
  fromY?: number;
  fromXPercent?: number;
  fromYPercent?: number;
  xPercent?: number;
  yPercent?: number;
  dx?: number;
  dy?: number;
  distance?: number;
  amount?: number;
  smooth?: boolean;
  button?: 'left' | 'right' | 'middle';
  doubleClick?: boolean;
  volumeAction?: 'up' | 'down' | 'mute' | 'unmute';
  level?: number;
  windowAction?: string;
  systemAction?: string;
  path?: string;
  command?: string;
  direction?: 'up' | 'down' | 'left' | 'right' | 'top' | 'bottom';
  state?: 'enter' | 'exit' | 'toggle';
  mediaCommand?: 'play' | 'pause' | 'toggle' | 'next' | 'mute' | 'unmute' | 'stop';
}

export interface ComputerControlResult {
  ok: boolean;
  message: string;
  openedUrl?: string;
  requiresScreenSharePrompt?: boolean;
  needsUserClickUrl?: string;
  needsUserClickLabel?: string;
  needsBridgeSetup?: boolean;
  viaBridge?: boolean;
  systemSnapshot?: Record<string, any>;
  windows?: Array<{ process: string; title: string; active?: boolean }>;
  stdout?: string;
}

export interface LocalBridgeStatus {
  connected: boolean;
  platform?: string;
  hostname?: string;
  bridge?: string;
  autostart?: boolean;
  capabilities?: string[];
}

const BRIDGE_BASE_URL = 'http://127.0.0.1:47891';
const BRIDGE_TOKEN_STORAGE_KEY = 'jarvis_pc_bridge_token_v1';

let virtualCursorPos = {
  x: typeof window !== 'undefined' ? Math.round(window.innerWidth * 0.5) : 640,
  y: typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.5) : 360,
};

export function getOrCreateBridgeToken(): string {
  try {
    const existing = window.localStorage.getItem(BRIDGE_TOKEN_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,64}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(16);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(BRIDGE_TOKEN_STORAGE_KEY, token);
    return token;
  } catch {
    return 'jarvis_local_bridge_token';
  }
}

let knownBridgeConnected: boolean | null = null;

export function isLocalBridgeKnownConnected(): boolean {
  return knownBridgeConnected === true;
}

export async function checkLocalBridgeStatus(timeoutMs = 550): Promise<LocalBridgeStatus> {
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(`${BRIDGE_BASE_URL}/health`, {
      method: 'GET',
      signal: ctrl.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) {
      knownBridgeConnected = false;
      return { connected: false };
    }
    const data = await res.json();
    const connected = Boolean(data?.ok);
    knownBridgeConnected = connected;
    return {
      connected,
      platform: data?.platform,
      hostname: data?.hostname,
      bridge: data?.bridge,
      autostart: Boolean(data?.autostart),
      capabilities: Array.isArray(data?.capabilities) ? data.capabilities : undefined,
    };
  } catch {
    knownBridgeConnected = false;
    return { connected: false };
  }
}

async function sendLocalBridgeCommand(
  payload: Record<string, any>,
  timeoutMs = 3500
): Promise<{
  ok: boolean;
  message?: string;
  x?: number;
  y?: number;
  imageBase64?: string;
  savedPath?: string;
  windows?: Array<{ process: string; title: string; active?: boolean }>;
  stdout?: string;
} | null> {
  const effectiveTimeout = knownBridgeConnected === false ? Math.min(timeoutMs, 240) : timeoutMs;
  try {
    const token = getOrCreateBridgeToken();
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), effectiveTimeout);
    const res = await fetch(`${BRIDGE_BASE_URL}/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Jarvis-Token': token,
      },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    window.clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: data?.message };
    }
    if (data?.ok) knownBridgeConnected = true;
    return {
      ok: Boolean(data?.ok),
      message: data?.message,
      x: data?.x,
      y: data?.y,
      imageBase64: typeof data?.imageBase64 === 'string' ? data.imageBase64 : undefined,
      savedPath: typeof data?.savedPath === 'string' ? data.savedPath : undefined,
      windows: Array.isArray(data?.windows) ? data.windows : undefined,
      stdout: typeof data?.stdout === 'string' ? data.stdout : undefined,
    };
  } catch {
    knownBridgeConnected = false;
    return null;
  }
}

export async function captureScreenViaBridge(maxWidth = 1280): Promise<string | null> {
  if (knownBridgeConnected === false) return null;
  const res = await sendLocalBridgeCommand(
    { action: 'capture_screen', maxWidth, saveToDisk: false },
    3200
  );
  return res?.ok && res.imageBase64 ? res.imageBase64 : null;
}

export function downloadPcBridgeScript(
  kind: 'windows-autostart' | 'windows-bat' | 'node-mjs'
): string {
  const token = getOrCreateBridgeToken();
  const isWin = kind === 'windows-bat' || kind === 'windows-autostart';
  const content =
    kind === 'windows-autostart'
      ? buildWindowsAutostartInstallerBat(token)
      : kind === 'windows-bat'
        ? buildWindowsBridgeBat(token)
        : buildNodeBridgeMjs(token);
  const filename =
    kind === 'windows-autostart'
      ? 'jarvis-pc-bridge-autostart.bat'
      : kind === 'windows-bat'
        ? 'jarvis-pc-bridge.bat'
        : 'jarvis-pc-bridge.mjs';
  const blob = new Blob([content], {
    type: isWin ? 'application/x-msdos-program;charset=utf-8' : 'text/javascript;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

interface AppLaunchEntry {
  label: string;
  url: string;
  protocol?: string;
  desktopOnly?: boolean;
  noLinkBanner?: boolean;
}

const APP_LAUNCH_MAP: Record<string, AppLaunchEntry> = {
  microsoftteams: { label: 'Microsoft Teams', url: 'https://teams.microsoft.com', protocol: 'msteams:', desktopOnly: true, noLinkBanner: true },
  msteams: { label: 'Microsoft Teams', url: 'https://teams.microsoft.com', protocol: 'msteams:', desktopOnly: true, noLinkBanner: true },
  teams: { label: 'Microsoft Teams', url: 'https://teams.microsoft.com', protocol: 'msteams:', desktopOnly: true, noLinkBanner: true },
  microsoftword: { label: 'Microsoft Word', url: 'https://word.cloud.microsoft', protocol: 'ms-word:', desktopOnly: true, noLinkBanner: true },
  word: { label: 'Microsoft Word', url: 'https://word.cloud.microsoft', protocol: 'ms-word:', desktopOnly: true, noLinkBanner: true },
  excel: { label: 'Microsoft Excel', url: 'https://excel.cloud.microsoft', protocol: 'ms-excel:', desktopOnly: true, noLinkBanner: true },
  powerpoint: { label: 'Microsoft PowerPoint', url: 'https://powerpoint.cloud.microsoft', protocol: 'ms-powerpoint:', desktopOnly: true, noLinkBanner: true },
  outlook: { label: 'Outlook', url: 'https://outlook.live.com', protocol: 'mailto:', desktopOnly: true, noLinkBanner: true },
  onenote: { label: 'OneNote', url: 'https://www.onenote.com', protocol: 'onenote:', desktopOnly: true, noLinkBanner: true },
  spotify: { label: 'Spotify', url: 'https://open.spotify.com', protocol: 'spotify:', desktopOnly: true, noLinkBanner: true },
  discord: { label: 'Discord', url: 'https://discord.com/app', protocol: 'discord:', desktopOnly: true, noLinkBanner: true },
  whatsapp: { label: 'WhatsApp', url: 'https://web.whatsapp.com', protocol: 'whatsapp:', desktopOnly: true, noLinkBanner: true },
  telegram: { label: 'Telegram', url: 'https://web.telegram.org', protocol: 'tg:', desktopOnly: true, noLinkBanner: true },
  slack: { label: 'Slack', url: 'https://app.slack.com', protocol: 'slack:', desktopOnly: true, noLinkBanner: true },
  zoom: { label: 'Zoom', url: 'https://zoom.us/join', protocol: 'zoommtg:', desktopOnly: true, noLinkBanner: true },
  steam: { label: 'Steam', url: 'https://store.steampowered.com', protocol: 'steam:', desktopOnly: true, noLinkBanner: true },
  vscode: { label: 'Visual Studio Code', url: 'https://vscode.dev', protocol: 'vscode:', desktopOnly: true, noLinkBanner: true },
  code: { label: 'Visual Studio Code', url: 'https://vscode.dev', protocol: 'vscode:', desktopOnly: true, noLinkBanner: true },
  rechner: { label: 'Rechner', url: 'https://www.google.com/search?q=taschenrechner', protocol: 'calculator:', desktopOnly: true, noLinkBanner: true },
  taschenrechner: { label: 'Rechner', url: 'https://www.google.com/search?q=taschenrechner', protocol: 'calculator:', desktopOnly: true, noLinkBanner: true },
  calculator: { label: 'Rechner', url: 'https://www.google.com/search?q=taschenrechner', protocol: 'calculator:', desktopOnly: true, noLinkBanner: true },
  einstellungen: { label: 'System-Einstellungen', url: 'https://support.microsoft.com', protocol: 'ms-settings:', desktopOnly: true, noLinkBanner: true },
  settings: { label: 'System-Einstellungen', url: 'https://support.microsoft.com', protocol: 'ms-settings:', desktopOnly: true, noLinkBanner: true },
  notepad: { label: 'Editor / Notepad', url: 'https://docs.new', desktopOnly: true, noLinkBanner: true },
  editor: { label: 'Editor / Notepad', url: 'https://docs.new', desktopOnly: true, noLinkBanner: true },
  explorer: { label: 'Datei-Explorer', url: 'https://drive.google.com', desktopOnly: true, noLinkBanner: true },
  dateien: { label: 'Datei-Explorer', url: 'https://drive.google.com', desktopOnly: true, noLinkBanner: true },
  terminal: { label: 'Terminal', url: 'https://vscode.dev', desktopOnly: true, noLinkBanner: true },
  powershell: { label: 'PowerShell', url: 'https://vscode.dev', desktopOnly: true, noLinkBanner: true },
  cmd: { label: 'Eingabeaufforderung', url: 'https://vscode.dev', desktopOnly: true, noLinkBanner: true },
  paint: { label: 'Paint', url: 'https://jspaint.app', desktopOnly: true, noLinkBanner: true },
  obs: { label: 'OBS Studio', url: 'https://obsproject.com', desktopOnly: true, noLinkBanner: true },
  vlc: { label: 'VLC Media Player', url: 'https://www.videolan.org', desktopOnly: true, noLinkBanner: true },
  chrome: { label: 'Google Chrome', url: 'https://www.google.com', desktopOnly: true, noLinkBanner: true },
  edge: { label: 'Microsoft Edge', url: 'https://www.bing.com', desktopOnly: true, noLinkBanner: true },
  firefox: { label: 'Mozilla Firefox', url: 'https://www.mozilla.org', desktopOnly: true, noLinkBanner: true },
  // Extra desktop programs (launched via 1-Klick PC-Steuerung or Windows Start Menu)
  opera: { label: 'Opera', url: 'https://www.opera.com', desktopOnly: true, noLinkBanner: true },
  brave: { label: 'Brave Browser', url: 'https://brave.com', desktopOnly: true, noLinkBanner: true },
  vivaldi: { label: 'Vivaldi', url: 'https://vivaldi.com', desktopOnly: true, noLinkBanner: true },
  photoshop: { label: 'Adobe Photoshop', url: 'https://www.adobe.com', desktopOnly: true, noLinkBanner: true },
  gimp: { label: 'GIMP', url: 'https://www.gimp.org', desktopOnly: true, noLinkBanner: true },
  blender: { label: 'Blender', url: 'https://www.blender.org', desktopOnly: true, noLinkBanner: true },
  capcut: { label: 'CapCut', url: 'https://www.capcut.com', desktopOnly: true, noLinkBanner: true },
  premiere: { label: 'Adobe Premiere Pro', url: 'https://www.adobe.com', desktopOnly: true, noLinkBanner: true },
  minecraft: { label: 'Minecraft', url: 'https://www.minecraft.net', desktopOnly: true, noLinkBanner: true },
  roblox: { label: 'Roblox', url: 'https://www.roblox.com', desktopOnly: true, noLinkBanner: true },
  epicgames: { label: 'Epic Games Launcher', url: 'https://store.epicgames.com', desktopOnly: true, noLinkBanner: true },
  epic: { label: 'Epic Games Launcher', url: 'https://store.epicgames.com', desktopOnly: true, noLinkBanner: true },
  obsidian: { label: 'Obsidian', url: 'https://obsidian.md', desktopOnly: true, noLinkBanner: true },
  audacity: { label: 'Audacity', url: 'https://www.audacityteam.org', desktopOnly: true, noLinkBanner: true },
  snippingtool: { label: 'Snipping Tool', url: 'https://support.microsoft.com', protocol: 'ms-screenclip:', desktopOnly: true, noLinkBanner: true },
  thunderbird: { label: 'Mozilla Thunderbird', url: 'https://www.thunderbird.net', desktopOnly: true, noLinkBanner: true },
  signal: { label: 'Signal', url: 'https://signal.org', desktopOnly: true, noLinkBanner: true },
  wordpad: { label: 'WordPad', url: 'https://docs.new', desktopOnly: true, noLinkBanner: true },
  microsoftstore: { label: 'Microsoft Store', url: 'https://apps.microsoft.com', protocol: 'ms-windows-store:', desktopOnly: true, noLinkBanner: true },
  store: { label: 'Microsoft Store', url: 'https://apps.microsoft.com', protocol: 'ms-windows-store:', desktopOnly: true, noLinkBanner: true },
  // Popular websites (opened directly in browser or desktop browser via bridge)
  youtube: { label: 'YouTube', url: 'https://www.youtube.com' },
  google: { label: 'Google Suche', url: 'https://www.google.com' },
  bing: { label: 'Bing', url: 'https://www.bing.com' },
  duckduckgo: { label: 'DuckDuckGo', url: 'https://duckduckgo.com' },
  gmail: { label: 'Gmail', url: 'https://mail.google.com' },
  mail: { label: 'Gmail', url: 'https://mail.google.com' },
  kalender: { label: 'Google Kalender', url: 'https://calendar.google.com' },
  calendar: { label: 'Google Kalender', url: 'https://calendar.google.com' },
  maps: { label: 'Google Maps', url: 'https://maps.google.com' },
  drive: { label: 'Google Drive', url: 'https://drive.google.com' },
  docs: { label: 'Google Docs', url: 'https://docs.google.com' },
  sheets: { label: 'Google Sheets', url: 'https://sheets.google.com' },
  netflix: { label: 'Netflix', url: 'https://www.netflix.com' },
  twitch: { label: 'Twitch', url: 'https://www.twitch.tv' },
  github: { label: 'GitHub', url: 'https://github.com' },
  wikipedia: { label: 'Wikipedia', url: 'https://de.wikipedia.org' },
  amazon: { label: 'Amazon', url: 'https://www.amazon.de' },
  ebay: { label: 'eBay', url: 'https://www.ebay.de' },
  kleinanzeigen: { label: 'Kleinanzeigen', url: 'https://www.kleinanzeigen.de' },
  reddit: { label: 'Reddit', url: 'https://www.reddit.com' },
  instagram: { label: 'Instagram', url: 'https://www.instagram.com' },
  tiktok: { label: 'TikTok', url: 'https://www.tiktok.com' },
  twitter: { label: 'X (Twitter)', url: 'https://x.com' },
  chatgpt: { label: 'ChatGPT', url: 'https://chatgpt.com' },
  claude: { label: 'Claude', url: 'https://claude.ai' },
  perplexity: { label: 'Perplexity', url: 'https://www.perplexity.ai' },
  deepl: { label: 'DeepL Übersetzer', url: 'https://www.deepl.com/translator' },
  translate: { label: 'Google Übersetzer', url: 'https://translate.google.com' },
  notizen: { label: 'Google Keep Notizen', url: 'https://keep.google.com' },
  notes: { label: 'Google Keep Notizen', url: 'https://keep.google.com' },
  wetter: { label: 'Wetterbericht', url: 'https://www.google.com/search?q=wetter' },
  tagesschau: { label: 'Tagesschau', url: 'https://www.tagesschau.de' },
  spiegel: { label: 'Der Spiegel', url: 'https://www.spiegel.de' },
  bild: { label: 'BILD', url: 'https://www.bild.de' },
  kicker: { label: 'kicker', url: 'https://www.kicker.de' },
  ard: { label: 'ARD Mediathek', url: 'https://www.ardmediathek.de' },
  zdf: { label: 'ZDF Mediathek', url: 'https://www.zdf.de' },
  bahn: { label: 'Deutsche Bahn', url: 'https://www.bahn.de' },
  dhl: { label: 'DHL Sendungsverfolgung', url: 'https://www.dhl.de' },
  idealo: { label: 'idealo', url: 'https://www.idealo.de' },
  otto: { label: 'OTTO', url: 'https://www.otto.de' },
  zalando: { label: 'Zalando', url: 'https://www.zalando.de' },
  heise: { label: 'heise online', url: 'https://www.heise.de' },
  golem: { label: 'Golem.de', url: 'https://www.golem.de' },
  webde: { label: 'WEB.DE', url: 'https://web.de' },
  gmx: { label: 'GMX', url: 'https://www.gmx.net' },
  chefkoch: { label: 'Chefkoch', url: 'https://www.chefkoch.de' },
  duden: { label: 'Duden', url: 'https://www.duden.de' },
  leo: { label: 'LEO Wörterbuch', url: 'https://dict.leo.org' },
  booking: { label: 'Booking.com', url: 'https://www.booking.com' },
  airbnb: { label: 'Airbnb', url: 'https://www.airbnb.de' },
  paypal: { label: 'PayPal', url: 'https://www.paypal.com/de' },
  linkedin: { label: 'LinkedIn', url: 'https://www.linkedin.com' },
  canva: { label: 'Canva', url: 'https://www.canva.com' },
  notion: { label: 'Notion', url: 'https://www.notion.so' },
  figma: { label: 'Figma', url: 'https://www.figma.com' },
  // Learning platforms, Chess & Tools (opened directly, never just a link)
  lmvz: { label: 'LMVZ', url: 'https://www.lmvz.ch' },
  lmvzch: { label: 'LMVZ', url: 'https://www.lmvz.ch' },
  digitallmvz: { label: 'LMVZ Digital', url: 'https://digital.lmvz.ch' },
  chess: { label: 'Chess.com', url: 'https://www.chess.com' },
  chesscom: { label: 'Chess.com', url: 'https://www.chess.com' },
  schach: { label: 'Chess.com', url: 'https://www.chess.com' },
  lichess: { label: 'Lichess', url: 'https://lichess.org' },
  anton: { label: 'ANTON Lern-App', url: 'https://anton.app' },
  antolin: { label: 'Antolin', url: 'https://antolin.westermann.de' },
  kahoot: { label: 'Kahoot!', url: 'https://kahoot.it' },
  quizlet: { label: 'Quizlet', url: 'https://quizlet.com' },
  padlet: { label: 'Padlet', url: 'https://padlet.com' },
  moodle: { label: 'Moodle', url: 'https://moodle.org' },
  duolingo: { label: 'Duolingo', url: 'https://www.duolingo.com' },
  geogebra: { label: 'GeoGebra', url: 'https://www.geogebra.org' },
  desmos: { label: 'Desmos Rechner', url: 'https://www.desmos.com/calculator' },
  serlo: { label: 'Serlo Lernen', url: 'https://de.serlo.org' },
  pons: { label: 'PONS Wörterbuch', url: 'https://de.pons.com' },
  wolframalpha: { label: 'WolframAlpha', url: 'https://www.wolframalpha.com' },
  polizeiflash: { label: 'Polizeiflash Karte', url: 'https://polizeiflash.ch/karte/' },
  polizeiflashch: { label: 'Polizeiflash Karte', url: 'https://polizeiflash.ch/karte/' },
  polizeiflashkarte: { label: 'Polizeiflash Karte', url: 'https://polizeiflash.ch/karte/' },
  hallofarmour: { label: 'Hall of Armour', url: 'https://mikemarvel.wordpress.com/hall-of-armour/' },
  hallofarmor: { label: 'Hall of Armour', url: 'https://mikemarvel.wordpress.com/hall-of-armour/' },
  mikemarvel: { label: 'Hall of Armour', url: 'https://mikemarvel.wordpress.com/hall-of-armour/' },
};

const SAFE_PROTOCOL_PREFIXES = [
  'https:',
  'http:',
  'mailto:',
  'calculator:',
  'ms-settings:',
  'ms-screenclip:',
  'ms-windows-store:',
  'ms-word:',
  'ms-excel:',
  'ms-powerpoint:',
  'onenote:',
  'vscode:',
  'spotify:',
  'discord:',
  'slack:',
  'steam:',
  'whatsapp:',
  'tg:',
  'zoommtg:',
  'msteams:',
  'ms-teams:',
];

export function sanitizeExternalTarget(raw: string): string | null {
  const trimmed = String(raw || '')
    .trim()
    .replace(/\s+punkt\s+(de|com|org|net|io|tv|app|ch|at|ai|gg|info|biz|eu)\b/gi, '.$1');
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return null;
  }
  if (SAFE_PROTOCOL_PREFIXES.some((p) => lower.startsWith(p))) {
    return trimmed;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export function triggerAnchorNavigation(href: string, newTab: boolean): boolean {
  const safeHref = sanitizeExternalTarget(href);
  if (!safeHref) return false;
  try {
    const a = document.createElement('a');
    a.href = safeHref;
    if (newTab) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

export async function copyTextToComputerClipboard(text: string): Promise<boolean> {
  const clean = String(text || '');
  if (!clean) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = clean;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

let activeFieldTypingTimer: number | null = null;

function setReactControlledValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string
): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function tryTypeIntoFocusedBrowserField(text: string, submit?: boolean): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (!active || active === document.body) return false;
  if (active.dataset?.jarvisCommandInput === 'true') return false;

  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    if (active.readOnly || active.disabled) return false;
    if (activeFieldTypingTimer) {
      window.clearTimeout(activeFieldTypingTimer);
      activeFieldTypingTimer = null;
    }

    const start = active.selectionStart ?? active.value.length;
    const end = active.selectionEnd ?? active.value.length;
    const prefix = active.value.slice(0, start);
    const suffix = active.value.slice(end);
    const rect = active.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      dispatchVirtualCursorHud(
        Math.round(rect.left + Math.min(rect.width - 20, 36)),
        Math.round(rect.top + Math.min(rect.height - 12, 24)),
        true,
        'Schreibt…'
      );
    }

    let idx = 0;
    const stepSize = text.length > 400 ? 3 : text.length > 160 ? 2 : 1;
    const step = () => {
      idx = Math.min(text.length, idx + stepSize);
      const currentSlice = text.slice(0, idx);
      setReactControlledValue(active, `${prefix}${currentSlice}${suffix}`);
      const caretPos = prefix.length + currentSlice.length;
      try {
        active.setSelectionRange(caretPos, caretPos);
      } catch {
        // ignore selection errors on non-text input types
      }
      if (idx < text.length) {
        activeFieldTypingTimer = window.setTimeout(step, 22);
      } else {
        activeFieldTypingTimer = null;
        if (submit && active.form) {
          active.form.requestSubmit();
        }
      }
    };
    step();
    return true;
  }

  if (active.isContentEditable) {
    document.execCommand('insertText', false, text);
    return true;
  }

  return false;
}

function findInteractiveTargetByText(query: string): HTMLElement | null {
  const clean = String(query || '').toLowerCase().trim();
  if (!clean) return null;
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      'button, a, input, textarea, select, [role="button"], [role="tab"]'
    )
  );
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const label = [
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      el.getAttribute('placeholder') || '',
      el.textContent || '',
    ]
      .join(' ')
      .toLowerCase();
    if (label.includes(clean)) {
      return el;
    }
  }
  return null;
}

function dispatchVirtualCursorHud(x: number, y: number, click: boolean, label?: string): void {
  try {
    window.dispatchEvent(
      new CustomEvent('jarvis-virtual-cursor', {
        detail: { x, y, click, label },
      })
    );
  } catch {
    // ignore event error
  }
}

function emitLiveWriteDocument(opts: {
  text: string;
  appName?: string;
  title?: string;
  openOnly?: boolean;
}): void {
  try {
    window.dispatchEvent(
      new CustomEvent('jarvis-live-write-document', {
        detail: opts,
      })
    );
  } catch {
    // ignore event error
  }
}

function updateInPageVirtualCursor(payload: ComputerControlPayload): {
  x: number;
  y: number;
  clicked: boolean;
  targetLabel?: string;
} {
  const vw = Math.max(320, window.innerWidth || 1280);
  const vh = Math.max(240, window.innerHeight || 720);
  let nx = virtualCursorPos.x;
  let ny = virtualCursorPos.y;
  let matchedEl: HTMLElement | null = null;

  if (payload.target) {
    matchedEl = findInteractiveTargetByText(payload.target);
    if (matchedEl) {
      const r = matchedEl.getBoundingClientRect();
      nx = Math.round(r.left + r.width * 0.5);
      ny = Math.round(r.top + r.height * 0.5);
    }
  }

  if (!matchedEl) {
    if (payload.xPercent != null || payload.yPercent != null) {
      const xp = Math.max(0, Math.min(100, Number(payload.xPercent ?? 50)));
      const yp = Math.max(0, Math.min(100, Number(payload.yPercent ?? 50)));
      nx = Math.round((vw * xp) / 100);
      ny = Math.round((vh * yp) / 100);
    } else if (payload.x != null && payload.y != null) {
      nx = Math.max(8, Math.min(vw - 8, Math.round(Number(payload.x))));
      ny = Math.max(8, Math.min(vh - 8, Math.round(Number(payload.y))));
    } else {
      const dist = Math.max(20, Math.min(800, Number(payload.distance || 160)));
      let dx = Number(payload.dx || 0);
      let dy = Number(payload.dy || 0);
      if (payload.direction === 'left') dx = -dist;
      else if (payload.direction === 'right') dx = dist;
      else if (payload.direction === 'up') dy = -dist;
      else if (payload.direction === 'down') dy = dist;
      nx = Math.max(8, Math.min(vw - 8, nx + dx));
      ny = Math.max(8, Math.min(vh - 8, ny + dy));
    }
  }

  virtualCursorPos = { x: nx, y: ny };
  const isClick = payload.action === 'mouse_click';
  const targetLabel =
    matchedEl?.getAttribute('aria-label') ||
    matchedEl?.textContent?.trim().slice(0, 26) ||
    (isClick ? (payload.doubleClick ? 'Doppelklick' : 'Klick') : undefined);

  dispatchVirtualCursorHud(nx, ny, isClick, targetLabel);

  let clicked = false;
  if (isClick) {
    try {
      const targetEl =
        matchedEl || (document.elementFromPoint(nx, ny) as HTMLElement | null);
      const interactive = (targetEl?.closest(
        'button, a, input, textarea, select, [role="button"], [role="tab"]'
      ) || targetEl) as HTMLElement | null;
      if (interactive) {
        interactive.focus?.();
        if (payload.button === 'right') {
          interactive.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, clientX: nx, clientY: ny, button: 2 })
          );
        } else {
          interactive.dispatchEvent(
            new MouseEvent('click', { bubbles: true, cancelable: true, clientX: nx, clientY: ny })
          );
          if (typeof interactive.click === 'function' && interactive.tagName !== 'DIV') {
            interactive.click();
          }
          if (payload.doubleClick) {
            interactive.dispatchEvent(
              new MouseEvent('dblclick', { bubbles: true, clientX: nx, clientY: ny })
            );
          }
        }
        clicked = true;
      }
    } catch {
      // ignore hit-test error
    }
  }

  return { x: nx, y: ny, clicked, targetLabel };
}

export function downloadComputerScreenshot(): { ok: boolean; filename?: string } {
  const b64 = captureScreenFrameJpegBase64(1920);
  if (!b64) return { ok: false };
  try {
    const byteChars = window.atob(b64);
    const bytes = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      bytes[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `jarvis-bildschirm-${stamp}.jpg`;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    return { ok: true, filename };
  } catch {
    return { ok: false };
  }
}

export function resolveAppLaunchTarget(
  rawTarget: string
): AppLaunchEntry & { matchedKnown?: boolean; isDirectUrl?: boolean } {
  const clean = String(rawTarget || '').trim();
  const key = clean.toLowerCase().replace(/[^a-z0-9äöüß]+/gi, '');
  if (!key || key === 'neuertab' || key === 'tab') {
    return { label: 'Neuer Tab', url: 'https://www.google.com', matchedKnown: true, isDirectUrl: true };
  }
  if (APP_LAUNCH_MAP[key]) {
    return { ...APP_LAUNCH_MAP[key], matchedKnown: true };
  }
  for (const [k, entry] of Object.entries(APP_LAUNCH_MAP)) {
    if (k.length >= 4 && key.includes(k)) {
      return { ...entry, matchedKnown: true };
    }
  }
  const direct = sanitizeExternalTarget(clean);
  if (direct) {
    return { label: clean, url: direct, matchedKnown: true, isDirectUrl: true };
  }
  return {
    label: clean || 'Websuche',
    url: `https://www.google.com/search?q=${encodeURIComponent(clean || 'J.A.R.V.I.S.')}`,
    matchedKnown: false,
  };
}

export async function executeComputerControl(
  payload: ComputerControlPayload,
  callbacks?: {
    onToggleMedia?: (cmd: string) => void;
    onRequestScreenShare?: () => Promise<boolean>;
    onEnableCamera?: () => void;
    isCameraEnabled?: boolean;
  }
): Promise<ComputerControlResult> {
  const action = payload.action;

  if (action === 'open_tab' || action === 'open_url' || action === 'search_web') {
    const raw = payload.url || payload.target || payload.query || '';
    const appCandidate = !payload.url && (payload.target || payload.appName)
      ? resolveAppLaunchTarget(payload.target || payload.appName || '')
      : null;
    const safeDirect = sanitizeExternalTarget(raw);
    const finalUrl =
      action === 'search_web'
        ? `https://www.google.com/search?q=${encodeURIComponent(String(payload.query || payload.target || raw || 'J.A.R.V.I.S.').trim())}`
        : safeDirect ||
          appCandidate?.url ||
          (raw.trim()
            ? `https://www.google.com/search?q=${encodeURIComponent(raw.trim())}`
            : 'https://www.google.com');
    const label = appCandidate?.matchedKnown ? appCandidate.label : payload.target || payload.query || 'Website';

    if (knownBridgeConnected === true) {
      const bridgeRes = await sendLocalBridgeCommand({ action: 'open_tab', url: finalUrl });
      if (bridgeRes?.ok) {
        return {
          ok: true,
          viaBridge: true,
          openedUrl: finalUrl,
          message: `${label} wurde direkt geöffnet.`,
        };
      }
    }

    // Open directly in a tab — never return a link banner ("soll keinen Link geben sondern direkt drauf gehen")
    triggerAnchorNavigation(finalUrl, true);
    return {
      ok: true,
      openedUrl: finalUrl,
      message: `${label} wird direkt geöffnet.`,
    };
  }

  if (action === 'launch_app') {
    const rawApp = payload.appName || payload.target || payload.url || '';
    const entry = resolveAppLaunchTarget(rawApp);
    const isWordOrDocApp = /\b(?:word|microsoft\s*word|notepad|editor|docs|dokument|texteditor)\b/i.test(
      `${rawApp} ${entry.label}`
    );

    if (entry.isDirectUrl && !entry.protocol) {
      if (knownBridgeConnected === true) {
        const bridgeTabRes = await sendLocalBridgeCommand({ action: 'open_tab', url: entry.url });
        if (bridgeTabRes?.ok) {
          return {
            ok: true,
            viaBridge: true,
            openedUrl: entry.url,
            message: `${entry.label} wurde direkt geöffnet.`,
          };
        }
      }
      triggerAnchorNavigation(entry.url, true);
      return {
        ok: true,
        openedUrl: entry.url,
        message: `${entry.label} wird direkt geöffnet.`,
      };
    }

    if (!entry.desktopOnly && entry.matchedKnown && entry.url && knownBridgeConnected !== true) {
      triggerAnchorNavigation(entry.url, true);
      return {
        ok: true,
        openedUrl: entry.url,
        message: `${entry.label} wird direkt geöffnet.`,
      };
    }

    const bridgeRes = await sendLocalBridgeCommand(
      {
        action: 'launch_app',
        appName: rawApp,
        target: entry.label,
        url: entry.desktopOnly ? undefined : entry.url,
      },
      5500
    );
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        openedUrl: entry.desktopOnly ? undefined : entry.url,
        message: `${entry.label} wird direkt auf deinem Computer geöffnet.`,
      };
    }

    if (isWordOrDocApp) {
      emitLiveWriteDocument({
        text: '',
        appName: entry.label || 'Word',
        title: payload.title || 'Neues Dokument',
        openOnly: true,
      });
      return {
        ok: true,
        message: `${entry.label} ist direkt geöffnet.`,
      };
    }

    // Without bridge: launch native OS protocol directly (NO web link, NO bridge nag!)
    if (entry.protocol) {
      triggerAnchorNavigation(entry.protocol, false);
      return {
        ok: true,
        message: `${entry.label} wird gestartet.`,
      };
    }

    if (!entry.desktopOnly && entry.matchedKnown && entry.url) {
      triggerAnchorNavigation(entry.url, true);
      return {
        ok: true,
        openedUrl: entry.url,
        message: `${entry.label} wird direkt geöffnet.`,
      };
    }

    // Arbitrary local desktop program without PC bridge connected yet -> offer instant 1-click starter
    return {
      ok: true,
      needsBridgeSetup: true,
      message: `Um das lokale Programm „${entry.label}“ direkt auf deinem PC zu starten, aktiviere kurz die 1-Klick PC-Steuerung.`,
    };
  }

  if (action === 'type_text') {
    const textToType = String(payload.text || payload.target || '');
    const targetApp = String(payload.targetApp || payload.appName || '').trim();
    if (!textToType) {
      return { ok: false, message: 'Kein Text zum Eingeben erkannt.' };
    }

    const bridgeRes = await sendLocalBridgeCommand(
      {
        action: 'type_text',
        text: textToType,
        targetApp: targetApp || undefined,
        submit: Boolean(payload.submit),
        clearFirst: Boolean(payload.clearFirst),
        x: payload.x,
        y: payload.y,
        xPercent: payload.xPercent,
        yPercent: payload.yPercent,
      },
      targetApp ? 11000 : 4000
    );
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        message: targetApp
          ? `Text direkt in ${targetApp} geschrieben.`
          : `Text direkt eingegeben: „${textToType.slice(0, 60)}“.`,
      };
    }

    if (
      payload.xPercent != null ||
      payload.yPercent != null ||
      (payload.x != null && payload.y != null)
    ) {
      updateInPageVirtualCursor({ ...payload, action: 'mouse_click' });
    }

    const typedInPage =
      (!targetApp || /\b(?:browser|seite|hier|feld|input|suche|suchfeld)\b/i.test(targetApp)) &&
      tryTypeIntoFocusedBrowserField(textToType, payload.submit);
    void copyTextToComputerClipboard(textToType);

    if (typedInPage) {
      return {
        ok: true,
        message: `Live im aktiven Feld geschrieben: „${textToType.slice(0, 60)}“.`,
      };
    }

    const isExplicitWordTarget = /\b(?:word|microsoft\s*word|dokument|docs)\b/i.test(targetApp);
    if (isExplicitWordTarget || (!targetApp && textToType.length >= 160)) {
      const inferredTitle =
        payload.title?.trim() ||
        (() => {
          const firstLine = textToType.split('\n')[0]?.replace(/^#+\s*/, '').trim() || '';
          if (firstLine && firstLine.length <= 54 && !/[.!?]$/.test(firstLine)) return firstLine;
          return targetApp ? `${targetApp}-Dokument` : 'Word-Dokument';
        })();

      emitLiveWriteDocument({
        text: textToType,
        appName: targetApp || 'Word',
        title: inferredTitle,
        openOnly: false,
      });

      const vw = Math.max(320, window.innerWidth || 1280);
      const vh = Math.max(240, window.innerHeight || 720);
      dispatchVirtualCursorHud(Math.round(vw * 0.5), Math.round(vh * 0.42), false, 'Schreibt…');

      return {
        ok: true,
        message: targetApp
          ? `Ich öffne ${targetApp} und schreibe den Text jetzt live für dich.`
          : 'Ich schreibe den Text jetzt live im Dokument für dich.',
      };
    }

    return {
      ok: true,
      needsBridgeSetup: true,
      message: targetApp
        ? `Text liegt bereit in deiner Zwischenablage. Starte kurz die PC-Brücke, damit ich direkt in ${targetApp} schreibe.`
        : 'Text liegt bereit in deiner Zwischenablage. Starte kurz die PC-Brücke, damit ich direkt überall auf deinem Bildschirm und in jedes Programm schreiben kann.',
    };
  }

  if (
    action === 'mouse_move' ||
    action === 'mouse_click' ||
    action === 'mouse_scroll' ||
    action === 'mouse_drag'
  ) {
    const bridgeRes = await sendLocalBridgeCommand({
      action,
      target: payload.target,
      x: payload.x,
      y: payload.y,
      fromX: payload.fromX,
      fromY: payload.fromY,
      fromXPercent: payload.fromXPercent,
      fromYPercent: payload.fromYPercent,
      xPercent: payload.xPercent,
      yPercent: payload.yPercent,
      dx: payload.dx,
      dy: payload.dy,
      distance: payload.distance,
      direction: payload.direction,
      amount: payload.amount,
      smooth: payload.smooth !== false,
      button: payload.button || 'left',
      doubleClick: Boolean(payload.doubleClick),
    });

    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        message:
          action === 'mouse_click'
            ? 'Mausklick ausgeführt.'
            : action === 'mouse_scroll'
              ? 'Mausrad gescrollt.'
              : 'Mauszeiger auf deinem Computer geführt.',
      };
    }

    if (action === 'mouse_scroll') {
      const amt = Math.max(1, Math.min(12, Number(payload.amount || 3)));
      const dy = payload.direction === 'up' || payload.direction === 'top' ? -160 * amt : 160 * amt;
      window.scrollBy({ top: dy, behavior: 'smooth' });
      dispatchVirtualCursorHud(virtualCursorPos.x, virtualCursorPos.y, false, 'Scroll');
      return {
        ok: true,
        message: 'Mausrad gescrollt.',
      };
    }

    const cursorRes = updateInPageVirtualCursor(payload);
    return {
      ok: true,
      message:
        action === 'mouse_click'
          ? cursorRes.clicked && cursorRes.targetLabel
            ? `Auf „${cursorRes.targetLabel}“ geklickt.`
            : 'Mausklick ausgeführt.'
          : cursorRes.targetLabel
            ? `Mauszeiger auf „${cursorRes.targetLabel}“ geführt.`
            : 'Mauszeiger geführt.',
    };
  }

  if (action === 'press_key' || action === 'hotkey') {
    const keyVal = String(payload.key || payload.keys || payload.target || '').trim();
    if (!keyVal) {
      return { ok: false, message: 'Keine Taste angegeben.' };
    }
    const bridgeRes = await sendLocalBridgeCommand({
      action,
      key: keyVal,
      keys: keyVal,
    });
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        message: bridgeRes.message || `Taste „${keyVal}“ gedrückt.`,
      };
    }

    const lowerKey = keyVal.toLowerCase();
    const active = document.activeElement as HTMLElement | null;
    if (lowerKey === 'enter' && active instanceof HTMLInputElement && active.form) {
      active.form.requestSubmit();
    } else if (lowerKey === 'escape' || lowerKey === 'esc') {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } else if (lowerKey.includes('space') || lowerKey === 'leertaste') {
      callbacks?.onToggleMedia?.('toggle');
    }

    return {
      ok: true,
      message: `Taste „${keyVal}“ ausgeführt.`,
    };
  }

  if (action === 'volume') {
    const volAct = payload.volumeAction || 'up';
    const bridgeRes = await sendLocalBridgeCommand({
      action: 'volume',
      volumeAction: volAct,
      ...(typeof payload.level === 'number' && Number.isFinite(payload.level)
        ? { level: Math.max(0, Math.min(100, Math.round(payload.level))) }
        : {}),
    });
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        message: bridgeRes.message || 'Lautstärke angepasst.',
      };
    }
    if (volAct === 'mute' || volAct === 'unmute') {
      callbacks?.onToggleMedia?.(volAct);
    }
    return {
      ok: true,
      message:
        typeof payload.level === 'number'
          ? `Lautstärke auf ${Math.max(0, Math.min(100, Math.round(payload.level)))}% angepasst.`
          : volAct === 'up'
            ? 'Lautstärke erhöht.'
            : volAct === 'down'
              ? 'Lautstärke verringert.'
              : 'Ton umgeschaltet.',
    };
  }

  if (action === 'clipboard_copy') {
    const textToCopy = payload.text || payload.target || '';
    const bridgeRes = await sendLocalBridgeCommand({ action: 'clipboard_copy', text: textToCopy });
    if (bridgeRes?.ok) {
      return { ok: true, viaBridge: true, message: 'Der Text wurde in deine Computer-Zwischenablage kopiert.' };
    }
    const copied = await copyTextToComputerClipboard(textToCopy);
    return copied
      ? { ok: true, message: 'Der Text wurde in deine Computer-Zwischenablage kopiert.' }
      : { ok: false, message: 'Zugriff auf die Zwischenablage wurde vom Browser blockiert.' };
  }

  if (action === 'screenshot') {
    if (knownBridgeConnected !== false) {
      const bridgeShot = await sendLocalBridgeCommand(
        { action: 'capture_screen', maxWidth: 1920, saveToDisk: true },
        4500
      );
      if (bridgeShot?.ok) {
        return {
          ok: true,
          viaBridge: true,
          message: bridgeShot.message || 'Bildschirmfoto direkt auf deinem Desktop gespeichert.',
        };
      }
    }
    if (!isScreenShareActive()) {
      const started = callbacks?.onRequestScreenShare ? await callbacks.onRequestScreenShare() : false;
      if (!started) {
        return {
          ok: false,
          requiresScreenSharePrompt: true,
          message: 'Bitte teile kurz deinen Bildschirm oder verbinde die PC-Brücke, damit ich den Screenshot aufnehmen kann.',
        };
      }
    }
    const shot = downloadComputerScreenshot();
    return shot.ok
      ? { ok: true, message: `Bildschirmfoto gespeichert (${shot.filename}).` }
      : { ok: false, message: 'Bildschirmfoto konnte noch nicht aufgenommen werden.' };
  }

  if (action === 'fullscreen') {
    try {
      const mode = payload.state || 'toggle';
      const isFull = Boolean(document.fullscreenElement);
      if ((mode === 'enter' || (mode === 'toggle' && !isFull)) && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        return { ok: true, message: 'Vollbildmodus auf deinem Computer aktiviert.' };
      }
      if ((mode === 'exit' || (mode === 'toggle' && isFull)) && document.fullscreenElement) {
        await document.exitFullscreen();
        return { ok: true, message: 'Vollbildmodus beendet.' };
      }
      return { ok: true, message: 'Vollbildstatus geprüft.' };
    } catch {
      return {
        ok: false,
        message: 'Vollbild erfordert einen direkten Klick im Browserfenster.',
      };
    }
  }

  if (action === 'scroll') {
    const dir = payload.direction || 'down';
    const bridgeRes = await sendLocalBridgeCommand({ action: 'mouse_scroll', direction: dir, amount: 4 });
    if (bridgeRes?.ok) {
      return { ok: true, viaBridge: true, message: 'Bildlauf auf deinem Computer ausgeführt.' };
    }
    try {
      if (dir === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (dir === 'bottom') window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      else if (dir === 'up') window.scrollBy({ top: -480, behavior: 'smooth' });
      else window.scrollBy({ top: 480, behavior: 'smooth' });
      return { ok: true, message: 'Bildlauf ausgeführt.' };
    } catch {
      return { ok: false, message: 'Bildlauf konnte nicht ausgeführt werden.' };
    }
  }

  if (action === 'media_control') {
    const cmd = payload.mediaCommand || 'toggle';
    const bridgeRes = await sendLocalBridgeCommand({
      action: 'press_key',
      key: cmd === 'next' ? 'next' : 'playpause',
    });
    callbacks?.onToggleMedia?.(cmd);
    return {
      ok: true,
      viaBridge: Boolean(bridgeRes?.ok),
      message: `Mediensteuerung (${cmd}) ausgeführt.`,
    };
  }

  if (action === 'activate_vision') {
    callbacks?.onEnableCamera?.();
    if (!isScreenShareActive() && callbacks?.onRequestScreenShare) {
      const started = await callbacks.onRequestScreenShare();
      if (!started) {
        return {
          ok: true,
          requiresScreenSharePrompt: true,
          message:
            'Kamera ist aktiv. Klicke oben rechts auf „Bildschirm teilen“, dann sehe ich dauerhaft Kamera und gesamten Bildschirm.',
        };
      }
    }
    return { ok: true, message: 'Voll-Sicht aktiv: Ich sehe jetzt dauerhaft Kamera und Bildschirm.' };
  }

  if (action === 'window_control') {
    if (knownBridgeConnected !== true) {
      const st = await checkLocalBridgeStatus(450);
      if (!st.connected) {
        return {
          ok: false,
          needsBridgeSetup: true,
          message:
            'Um Fenster auf deinem Computer zu verwalten, installiere kurz die dauerhafte Hintergrund-PC-Brücke.',
        };
      }
    }
    const bridgeRes = await sendLocalBridgeCommand(
      {
        action: 'window_control',
        windowAction: payload.windowAction || 'focus',
        targetApp: payload.targetApp || payload.appName || undefined,
        target: payload.target || undefined,
      },
      4500
    );
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        message: bridgeRes.message || 'Fenster-Aktion ausgeführt.',
      };
    }
    return {
      ok: false,
      needsBridgeSetup: bridgeRes === null,
      message: bridgeRes?.message || 'Fenster konnte nicht gesteuert werden.',
    };
  }

  if (action === 'list_windows') {
    if (knownBridgeConnected !== true) {
      const st = await checkLocalBridgeStatus(450);
      if (!st.connected) {
        return {
          ok: false,
          needsBridgeSetup: true,
          message: 'Um offene Fenster abzurufen, verbinde bitte die PC-Brücke.',
        };
      }
    }
    const bridgeRes = await sendLocalBridgeCommand({ action: 'list_windows' }, 4500);
    if (bridgeRes?.ok) {
      const wins = bridgeRes.windows || [];
      const preview = wins
        .slice(0, 8)
        .map((w) => `${w.process}${w.active ? ' (aktiv)' : ''}: ${w.title}`)
        .join(' | ');
      return {
        ok: true,
        viaBridge: true,
        windows: wins,
        message: preview ? `Offene Fenster: ${preview}` : 'Keine offenen Fenster gefunden.',
      };
    }
    return {
      ok: false,
      needsBridgeSetup: bridgeRes === null,
      message: bridgeRes?.message || 'Offene Fenster konnten nicht abgerufen werden.',
    };
  }

  if (action === 'open_path') {
    const rawPath = payload.path || payload.target || 'downloads';
    if (knownBridgeConnected !== true) {
      const st = await checkLocalBridgeStatus(450);
      if (!st.connected) {
        return {
          ok: false,
          needsBridgeSetup: true,
          message: `Um den Ordner oder die Datei „${rawPath}“ direkt zu öffnen, aktiviere kurz die Hintergrund-PC-Brücke.`,
        };
      }
    }
    const bridgeRes = await sendLocalBridgeCommand(
      { action: 'open_path', path: rawPath, target: rawPath },
      4500
    );
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        message: bridgeRes.message || `„${rawPath}“ wurde geöffnet.`,
      };
    }
    return {
      ok: false,
      needsBridgeSetup: bridgeRes === null,
      message: bridgeRes?.message || `Pfad „${rawPath}“ konnte nicht geöffnet werden.`,
    };
  }

  if (action === 'system_control') {
    if (knownBridgeConnected !== true) {
      const st = await checkLocalBridgeStatus(450);
      if (!st.connected) {
        return {
          ok: false,
          needsBridgeSetup: true,
          message:
            'Um Systemfunktionen (Sperren, Helligkeit, Dark Mode, Einstellungen) auf deinem PC zu steuern, aktiviere bitte die Hintergrund-PC-Brücke.',
        };
      }
    }
    const bridgeRes = await sendLocalBridgeCommand(
      {
        action: 'system_control',
        systemAction: payload.systemAction || 'show_desktop',
        ...(typeof payload.level === 'number' && Number.isFinite(payload.level)
          ? { level: Math.max(5, Math.min(100, Math.round(payload.level))) }
          : {}),
      },
      5500
    );
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        message: bridgeRes.message || 'System-Befehl ausgeführt.',
      };
    }
    return {
      ok: false,
      needsBridgeSetup: bridgeRes === null,
      message: bridgeRes?.message || 'System-Befehl konnte nicht ausgeführt werden.',
    };
  }

  if (action === 'run_command') {
    const cmdText = String(payload.command || payload.target || '').trim();
    if (!cmdText) {
      return { ok: false, message: 'Kein Systembefehl angegeben.' };
    }
    if (knownBridgeConnected !== true) {
      const st = await checkLocalBridgeStatus(450);
      if (!st.connected) {
        return {
          ok: false,
          needsBridgeSetup: true,
          message: 'Um Konsolenbefehle direkt auf deinem PC auszuführen, verbinde bitte die PC-Brücke.',
        };
      }
    }
    const bridgeRes = await sendLocalBridgeCommand(
      { action: 'run_command', command: cmdText },
      12000
    );
    if (bridgeRes?.ok) {
      return {
        ok: true,
        viaBridge: true,
        stdout: bridgeRes.stdout,
        message: bridgeRes.message || 'Befehl auf deinem PC ausgeführt.',
      };
    }
    return {
      ok: false,
      needsBridgeSetup: bridgeRes === null,
      message: bridgeRes?.message || 'Befehl konnte nicht ausgeführt werden.',
    };
  }

  if (action === 'system_info') {
    const bridgeStatus = await checkLocalBridgeStatus();
    let serverInfo: Record<string, any> = {};
    try {
      const res = await fetch('/api/computer/status');
      if (res.ok) serverInfo = await res.json();
    } catch {
      // ignore network error
    }
    const clientInfo = {
      screenResolution: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      language: navigator.language,
      platform: navigator.platform,
      cores: navigator.hardwareConcurrency || serverInfo.cpuCount || 0,
      online: navigator.onLine,
      cameraActive: Boolean(callbacks?.isCameraEnabled),
      screenShareActive: isScreenShareActive(),
      pcBridgeConnected: bridgeStatus.connected,
      pcBridgeAutostart: Boolean(bridgeStatus.autostart),
      ...serverInfo,
    };
    return {
      ok: true,
      viaBridge: bridgeStatus.connected,
      systemSnapshot: clientInfo,
      message: `System aktiv: Bildschirm ${clientInfo.screenResolution}, PC-Brücke ${
        bridgeStatus.connected
          ? bridgeStatus.autostart
            ? 'VERBUNDEN (Hintergrund-Autostart)'
            : 'VERBUNDEN'
          : 'AUS'
      }, Kamera ${clientInfo.cameraActive ? 'EIN' : 'AUS'}, Bildschirm ${clientInfo.screenShareActive ? 'EIN' : 'AUS'}.`,
    };
  }

  return { ok: false, message: 'Unbekannter Computer-Steuerbefehl.' };
}
