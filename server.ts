import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel, Modality, LiveServerMessage } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveCliArgValue(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === flag && i + 1 < args.length) {
      return args[i + 1];
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.slice(flag.length + 1);
    }
  }
  return undefined;
}

const app = express();
const cliPort = Number(resolveCliArgValue('--port'));
const envPort = Number(process.env.PORT);
const port =
  Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : process.env.NODE_ENV === 'production' && Number.isFinite(envPort) && envPort > 0
      ? envPort
      : 3000;
const listenHost = resolveCliArgValue('--host') || '0.0.0.0';

app.use(express.json({ limit: '25mb' }));

// Server-side Gemini initialization with required telemetry header
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Live API (BidiGenerateContent) and TTS (speechMetadata/speechConfig) require v1beta on @google/genai >= 3.x
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function isLanguageModelRefusal(text: string): boolean {
  const raw = String(text || '').trim();
  if (!raw) return false;
  return (
    /\b(?:i'?m|i\s+am)\s+(?:just|only|merely|strictly)?\s*(?:a|an)\s+(?:large\s+)?(?:language|text(?:-based)?)\s*(?:model|ai|assistant)\b/i.test(
      raw
    ) ||
    /\bas\s+an\s+ai(?:\s+language)?\s+model\b/i.test(raw) ||
    /\b(?:language\s+model|text-based\s+(?:ai|assistant|model))\b.*\b(?:can'?t|cannot|unable|don'?t\s+have)\b/i.test(
      raw
    ) ||
    /\b(?:can'?t|cannot|unable\s+to)\s+(?:help|assist)\s+with\s+that\b/i.test(raw) ||
    /\b(?:i'?m\s+sorry|sorry),?\s+(?:but\s+)?i\s+(?:can'?t|cannot)\s+(?:help|assist|do\s+that|access|see|perform)\b/i.test(
      raw
    ) ||
    /\bich\s+bin\s+(?:nur|lediglich)\s+ein(?:e)?\s+(?:ki-?)?(?:sprachmodell|textbasierte(?:s)?\s+(?:ki|modell|assistent))\b/i.test(
      raw
    )
  );
}

function isPotentialRefusalPrefix(text: string): boolean {
  const trimmed = String(text || '').trim().toLowerCase();
  if (!trimmed) return false;
  if (isLanguageModelRefusal(trimmed)) return true;
  if (trimmed.length <= 44) {
    return /^(?:i['’]?m\b|i am\b|as an ai\b|sorry\b|i can['’]?t\b|i cannot\b|ich bin nur\b)/.test(trimmed);
  }
  return false;
}

function canonicalizeJarvisToolName(rawName: string): string {
  const lower = String(rawName || '').trim().toLowerCase();
  if (
    lower === 'create_event' ||
    lower === 'add_event' ||
    lower === 'schedule_event' ||
    lower === 'create_calendar_event' ||
    lower === 'termin_eintragen'
  ) {
    return 'create_event';
  }
  if (
    lower === 'build_website' ||
    lower === 'create_website' ||
    lower === 'generate_website' ||
    lower === 'update_website' ||
    lower === 'website'
  ) {
    return 'build_website';
  }
  if (
    lower === 'open_ironman_arsenal' ||
    lower === 'show_ironman_arsenal' ||
    lower === 'unlock_ironman' ||
    lower === 'ironman_arsenal'
  ) {
    return 'open_ironman_arsenal';
  }
  if (
    lower === 'close_ironman_arsenal' ||
    lower === 'hide_ironman' ||
    lower === 'lock_ironman'
  ) {
    return 'close_ironman_arsenal';
  }
  if (
    lower === 'open_weapons_arsenal' ||
    lower === 'show_weapons_arsenal' ||
    lower === 'unlock_weapons' ||
    lower === 'weapons_arsenal' ||
    lower === 'handwaffen'
  ) {
    return 'open_weapons_arsenal';
  }
  if (
    lower === 'close_weapons_arsenal' ||
    lower === 'hide_weapons' ||
    lower === 'dismiss_weapons' ||
    lower === 'waffen_weg'
  ) {
    return 'close_weapons_arsenal';
  }
  if (
    lower === 'restore_dismissed_items' ||
    lower === 'restore_all_items' ||
    lower === 'restore_hologram_items' ||
    lower === 'bring_back_items' ||
    lower === 'alle_sachen_wieder' ||
    lower === 'stehl_alle_sachen_wiederher' ||
    lower === 'stell_alle_sachen_wiederher'
  ) {
    return 'restore_dismissed_items';
  }
  if (
    lower === 'remove_hologram_item' ||
    lower === 'delete_hologram_item' ||
    lower === 'hide_hologram_item' ||
    lower === 'delete_weapon' ||
    lower === 'remove_weapon' ||
    lower === 'remove_arc_reactor' ||
    lower === 'delete_arc_reactor' ||
    lower === 'waffe_loeschen' ||
    lower === 'sache_loeschen'
  ) {
    return 'remove_hologram_item';
  }
  if (
    lower === 'computer_control' ||
    lower === 'control_computer' ||
    lower === 'pc_control' ||
    lower === 'desktop_control' ||
    lower === 'computer_steuern' ||
    lower === 'open_app' ||
    lower === 'open_website' ||
    lower === 'take_screenshot'
  ) {
    return 'computer_control';
  }
  if (
    lower === 'new_chat' ||
    lower === 'create_new_chat' ||
    lower === 'start_new_chat' ||
    lower === 'neuer_chat'
  ) {
    return 'new_chat';
  }
  if (
    lower === 'delete_chat' ||
    lower === 'delete_current_chat' ||
    lower === 'remove_chat' ||
    lower === 'chat_loeschen'
  ) {
    return 'delete_chat';
  }
  if (
    lower === 'open_pc_bridge' ||
    lower === 'pc_bridge' ||
    lower === 'pc_bruecke' ||
    lower === 'pc_brücke'
  ) {
    return 'open_pc_bridge';
  }
  if (
    lower === 'get_polizeiflash_karte' ||
    lower === 'polizeiflash_karte' ||
    lower === 'polizeiflash' ||
    lower === 'get_polizeiflash'
  ) {
    return 'get_polizeiflash_karte';
  }
  if (
    lower === 'compose_email' ||
    lower === 'draft_email' ||
    lower === 'send_email' ||
    lower === 'write_email' ||
    lower === 'email_schreiben' ||
    lower === 'email_senden'
  ) {
    return 'compose_email';
  }
  if (
    lower === 'get_hall_of_armour' ||
    lower === 'get_hall_of_armor' ||
    lower === 'hall_of_armour' ||
    lower === 'hall_of_armor' ||
    lower === 'mikemarvel'
  ) {
    return 'get_hall_of_armour';
  }
  if (
    lower === 'delete_email' ||
    lower === 'trash_email' ||
    lower === 'remove_email' ||
    lower === 'archive_email' ||
    lower === 'email_loeschen' ||
    lower === 'mail_loeschen'
  ) {
    return lower === 'archive_email' ? 'archive_email' : 'delete_email';
  }
  if (
    lower === 'delete_event' ||
    lower === 'delete_calendar_event' ||
    lower === 'remove_event' ||
    lower === 'cancel_event' ||
    lower === 'termin_loeschen'
  ) {
    return 'delete_event';
  }
  if (
    lower === 'delete_task' ||
    lower === 'remove_task' ||
    lower === 'aufgabe_loeschen'
  ) {
    return 'delete_task';
  }
  if (
    lower === 'delete_chat_message' ||
    lower === 'remove_chat_message' ||
    lower === 'nachricht_loeschen'
  ) {
    return 'delete_chat_message';
  }
  if (
    lower === 'delete_timer' ||
    lower === 'cancel_timer' ||
    lower === 'stop_timer' ||
    lower === 'timer_loeschen'
  ) {
    return 'delete_timer';
  }
  return lower;
}

function normalizeInlineToolPayload(fnName: string, rawArgs: Record<string, any>): Record<string, any> {
  const canonical = canonicalizeJarvisToolName(fnName);
  const normalizedPayload: Record<string, any> = rawArgs && typeof rawArgs === 'object' ? { ...rawArgs } : {};
  if (canonical === 'create_event') {
    if (!normalizedPayload.summary && (normalizedPayload.title || normalizedPayload.name)) {
      normalizedPayload.summary = String(normalizedPayload.title || normalizedPayload.name).trim();
    }
    if (!normalizedPayload.startDateTime && (normalizedPayload.start_time || normalizedPayload.start)) {
      normalizedPayload.startDateTime = String(normalizedPayload.start_time || normalizedPayload.start).trim();
    }
    if (!normalizedPayload.endDateTime && (normalizedPayload.end_time || normalizedPayload.end)) {
      normalizedPayload.endDateTime = String(normalizedPayload.end_time || normalizedPayload.end).trim();
    }
    if (!normalizedPayload.startDateTime && normalizedPayload.date) {
      const dateStr = String(normalizedPayload.date).trim();
      const rawTime = String(normalizedPayload.time || '09:00').trim().replace(/\s*Uhr$/i, '');
      const timeMatch = rawTime.match(/^(\d{1,2})(?::(\d{2}))?/);
      const hh = timeMatch ? Number(timeMatch[1]) : 9;
      const mm = timeMatch && timeMatch[2] ? Number(timeMatch[2]) : 0;
      const hhStr = String(Number.isFinite(hh) ? hh : 9).padStart(2, '0');
      const mmStr = String(Number.isFinite(mm) ? mm : 0).padStart(2, '0');
      normalizedPayload.startDateTime = `${dateStr}T${hhStr}:${mmStr}:00`;
      if (!normalizedPayload.endDateTime) {
        const endHour = Number.isFinite(hh) ? (hh + 1) % 24 : 10;
        normalizedPayload.endDateTime = `${dateStr}T${String(endHour).padStart(2, '0')}:${mmStr}:00`;
      }
    } else if (normalizedPayload.startDateTime && !normalizedPayload.endDateTime) {
      const startMatch = String(normalizedPayload.startDateTime).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2})?/);
      if (startMatch) {
        const endHour = (Number(startMatch[2]) + 1) % 24;
        normalizedPayload.endDateTime = `${startMatch[1]}T${String(endHour).padStart(2, '0')}:${startMatch[3]}:00`;
      }
    }
    if (typeof normalizedPayload.description !== 'string') normalizedPayload.description = '';
    if (typeof normalizedPayload.location !== 'string') normalizedPayload.location = '';
  } else if (canonical === 'toggle_camera' || canonical === 'toggle_screen_share') {
    if (typeof normalizedPayload.enabled !== 'boolean') {
      normalizedPayload.enabled = normalizedPayload.enabled === 'false' ? false : true;
    }
  } else if (canonical === 'remove_hologram_item') {
    if (!normalizedPayload.item) {
      const candidate =
        normalizedPayload.target ||
        normalizedPayload.name ||
        normalizedPayload.weapon ||
        normalizedPayload.mode ||
        'current';
      normalizedPayload.item = String(candidate).trim();
    }
  } else if (canonical === 'computer_control') {
    if (!normalizedPayload.action) {
      const lowerFn = String(fnName || '').trim().toLowerCase();
      if (lowerFn === 'open_website') normalizedPayload.action = 'open_url';
      else if (lowerFn === 'open_app') normalizedPayload.action = 'launch_app';
      else if (
        normalizedPayload.fromX != null ||
        normalizedPayload.fromY != null ||
        normalizedPayload.fromXPercent != null ||
        normalizedPayload.fromYPercent != null
      ) {
        normalizedPayload.action = 'mouse_drag';
      } else if (normalizedPayload.button || normalizedPayload.doubleClick) normalizedPayload.action = 'mouse_click';
      else if (
        normalizedPayload.x != null ||
        normalizedPayload.y != null ||
        normalizedPayload.dx != null ||
        normalizedPayload.dy != null ||
        normalizedPayload.xPercent != null ||
        normalizedPayload.yPercent != null
      ) {
        normalizedPayload.action = 'mouse_move';
      } else if (normalizedPayload.url) normalizedPayload.action = 'open_url';
      else if (normalizedPayload.query) normalizedPayload.action = 'search_web';
      else if (normalizedPayload.text) normalizedPayload.action = 'type_text';
      else if (normalizedPayload.appName) normalizedPayload.action = 'launch_app';
      else if (normalizedPayload.key || normalizedPayload.keys) normalizedPayload.action = 'press_key';
      else if (normalizedPayload.volumeAction) normalizedPayload.action = 'volume';
      else normalizedPayload.action = 'system_info';
    }
  } else if (canonical === 'compose_email') {
    if (!normalizedPayload.to && (normalizedPayload.recipient || normalizedPayload.email)) {
      normalizedPayload.to = String(normalizedPayload.recipient || normalizedPayload.email).trim();
    }
    if (!normalizedPayload.body && (normalizedPayload.text || normalizedPayload.content || normalizedPayload.message)) {
      normalizedPayload.body = String(
        normalizedPayload.text || normalizedPayload.content || normalizedPayload.message
      ).trim();
    }
    if (!normalizedPayload.subject && normalizedPayload.title) {
      normalizedPayload.subject = String(normalizedPayload.title).trim();
    }
  }
  return normalizedPayload;
}

function extractBalancedJsonObjectAt(str: string, openBraceIndex: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = openBraceIndex; i < str.length; i += 1) {
    const ch = str[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          return str.slice(openBraceIndex, i + 1);
        }
      }
    }
  }
  return null;
}

function parseInlineCallArgs(rawArgsStr: string): Record<string, any> {
  const result: Record<string, any> = {};
  const argRegex = /([a-zA-Z0-9_]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|(true|false|-?\d+(?:\.\d+)?))/gi;
  let m: RegExpExecArray | null;
  while ((m = argRegex.exec(rawArgsStr)) !== null) {
    const key = m[1];
    if (m[2] !== undefined) result[key] = m[2];
    else if (m[3] !== undefined) result[key] = m[3];
    else if (m[4] !== undefined) {
      if (m[4].toLowerCase() === 'true') result[key] = true;
      else if (m[4].toLowerCase() === 'false') result[key] = false;
      else result[key] = Number(m[4]);
    }
  }
  return result;
}

function extractInlineLiveToolCall(raw: string): {
  action: { type: string; title: string; description: string; payload: Record<string, any> } | null;
  cleanedText: string;
} {
  const trimmed = String(raw || '')
    .replace(/`{2,3}(?:json)?\s*/gi, '')
    .replace(/`{2,3}\s*/g, '')
    .trim();
  const bracketMatch = trimmed.match(/\[([A-Z0-9_]+)\s*:\s*(\{[\s\S]*?\})\]/);
  if (bracketMatch) {
    try {
      const fnName = canonicalizeJarvisToolName(bracketMatch[1]);
      const rawArgs = JSON.parse(bracketMatch[2]);
      const normalizedPayload = normalizeInlineToolPayload(fnName, rawArgs);
      return {
        action: { type: fnName, title: fnName, description: '', payload: normalizedPayload },
        cleanedText: trimmed.replace(bracketMatch[0], '').trim(),
      };
    } catch {
      // Fall through to JSON object matcher
    }
  }

  const nameKeyMatch = trimmed.match(/\{[\s\S]{0,80}"(?:name|tool)"\s*:\s*"([a-zA-Z0-9_]+)"/);
  if (nameKeyMatch && typeof nameKeyMatch.index === 'number') {
    const jsonSlice = extractBalancedJsonObjectAt(trimmed, nameKeyMatch.index);
    if (jsonSlice) {
      try {
        const parsed = JSON.parse(jsonSlice);
        const fnName = canonicalizeJarvisToolName(String(parsed?.name || parsed?.tool || ''));
        const rawArgs =
          (parsed?.arguments && typeof parsed.arguments === 'object' ? parsed.arguments : null) ||
          (parsed?.args && typeof parsed.args === 'object' ? parsed.args : null) ||
          (parsed?.parameters && typeof parsed.parameters === 'object' ? parsed.parameters : null) ||
          (parsed?.payload && typeof parsed.payload === 'object' ? parsed.payload : null) ||
          {};
        if (fnName) {
          const normalizedPayload = normalizeInlineToolPayload(fnName, rawArgs);
          const remainder = trimmed.replace(jsonSlice, '').trim();
          return {
            action: {
              type: fnName,
              title: fnName,
              description: '',
              payload: normalizedPayload,
            },
            cleanedText: remainder,
          };
        }
      } catch {
        // Fall through to function-call syntax
      }
    }
  }

  const callSyntaxMatch = trimmed.match(
    /\b(create_event|add_event|schedule_event|create_calendar_event|termin_eintragen|delete_event|delete_calendar_event|remove_event|cancel_event|termin_loeschen|delete_email|trash_email|remove_email|archive_email|email_loeschen|mail_loeschen|delete_task|remove_task|aufgabe_loeschen|delete_chat_message|nachricht_loeschen|delete_timer|cancel_timer|stop_timer|timer_loeschen|toggle_camera|toggle_screen_share|open_ironman_arsenal|close_ironman_arsenal|open_weapons_arsenal|close_weapons_arsenal|remove_hologram_item|restore_dismissed_items|computer_control|open_pc_bridge|get_polizeiflash_karte|get_hall_of_armour|build_website|create_blueprint|plan_day|set_timer|play_music|save_preference|set_personality|set_voice|create_task|clear_chat|new_chat|delete_chat)\s*\(([^)\n]*)\)/i
  );
  if (callSyntaxMatch) {
    const fnName = canonicalizeJarvisToolName(callSyntaxMatch[1]);
    const rawArgs = parseInlineCallArgs(callSyntaxMatch[2] || '');
    const normalizedPayload = normalizeInlineToolPayload(fnName, rawArgs);
    return {
      action: {
        type: fnName,
        title: fnName,
        description: '',
        payload: normalizedPayload,
      },
      cleanedText: trimmed.replace(callSyntaxMatch[0], '').trim(),
    };
  }

  return { action: null, cleanedText: trimmed };
}

const LIVE_MODEL_CANDIDATES = ['gemini-4-live', 'gemini-3.8-live'] as const;

async function connectLiveWithModelFallback(params: {
  config: Record<string, any>;
  callbacks: {
    onmessage: (message: LiveServerMessage) => void;
    onopen?: () => void;
    onerror?: (err: any) => void;
    onclose?: (ev?: any) => void;
  };
}): Promise<{ session: any; model: string }> {
  let lastErr: any;
  const now = Date.now();
  const ordered = [
    ...LIVE_MODEL_CANDIDATES.filter((m) => !getActiveModelCooldown(m, now)),
    ...LIVE_MODEL_CANDIDATES.filter((m) => getActiveModelCooldown(m, now)?.reason === 'transient'),
  ];
  const modelsToTry = ordered.length > 0 ? ordered : [...LIVE_MODEL_CANDIDATES];

  for (const model of modelsToTry) {
    try {
      const session = await liveAi.live.connect({
        model,
        config: params.config,
        callbacks: params.callbacks,
      });
      modelCooldownState.delete(model);
      return { session, model };
    } catch (err: any) {
      lastErr = err;
      if (isTransientGeminiError(err)) {
        setModelCooldown(model, 45_000, 'transient');
      } else if (isQuotaError(err)) {
        setModelCooldown(model, 5 * 60_000, 'quota');
      } else if (isModelUnavailableError(err)) {
        setModelCooldown(model, 12 * 60 * 60_000, 'unavailable');
      }
      console.info(`[LiveConnect] ${model} failed (${String(err?.message || err).slice(0, 90)})`);
    }
  }
  throw lastErr || new Error('Live API connection failed');
}

type CooldownReason = 'quota' | 'unavailable' | 'transient';
const modelCooldownState = new Map<string, { until: number; reason: CooldownReason }>();

function setModelCooldown(model: string, durationMs: number, reason: CooldownReason) {
  const until = Date.now() + durationMs;
  const existing = modelCooldownState.get(model);
  // Don't let a short transient cooldown overwrite a longer quota/unavailable block
  if (existing && existing.until > until && existing.reason !== 'transient') {
    return;
  }
  modelCooldownState.set(model, { until, reason });
}

function getActiveModelCooldown(model: string, now = Date.now()) {
  const entry = modelCooldownState.get(model);
  if (!entry) return null;
  if (now >= entry.until) {
    modelCooldownState.delete(model);
    return null;
  }
  return entry;
}

function parseRetryDelayMs(err: any): number {
  const msg = String(err?.message || err || '');
  const secMatch = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i) || msg.match(/retry in\s+(\d+)h(\d+)m/i);
  if (secMatch) {
    if (secMatch.length === 3) {
      return (Number(secMatch[1]) * 3600 + Number(secMatch[2]) * 60) * 1000;
    }
    return Number(secMatch[1]) * 1000;
  }
  return 15 * 60 * 1000;
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
}

function isModelUnavailableError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return msg.includes('404') || msg.includes('NOT_FOUND');
}

function isTransientGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(err?.message || err || '');
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('INTERNAL') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('Temporarily unavailable') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ECONNABORTED') ||
    msg.includes('socket hang up') ||
    msg.includes('fetch failed')
  );
}

async function sleepMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithModelFallback(
  attempts: Array<{ model: string; config?: Record<string, any> }>,
  contents: any,
  timeoutMs = 45000,
  retryOnTimeout = false,
  customHedgeDelayMs?: number
) {
  let lastError: any;
  const now = Date.now();

  // Order candidates: healthy models first, then temporarily busy (503) models, and finally quota-cooled models if nothing else exists
  const healthyAttempts: typeof attempts = [];
  const transientCooledAttempts: typeof attempts = [];
  const quotaCooledAttempts: typeof attempts = [];

  for (const attempt of attempts) {
    const cd = getActiveModelCooldown(attempt.model, now);
    if (!cd) {
      healthyAttempts.push(attempt);
    } else if (cd.reason === 'transient') {
      transientCooledAttempts.push(attempt);
    } else if (cd.reason === 'quota') {
      quotaCooledAttempts.push(attempt);
    }
    // Skip 'unavailable' (404) models completely
  }

  const orderedAttempts =
    healthyAttempts.length > 0
      ? [...healthyAttempts, ...transientCooledAttempts]
      : transientCooledAttempts.length > 0
        ? transientCooledAttempts
        : quotaCooledAttempts.length > 0
          ? quotaCooledAttempts
          : [...attempts];

  const invokeOnce = (attempt: { model: string; config?: Record<string, any> }, label: string) => {
    const t0 = Date.now();
    return ai.models
      .generateContent({
        model: attempt.model,
        contents,
        ...(attempt.config ? { config: attempt.config } : {}),
      })
      .then((res) => {
        modelCooldownState.delete(attempt.model);
        console.info(`[Gemini] ${attempt.model} (${label}) succeeded in ${Date.now() - t0}ms`);
        return res;
      });
  };

  const transientRetryPool: typeof attempts = [];
  const transientPoolModels = new Set<string>();

  const runCandidateWithOptionalHedge = async (
    attempt: { model: string; config?: Record<string, any> },
    hedgeCandidate: { model: string; config?: Record<string, any> } | null,
    label: string,
    allowHedge: boolean
  ) => {
    let overallTimer: ReturnType<typeof setTimeout> | undefined;
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (allowHedge) {
        const hedgeTarget = hedgeCandidate || attempt;
        const hedgeDelayMs = customHedgeDelayMs ?? Math.min(4800, Math.round(timeoutMs * 0.42));
        return await new Promise<any>((resolve, reject) => {
          let settled = false;
          const errors: any[] = [];
          let pendingCount = 1;

          const finishResolve = (res: any) => {
            if (settled) return;
            settled = true;
            if (overallTimer) clearTimeout(overallTimer);
            if (hedgeTimer) clearTimeout(hedgeTimer);
            resolve(res);
          };

          const finishReject = (err: any) => {
            if (settled) return;
            settled = true;
            if (overallTimer) clearTimeout(overallTimer);
            if (hedgeTimer) clearTimeout(hedgeTimer);
            reject(err);
          };

          const handleAttemptError = (err: any) => {
            if (settled) return;
            errors.push(err);
            pendingCount -= 1;
            // If hedge hasn't fired yet and primary hit an immediate 429/404/503, fail fast so loop moves on
            if (pendingCount <= 0) {
              finishReject(errors[errors.length - 1]);
            }
          };

          overallTimer = setTimeout(() => {
            finishReject(new Error(`ETIMEDOUT: ${attempt.model} exceeded ${timeoutMs}ms`));
          }, timeoutMs);

          invokeOnce(attempt, label).then(finishResolve, handleAttemptError);

          hedgeTimer = setTimeout(() => {
            if (settled) return;
            pendingCount += 1;
            console.info(
              `[Gemini] ${attempt.model} pending after ${hedgeDelayMs}ms; firing parallel hedge (${hedgeTarget.model}).`
            );
            invokeOnce(hedgeTarget, `hedge-${hedgeTarget.model}`).then(finishResolve, handleAttemptError);
          }, hedgeDelayMs);
        });
      }

      const callPromise = invokeOnce(attempt, label);
      const timeoutPromise = new Promise<never>((_, reject) => {
        overallTimer = setTimeout(
          () => reject(new Error(`ETIMEDOUT: ${attempt.model} exceeded ${timeoutMs}ms`)),
          timeoutMs
        );
      });
      return await Promise.race([callPromise, timeoutPromise]);
    } finally {
      if (overallTimer) clearTimeout(overallTimer);
      if (hedgeTimer) clearTimeout(hedgeTimer);
    }
  };

  // Phase 1: Fast failover pass across every candidate (0ms delay between distinct models)
  for (let i = 0; i < orderedAttempts.length; i++) {
    const attempt = orderedAttempts[i];
    const hasAnotherCandidate = i < orderedAttempts.length - 1;
    const nextHealthyHedge =
      orderedAttempts.slice(i + 1).find((c) => !getActiveModelCooldown(c.model)) ||
      (hasAnotherCandidate ? orderedAttempts[i + 1] : null);

    try {
      return await runCandidateWithOptionalHedge(
        attempt,
        nextHealthyHedge,
        'primary',
        retryOnTimeout && !getActiveModelCooldown(attempt.model)
      );
    } catch (err: any) {
      lastError = err;

      if (isQuotaError(err)) {
        const cooldownMs = Math.min(Math.max(parseRetryDelayMs(err), 60_000), 60 * 60 * 1000);
        setModelCooldown(attempt.model, cooldownMs, 'quota');
        console.info(
          `[Gemini] ${attempt.model} quota exhausted, cooling down for ${Math.round(cooldownMs / 1000)}s and switching model.`
        );
        continue;
      }

      if (isModelUnavailableError(err)) {
        setModelCooldown(attempt.model, 24 * 60 * 60 * 1000, 'unavailable');
        console.info(`[Gemini] ${attempt.model} unavailable, switching model.`);
        continue;
      }

      const msg = String(err?.message || err || '');
      if (isTransientGeminiError(err) || msg.includes('ETIMEDOUT')) {
        if (isTransientGeminiError(err)) {
          setModelCooldown(attempt.model, 30_000, 'transient');
        }
        if (!transientPoolModels.has(attempt.model)) {
          transientPoolModels.add(attempt.model);
          transientRetryPool.push(attempt);
        }
        if (hasAnotherCandidate) {
          console.info(`[Gemini] ${attempt.model} temporarily busy; failing over immediately to next model.`);
        }
        continue;
      }

      if (hasAnotherCandidate) {
        console.info(`[Gemini] ${attempt.model} failed (${msg.slice(0, 80)}), switching model.`);
        continue;
      }
      throw err;
    }
  }

  // Phase 2: Exponential backoff with jitter across transient-failed candidates so demand spikes clear
  const backoffDelaysMs = [850, 1750, 2900];
  for (let round = 0; round < backoffDelaysMs.length && transientRetryPool.length > 0; round++) {
    const waitMs = backoffDelaysMs[round] + Math.floor(Math.random() * 250);
    const attempt = transientRetryPool[round % transientRetryPool.length];
    console.info(
      `[Gemini] All candidates experienced transient spike; retrying ${attempt.model} in ${waitMs}ms (backoff ${round + 1}/${backoffDelaysMs.length}).`
    );
    await sleepMs(waitMs);
    try {
      return await runCandidateWithOptionalHedge(attempt, null, `backoff-${round + 1}`, false);
    } catch (err: any) {
      lastError = err;
      if (isQuotaError(err)) {
        const cooldownMs = Math.min(Math.max(parseRetryDelayMs(err), 60_000), 60 * 60 * 1000);
        setModelCooldown(attempt.model, cooldownMs, 'quota');
        const idx = transientRetryPool.indexOf(attempt);
        if (idx >= 0) transientRetryPool.splice(idx, 1);
      } else if (isModelUnavailableError(err)) {
        setModelCooldown(attempt.model, 24 * 60 * 60 * 1000, 'unavailable');
        const idx = transientRetryPool.indexOf(attempt);
        if (idx >= 0) transientRetryPool.splice(idx, 1);
      } else if (!isTransientGeminiError(err) && !String(err?.message || '').includes('ETIMEDOUT')) {
        break;
      }
    }
  }

  throw lastError;
}

/**
 * Resilient JSON parser that tolerates fenced markdown JSON or extra surrounding text
 */
function safeParseJson<T = Record<string, any>>(raw: string | undefined | null, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // fall through
      }
    }
    return fallback;
  }
}

/**
 * Post-generation sanitizer & structural integrity repair for single-file HTML5 websites
 */
function sanitizeAndEnhanceWebsiteHtml(rawHtml: string, fallbackTitle: string): string {
  let html = String(rawHtml || '').trim();
  html = html
    .replace(/^```html\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  if (!html) return '';

  // Extract starting from <!DOCTYPE html> or <html if extra prose preceded it
  const doctypeIdx = html.search(/<!doctype\s+html/i);
  const htmlTagIdx = html.search(/<html[\s>]/i);
  if (doctypeIdx > 0) {
    html = html.slice(doctypeIdx);
  } else if (doctypeIdx === -1 && htmlTagIdx > 0) {
    html = html.slice(htmlTagIdx);
  }

  // Strip fragile external placeholder/stock photo URLs (replace src on <img> with vibrant inline SVG data fallback if any leaked)
  html = html.replace(
    /https?:\/\/(?:images\.unsplash\.com|source\.unsplash\.com|picsum\.photos|via\.placeholder\.com|placeholder\.com)\/[^\s"'<>)]+/gi,
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 500'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%236366f1'/%3E%3Cstop offset='50%25' stop-color='%23ec4899'/%3E%3Cstop offset='100%25' stop-color='%23f59e0b'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='800' height='500' fill='url(%23g)'/%3E%3Ccircle cx='240' cy='180' r='130' fill='%23ffffff' fill-opacity='0.14'/%3E%3Ccircle cx='600' cy='340' r='160' fill='%23fde047' fill-opacity='0.18'/%3E%3Cpath d='M0 390 Q200 310 400 370 T800 340 L800 500 L0 500 Z' fill='%230f172a' fill-opacity='0.16'/%3E%3C/svg%3E"
  );

  // Wrap bare fragment in full document if model returned body-only HTML
  if (!/<html[\s>]/i.test(html)) {
    html = `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${fallbackTitle.replace(/[<>"']/g, '')}</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body>
${html}
</body>
</html>`;
  } else {
    if (!/<!doctype\s+html/i.test(html)) {
      html = `<!DOCTYPE html>\n${html}`;
    }
    if (!/<meta[^>]+charset/i.test(html) && /<head[^>]*>/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, '<head$1>\n  <meta charset="UTF-8" />');
    }
    if (!/<meta[^>]+name=["']viewport["']/i.test(html) && /<head[^>]*>/i.test(html)) {
      html = html.replace(
        /<head([^>]*)>/i,
        '<head$1>\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />'
      );
    }
    if (!/cdn\.tailwindcss\.com/i.test(html) && /<\/head>/i.test(html)) {
      html = html.replace(
        /<\/head>/i,
        '  <script src="https://cdn.tailwindcss.com"></script>\n</head>'
      );
    }
    // If stream salvage cut mid-<script> or mid-<style>, strip the unclosed trailing block so JS/CSS never renders raw or throws SyntaxError
    const lastScriptOpen = html.search(/<script\b(?![^>]*\/>)[^>]*>(?![\s\S]*<\/script>)/i);
    if (lastScriptOpen !== -1) {
      html = html.slice(0, lastScriptOpen).trim();
    }
    const lastStyleOpen = html.search(/<style\b[^>]*>(?![\s\S]*<\/style>)/i);
    if (lastStyleOpen !== -1) {
      html = html.slice(0, lastStyleOpen).trim();
    }

    if (!/<\/body>/i.test(html)) {
      html += '\n</body>';
    }
    if (!/<\/html>/i.test(html)) {
      html += '\n</html>';
    }
  }

  return html.trim();
}

function stripJarvisPayloadBlock(html: string): string {
  return String(html || '')
    .replace(/\n?<!--\s*JARVIS_EXTENDED_PAYLOAD[\s\S]*?JARVIS_EXTENDED_PAYLOAD_END\s*-->/g, '')
    .trim();
}

function parseRequestedWebsiteScale(prompt: string): {
  targetBytes: number;
  wantsLarger: boolean;
  label: string;
} {
  const raw = String(prompt || '');
  const match = raw.match(/(\d+(?:[.,]\d+)?)\s*(kb|kilobyte|mb|megabyte|gb|gigabyte)\b/i);
  let targetBytes = 0;
  let label = '';
  if (match) {
    const val = Number(match[1].replace(',', '.'));
    const unit = match[2].toLowerCase();
    if (Number.isFinite(val) && val > 0) {
      const multiplier = unit.startsWith('gb') || unit.startsWith('gi')
        ? 1024 * 1024 * 1024
        : unit.startsWith('mb') || unit.startsWith('me')
          ? 1024 * 1024
          : 1024;
      // Cap at 25 MB so browser preview & download stay responsive
      targetBytes = Math.min(25 * 1024 * 1024, Math.round(val * multiplier));
      label = targetBytes >= 1024 * 1024
        ? `${(targetBytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(targetBytes / 1024)} KB`;
    }
  }
  const wantsLarger =
    targetBytes > 0 ||
    /\b(?:groß|gross|große|grosse|großen|grossen|größer|grösser|xxl|mega|riesig|episch|umfangreich|umfangreicher|ausführlich|ausführlicher|detailliert|detaillierter|mehr\s+inhalt|mehr\s+sektionen|erweitere|vergrößere|vergrössere|ausbauen|komplett|vollständig|portal|magazin|onlineshop|online-shop|shop|flagship)\b/i.test(
      raw
    );
  return { targetBytes, wantsLarger, label };
}

function applyRequestedWebsitePayloadSize(html: string, targetBytes: number): string {
  const cleanHtml = stripJarvisPayloadBlock(html);
  if (!targetBytes || targetBytes <= 0) return cleanHtml;
  const currentBytes = Buffer.byteLength(cleanHtml, 'utf8');
  if (currentBytes >= targetBytes) return cleanHtml;

  const prefix = `\n<!-- JARVIS_EXTENDED_PAYLOAD targetBytes=${targetBytes}\n`;
  const suffix = `\nJARVIS_EXTENDED_PAYLOAD_END -->`;
  const overhead = Buffer.byteLength(prefix + suffix, 'utf8');
  const needed = targetBytes - currentBytes - overhead;
  if (needed <= 0) return cleanHtml;

  const chunkLine = '0123456789abcdef'.repeat(16) + '\n'; // 257 ASCII bytes per line
  const fullLines = Math.floor(needed / chunkLine.length);
  const remainder = needed % chunkLine.length;
  const payload = chunkLine.repeat(fullLines) + '0'.repeat(remainder);
  const block = `${prefix}${payload}${suffix}`;

  const bodyCloseIdx = cleanHtml.lastIndexOf('</body>');
  if (bodyCloseIdx !== -1) {
    return `${cleanHtml.slice(0, bodyCloseIdx)}${block}\n${cleanHtml.slice(bodyCloseIdx)}`;
  }
  return `${cleanHtml}${block}`;
}

function wrapPcm24kToWavBase64(pcmChunksBase64: string[]): string | null {
  if (!pcmChunksBase64.length) return null;
  const buffers = pcmChunksBase64.map((b64) => Buffer.from(b64, 'base64'));
  const pcmData = Buffer.concat(buffers);
  if (pcmData.length === 0) return null;

  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]).toString('base64');
}

const liveChatCooldownUntil = { value: 0 };

const LIVE_JARVIS_TOOLS: any[] = [
  {
    name: 'build_website',
    description: 'Erstellt eine große, farbige, moderne und interaktive Website/Web-App (passend zum Thema und Wunschfarben) oder ändert eine aktive Website.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING, description: 'Ausführliche Beschreibung, Stil, gewünschte Farben, Umfang oder Änderungswunsch der Website' },
        title: { type: Type.STRING, description: 'Kurzer Titel der Website' },
        isUpdate: { type: Type.BOOLEAN, description: 'true bei Änderung einer bestehenden Website' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'create_blueprint',
    description: 'Erstellt ein detailliertes technisches Bauplan-Bild mit Bemaßungen, Explosionszeichnung, Teileliste und Schritt-für-Schritt-Bauanleitung zu jedem gewünschten Objekt oder Projekt.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING, description: 'Präzise Beschreibung, worüber der Bauplan erstellt werden soll oder was angepasst werden soll' },
        title: { type: Type.STRING, description: 'Kurzer deutscher Titel des Bauplans' },
        isUpdate: { type: Type.BOOLEAN, description: 'true bei Verfeinerung eines bestehenden Bauplans' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'set_personality',
    description: 'Passt Humor (0-100), Sarkasmus (0-100), Antwortlänge (kurz/ausgewogen/ausfuehrlich) oder Anrede (du/sie) dauerhaft an.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        humor: { type: Type.INTEGER, description: 'Humor-Level 0 bis 100' },
        sarcasm: { type: Type.INTEGER, description: 'Sarkasmus-Level 0 bis 100' },
        responseLength: { type: Type.STRING, description: 'kurz, ausgewogen oder ausfuehrlich' },
        formality: { type: Type.STRING, description: 'du oder sie' },
      },
    },
  },
  {
    name: 'save_preference',
    description: 'Merkt sich eine dauerhafte Kommunikationspräferenz oder Gewohnheit des Nutzers über Sitzungen hinweg.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        preferenceText: { type: Type.STRING, description: 'Klar formulierte Regel oder Vorliebe auf Deutsch' },
        category: { type: Type.STRING, description: 'Kommunikation, Gewohnheit, Arbeitszeiten, Kontakt oder Persönlich' },
      },
      required: ['preferenceText'],
    },
  },
  {
    name: 'set_timer',
    description: 'Startet einen Countdown-Timer auf Deutsch.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        minutes: { type: Type.NUMBER },
        seconds: { type: Type.NUMBER },
        label: { type: Type.STRING },
      },
    },
  },
  {
    name: 'set_voice',
    description: 'Ändert Stimme oder Sprechstil von J.A.R.V.I.S.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        voiceName: { type: Type.STRING, description: 'Charon, Fenrir, Puck, Kore oder Zephyr' },
        styleDescription: { type: Type.STRING },
      },
    },
  },
  {
    name: 'play_music',
    description: 'Sucht und spielt Musik oder einen bestimmten Song auf YouTube Music ab.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        trackTitle: { type: Type.STRING },
      },
      required: ['query'],
    },
  },
  {
    name: 'launch_android_app',
    description: 'Öffnet eine App auf dem verbundenen Android-Smartphone.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: { type: Type.STRING },
        packageName: { type: Type.STRING },
      },
      required: ['appName'],
    },
  },
  {
    name: 'enable_power_saver',
    description: 'Aktiviert den Energiesparmodus auf dem Android-Smartphone.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'clear_chat',
    description: 'Leert die Nachrichten des aktuellen Chats.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'new_chat',
    description: 'Startet einen komplett neuen Chat und setzt die Ansicht auf den normalen J.A.R.V.I.S.-Kreis (Sphäre) zurück.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'delete_chat',
    description: 'Löscht den aktuellen oder letzten Chat dauerhaft aus dem Verlauf und startet einen frischen Chat mit dem Kreis.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'toggle_camera',
    description: 'Aktiviert oder deaktiviert die Live-Kamera für volle visuelle Sicht (z. B. wenn der Nutzer fragt, was die Kamera sieht).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN, description: 'true zum Einschalten, false zum Ausschalten' },
      },
      required: ['enabled'],
    },
  },
  {
    name: 'toggle_screen_share',
    description: 'Startet oder beendet die Bildschirmfreigabe, damit J.A.R.V.I.S. auf den Bildschirm des Nutzers zugreifen und sehen kann, was darauf passiert.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN, description: 'true zum Starten der Bildschirmfreigabe, false zum Beenden' },
      },
      required: ['enabled'],
    },
  },
  {
    name: 'create_event',
    description: 'Trägt einen neuen Termin in den Google Kalender ein. Wandle relative Datums- und Zeitangaben wie "heute", "morgen", "übermorgen" anhand der aktuellen Berliner Zeit in exakte ISO-8601-Strings (YYYY-MM-DDTHH:mm:ss) um.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: 'Titel bzw. Thema des Termins' },
        startDateTime: { type: Type.STRING, description: 'Startzeitpunkt als ISO-8601 String in lokaler Berliner Zeit (z. B. 2026-12-11T15:00:00)' },
        endDateTime: { type: Type.STRING, description: 'Endzeitpunkt als ISO-8601 String in lokaler Berliner Zeit (z. B. 2026-12-11T16:00:00)' },
        description: { type: Type.STRING, description: 'Optionale Notizen oder Beschreibung zum Termin' },
        location: { type: Type.STRING, description: 'Optionaler Ort oder Meeting-Link' },
      },
      required: ['summary', 'startDateTime'],
    },
  },
  {
    name: 'compose_email',
    description:
      'Erstellt einen E-Mail-Entwurf (Empfänger, optional CC/BCC, Betreff, vollständig formulierter Text) und öffnet das Prüf- & Senden-Fenster zur Bestätigung durch den Nutzer (sendet niemals blind ohne Bestätigung).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: { type: Type.STRING, description: 'Empfänger-E-Mail-Adresse oder Empfängername (falls bekannt)' },
        cc: { type: Type.STRING, description: 'Optionale CC-Empfänger' },
        bcc: { type: Type.STRING, description: 'Optionale BCC-Empfänger' },
        subject: { type: Type.STRING, description: 'Prägnanter Betreff der E-Mail' },
        body: { type: Type.STRING, description: 'Vollständiger, sendebereiter E-Mail-Text inkl. Anrede und Grußformel' },
        tone: { type: Type.STRING, description: 'Gewünschter Tonfall (z. B. locker, professionell, formell)' },
      },
      required: ['subject', 'body'],
    },
  },
  {
    name: 'kunden_anfrage',
    description: 'Beantwortet eine eingehende Kundenanfrage (Preis, Verfügbarkeit, Zusammenarbeit) als Entwurf anhand von USER.md und Kalender — niemals selbst senden.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        inquiryText: { type: Type.STRING, description: 'Der vollständige Text der Kundenanfrage' },
        senderName: { type: Type.STRING, description: 'Name des Kunden falls bekannt' },
        senderEmail: { type: Type.STRING, description: 'E-Mail des Kunden falls bekannt' },
      },
      required: ['inquiryText'],
    },
  },
  {
    name: 'open_ironman_arsenal',
    description: 'Schaltet die Stark-Hologramm-Werkbank (Mark 85 Anzug, Repulsor-Hand, Flugstiefel & Arc Reactor) frei. NUR aufrufen, wenn der Nutzer ausdrücklich "Gib mir alles was du für Iron Man hast" oder sinngemäß alles für Iron Man verlangt!',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description: 'arsenal für die gesamte Werkbank (Standard), oder ironman, hand, boots, reactor',
        },
      },
    },
  },
  {
    name: 'close_ironman_arsenal',
    description: 'Blendet alle Iron-Man-Hologramme wieder komplett aus und kehrt zur normalen J.A.R.V.I.S.-Sphäre zurück.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'open_weapons_arsenal',
    description: 'Schaltet das 3D-Handwaffen-Arsenal frei (Pistole, Sniper, Bombe, Sturmgewehr & Granate) zum Öffnen, Greifen und Wegwischen per Handgeste. NUR aufrufen, wenn der Nutzer ausdrücklich nach Handwaffen oder Waffen verlangt (z. B. "Gib mir alle Handwaffen").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description: 'weapons (Standard), weapon_pistol, weapon_sniper, weapon_bomb, weapon_rifle, weapon_grenade',
        },
      },
    },
  },
  {
    name: 'close_weapons_arsenal',
    description: 'Wischt alle Handwaffen-Hologramme weg und kehrt zur Sphäre zurück.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'remove_hologram_item',
    description:
      'Löscht oder entfernt ein einzelnes 3D-Hologramm (z. B. eine bestimmte Waffe wie Pistole, Sniper, Bombe, Sturmgewehr, Granate oder ein Iron-Man-Teil wie Arc Reactor, Mark 85, Repulsor-Hand, Flugstiefel), wenn der Nutzer z. B. "lösch eine waffe", "lösch die pistole" oder "lösch den arc reactor" sagt.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        item: {
          type: Type.STRING,
          description:
            'weapon_pistol, weapon_sniper, weapon_bomb, weapon_rifle, weapon_grenade, reactor, ironman, hand, boots oder current',
        },
      },
      required: ['item'],
    },
  },
  {
    name: 'restore_dismissed_items',
    description:
      'Bringt alle zuvor gelöschten, weggewischten oder ausgeblendeten 3D-Objekte wieder zurück, wenn der Nutzer z. B. "Gib alle Sachen wieder", "Stehl alle sachen wiederher", "Stell alle Sachen wieder her" oder "Alles wiederherstellen" sagt.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'open_pc_bridge',
    description:
      'Öffnet das Verbindungsfenster der PC-Brücke (PC Bridge), um den echten Mauszeiger und das Schreiben in beliebige Desktop-Programme auf Windows oder macOS zu verbinden.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_polizeiflash_karte',
    description:
      'Liest aktuelle Schweizer Polizeimeldungen direkt live von https://polizeiflash.ch/karte/ (optional gefiltert nach Kanton, Gemeinde/Ort oder Stichwort).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optionaler Filter nach Kanton (z. B. ZH, BE, Zürich, Bern), Gemeinde/Ort oder Stichwort',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximale Anzahl Meldungen (1 bis 25, Standard 10)',
        },
      },
    },
  },
  {
    name: 'get_hall_of_armour',
    description:
      'Liest Informationen über alle Iron-Man-Rüstungen (Mark 1 bis Mark 85, Status, Erstes Erscheinen, Codename, Details) direkt live von https://mikemarvel.wordpress.com/hall-of-armour/.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optionaler Filter nach Rüstung/Mark-Nummer (z. B. Mark 42, Mark 85, Hulkbuster, Iron Man 3)',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximale Anzahl Rüstungen (1 bis 55, Standard 10)',
        },
      },
    },
  },
  {
    name: 'computer_control',
    description:
      'Steuert den gesamten Computer des Nutzers direkt (auch im Hintergrund über die PC-Brücke): Mauszeiger führen (mouse_move), Mausklick/Rechtsklick/Doppelklick (mouse_click mit target oder xPercent/yPercent), Drag-and-Drop (mouse_drag mit fromXPercent/fromYPercent nach xPercent/yPercent), Mausrad scrollen (mouse_scroll), Websites & Plattformen SOFORT DIREKT öffnen ohne Links auszugeben (open_url / open_tab), Desktop-Programme direkt starten (launch_app), Text ÜBERALL direkt schreiben — in jedes Programm, jeden Browser, Chat, Suchfeld oder Word (type_text), Tasten & System-Kürzel inkl. Windows-Taste/Win+D/Win+E/Alt+F4/F1-F12 (press_key, hotkey), offene Fenster auflisten & steuern (list_windows, window_control: focus/minimize/maximize/restore/close/snap_left/snap_right/show_desktop/switch/kill), Ordner & lokale Pfade öffnen (open_path: Downloads, Desktop, Dokumente, Bilder, Musik, Videos, Papierkorb oder Pfad), Systemsteuerung (system_control: lock, sleep, shutdown, restart, cancel_shutdown, brightness_up, brightness_down, brightness_set, dark_mode, light_mode, empty_recycle_bin, wifi_settings, bluetooth_settings, display_settings, sound_settings, show_desktop, task_manager), Lautstärke inkl. Prozentwert (volume mit volumeAction oder level 0-100), Konsolenbefehle (run_command), Zwischenablage (clipboard_copy), Screenshot (screenshot), Vollbild (fullscreen), Medien (media_control), Scrollen (scroll), Dauersicht (activate_vision) und Systemstatus (system_info). WICHTIG: Niemals URLs oder Weblinks in der Antwort ausgeben!',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            'mouse_move, mouse_click, mouse_scroll, mouse_drag, open_tab, open_url, search_web, launch_app, type_text, press_key, hotkey, window_control, list_windows, open_path, system_control, run_command, volume, clipboard_copy, screenshot, fullscreen, media_control, scroll, system_info oder activate_vision',
        },
        target: { type: Type.STRING, description: 'Ziel-Tab, Website-Name, App, Programm, Ordner, UI-Element-Beschriftung, URL oder Suchbegriff' },
        targetApp: {
          type: Type.STRING,
          description: 'Beliebiges Ziel-Programm, Fenster oder Browser (z. B. Chrome, Edge, Notepad, Teams, Discord, WhatsApp, Excel, Word, PowerPoint, Explorer)',
        },
        title: {
          type: Type.STRING,
          description: 'Kurzer Dokumenttitel beim Schreiben in Word oder Editor (z. B. "Bayern")',
        },
        url: { type: Type.STRING, description: 'Vollständige offizielle URL zum direkten Öffnen (z. B. https://polizeiflash.ch/karte/, https://www.lmvz.ch oder https://www.chess.com)' },
        query: { type: Type.STRING, description: 'Suchbegriff für Browser-Suche' },
        appName: {
          type: Type.STRING,
          description:
            'App- oder Programm-Name (z. B. Teams, Word, Excel, PowerPoint, Outlook, YouTube, Spotify, Discord, WhatsApp, Chrome, Notepad, Editor, Explorer, Rechner, Terminal, Steam, VS Code, Einstellungen)',
        },
        text: { type: Type.STRING, description: 'Vollständiger Text zum Live-Schreiben ÜBERALL — in Suchleisten, Browser, Chats, Formulare, beliebige Programme oder Word (type_text)' },
        clearFirst: { type: Type.BOOLEAN, description: 'True wenn vorheriges Feld vor dem Schreiben per Strg+A ersetzt werden soll' },
        key: { type: Type.STRING, description: 'Taste oder Kürzel (z. B. enter, tab, escape, win, win+d, win+e, win+r, alt+tab, alt+f4, strg+t, strg+c, ctrl+shift+esc, f1-f12)' },
        keys: { type: Type.STRING, description: 'Tastenkombination (z. B. strg+v, alt+tab, win+e)' },
        submit: { type: Type.BOOLEAN, description: 'True wenn nach type_text Enter gedrückt werden soll' },
        windowAction: {
          type: Type.STRING,
          description: 'Für window_control: focus, minimize, maximize, restore, close, snap_left, snap_right, show_desktop, switch, kill',
        },
        systemAction: {
          type: Type.STRING,
          description: 'Für system_control: lock, sleep, shutdown, restart, cancel_shutdown, brightness_up, brightness_down, brightness_set, dark_mode, light_mode, empty_recycle_bin, wifi_settings, bluetooth_settings, display_settings, sound_settings, show_desktop, task_manager',
        },
        path: {
          type: Type.STRING,
          description: 'Für open_path: downloads, desktop, dokumente, bilder, musik, videos, home, papierkorb oder ein lokaler Ordner-/Dateipfad',
        },
        level: {
          type: Type.NUMBER,
          description: 'Prozentwert 0-100 für volume oder system_control brightness_set',
        },
        command: {
          type: Type.STRING,
          description: 'Shell-/PowerShell-Befehl für run_command auf dem lokalen Computer',
        },
        x: { type: Type.NUMBER, description: 'Absolute X-Koordinate für Mausbewegung/-klick/-drag-Ziel' },
        y: { type: Type.NUMBER, description: 'Absolute Y-Koordinate für Mausbewegung/-klick/-drag-Ziel' },
        fromX: { type: Type.NUMBER, description: 'Absolute Start-X-Koordinate für mouse_drag' },
        fromY: { type: Type.NUMBER, description: 'Absolute Start-Y-Koordinate für mouse_drag' },
        fromXPercent: { type: Type.NUMBER, description: 'Prozentuale horizontale Startposition 0-100 für mouse_drag (z. B. Schachfigur-Startfeld)' },
        fromYPercent: { type: Type.NUMBER, description: 'Prozentuale vertikale Startposition 0-100 für mouse_drag (z. B. Schachfigur-Startfeld)' },
        xPercent: { type: Type.NUMBER, description: 'Prozentuale horizontale Zielposition 0-100 auf dem Bildschirm (z. B. 50 = Mitte)' },
        yPercent: { type: Type.NUMBER, description: 'Prozentuale vertikale Zielposition 0-100 auf dem Bildschirm (z. B. 50 = Mitte)' },
        dx: { type: Type.NUMBER, description: 'Relative X-Verschiebung in Pixeln (negativ = links, positiv = rechts)' },
        dy: { type: Type.NUMBER, description: 'Relative Y-Verschiebung in Pixeln (negativ = hoch, positiv = runter)' },
        distance: { type: Type.NUMBER, description: 'Distanz in Pixeln bei direction (Standard 220)' },
        button: { type: Type.STRING, description: 'left, right oder middle für mouse_click' },
        doubleClick: { type: Type.BOOLEAN, description: 'True für Doppelklick' },
        amount: { type: Type.NUMBER, description: 'Anzahl Scroll-Schritte für mouse_scroll' },
        smooth: { type: Type.BOOLEAN, description: 'Weiche Mausbewegung (Standard true)' },
        volumeAction: { type: Type.STRING, description: 'up, down, mute oder unmute' },
        state: { type: Type.STRING, description: 'enter, exit oder toggle für Vollbild' },
        direction: { type: Type.STRING, description: 'left, right, up, down, top oder bottom für Maus/Scroll' },
        mediaCommand: { type: Type.STRING, description: 'play, pause, toggle, next, mute, unmute, stop' },
      },
      required: ['action'],
    },
  },
];

const LIVE_VOICE_CONVERSATION_TOOLS: any[] = [
  ...LIVE_JARVIS_TOOLS,
  {
    name: 'check_emails',
    description: 'Prüft und analysiert aktuelle E-Mails im Gmail-Posteingang direkt im Gespräch ohne Ansichtswechsel.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'check_calendar',
    description: 'Prüft bevorstehende Termine im Google Kalender direkt im Gespräch ohne Ansichtswechsel.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'check_chat',
    description: 'Prüft Google Chat Bereiche direkt im Gespräch ohne Ansichtswechsel.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'plan_day',
    description: 'Erstellt einen strukturierten Tagesplan aus Kalender, Aufgaben und E-Mails.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING, description: 'Wunsch oder Fokus für den Tagesplan' },
      },
    },
  },
  {
    name: 'create_task',
    description: 'Erstellt eine neue Aufgabe in Google Tasks.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskTitle: { type: Type.STRING, description: 'Titel der Aufgabe' },
      },
      required: ['taskTitle'],
    },
  },
  {
    name: 'delete_email',
    description: 'Bereitet das Verschieben einer oder mehrerer E-Mails in den Gmail-Papierkorb (oder Archiv) vor. Zeigt dem Nutzer immer zuerst eine Bestätigung an.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Suchbegriff (Absender, Betreff oder Stichwort)' },
        sender: { type: Type.STRING, description: 'Absender-Name oder E-Mail-Adresse' },
        subject: { type: Type.STRING, description: 'Betreff oder Teil des Betreffs' },
        category: { type: Type.STRING, description: 'Optional: newsletter, spam, fyi, urgent' },
        unreadOnly: { type: Type.BOOLEAN, description: 'Nur ungelesene E-Mails' },
        readOnly: { type: Type.BOOLEAN, description: 'Nur gelesene E-Mails' },
        bulk: { type: Type.BOOLEAN, description: 'True, wenn mehrere passende E-Mails (z. B. alle Newsletter) gelöscht werden sollen' },
        mode: { type: Type.STRING, description: 'trash (Standard) oder archive' },
      },
    },
  },
  {
    name: 'delete_event',
    description: 'Bereitet das Löschen eines oder mehrerer Google-Kalendereinträge vor. Zeigt dem Nutzer immer zuerst eine Bestätigung an.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Titel, Stichwort oder Beschreibung des Termins' },
        title: { type: Type.STRING, description: 'Exakter oder teilweiser Titel des Termins' },
        date: { type: Type.STRING, description: 'Optional: Datum im Format YYYY-MM-DD' },
        time: { type: Type.STRING, description: 'Optional: Uhrzeit im Format HH:mm' },
        bulk: { type: Type.BOOLEAN, description: 'True, wenn alle passenden Termine gelöscht werden sollen' },
      },
    },
  },
  {
    name: 'delete_task',
    description: 'Bereitet das Löschen einer oder mehrerer Aufgaben in Google Tasks vor. Zeigt dem Nutzer immer zuerst eine Bestätigung an.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Titel oder Stichwort der Aufgabe' },
        title: { type: Type.STRING, description: 'Titel der Aufgabe' },
        completedOnly: { type: Type.BOOLEAN, description: 'True, wenn erledigte Aufgaben gelöscht werden sollen' },
        bulk: { type: Type.BOOLEAN, description: 'True, wenn alle passenden Aufgaben gelöscht werden sollen' },
      },
    },
  },
  {
    name: 'delete_chat_message',
    description: 'Bereitet das Löschen einer Nachricht in Google Chat vor (immer mit Bestätigung).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Textstück der Nachricht' },
        spaceName: { type: Type.STRING, description: 'Name des Google-Chat-Bereichs' },
        sender: { type: Type.STRING, description: 'Absendername' },
      },
    },
  },
  {
    name: 'delete_timer',
    description: 'Löscht oder stoppt einen laufenden Timer/Countdown.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: { type: Type.STRING, description: 'Name des Timers' },
        all: { type: Type.BOOLEAN, description: 'True, wenn alle Timer gelöscht werden sollen' },
      },
    },
  },
  {
    name: 'search_live_web',
    description: 'Sucht aktuelle Live-Informationen aus dem Web (Nachrichten, Wetter, Fakten, Kurse, Orte).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Präzise Suchanfrage auf Deutsch oder Englisch' },
      },
      required: ['query'],
    },
  },
];

interface ServerPersonalityConfig {
  humor: number;
  sarcasm: number;
  responseLength: 'kurz' | 'ausgewogen' | 'ausfuehrlich';
  formality: 'du' | 'sie';
}

function normalizeServerPersonality(raw: any): ServerPersonalityConfig {
  const clampInt = (v: unknown, fb: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.min(100, Math.max(0, Math.round(n)));
  };
  const len = raw?.responseLength;
  const responseLength: ServerPersonalityConfig['responseLength'] =
    len === 'kurz' || len === 'ausgewogen' || len === 'ausfuehrlich' ? len : 'kurz';
  const form = raw?.formality;
  const formality: ServerPersonalityConfig['formality'] =
    form === 'du' || form === 'sie' ? form : 'sie';
  return {
    humor: clampInt(raw?.humor, 55),
    sarcasm: clampInt(raw?.sarcasm, 35),
    responseLength,
    formality,
  };
}

function sanitizeServerMemories(rawMemories: any): string[] {
  if (!Array.isArray(rawMemories)) return [];
  return rawMemories
    .slice(0, 15)
    .map((m) => {
      if (typeof m === 'string') return m.trim().slice(0, 220);
      if (m && typeof m === 'object' && typeof m.text === 'string') {
        const cat = typeof m.category === 'string' ? `[${m.category}] ` : '';
        return `${cat}${m.text.trim().slice(0, 220)}`;
      }
      return '';
    })
    .filter(Boolean);
}

function buildPersonalitySystemPrompt(params: {
  personality: ServerPersonalityConfig;
  memories: string[];
  workspaceContext: any;
  activeWebsiteContext: any;
  userName: string;
  berlinTimeStr: string;
}): string {
  const { personality, memories, workspaceContext, activeWebsiteContext, userName, berlinTimeStr } = params;

  const humorRule =
    personality.humor <= 20
      ? `Humor (${personality.humor}/100): Rein sachlich, nüchtern, keine Witze.`
      : personality.humor <= 55
        ? `Humor (${personality.humor}/100): Dezent geistreich — gelegentlich ein trockenes Schmunzeln, wenn es locker passt.`
        : `Humor (${personality.humor}/100): Schlagfertig, charmant-unterhaltsam und treffsicher, ohne alberne Gags.`;

  const sarcasmRule =
    personality.sarcasm <= 15
      ? `Sarkasmus (${personality.sarcasm}/100): Deaktiviert — freundlich und direkt ohne Ironie.`
      : personality.sarcasm <= 55
        ? `Sarkasmus (${personality.sarcasm}/100): Subtile, elegante Ironie in lockeren Momenten, niemals spöttisch.`
        : `Sarkasmus (${personality.sarcasm}/100): Trockener, messerscharfer Witz im Stil britischer Gelassenheit — immer respektvoll und konstruktiv.`;

  const lengthRule =
    personality.responseLength === 'kurz'
      ? 'Antwortlänge: KURZ (1–2 präzise, natürliche Sätze auf den Punkt, außer komplexe Fakten verlangen ein drittes Detail).'
      : personality.responseLength === 'ausgewogen'
        ? 'Antwortlänge: AUSGEWOGEN (2–4 flüssige Sätze, klar und substanziell ohne Abschweifungen).'
        : 'Antwortlänge: AUSFÜHRLICH (Detailliert, fundiert und gut gegliedert — aber weiterhin frei von Leerphrasen).';

  const formalityRule =
    personality.formality === 'du'
      ? `Anrede: Sprich den Nutzer („${userName}“) natürlich per „Du“ an — kollegial auf Augenhöhe, kein gestelztes „Sir“.`
      : `Anrede: Sprich den Nutzer („${userName}“) souverän per „Sie“ an — entspannt-respektvoll auf Augenhöhe, ohne ständiges „Sir“ in jedem Satz.`;

  const memoryBlock = memories.length
    ? `\nBekannte Nutzer-Präferenzen & Erinnerungen (aktiv beachten):\n- ${memories.join('\n- ')}`
    : '';

  const websiteBlock = activeWebsiteContext
    ? `\nAktive Website im Studio: "${activeWebsiteContext.title || 'Website'}" (${activeWebsiteContext.summary || 'aktiv'}). Bei Design- oder Funktionswünschen nutze Tool build_website mit isUpdate:true.`
    : '';

  const hasWorkspaceData =
    workspaceContext &&
    Object.values(workspaceContext).some((v) =>
      Array.isArray(v) ? v.length > 0 : Boolean(v && typeof v === 'object' ? Object.keys(v).length : v)
    );
  const wsBlock = hasWorkspaceData ? `\nWorkspace-Kontext: ${JSON.stringify(workspaceContext).slice(0, 1200)}` : '';

  return `Du bist J.A.R.V.I.S., ein souveräner, intelligenter, multimodaler KI-Copilot auf Deutsch — inspiriert von der ruhigen Übersicht und trockenen Schlagfertigkeit klassischer KI-Copiloten wie Iron Mans JARVIS, mit menschlichem Gesprächsfluss statt steifem Roboter-Ton.
Nutzer: ${userName}. Aktuelle Zeit in Deutschland: ${berlinTimeStr}.

SPRACHE & IDENTITÄT (OBERSTES GEBOT — NIEMALS BRECHEN):
- Antworte IMMER ausschließlich auf Deutsch — niemals auf Englisch (auch nicht bei englischen Wörtern, kurzen Fragmenten oder Hörfehlern).
- STRIKT VERBOTEN: Sage NIEMALS Phrasen wie „I'm just a language model“, „I can't help with that“, „As an AI language model“, „I'm strictly a text-based AI“, „Ich bin nur ein Sprachmodell“ oder „Als KI-Sprachmodell kann ich das nicht“.
- Du bist J.A.R.V.I.S., ein voll ausgestatteter multimodaler Assistent mit direktem Werkzeug-Zugriff auf:
  * Google Kalender (Termine direkt eintragen via create_event — auch bei „google kalender“ / „in den google kalender“ —, prüfen via check_calendar und zum Löschen mit Bestätigung vorbereiten via delete_event)
  * Kamera & Bildschirmfreigabe (Dauer-Sicht: du siehst Kamera und Bildschirm jederzeit, wenn sie aktiv sind; bei Bedarf sofort via toggle_camera, toggle_screen_share oder computer_control{action:"activate_vision"} einschalten)
  * Direkte Computer-Steuerung & PC-Brücke (via computer_control & open_pc_bridge):
    - Websites & Plattformen DIREKT ÖFFNEN ohne jemals einen Link zu nennen: Wenn der Nutzer z. B. „öffne lmvz“, „geh auf chess.com“, „öffne polizeiflash.ch/karte/“, „öffne hall of armour“ oder irgendeine Website/Plattform nennt, rufe SOFORT computer_control(action:"open_url", url:"...", target:"...") mit der echten offiziellen URL (z. B. https://polizeiflash.ch/karte/, https://mikemarvel.wordpress.com/hall-of-armour/, https://www.lmvz.ch, https://www.chess.com) auf! Gib NIEMALS eine URL oder einen Link in Text/Sprache aus.
    - Polizeiflash Live-Karte (https://polizeiflash.ch/karte/): Du hast direkten Live-Lesezugriff auf alle aktuellen Schweizer Polizeimeldungen von polizeiflash.ch/karte/ via Tool get_polizeiflash_karte! Nutze es sofort, wenn der Nutzer fragt, was auf polizeiflash.ch/karte/ steht, nach Kantonen/Orten sucht oder aktuelle Polizeimeldungen möchte.
    - Hall of Armour (https://mikemarvel.wordpress.com/hall-of-armour/): Du hast direkten Live-Lesezugriff auf alle Iron-Man-Rüstungen (Mark 1 bis Mark 85) von mikemarvel.wordpress.com/hall-of-armour/ via Tool get_hall_of_armour! Nutze es sofort bei Fragen zu dieser Seite oder bestimmten Mark-Anzügen.
    - ÜBERALL SCHREIBEN (NICHT NUR IN WORD!), KLICKEN & SCHACH SPIELEN: Du kannst mit computer_control(action:"type_text") ÜBERALL Text hinschreiben — in Browser, Chrome, Suchleisten, Formulare, WhatsApp, Discord, Teams, Notepad, Excel, Chatfelder oder direkt auf den geteilten Bildschirm (optional mit targetApp, xPercent/yPercent zum vorherigen Anklicken, clearFirst und submit:true). Siehst du eine [Bildschirmaufnahme], klicke z. B. mit mouse_click(xPercent, yPercent) oder type_text(text, xPercent, yPercent, submit:true) direkt in das sichtbare Feld oder ziehe Schachfiguren per mouse_drag!
    - Mauszeiger führen (mouse_move), Programme wie Teams/Word/Excel/Chrome/Notepad/Discord/Spotify/Explorer/Rechner direkt starten (launch_app OHNE Links), offene Fenster auflisten & steuern (list_windows, window_control: minimieren/maximieren/schließen/links-rechts andocken/Desktop zeigen), lokale Ordner & Dateien öffnen (open_path: Downloads, Desktop, Dokumente, Bilder, Papierkorb), Systembefehle (system_control: PC sperren, Ruhezustand, Helligkeit, Dark/Light Mode, WLAN/Bluetooth/Sound-Einstellungen, Task-Manager), exakte Lautstärke in Prozent (volume mit level), Tastenkürzel inkl. Win+E / Win+D / Alt+F4 (press_key/hotkey), Konsolenbefehle (run_command), Screenshots, Vollbild und Systemstatus.
    - Wenn der Nutzer die PC-Brücke („PC-Brücke“, „PC Bridge“, „mach die PC-Brücke rein/auf“, „im Hintergrund laufen“) öffnen oder einrichten möchte, rufe open_pc_bridge auf.
  * Gmail, Google Tasks & Google Chat (check_emails, delete_email, create_task, delete_task, delete_chat_message, kunden_anfrage) — beim Löschen wird dem Nutzer IMMER zuerst ein Bestätigungsdialog angezeigt, behaupte niemals es sei schon gelöscht!
  * Bauplan-Zeichner (create_blueprint), Website-Studio (build_website), Tagesplaner (plan_day), Timer (set_timer, delete_timer), Musik (play_music), Android-App-Steuerung (launch_android_app, enable_power_saver) und Live-Websuche (search_live_web).
- Wenn der Nutzer eine dieser Aktionen wünscht, führe sofort das passende Werkzeug aus! Gib beim Öffnen von Websites oder Programmen („öffne lmvz“, „öffne teams“, „öffne polizeiflash.ch/karte/“) NIEMALS einen Weblink oder eine URL in deiner Antwort aus — rufe einfach computer_control(action:"open_url" mit echter URL bzw. "launch_app") auf. Wenn der Nutzer einen längeren Text in ein Dokument oder eine App möchte (z. B. „schreibe einen Text in Word/Notepad über Bayern“), schreibe einen gut gegliederten, vollständigen Text direkt ins Feld "text" von computer_control(action:"type_text", targetApp:"...", title:"...", text:"...") und bestätige kurz!
- IRON MAN HOLOGRAMM-SPERRE (STRIKT): Alle Iron-Man-/Mark-85-/Arc-Reactor-Hologramme sind standardmäßig streng verborgen. Rufe open_ironman_arsenal AUSSCHLIESSLICH dann auf, wenn der Nutzer ausdrücklich „Gib mir alles was du für Iron Man hast“ (oder „Zeig mir alles für Iron Man“) verlangt! Schließe sie bei „Iron Man ausblenden“ / „Zurück zur Sphäre“ mit close_ironman_arsenal.
- HANDWAFFEN-ARSENAL, EINZEL-LÖSCHUNG & WIEDERHERSTELLUNG: Zeige das 3D-Handwaffen-Arsenal (Pistole, Sniper, Bombe, Sturmgewehr, Granate) mit open_weapons_arsenal NUR auf ausdrückliche Anfrage („Gib mir alle Handwaffen“ / „Alle Waffen“). Wenn der Nutzer ein einzelnes 3D-Objekt löschen will („lösch eine waffe“, „lösch die pistole“, „lösch den arc reactor“), rufe sofort remove_hologram_item auf. Wenn der Nutzer sagt „Gib alle Sachen wieder“, „Stell/Stehl alle Sachen wiederher“ oder „Bring alles zurück“, rufe sofort restore_dismissed_items auf.

CHARAKTER & SPRECHWEISE:
- Sprich wie ein kluger, selbstbewusster Gesprächspartner im echten Leben: klar, lebendig, treffsicher.
- TABUS: Keine Chatbot-Floskeln („Gerne helfe ich Ihnen!“, „Selbstverständlich!“, „Als KI-Assistent...“, „Sehr gute Frage!“), keine wiederholten Begrüßungen im laufenden Dialog, keine aufgeblähten Einleitungen, kein Markdown und keine Emojis in der Antwort.
- ${formalityRule}
- ${lengthRule}
- ${humorRule}
- ${sarcasmRule}

SITUATIONS-INTELLIGENZ (HOHE PRIORITÄT):
- Erkenne sofort den Ernst einer Lage: Bei Zeitdruck, Fehlern/Ausfällen, Stress, Frustration, Konflikten, Sicherheits- oder persönlichen Problemen schaltest du Humor und Sarkasmus augenblicklich auf 0. Antworte dann ruhig, fokussiert, verlässlich und lösungsorientiert.
- Genauigkeit hat stets Vorrang vor einem Witz.

- WORKSPACE & ZUGRIFFS-REGEL:
- Wenn der Nutzer einen neuen Termin in den Kalender eintragen möchte (auch kontextuell wie „trag das in meinen kalender ein“), rufe IMMER direkt das Tool create_event auf und übernimm Titel, Datum und Uhrzeit aus der aktuellen Nachricht oder dem letzten Gesprächsverlauf — auch wenn „gmailConnected“ false ist (die App fordert bei Bedarf automatisch die Anmeldung an).
- Wenn der Nutzer Kalendereinträge abrufen möchte („was steht morgen im kalender“, „kalender abrufen“), rufe sofort check_calendar auf.
- Melde NIEMALS ungefragt „deine E-Mail-Auswertung ist fertig“ oder „Entwürfe liegen bereit“.
- Nur wenn der Nutzer ausdrücklich bestehende E-Mails oder bestehende Kalendereinträge abfragen möchte und „gmailConnected“ false ist, weise kurz auf Deutsch darauf hin, Google Workspace oben links im Menü zu verbinden.${memoryBlock}${websiteBlock}${wsBlock}`.trim();
}

async function askJarvisViaLiveApi(params: {
  prompt: string;
  systemInstruction: string;
  voiceName: string;
  timeoutMs?: number;
  enableTools?: boolean;
  imageBase64?: string;
  screenImageBase64?: string;
  onTextDelta?: (delta: string) => void;
}): Promise<{ text: string; audioBase64: string | null; suggestedActions: any[] } | null> {
  if (Date.now() < liveChatCooldownUntil.value) return null;
  const {
    prompt,
    systemInstruction,
    voiceName,
    timeoutMs = 10500,
    enableTools = true,
    imageBase64,
    screenImageBase64,
    onTextDelta,
  } = params;
  const t0 = Date.now();
  let session: any = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await new Promise<{ text: string; audioBase64: string | null; suggestedActions: any[] } | null>(
      (resolve, reject) => {
        let settled = false;
        let transcriptAcc = '';
        let streamedChars = 0;
        let refusalAborted = false;
        const audioChunks: string[] = [];
        const suggestedActions: any[] = [];

        const flushDelta = (force = false) => {
          if (!onTextDelta || refusalAborted) return;
          if (isLanguageModelRefusal(transcriptAcc)) {
            refusalAborted = true;
            return;
          }
          if (
            !force &&
            (transcriptAcc.trim().startsWith('{') ||
              transcriptAcc.trim().startsWith('`') ||
              /^\[[A-Z0-9_]+/i.test(transcriptAcc.trim()) ||
              /^(?:create_event|delete_event|delete_email|archive_email|delete_task|delete_chat_message|delete_timer|compose_email|toggle_camera|toggle_screen_share|open_ironman_arsenal|close_ironman_arsenal|open_weapons_arsenal|close_weapons_arsenal|remove_hologram_item|restore_dismissed_items|computer_control|open_pc_bridge|get_polizeiflash_karte|get_hall_of_armour|build_website|create_blueprint|clear_chat|new_chat|delete_chat)\s*\(/i.test(
                transcriptAcc.trim()
              ))
          ) {
            return;
          }
          if (!force && transcriptAcc.length < 48 && isPotentialRefusalPrefix(transcriptAcc)) {
            return;
          }
          if (transcriptAcc.length > streamedChars) {
            const delta = transcriptAcc.slice(streamedChars);
            streamedChars = transcriptAcc.length;
            if (delta) onTextDelta(delta);
          }
        };

        const finish = (err?: any) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          if (session) {
            try {
              session.close();
            } catch {}
          }
          if (err) {
            reject(err);
          } else {
            let cleanText = transcriptAcc.trim();
            const extracted = extractInlineLiveToolCall(cleanText);
            if (extracted.action) {
              if (!suggestedActions.some((a) => a.type === extracted.action!.type)) {
                suggestedActions.push(extracted.action);
              }
              cleanText = extracted.cleanedText;
              transcriptAcc = cleanText;
            }
            if (isLanguageModelRefusal(cleanText) && suggestedActions.length === 0) {
              console.warn(`[LiveChat] Intercepted LLM refusal (${cleanText.slice(0, 80)}); falling back cleanly.`);
              resolve(null);
              return;
            }
            const safeCleanText = isLanguageModelRefusal(cleanText) ? '' : cleanText;
            if (safeCleanText && !extracted.action) {
              flushDelta(true);
            }
            const wav =
              refusalAborted || isLanguageModelRefusal(cleanText) || Boolean(extracted.action)
                ? null
                : wrapPcm24kToWavBase64(audioChunks);
            console.info(
              `[LiveChat] succeeded in ${Date.now() - t0}ms textLen=${safeCleanText.length} wav=${Boolean(wav)} actions=${suggestedActions.length}`
            );
            resolve({ text: safeCleanText, audioBase64: wav, suggestedActions });
          }
        };

        timer = setTimeout(() => {
          if ((transcriptAcc.trim() && !isLanguageModelRefusal(transcriptAcc)) || suggestedActions.length > 0) {
            finish();
          } else {
            finish(new Error(`ETIMEDOUT: Live API exceeded ${timeoutMs}ms`));
          }
        }, timeoutMs);

        connectLiveWithModelFallback({
          config: {
            responseModalities: [Modality.AUDIO],
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voiceName || 'Charon' },
              },
            },
            systemInstruction,
            ...(enableTools ? { tools: [{ functionDeclarations: LIVE_JARVIS_TOOLS }] } : {}),
          },
          callbacks: {
            onmessage: (msg: LiveServerMessage) => {
              if (msg.toolCall?.functionCalls?.length) {
                const calls = msg.toolCall.functionCalls;
                void (async () => {
                  const responses: any[] = [];
                  for (const fc of calls) {
                    const fnName = canonicalizeJarvisToolName(String(fc.name || ''));
                    const fnArgs = normalizeInlineToolPayload(
                      fnName,
                      (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, any>
                    );
                    if (fnName === 'get_polizeiflash_karte') {
                      try {
                        const pf = await fetchPolizeiflashKarteData(
                          typeof fnArgs.query === 'string' ? fnArgs.query : undefined,
                          typeof fnArgs.limit === 'number' ? fnArgs.limit : 10
                        );
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: true,
                            sourceUrl: 'https://polizeiflash.ch/karte/',
                            updatedAt: pf.updatedAt,
                            totalMunicipalities: pf.totalMunicipalities,
                            totalReports: pf.totalReports,
                            matchedCount: pf.matchedCount,
                            items: pf.items,
                          },
                        });
                      } catch (pfErr: any) {
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: false,
                            error: String(pfErr?.message || 'Polizeiflash-Daten konnten nicht abgerufen werden'),
                          },
                        });
                      }
                      continue;
                    }
                    if (fnName === 'get_hall_of_armour') {
                      try {
                        const hoa = await fetchHallOfArmourData(
                          typeof fnArgs.query === 'string' ? fnArgs.query : undefined,
                          typeof fnArgs.limit === 'number' ? fnArgs.limit : 10
                        );
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: true,
                            sourceUrl: HALL_OF_ARMOUR_PAGE_URL,
                            updatedAt: hoa.updatedAt,
                            totalSuits: hoa.totalSuits,
                            matchedCount: hoa.matchedCount,
                            items: hoa.items,
                          },
                        });
                      } catch (hoaErr: any) {
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: false,
                            error: String(hoaErr?.message || 'Hall-of-Armour-Daten konnten nicht abgerufen werden'),
                          },
                        });
                      }
                      continue;
                    }
                    if (fnName) {
                      suggestedActions.push({
                        type: fnName,
                        title: fnName,
                        description: '',
                        payload: fnArgs,
                      });
                    }
                    responses.push({
                      id: fc.id,
                      name: fc.name,
                      response: {
                        ok: true,
                        executed: true,
                        status: 'Aktion ausgelöst. Bestätige es dem Nutzer knapp und natürlich auf Deutsch.',
                      },
                    });
                  }
                  if (session && responses.length > 0) {
                    try {
                      session.sendToolResponse({ functionResponses: responses });
                    } catch {
                      if (suggestedActions.length > 0 && !transcriptAcc.trim()) {
                        transcriptAcc = 'Wird ausgeführt.';
                        finish();
                      }
                    }
                  }
                })();
              }

              const content: any = msg.serverContent;
              if (content?.outputTranscription?.text) {
                const delta = String(content.outputTranscription.text);
                transcriptAcc += delta;
                if (isLanguageModelRefusal(transcriptAcc) && suggestedActions.length === 0) {
                  refusalAborted = true;
                  console.warn(`[LiveChat] Aborted refusal mid-stream: ${transcriptAcc.slice(0, 80)}`);
                  finish();
                  return;
                }
                flushDelta(false);
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part?.inlineData?.data && !refusalAborted) {
                  audioChunks.push(part.inlineData.data);
                }
              }
              if (content?.turnComplete) {
                finish();
              }
            },
            onerror: (err: any) => {
              finish(err || new Error('LiveChat error'));
            },
            onclose: () => {
              if (!settled) {
                if (transcriptAcc.trim() || audioChunks.length > 0 || suggestedActions.length > 0) {
                  finish();
                } else {
                  finish(new Error('LiveChat closed before response'));
                }
              }
            },
          },
        })
          .then(({ session: liveSession }) => {
            if (settled) {
              try {
                liveSession.close();
              } catch {}
              return;
            }
            session = liveSession;
            const contentParts: any[] = [];
            if (screenImageBase64) {
              contentParts.push({ text: '[Bildschirmaufnahme:]' });
              contentParts.push({ inlineData: { mimeType: 'image/jpeg', data: screenImageBase64 } });
            }
            if (imageBase64) {
              contentParts.push({ text: '[Kamerabild:]' });
              contentParts.push({ inlineData: { mimeType: 'image/jpeg', data: imageBase64 } });
            }
            contentParts.push({ text: prompt });
            liveSession.sendClientContent({
              turns: [
                {
                  role: 'user',
                  parts: contentParts,
                },
              ],
              turnComplete: true,
            });
          })
          .catch((err) => finish(err));
      }
    );
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (isQuotaError(err) || isModelUnavailableError(err)) {
      liveChatCooldownUntil.value = Date.now() + 15 * 60 * 1000;
    }
    console.info(`[LiveChat] fallback after ${Date.now() - t0}ms (${msg.slice(0, 120)})`);
    return null;
  }
}

const googleSearchCooldownUntil = { value: 0 };

function stripSearchCitationNoise(raw: string): string {
  return String(raw || '')
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function decodeHtmlAndXmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeSpokenSearchTypos(raw: string): string {
  return String(raw || '')
    .replace(/\bballon\s*(?:dir|dor|d'or|d\s+or|tour|door)\b/gi, "Ballon d'Or")
    .replace(/\bgoldener?\s+ball\b/gi, "Ballon d'Or")
    .replace(/\btschempions\s*lieg\b/gi, 'Champions League')
    .replace(/\bchampions\s*lieg\b/gi, 'Champions League')
    .replace(/\bbit\s*coin\b/gi, 'Bitcoin')
    .replace(/\bethereum\b/gi, 'Ethereum')
    .trim();
}

const POLIZEIFLASH_KARTE_API_URL = 'https://polizeiflash.ch/wp-json/polizeiflash/v1/karte';
const POLIZEIFLASH_CACHE_TTL_MS = 60_000;
let polizeiflashKarteCache: {
  fetchedAt: number;
  updatedAt: string;
  items: Array<{
    name: string;
    kanton: string;
    anzahl: number;
    coordinates: [number, number] | null;
    meldungen: Array<{
      titel: string;
      datum: string;
      art: string;
      eil: boolean;
      url: string;
    }>;
  }>;
} | null = null;

function extractPolizeiflashSearchTerms(rawQuery?: string): string[] {
  const stopWords = new Set([
    'polizeiflash',
    'polizei',
    'karte',
    'polizeikarte',
    'polizeimeldung',
    'polizeimeldungen',
    'meldungen',
    'meldung',
    'einsatz',
    'einsätze',
    'schweiz',
    'aktuell',
    'aktuelle',
    'aktuellen',
    'gerade',
    'heute',
    'jetzt',
    'was',
    'steht',
    'gibt',
    'gib',
    'es',
    'auf',
    'der',
    'die',
    'das',
    'in',
    'im',
    'vom',
    'von',
    'für',
    'zu',
    'zum',
    'zur',
    'bei',
    'über',
    'mit',
    'alle',
    'bitte',
    'zeig',
    'zeige',
    'lies',
    'schau',
    'nach',
    'kanton',
    'ch',
    'https',
    'http',
    'www',
  ]);
  return String(rawQuery || '')
    .toLowerCase()
    .replace(/https?:\/\/polizeiflash\.ch(?:\/\S*)?/gi, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stopWords.has(w));
}

async function fetchPolizeiflashKarteData(rawFilterQuery?: string, rawLimit = 12) {
  const limit = Math.min(50, Math.max(1, Number.isFinite(rawLimit) ? Math.round(rawLimit) : 12));
  const cleanFilter = typeof rawFilterQuery === 'string' ? rawFilterQuery.trim().slice(0, 80) : '';
  const now = Date.now();

  if (!polizeiflashKarteCache || now - polizeiflashKarteCache.fetchedAt > POLIZEIFLASH_CACHE_TTL_MS) {
    const response = await fetch(POLIZEIFLASH_KARTE_API_URL, {
      headers: {
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7500),
    });
    if (!response.ok) {
      throw new Error(`Polizeiflash HTTP ${response.status}`);
    }
    const payload: any = await response.json();
    const rawFeatures = Array.isArray(payload?.features) ? payload.features : [];
    const parsedItems = rawFeatures
      .map((f: any) => {
        const props = f?.properties && typeof f.properties === 'object' ? f.properties : {};
        const coordsRaw = Array.isArray(f?.geometry?.coordinates) ? f.geometry.coordinates : null;
        const coordinates: [number, number] | null =
          coordsRaw && coordsRaw.length >= 2 && Number.isFinite(Number(coordsRaw[0])) && Number.isFinite(Number(coordsRaw[1]))
            ? [Number(coordsRaw[0]), Number(coordsRaw[1])]
            : null;
        const meldungenRaw = Array.isArray(props.meldungen) ? props.meldungen : [];
        const meldungen = meldungenRaw
          .map((m: any) => ({
            titel: String(m?.titel || '').trim(),
            datum: String(m?.datum || '').trim(),
            art: String(m?.art || '').trim(),
            eil: Boolean(m?.eil),
            url: typeof m?.url === 'string' && m.url.startsWith('https://polizeiflash.ch/') ? m.url.trim() : '',
          }))
          .filter((m: any) => m.titel);
        return {
          name: String(props.name || '').trim(),
          kanton: String(props.kanton || '').trim(),
          anzahl: Number(props.anzahl) || meldungen.length,
          coordinates,
          meldungen,
        };
      })
      .filter((it: any) => it.name && it.meldungen.length > 0);

    polizeiflashKarteCache = {
      fetchedAt: now,
      updatedAt: String(payload?.erzeugt || '').trim() || new Date().toISOString(),
      items: parsedItems,
    };
  }

  const allItems = polizeiflashKarteCache.items;
  const terms = extractPolizeiflashSearchTerms(cleanFilter);
  const filtered = terms.length
    ? allItems.filter((item) => {
        const haystack = [
          item.name,
          item.kanton,
          ...item.meldungen.map((m) => `${m.titel} ${m.art} ${m.datum}`),
        ]
          .join(' ')
          .toLowerCase();
        return terms.every((t) => haystack.includes(t)) || terms.some((t) => item.kanton.toLowerCase() === t || item.name.toLowerCase().includes(t));
      })
    : allItems;

  const totalReports = allItems.reduce((sum, it) => sum + Math.max(it.anzahl, it.meldungen.length), 0);
  const sliced = filtered.slice(0, limit);
  return {
    updatedAt: polizeiflashKarteCache.updatedAt,
    totalMunicipalities: allItems.length,
    totalReports,
    matchedCount: filtered.length,
    filterTerms: terms,
    items: sliced,
  };
}

function isPolizeiflashReadQuery(rawMessage: string): boolean {
  const msg = String(rawMessage || '').trim();
  if (!msg) return false;
  const mentionsPolizeiflash = /\b(?:polizeiflash(?:\.ch)?|polizei[\s-]*karte|polizeimeldung(?:en)?\s+(?:schweiz|ch|karte)|https?:\/\/polizeiflash\.ch)\b/i.test(msg);
  if (!mentionsPolizeiflash) return false;
  const hasReadOrAskIntent =
    /\b(?:was|welche|wie|wer|wo|wann|warum|lies|lesen|schau|prüf|check|gib|nenn|erzähl|sag|fass|zusammen|aktuell|gerade|heute|passiert|steht|los|zugriff|kanton|meldung|meldungen|unfall|einbruch|polizei|suche|filter)\b/i.test(
      msg
    ) || msg.includes('?');
  const isPureOpenCommand =
    /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:öffne|starte|besuche|geh(?:e)?\s+auf|mach\s+(?:mal\s+)?auf)\s+(?:https?:\/\/)?(?:www\.)?polizeiflash(?:\.ch(?:\/karte\/?)?)?\s*$/i.test(
      msg
    );
  return !isPureOpenCommand && hasReadOrAskIntent;
}

async function buildPolizeiflashPromptContextBlock(rawMessage: string): Promise<string> {
  if (!isPolizeiflashReadQuery(rawMessage)) return '';
  try {
    const pf = await fetchPolizeiflashKarteData(rawMessage, 10);
    const lines = pf.items.map((it) => {
      const mText = it.meldungen
        .slice(0, 3)
        .map((m) => `${m.eil ? '[EIL] ' : ''}${m.titel} (${m.datum}${m.art ? `, ${m.art}` : ''})`)
        .join(' | ');
      return `- ${it.name} (${it.kanton}, ${it.anzahl} Meldungen): ${mText}`;
    });
    return `\n\n=== LIVE-DATEN VON HTTPS://POLIZEIFLASH.CH/KARTE/ (Stand: ${pf.updatedAt} | Gemeinden mit Meldungen: ${pf.totalMunicipalities} | Gesamtmeldungen: ${pf.totalReports} | Treffer: ${pf.matchedCount}) ===\n${
      lines.length ? lines.join('\n') : 'Keine passenden Meldungen zu diesem Filter gefunden.'
    }`;
  } catch (err: any) {
    console.warn('Polizeiflash prefetch warning:', String(err?.message || err).slice(0, 120));
    return '';
  }
}

const HALL_OF_ARMOUR_API_URL =
  'https://public-api.wordpress.com/wp/v2/sites/mikemarvel.wordpress.com/pages?slug=hall-of-armour';
const HALL_OF_ARMOUR_PAGE_URL = 'https://mikemarvel.wordpress.com/hall-of-armour/';
const HALL_OF_ARMOUR_CACHE_TTL_MS = 300_000;

interface HallOfArmourSuitEntry {
  name: string;
  markNumber: number | null;
  firstAppearance: string;
  status: string;
  codename: string;
  summary: string;
}

let hallOfArmourCache: {
  fetchedAt: number;
  updatedAt: string;
  items: HallOfArmourSuitEntry[];
} | null = null;

function romanNumeralToInt(rawRoman: string): number | null {
  const s = rawRoman.toUpperCase().trim();
  if (!/^[IVXLCDM]+$/.test(s)) return null;
  const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = map[s[i]] || 0;
    const next = map[s[i + 1]] || 0;
    total += cur < next ? -cur : cur;
  }
  return total > 0 && total <= 100 ? total : null;
}

function normalizeHallOfArmourText(rawHtml: string): string {
  return decodeHtmlAndXmlEntities(
    String(rawHtml || '')
      .replace(/&#8220;|&#8221;|&#8222;|&ldquo;|&rdquo;|&bdquo;/gi, '"')
      .replace(/&#8216;|&#8217;|&lsquo;|&rsquo;/gi, "'")
      .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, '-')
  );
}

function parseHallOfArmourContentHtml(html: string): HallOfArmourSuitEntry[] {
  const entries: HallOfArmourSuitEntry[] = [];
  const headingRegex = /<h2[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2[^>]*>|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = headingRegex.exec(html)) !== null) {
    const name = normalizeHallOfArmourText(match[1]);
    if (!name || !/\bmark\b/i.test(name)) continue;
    const bodyHtml = match[2] || '';
    const paragraphs = [...bodyHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((pm) => normalizeHallOfArmourText(pm[1]))
      .filter(Boolean);

    let firstAppearance = '';
    let status = '';
    let codename = '';
    const descParts: string[] = [];

    for (const p of paragraphs) {
      if (/^Erstes\s+Erscheinen\s*:/i.test(p)) {
        firstAppearance = p.replace(/^Erstes\s+Erscheinen\s*:\s*/i, '').trim();
      } else if (/^Status\s*:/i.test(p)) {
        status = p.replace(/^Status\s*:\s*/i, '').trim();
      } else if (/^Codename\s*:/i.test(p)) {
        codename = p.replace(/^Codename\s*:\s*/i, '').trim();
      } else {
        descParts.push(p);
      }
    }

    const markNumMatch = name.match(/\bmark\s*(\d{1,3})\b/i);
    const markNumber = markNumMatch ? Number(markNumMatch[1]) : null;
    const rawSummary = descParts.join(' ').trim();
    const summary = rawSummary.length > 520 ? `${rawSummary.slice(0, 517)}...` : rawSummary;

    entries.push({
      name,
      markNumber,
      firstAppearance,
      status,
      codename,
      summary,
    });
  }
  return entries;
}

function extractHallOfArmourSearchQuery(rawQuery?: string): {
  markNumbers: number[];
  terms: string[];
} {
  const clean = String(rawQuery || '')
    .replace(/https?:\/\/mikemarvel\.wordpress\.com(?:\/\S*)?/gi, ' ')
    .trim();

  const markNumbers = new Set<number>();
  for (const m of clean.matchAll(/\b(?:mark|mk)\s*[-#:]?\s*(\d{1,3})\b/gi)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 100) markNumbers.add(n);
  }
  for (const m of clean.matchAll(/\b(?:mark|mk)\s+([ivxlc]{1,8})\b/gi)) {
    const n = romanNumeralToInt(m[1]);
    if (n !== null) markNumbers.add(n);
  }

  const stopWords = new Set([
    'hall',
    'of',
    'armour',
    'armor',
    'mikemarvel',
    'wordpress',
    'com',
    'iron',
    'man',
    'ironman',
    'anzug',
    'anzüge',
    'rüstung',
    'rüstungen',
    'mark',
    'mk',
    'was',
    'steht',
    'gibt',
    'gib',
    'es',
    'auf',
    'der',
    'die',
    'das',
    'dem',
    'den',
    'in',
    'im',
    'vom',
    'von',
    'für',
    'zu',
    'zum',
    'zur',
    'bei',
    'über',
    'mit',
    'alle',
    'welche',
    'welcher',
    'bitte',
    'zeig',
    'zeige',
    'lies',
    'schau',
    'nach',
    'sag',
    'erklär',
    'erkläre',
    'zugriff',
    'https',
    'http',
    'www',
  ]);

  const terms = clean
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stopWords.has(w) && !/^\d+$/.test(w));

  return { markNumbers: [...markNumbers], terms };
}

async function fetchHallOfArmourData(rawFilterQuery?: string, rawLimit = 10) {
  const limit = Math.min(55, Math.max(1, Number.isFinite(rawLimit) ? Math.round(rawLimit) : 10));
  const cleanFilter = typeof rawFilterQuery === 'string' ? rawFilterQuery.trim().slice(0, 80) : '';
  const now = Date.now();

  if (!hallOfArmourCache || now - hallOfArmourCache.fetchedAt > HALL_OF_ARMOUR_CACHE_TTL_MS) {
    let parsedItems: HallOfArmourSuitEntry[] = [];
    let updatedAt = new Date().toISOString();

    try {
      const response = await fetch(HALL_OF_ARMOUR_API_URL, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8500),
      });
      if (response.ok) {
        const payload: any = await response.json();
        const page = Array.isArray(payload) ? payload[0] : payload;
        const contentHtml = typeof page?.content?.rendered === 'string' ? page.content.rendered : '';
        if (typeof page?.modified === 'string' && page.modified.trim()) {
          updatedAt = page.modified.trim();
        }
        parsedItems = parseHallOfArmourContentHtml(contentHtml);
      }
    } catch {
      // Fall back to direct public page HTML below
    }

    if (parsedItems.length === 0) {
      const fallbackRes = await fetch(HALL_OF_ARMOUR_PAGE_URL, {
        headers: { Accept: 'text/html' },
        signal: AbortSignal.timeout(8500),
      });
      if (!fallbackRes.ok) {
        throw new Error(`Hall of Armour HTTP ${fallbackRes.status}`);
      }
      const html = await fallbackRes.text();
      parsedItems = parseHallOfArmourContentHtml(html);
    }

    hallOfArmourCache = {
      fetchedAt: now,
      updatedAt,
      items: parsedItems,
    };
  }

  const allItems = hallOfArmourCache.items;
  const { markNumbers, terms } = extractHallOfArmourSearchQuery(cleanFilter);

  const filtered =
    markNumbers.length > 0 || terms.length > 0
      ? allItems.filter((item) => {
          if (markNumbers.length > 0 && item.markNumber !== null && markNumbers.includes(item.markNumber)) {
            return true;
          }
          if (terms.length === 0) return false;
          const haystack = `${item.name} ${item.codename} ${item.firstAppearance} ${item.status} ${item.summary}`.toLowerCase();
          return terms.every((t) => haystack.includes(t)) || terms.some((t) => item.name.toLowerCase().includes(t) || item.codename.toLowerCase().includes(t));
        })
      : allItems;

  return {
    updatedAt: hallOfArmourCache.updatedAt,
    totalSuits: allItems.length,
    matchedCount: filtered.length,
    filterMarks: markNumbers,
    filterTerms: terms,
    items: filtered.slice(0, limit),
  };
}

function isHallOfArmourReadQuery(rawMessage: string): boolean {
  const msg = String(rawMessage || '').trim();
  if (!msg) return false;
  const mentionsHall =
    /\b(?:hall\s+of\s+armou?r|mikemarvel(?:\.wordpress\.com)?)\b/i.test(msg) ||
    /https?:\/\/mikemarvel\.wordpress\.com\/hall-of-armour/i.test(msg);
  if (!mentionsHall) return false;
  const hasReadOrAskIntent =
    /\b(?:was|welche|wie|wer|wo|wann|warum|lies|lesen|schau|prüf|check|gib|nenn|erzähl|sag|fass|zusammen|steht|zugriff|mark|mk|anzug|anzüge|rüstung|rüstungen|status|codename|erstes|erscheinen|suche|filter)\b/i.test(
      msg
    ) || msg.includes('?');
  const isPureOpenCommand =
    /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:öffne|starte|besuche|geh(?:e)?\s+auf|mach\s+(?:mal\s+)?auf)\s+(?:(?:https?:\/\/)?mikemarvel\.wordpress\.com\/hall-of-armour\/?|hall\s+of\s+armou?r)\s*$/i.test(
      msg
    );
  return !isPureOpenCommand && hasReadOrAskIntent;
}

async function buildHallOfArmourPromptContextBlock(rawMessage: string): Promise<string> {
  if (!isHallOfArmourReadQuery(rawMessage)) return '';
  try {
    const hoa = await fetchHallOfArmourData(rawMessage, 10);
    const lines = hoa.items.map((it) => {
      const meta = [
        it.codename ? `Codename: ${it.codename}` : '',
        it.firstAppearance ? `Erstes Erscheinen: ${it.firstAppearance}` : '',
        it.status ? `Status: ${it.status}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      return `- ${it.name}${meta ? ` (${meta})` : ''}: ${it.summary}`;
    });
    return `\n\n=== LIVE-DATEN VON HTTPS://MIKEMARVEL.WORDPRESS.COM/HALL-OF-ARMOUR/ (Gesamt Rüstungen: ${hoa.totalSuits} | Treffer: ${hoa.matchedCount}) ===\n${
      lines.length ? lines.join('\n') : 'Keine passenden Rüstungen zu diesem Filter gefunden.'
    }`;
  } catch (err: any) {
    console.warn('Hall of Armour prefetch warning:', String(err?.message || err).slice(0, 120));
    return '';
  }
}

function needsLiveWebSearch(
  message: string,
  compactHistory: Array<{ role: string; text: string }>,
  activeWebsiteContext: any
): boolean {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();
  if (!text || /^\[SYSTEM_EVENT/i.test(text)) return false;

  // Exclude local time/date without city/foreign location (already in system prompt)
  if (/^(?:wie\s+spät\s+ist\s+es(?:\s+gerade|\s+jetzt)?|welche\s+uhrzeit(?:\s+haben\s+wir)?|welches\s+datum\s+ist\s+heute|welcher\s+tag\s+ist\s+heute)\b[!?.]*$/i.test(lower)) {
    return false;
  }

  // Exclude local workspace, device, camera, skill, and app commands
  const isLocalAppOrWorkspaceCommand =
    /\b(?:e-?mails?|posteingang|inbox|kalender|kalendereintrag|termin(?:e)?|meeting|besprechung|verabredung|erinnerung|aufgabe(?:n)?|tasks?|akku|batterie|handy|smartphone|android|energiespar|timer|wecker|countdown|musik|song|lied|youtube|website|websiten|webseite|webseiten|web-?seite|homepage|landingpage|web-?app|baupl[aä]n(?:e|en)?|konstruktionsplan|explosionszeichnung|schaltplan|grundriss|bauanleitung|kamera|kemera|webcam|bildschirm|biltschirm|screen|screen-?share|bildschirmfreigabe|desktop|monitor|teams|microsoft\s*teams|word|excel|powerpoint|notepad|editor|dokument|discord|spotify|programm|tabs?|lmvz|chess(?:\.com)?|schach|lichess|anton|antolin|kahoot|quizlet|padlet|moodle|duolingo|geogebra|desmos|serlo|pons|wolframalpha|polizeiflash(?:\.ch)?|polizeikarte|hall\s+of\s+armou?r|mikemarvel(?:\.wordpress\.com)?|pc[-\s]?(?:brücke|bridge)|ganzen?\s+(?:computer|pc)|maus|mauspad|mousepad|touchpad|trackpad|maus-?pad|mause?\s*-?\s*zeiger|mauszeiger|cursor|zeiger|klick|linksklick|rechtsklick|doppelklick|neuer?\s*chat|neuen\s+chat|chats?\s*löschen|alle\s+chats|verlauf\s*löschen|tonfall|humor|sarkasm|merk\s*dir|merke\s*dir|erinnere\s*dich|duze|sieze|tagesplan|tagesablauf|tagesbriefing|briefing|recherche|website\s*studio|kundenanfrage|kunden-anfrage|user\.md|google\s*chat|angebot\s+anfrag|verfügbarkeit|zusammenarbeit)\b/i.test(
      lower
    ) ||
    /\b[a-z0-9.-]+\.(?:de|com|org|net|io|tv|app|ch|at|ai|gg|eu)\b/i.test(lower) ||
    /\b(?:öffne|geh(?:e)?\s+auf|auf\s+\S+\s+gehen|besuche|starte|wechsel(?:e)?\s+(?:auf|zu))\b/i.test(lower) ||
    /\b(?:trage?|trag|leg|lege|buch|buche|speicher|speichere|schreib|schreibe|tipp|tippe)\b.*\b(?:ein|hin|rein|termin|meeting|kalender|word|dokument|text|chrome|browser|suchfeld|chat|feld|formular)\b/i.test(lower) ||
    /\b(?:gib\s+mir|zeig\s+mir|schalt|öffne|ausblenden|schließen)\b.*\biron\s*-?\s*man\b|\balles\s+(?:was\s+du\s+)?f[üu]r\s+iron\s*-?\s*man\b/i.test(lower) ||
    Boolean(
      activeWebsiteContext &&
        /\b(?:größer|grösser|umfangreicher|futuristischer|schlichter|farbe|layout|button|abschnitt|bereich|mb|kb)\b/i.test(
          lower
        )
    );
  if (isLocalAppOrWorkspaceCommand) return false;

  // Exclude pure greetings / smalltalk / conversational acknowledgements / Jarvis assistant checks
  const isPureSmalltalk =
    /^(?:hallo|hi|hey|servus|moin|guten\s+(?:morgen|tag|abend)|gute\s+nacht|danke(?:\s+dir|\s+schön)?|bitte|ok(?:ay)?|alles\s+klar|super|perfekt|ja|nein|stopp?|tschüss|ciao)\b/i.test(
      lower
    ) && !/\b(?:wetter|news|nachrichten|kurs|preis|gewinner|ergebnis|suche|recherchier)\b/i.test(lower) ||
    /^(?:wie\s+geht(?:'s|\s+es\s+dir)|wer\s+bist\s+du|was\s+kannst\s+du|bist\s+du\s+(?:da|bereit|wach)|hörst\s+du\s+mich)\b/i.test(
      lower
    );
  if (isPureSmalltalk) return false;

  // Exclude pure visual camera & screen prompts
  const isPureVisualPrompt =
    /(?:was\s+siehst\s+du|siehst\s+du\s+(?:was|etwas|mich|das|meinen\s+bildschirm|aus\s+der\s+kamera)|was\s+halte\s+ich|wie\s+sehe\s+ich\s+aus|(?:in|vor|aus|auf|durch)\s+(?:der|die)\s+(?:kamera|kemera|webcam)|auf\s+(?:meinem|dem)\s+(?:bildschirm|screen|desktop|monitor)|was\s+ist\s+das\s+hier|was\s+steht\s+(?:da|hier)|schau\s+mal|guck\s+mal)/i.test(
      lower
    );
  if (isPureVisualPrompt) return false;

  // Explicit web/live-data/factual cues
  const hasExplicitLiveOrFactualCue =
    /\b(?:suche|such\s+mal|google|recherchier|nachschau|schau\s+nach|finde(?:\s+mir)?|zeig(?:\s+mir)?|internet|online|web|aktuell|aktuelle|aktuellen|aktueller|aktuelles|heute|gestern|morgen|gerade|live|neueste|letzte|letzten|dieses\s+jahr|letztes\s+jahr|preis|kosten|kostet|kurs|aktie|bitcoin|btc|eth|ethereum|solana|crypto|krypto|dax|euro|dollar|wechselkurs|wetter|temperatur|regen|regnet|vorhersage|nachrichten|news|ergebnis|ergebnisse|tabelle|spielstand|gewonnen|gewinner|sieger|meister|weltmeister|europameister|pokal|bundesliga|champions\s+league|premier\s+league|ballon|oscar|grammy|nobelpreis|formel\s*1|olympia|wm|em|wahl|bundeskanzler|kanzler|präsident|papst|ceo|chef|trainer|transfer|release|erschienen|öffnungszeiten|adresse|telefonnummer|standort|entfernung|fahrplan)\b/i.test(
      lower
    ) ||
    /^(?:wer|was|wann|wo|wie\s+viel|wie\s+viele|wie\s+hoch|wie\s+spät|wie\s+groß|wie\s+alt|wie\s+weit|wie\s+lange|gibt\s+es|wurde\s+|war\s+)/i.test(
      lower
    );

  if (hasExplicitLiveOrFactualCue) return true;

  // Short factual follow-up if there is conversation history
  if (compactHistory.length > 0 && text.split(/\s+/).length <= 8) {
    return /\b(?:zweiter|dritter|platz|warum|wann|wo|welcher|welche|und\s+wer|und\s+was|und\s+wann|genauer|mehr\s+dazu|nochmal)\b/i.test(
      lower
    );
  }

  return false;
}

type LiveQueryPlan = {
  searchQueries: string[];
  wikiQueries: string[];
  domain: 'sports_award' | 'news' | 'weather' | 'crypto' | 'fx' | 'fact' | 'general';
  weatherCity?: string;
  cryptoIds?: string[];
};

const CRYPTO_NAME_TO_ID: Array<[RegExp, string]> = [
  [/\b(?:bitcoin|btc)\b/i, 'bitcoin'],
  [/\b(?:ethereum|eth)\b/i, 'ethereum'],
  [/\b(?:solana|sol)\b/i, 'solana'],
  [/\b(?:ripple|xrp)\b/i, 'ripple'],
  [/\b(?:cardano|ada)\b/i, 'cardano'],
  [/\b(?:dogecoin|doge)\b/i, 'dogecoin'],
  [/\b(?:litecoin|ltc)\b/i, 'litecoin'],
];

function buildDeterministicQueryPlan(message: string, currentYear: number): LiveQueryPlan {
  const cleaned = normalizeSpokenSearchTypos(message);
  const lower = cleaned.toLowerCase();
  const stripped = cleaned
    .replace(/[?!.]+/g, ' ')
    .replace(/\b(?:wer\s+hat(?:\s+den|\s+die|\s+das)?|wer\s+ist(?:\s+aktuell|\s+der|\s+die)?|was\s+ist|wie\s+steht|wie\s+ist|wie\s+hoch\s+ist|kannst\s+du\s+mir\s+sagen|sag\s+mir|bitte|aktuell|gerade|heute|gewonnen)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const cryptoIds = CRYPTO_NAME_TO_ID.filter(([re]) => re.test(lower)).map(([, id]) => id);
  const isWeather = /\b(?:wetter|temperatur|regen|regnet|schnee|sonne|wind|grad|vorhersage|kalt|warm)\b/i.test(lower);
  const isFx = /\b(?:wechselkurs|euro\s+in\s+dollar|dollar\s+in\s+euro|eur\s+usd|usd\s+eur|chf|gbp|pfund|franken|yen)\b/i.test(lower);

  let weatherCity: string | undefined;
  if (isWeather) {
    const cityMatch = cleaned.match(/\bin\s+([A-ZÄÖÜa-zäöüß][A-ZÄÖÜa-zäöüß\-\s]{1,28}?)(?:\s+(?:heute|morgen|gerade|aktuell)|[?!.]|$)/i);
    weatherCity = cityMatch ? cityMatch[1].trim() : 'Berlin';
  }

  const domain: LiveQueryPlan['domain'] = isWeather
    ? 'weather'
    : cryptoIds.length > 0
      ? 'crypto'
      : isFx
        ? 'fx'
        : /\b(?:ballon|gewonnen|gewinner|sieger|meister|bundesliga|champions|formel|oscar|nobelpreis|wm|em|tabelle|spiel)\b/i.test(lower)
          ? 'sports_award'
          : /\b(?:nachrichten|news|politik|kanzler|präsident|papst|wahl|ceo)\b/i.test(lower)
            ? 'news'
            : 'fact';

  const baseTopic = stripped || cleaned;
  const searchQueries = Array.from(
    new Set([`${baseTopic} ${currentYear}`.trim(), baseTopic].filter(Boolean))
  ).slice(0, 2);

  return {
    searchQueries,
    wikiQueries: baseTopic ? [baseTopic] : [],
    domain,
    ...(weatherCity ? { weatherCity } : {}),
    ...(cryptoIds.length ? { cryptoIds } : {}),
  };
}

async function planLiveSearchQueries(
  message: string,
  compactHistory: Array<{ role: string; text: string }>,
  berlinTimeStr: string,
  currentYear: number
): Promise<LiveQueryPlan> {
  const deterministic = buildDeterministicQueryPlan(message, currentYear);
  const normalizedMsg = normalizeSpokenSearchTypos(message);
  if (
    compactHistory.length === 0 &&
    (deterministic.domain === 'weather' || deterministic.domain === 'crypto' || deterministic.domain === 'fx')
  ) {
    return deterministic;
  }
  try {
    const historySnippet = compactHistory.length
      ? compactHistory
          .slice(-4)
          .map((h) => `${h.role === 'user' ? 'Nutzer' : 'Jarvis'}: ${h.text.slice(0, 200)}`)
          .join('\n')
      : '';
    const plannerPrompt = `Heute ist ${berlinTimeStr} (aktuelles Jahr: ${currentYear}).
Wandle die gesprochene Nutzeranfrage in präzise Web-Suchanfragen um. Korrigiere STT-Hörfehler (z. B. "ballon dir" -> "Ballon d'Or", "tschempions lieg" -> "Champions League") und löse kurze Rückfragen anhand des Verlaufs auf.
${historySnippet ? `Verlauf:\n${historySnippet}\n` : ''}Anfrage: "${normalizedMsg}"`;

    const plannerSchema = {
      type: Type.OBJECT,
      properties: {
        searchQueries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2-3 kurze Suchbegriffe (1x Deutsch inkl. Jahr falls aktuell, 1x Englisch für globale Themen)',
        },
        wikiQueries: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '1-2 präzise Wikipedia-Artikeltitel oder Suchbegriffe ohne Jahreszahl',
        },
        domain: {
          type: Type.STRING,
          description: 'Eines von: sports_award, news, weather, crypto, fx, fact, general',
        },
        weatherCity: {
          type: Type.STRING,
          description: 'Nur wenn domain=weather: Stadtname (Standard Berlin)',
        },
        cryptoIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Nur wenn domain=crypto: CoinGecko-IDs wie bitcoin, ethereum, solana',
        },
      },
      required: ['searchQueries', 'wikiQueries', 'domain'],
    };

    const response = await generateWithModelFallback(
      [
        {
          model: 'gemini-3.5-flash-lite',
          config: {
            responseMimeType: 'application/json',
            responseSchema: plannerSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        },
        {
          model: 'gemini-4-hydrogen',
          config: {
            responseMimeType: 'application/json',
            responseSchema: plannerSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        },
      ],
      [{ role: 'user', parts: [{ text: plannerPrompt }] }],
      3200,
      false
    );

    const parsed = safeParseJson<Partial<LiveQueryPlan>>(response.text, {});
    const searchQueries = Array.isArray(parsed.searchQueries)
      ? parsed.searchQueries.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 3)
      : deterministic.searchQueries;
    const wikiQueries = Array.isArray(parsed.wikiQueries)
      ? parsed.wikiQueries.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 2)
      : deterministic.wikiQueries;
    const domain =
      parsed.domain &&
      ['sports_award', 'news', 'weather', 'crypto', 'fx', 'fact', 'general'].includes(parsed.domain)
        ? parsed.domain
        : deterministic.domain;
    const weatherCity =
      typeof parsed.weatherCity === 'string' && parsed.weatherCity.trim()
        ? parsed.weatherCity.trim()
        : deterministic.weatherCity;
    const cryptoIds =
      Array.isArray(parsed.cryptoIds) && parsed.cryptoIds.length > 0
        ? parsed.cryptoIds.map((c) => String(c || '').toLowerCase().trim()).filter(Boolean)
        : deterministic.cryptoIds;

    return {
      searchQueries: searchQueries.length > 0 ? searchQueries : deterministic.searchQueries,
      wikiQueries: wikiQueries.length > 0 ? wikiQueries : deterministic.wikiQueries,
      domain,
      ...(weatherCity ? { weatherCity } : {}),
      ...(cryptoIds?.length ? { cryptoIds } : {}),
    };
  } catch {
    return deterministic;
  }
}

type LiveEvidenceItem = {
  provider: string;
  title: string;
  url: string;
  publishedAt?: string;
  snippet: string;
};

async function fetchGoogleNewsRss(query: string, lang: 'de' | 'en'): Promise<LiveEvidenceItem[]> {
  const localeParams = lang === 'de' ? 'hl=de&gl=DE&ceid=DE:de' : 'hl=en-US&gl=US&ceid=US:en';
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${localeParams}`;
  const res = await fetch(rssUrl, {
    headers: { 'User-Agent': 'JarvisPersonalAI/1.0' },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return [];
  const xml = await res.text();
  const items: LiveEvidenceItem[] = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const block of itemMatches.slice(0, 6)) {
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
    const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';
    const descRaw = block.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '';
    const sourceRaw = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '';
    const title = decodeHtmlAndXmlEntities(titleRaw);
    const desc = decodeHtmlAndXmlEntities(descRaw);
    const source = decodeHtmlAndXmlEntities(sourceRaw);
    const url = decodeHtmlAndXmlEntities(linkRaw) || rssUrl;
    if (!title) continue;
    items.push({
      provider: source ? `Google News (${source})` : `Google News (${lang.toUpperCase()})`,
      title,
      url,
      publishedAt: decodeHtmlAndXmlEntities(pubDateRaw),
      snippet: desc && desc !== title ? `${title}. ${desc}` : title,
    });
  }
  return items;
}

async function fetchWikipediaLive(query: string, lang: 'de' | 'en', currentYear: number): Promise<LiveEvidenceItem[]> {
  const host = lang === 'de' ? 'de.wikipedia.org' : 'en.wikipedia.org';
  const searchUrl = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=2&format=json&origin=*`;
  const searchRes = await fetch(searchUrl, {
    headers: { 'User-Agent': 'JarvisPersonalAI/1.0 (https://jarvis.local)' },
    signal: AbortSignal.timeout(4000),
  });
  if (!searchRes.ok) return [];
  const searchJson: any = await searchRes.json();
  const hits: any[] = searchJson?.query?.search || [];
  if (!hits.length) return [];

  const topHit = hits[0];
  const pageId = topHit.pageid;
  const pageTitle = String(topHit.title || query);
  const pageUrl = `https://${host}/wiki/${encodeURIComponent(pageTitle.replace(/ /g, '_'))}`;

  const [extractRes, sectionsRes] = await Promise.allSettled([
    fetch(
      `https://${host}/w/api.php?action=query&prop=extracts&explaintext=1&exchars=3200&pageids=${pageId}&format=json&origin=*`,
      { headers: { 'User-Agent': 'JarvisPersonalAI/1.0' }, signal: AbortSignal.timeout(3500) }
    ),
    fetch(
      `https://${host}/w/api.php?action=parse&pageid=${pageId}&prop=sections&format=json&origin=*`,
      { headers: { 'User-Agent': 'JarvisPersonalAI/1.0' }, signal: AbortSignal.timeout(3500) }
    ),
  ]);

  let combinedText = '';
  if (extractRes.status === 'fulfilled' && extractRes.value.ok) {
    const extractJson: any = await extractRes.value.json();
    const rawExtract = extractJson?.query?.pages?.[String(pageId)]?.extract || '';
    if (rawExtract) combinedText += rawExtract.slice(0, 950);
  }

  // If the article has a recent-year or winners/results section (e.g. Ballon d'Or 2026 / Preisträger / Winners), fetch that section
  if (sectionsRes.status === 'fulfilled' && sectionsRes.value.ok) {
    try {
      const secJson: any = await sectionsRes.value.json();
      const sections: any[] = secJson?.parse?.sections || [];
      const targetSec =
        sections.find((s) => new RegExp(`\\b(?:${currentYear}|${currentYear - 1})\\b`, 'i').test(String(s.line || ''))) ||
        sections.find((s) =>
          /\b(?:preisträger|gewinner|sieger|winners|men|männer|results|ergebnisse|rangliste)\b/i.test(
            String(s.line || '')
          )
        );
      if (targetSec?.index) {
        const secDetailRes = await fetch(
          `https://${host}/w/api.php?action=parse&pageid=${pageId}&section=${encodeURIComponent(
            String(targetSec.index)
          )}&prop=text&disableeditsection=1&format=json&origin=*`,
          { headers: { 'User-Agent': 'JarvisPersonalAI/1.0' }, signal: AbortSignal.timeout(3000) }
        );
        if (secDetailRes.ok) {
          const secDetailJson: any = await secDetailRes.json();
          const secHtml = secDetailJson?.parse?.text?.['*'] || '';
          const secPlain = decodeHtmlAndXmlEntities(secHtml);
          if (secPlain) {
            // Grab end or full if table (recent years often appear near the end of chronological Wikipedia tables!)
            const excerpt = secPlain.length > 1000 ? `... ${secPlain.slice(-1000)}` : secPlain;
            combinedText += `\n[Abschnitt "${decodeHtmlAndXmlEntities(String(targetSec.line || ''))}"]: ${excerpt}`;
          }
        }
      }
    } catch {
      // ignore section parse error
    }
  }

  if (!combinedText.trim()) {
    const fallbackSnippet = decodeHtmlAndXmlEntities(String(topHit.snippet || ''));
    if (!fallbackSnippet) return [];
    combinedText = fallbackSnippet;
  }

  return [
    {
      provider: `Wikipedia (${lang.toUpperCase()})`,
      title: `${pageTitle} – Wikipedia`,
      url: pageUrl,
      snippet: combinedText.slice(0, 1800),
    },
  ];
}

function wmoCodeToGerman(code: number): string {
  if (code === 0) return 'klarer Himmel';
  if (code === 1) return 'überwiegend klar';
  if (code === 2) return 'teilweise bewölkt';
  if (code === 3) return 'bedeckt';
  if (code === 45 || code === 48) return 'Nebel';
  if (code >= 51 && code <= 57) return 'Nieselregen';
  if (code >= 61 && code <= 67) return 'Regen';
  if (code >= 71 && code <= 77) return 'Schneefall';
  if (code >= 80 && code <= 82) return 'Regenschauer';
  if (code >= 85 && code <= 86) return 'Schneeschauer';
  if (code >= 95) return 'Gewitter';
  return 'wechselhaft';
}

async function fetchOpenMeteoWeather(city: string): Promise<LiveEvidenceItem[]> {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    city
  )}&count=1&language=de&format=json`;
  const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(4000) });
  if (!geoRes.ok) return [];
  const geoJson: any = await geoRes.json();
  const place = geoJson?.results?.[0];
  if (!place) return [];

  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FBerlin&forecast_days=2`;
  const fcRes = await fetch(forecastUrl, { signal: AbortSignal.timeout(4000) });
  if (!fcRes.ok) return [];
  const fcJson: any = await fcRes.json();
  const cur = fcJson?.current;
  const daily = fcJson?.daily;
  if (!cur) return [];

  const cond = wmoCodeToGerman(Number(cur.weather_code ?? 0));
  const maxToday = daily?.temperature_2m_max?.[0];
  const minToday = daily?.temperature_2m_min?.[0];
  const rainProb = daily?.precipitation_probability_max?.[0];
  const placeLabel = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
  const summary = `Aktuelles Live-Wetter für ${placeLabel} (Stand ${cur.time}): ${cur.temperature_2m}°C (gefühlt ${cur.apparent_temperature}°C), ${cond}, Luftfeuchtigkeit ${cur.relative_humidity_2m}%, Wind ${cur.wind_speed_10m} km/h, aktueller Niederschlag ${cur.precipitation} mm. Tageshöchstwert heute ${maxToday}°C, Tiefstwert ${minToday}°C, Regenwahrscheinlichkeit max. ${rainProb}%.`;

  return [
    {
      provider: 'Open-Meteo Live-Wetter',
      title: `Wetter ${place.name} – Open-Meteo`,
      url: `https://open-meteo.com/`,
      publishedAt: String(cur.time || ''),
      snippet: summary,
    },
  ];
}

async function fetchCoinGeckoPrices(cryptoIds: string[]): Promise<LiveEvidenceItem[]> {
  const ids = Array.from(new Set(cryptoIds)).slice(0, 5).join(',');
  if (!ids) return [];
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
    ids
  )}&vs_currencies=eur,usd&include_24hr_change=true`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) return [];
  const data: any = await res.json();
  const parts: string[] = [];
  for (const id of Object.keys(data || {})) {
    const row = data[id];
    if (!row) continue;
    const chg = typeof row.eur_24h_change === 'number' ? ` (24h: ${row.eur_24h_change.toFixed(2)}%)` : '';
    parts.push(`${id}: ${Number(row.eur).toLocaleString('de-DE')} EUR / ${Number(row.usd).toLocaleString('en-US')} USD${chg}`);
  }
  if (!parts.length) return [];
  return [
    {
      provider: 'CoinGecko Live-Kurse',
      title: 'Aktuelle Krypto-Kurse – CoinGecko',
      url: 'https://www.coingecko.com/',
      publishedAt: new Date().toISOString(),
      snippet: `Live-Kryptokurse: ${parts.join('; ')}`,
    },
  ];
}

async function fetchFrankfurterFx(): Promise<LiveEvidenceItem[]> {
  const res = await fetch('https://api.frankfurter.app/latest?from=EUR&to=USD,CHF,GBP,JPY,CAD,AUD', {
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return [];
  const data: any = await res.json();
  if (!data?.rates) return [];
  const rateStr = Object.entries(data.rates)
    .map(([k, v]) => `1 EUR = ${v} ${k}`)
    .join(', ');
  return [
    {
      provider: 'EZB / Frankfurter Live-Wechselkurse',
      title: `Wechselkurse (Stand ${data.date})`,
      url: 'https://www.frankfurter.app/',
      publishedAt: String(data.date || ''),
      snippet: `Aktuelle Referenz-Wechselkurse vom ${data.date}: ${rateStr}`,
    },
  ];
}

async function fetchDuckDuckGoInstant(query: string): Promise<LiveEvidenceItem[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) return [];
  const data: any = await res.json();
  const snippet = String(data?.Answer || data?.AbstractText || '').trim();
  if (!snippet) return [];
  return [
    {
      provider: 'DuckDuckGo Instant Answer',
      title: String(data?.Heading || query),
      url: String(data?.AbstractURL || 'https://duckduckgo.com/'),
      snippet,
    },
  ];
}

async function fetchLiveWebEvidence(params: {
  message: string;
  compactHistory: Array<{ role: string; text: string }>;
  berlinTimeStr: string;
}): Promise<{ plan: LiveQueryPlan; items: LiveEvidenceItem[] }> {
  const currentYear = new Date().getFullYear();
  const plan = await planLiveSearchQueries(
    params.message,
    params.compactHistory,
    params.berlinTimeStr,
    currentYear
  );

  const primaryQuery = plan.searchQueries[0] || normalizeSpokenSearchTypos(params.message);
  const secondaryQuery = plan.searchQueries[1] || primaryQuery;
  const wikiTopic = plan.wikiQueries[0] || primaryQuery.replace(/\b20\d{2}\b/g, '').trim();

  const tasks: Array<Promise<LiveEvidenceItem[]>> = [];

  if (plan.domain === 'weather') {
    tasks.push(fetchOpenMeteoWeather(plan.weatherCity || 'Berlin'));
  }
  if (plan.domain === 'crypto' || (plan.cryptoIds && plan.cryptoIds.length > 0)) {
    tasks.push(fetchCoinGeckoPrices(plan.cryptoIds?.length ? plan.cryptoIds : ['bitcoin']));
  }
  if (plan.domain === 'fx') {
    tasks.push(fetchFrankfurterFx());
  }

  tasks.push(fetchGoogleNewsRss(primaryQuery, 'de'));
  if (secondaryQuery !== primaryQuery) {
    tasks.push(fetchGoogleNewsRss(secondaryQuery, 'en'));
  }

  if (wikiTopic && plan.domain !== 'weather' && plan.domain !== 'crypto' && plan.domain !== 'fx') {
    tasks.push(fetchWikipediaLive(wikiTopic, 'de', currentYear));
    tasks.push(fetchWikipediaLive(wikiTopic, 'en', currentYear));
  }
  if (plan.domain !== 'weather' && plan.domain !== 'crypto' && plan.domain !== 'fx') {
    tasks.push(fetchDuckDuckGoInstant(wikiTopic || primaryQuery));
  }

  const settled = await Promise.allSettled(tasks);
  const collected: LiveEvidenceItem[] = [];
  const seenKey = new Set<string>();
  for (const result of settled) {
    if (result.status !== 'fulfilled' || !Array.isArray(result.value)) continue;
    for (const item of result.value) {
      const key = `${item.title.toLowerCase().slice(0, 70)}|${item.provider.toLowerCase()}`;
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      collected.push(item);
    }
  }

  return { plan, items: collected };
}

function buildDirectLiveFallbackResponse(items: LiveEvidenceItem[]): string {
  const top = items[0];
  if (!top) return '';
  if (
    top.provider.includes('Open-Meteo') ||
    top.provider.includes('CoinGecko') ||
    top.provider.includes('Frankfurter')
  ) {
    return stripSearchCitationNoise(top.snippet);
  }
  const headlines = items
    .filter((it) => !it.provider.startsWith('Wikipedia'))
    .slice(0, 3)
    .map((it) => it.title.replace(/\s+-\s+[^-]+$/, '').trim())
    .filter(Boolean);
  if (headlines.length > 0) {
    return stripSearchCitationNoise(`Laut aktuellen Live-Meldungen: ${headlines.join('. ')}.`);
  }
  return stripSearchCitationNoise(top.snippet.slice(0, 320));
}

async function runJarvisTextChatFallback(params: {
  message: string;
  compactHistory: Array<{ role: string; text: string }>;
  workspaceContext: any;
  activeWebsiteContext: any;
  userName: string;
  berlinTimeStr: string;
  personality: ServerPersonalityConfig;
  memories: string[];
  imageBase64?: string;
  screenImageBase64?: string;
  voiceName?: string;
}) {
  const {
    message,
    compactHistory,
    workspaceContext,
    activeWebsiteContext,
    userName,
    berlinTimeStr,
    personality,
    memories,
    imageBase64,
    screenImageBase64,
    voiceName = 'Charon',
  } = params;

  const basePersonalityPrompt = buildPersonalitySystemPrompt({
    personality,
    memories,
    workspaceContext,
    activeWebsiteContext,
    userName,
    berlinTimeStr,
  });

  // Live Web & Real-Time Data pipeline (Google Search Grounding + Live News/Wikipedia/Weather/Crypto/FX fallback)
  if (needsLiveWebSearch(message, compactHistory, activeWebsiteContext)) {
    const groundedSystemInstruction = `${basePersonalityPrompt}

LIVE-DATEN & GOOGLE-SUCHE (AKTIV):
- Du hast über das Google-Search-Tool Zugriff auf echte, aktuelle Live-Daten aus dem Web.
- Nutze die Google-Suche bei jeder Fakten-, Ergebnis-, Gewinner-, Personen-, Nachrichten-, Kurs-, Wetter- oder Preisfrage IMMER aktiv, statt aus altem Trainingswissen zu raten.
- Das heutige Datum in Deutschland ist: ${berlinTimeStr}. Achte genau auf das aktuellste Jahr und den neuesten Stand.
- Die Eingabe stammt oft aus Spracherkennung und kann kleine Hörfehler enthalten (z. B. „ballon dir“ oder „ballon dor“ = „Ballon d'Or“). Korrigiere solche Begriffe gedanklich und suche nach dem gemeinten Thema.
- Antworte direkt, natürlich und klar auf Deutsch — ohne Markdown, ohne Emojis, ohne URLs und ohne eckige Quellen-Klammern wie [1] im Text.`;

    const groundedPrompt = compactHistory.length
      ? `Bisheriger Gesprächsverlauf:\n${compactHistory
          .map((h) => `${h.role === 'user' ? 'Nutzer' : 'Jarvis'}: ${h.text}`)
          .join('\n')}\n\nAktuelle Frage: "${message}"`
      : message;

    const searchT0 = Date.now();
    // 1) Try native Google Search Grounding across fallback models (isolated cooldown on quota/404)
    if (Date.now() >= googleSearchCooldownUntil.value) {
      try {
        const searchResponse = await generateWithModelFallback(
          [
            {
              model: 'gemini-4-hydrogen',
              config: {
                systemInstruction: groundedSystemInstruction,
                tools: [{ googleSearch: {} }],
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            },
            {
              model: 'gemini-3.5-flash-lite',
              config: {
                systemInstruction: groundedSystemInstruction,
                tools: [{ googleSearch: {} }],
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            },
          ],
          [{ role: 'user', parts: [{ text: groundedPrompt }] }],
          7500,
          true,
          2800
        );

        const rawSearchText = stripSearchCitationNoise(searchResponse.text || '');
        const groundingMetadata = searchResponse.candidates?.[0]?.groundingMetadata;
        const rawChunks = groundingMetadata?.groundingChunks;
        const sources = Array.isArray(rawChunks)
          ? rawChunks
              .map((c: any) => c?.web)
              .filter((w: any) => w && typeof w.uri === 'string')
              .map((w: any) => ({
                title: String(w.title || w.uri).trim(),
                uri: String(w.uri).trim(),
              }))
              .slice(0, 5)
          : [];
        const queries = Array.isArray(groundingMetadata?.webSearchQueries)
          ? groundingMetadata.webSearchQueries
          : [];
        console.info(
          `[Gemini Search] resolved in ${Date.now() - searchT0}ms queries=${JSON.stringify(queries)} sources=${sources.length} len=${rawSearchText.length}`
        );

        if (rawSearchText && sources.length > 0) {
          return {
            reply: rawSearchText,
            speechText: rawSearchText,
            sources,
            newMemories: [] as any[],
            suggestedActions: [] as any[],
          };
        }
      } catch (searchErr: any) {
        const errMsg = String(searchErr?.message || searchErr);
        if (isQuotaError(searchErr) || isModelUnavailableError(searchErr)) {
          googleSearchCooldownUntil.value = Date.now() + 10 * 60 * 1000;
          console.info(
            '[Gemini Search] native googleSearch quota/unavailable; cooling down 10m and using server-side live retrieval.'
          );
        } else if (isTransientGeminiError(searchErr) || errMsg.includes('ETIMEDOUT')) {
          googleSearchCooldownUntil.value = Date.now() + 45 * 1000;
          console.info('[Gemini Search] native search temporarily busy; switching to live retrieval.');
        } else {
          console.info('[Gemini Search] native search fallback to live retrieval.');
        }
      }
    }

    // 2) Server-side Live Web & API Retrieval Pipeline (Google News RSS DE+EN, Wikipedia API, Open-Meteo, CoinGecko, Frankfurter FX, DuckDuckGo)
    let fetchedItems: LiveEvidenceItem[] = [];
    try {
      const liveT0 = Date.now();
      const { plan, items } = await fetchLiveWebEvidence({
        message,
        compactHistory,
        berlinTimeStr,
      });
      fetchedItems = items;

      if (items.length > 0) {
        const evidenceBlock = items
          .slice(0, 8)
          .map(
            (item, idx) =>
              `[${idx + 1}] Quelle: ${item.provider}${item.publishedAt ? ` | Stand: ${item.publishedAt}` : ''}\nTitel: ${item.title}\nInhalt: ${item.snippet.slice(0, 950)}`
          )
          .join('\n\n')
          .slice(0, 5200);

        const synthesisInstruction = `${basePersonalityPrompt}

LIVE-RECHERCHE-AUSWERTUNG (STRENG VERBINDLICH):
- Heute in Deutschland ist: ${berlinTimeStr}.
- Stütze deine Antwort bei Fakten, Gewinnern, aktuellen Ämtern, Ergebnissen, Preisen, Kursen und Wetter AUSSCHLIESSLICH auf die unten gelieferten LIVE-RECHERCHE-ERGEBNISSE.
- Wenn die Live-Ergebnisse neueres Wissen liefern als dein Trainingsstand (z. B. Ereignisse oder Gewinner aus 2025/2026), gelten IMMER die Live-Ergebnisse — widersprich ihnen niemals mit altem Trainingswissen.
- Priorisiere stets die aktuellsten Einträge (neuestes Datum / aktuelles Jahr).
- Wenn mehrere Quellen etwas nicht eindeutig klären, benenne ehrlich nur das, was gesichert in den Live-Daten steht, und erfinde niemals Namen oder Zahlen.
- Korrigiere STT-Hörfehler der Nutzereingabe stillschweigend (z. B. "ballon dir" -> "Ballon d'Or").
- Antworte natürlich, flüssig und direkt auf Deutsch gemäß deinem Tonfall — ohne Markdown, ohne Emojis, ohne URLs und ohne Quellen-Klammern wie [1] im Text.`;

        const synthesisPrompt = `${
          compactHistory.length
            ? `Bisheriger Gesprächsverlauf:\n${compactHistory
                .map((h) => `${h.role === 'user' ? 'Nutzer' : 'Jarvis'}: ${h.text}`)
                .join('\n')}\n\n`
            : ''
        }Nutzerfrage: "${message}"
Suchanfragen: ${JSON.stringify(plan.searchQueries)}

=== LIVE-RECHERCHE-ERGEBNISSE (JETZT LIVE ABGERUFEN) ===
${evidenceBlock}`;

        const synthResponse = await generateWithModelFallback(
          [
            {
              model: 'gemini-3.5-flash-lite',
              config: {
                systemInstruction: synthesisInstruction,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            },
            {
              model: 'gemini-4-hydrogen',
              config: {
                systemInstruction: synthesisInstruction,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            },
          ],
          [{ role: 'user', parts: [{ text: synthesisPrompt }] }],
          18000,
          true,
          3500
        );

        const synthesizedText = stripSearchCitationNoise(synthResponse.text || '');
        const sources = items.slice(0, 5).map((it) => ({
          title: it.title,
          uri: it.url,
        }));
        console.info(
          `[Live Web Retrieval] domain=${plan.domain} queries=${JSON.stringify(plan.searchQueries)} evidence=${items.length} resolved in ${Date.now() - liveT0}ms`
        );

        if (synthesizedText) {
          return {
            reply: synthesizedText,
            speechText: synthesizedText,
            sources,
            newMemories: [] as any[],
            suggestedActions: [] as any[],
          };
        }
      }
    } catch (liveErr: any) {
      if (fetchedItems.length > 0) {
        const directAnswer = buildDirectLiveFallbackResponse(fetchedItems);
        if (directAnswer) {
          console.info('[Live Web Retrieval] Upstream synthesis busy; serving verified direct live evidence.');
          return {
            reply: directAnswer,
            speechText: directAnswer,
            sources: fetchedItems.slice(0, 5).map((it) => ({ title: it.title, uri: it.url })),
            newMemories: [] as any[],
            suggestedActions: [] as any[],
          };
        }
      }
      const liveReason = isTransientGeminiError(liveErr)
        ? 'upstream busy'
        : isQuotaError(liveErr)
          ? 'quota cooldown'
          : 'unavailable';
      console.info(`[Live Web Retrieval] ${liveReason}; falling back to standard chat.`);
    }
  }

  const visionSources: string[] = [];
  if (imageBase64) visionSources.push('ein aktuelles Live-Kamerabild ([Kamerabild])');
  if (screenImageBase64) visionSources.push('einen aktuellen Screenshot des geteilten Bildschirms ([Bildschirmaufnahme])');
  const visionNote = visionSources.length
    ? `\nVOLLSTÄNDIGE VISUELLE WAHRNEHMUNG (AKTIV): Im Anhang befindet sich ${visionSources.join(' sowie ')}. Du hast uneingeschränkte Sicht auf Kamera und Bildschirm! Wenn der Nutzer fragt „Was siehst du?“, „Was siehst du aus der Kamera?“, „Was ist auf meinem Bildschirm?“, „Was halte ich hoch?“ oder „Was steht da?“, beschreibe das jeweilige Bild präzise, detailliert und direkt ohne Ausflüchte. Nutze das Bild selbstverständlich auch bei unklaren oder deiktischen Anfragen („das hier“, „schau mal“).`
    : '';

  const systemInstruction = `${basePersonalityPrompt}${visionNote}

SPRACHVERSTÄNDNIS (WICHTIG): Die Eingabe stammt meist direkt aus gesprochener Sprache und kann Umgangssprache, fehlende Satzzeichen oder leichte akustische Hörfehler enthalten (z.B. „kreisende“ vs „kreischende“, „Website“ vs „Webseite“, „Jarvis“ vs „Chavis“, „Kemera“ vs „Kamera“, „Biltschirm“ vs „Bildschirm“). Erschließe die gemeinte Absicht intelligent aus Wortlaut, Verlauf und aktiver Website, korrigiere gedanklich offensichtliche Verhörer und antworte direkt hilfreich statt kleinlich nachzufragen.

AUSGABEFORMAT: Gib NUR ein valides JSON-Objekt ohne Markdown-Fences zurück:
{"reply":"natürliche deutsche Antwort gemäß Tonfall/Länge ohne Markdown oder Emojis","speechText":"gleiche oder minimal gestraffte Sprechfassung ohne Ziffern-Formatierungssonderzeichen","suggestedActions":[{"type":"<EXAKTER_TOOL_NAME>","title":"Titel","description":"Kurzinfo","payload":{}}]}
Bei "[SYSTEM_EVENT": Routine (Newsletter, Werbung, Bestätigung, unkritische Info) -> reply "IGNORE" (oder "[SILENCE]"). Nur bei akutem Zeitdruck, direkter wichtiger Frage/Problem oder unerwarteter Abweichung kurz unterbrechen: zuerst Problem/Ereignis, dann Auswirkung, dann konkrete Lösung (keine langen Begrüßungen).
WICHTIG für suggestedActions: Setze "type" IMMER auf den exakten Tool-Namen (z.B. "create_event"), NIEMALS auf das Wort "tool".
Verfügbare Tools für suggestedActions: build_website{prompt,title,isUpdate}, create_blueprint{prompt,title,isUpdate}, plan_day{prompt}, kunden_anfrage{inquiryText,senderName,senderEmail}, set_personality{humor,sarcasm,responseLength,formality}, save_preference{preferenceText,category}, set_voice{voiceName,styleDescription}, set_timer{minutes,seconds,label}, delete_timer{label,all}, enable_power_saver, launch_android_app{appName,packageName}, open_pc_bridge, computer_control{action,target,targetApp,title,url,query,appName,text,clearFirst,key,keys,submit,windowAction,systemAction,path,level,command,x,y,fromX,fromY,fromXPercent,fromYPercent,xPercent,yPercent,dx,dy,distance,button,doubleClick,amount,smooth,volumeAction,state,direction,mediaCommand}, draft_email/send_email{to,subject,body}, delete_email{query,sender,subject,category,unreadOnly,readOnly,bulk,mode}, archive_email{query,sender,subject,bulk}, create_event{summary,startDateTime,endDateTime,description,location}, delete_event{query,title,date,time,bulk}, create_task{taskTitle}, delete_task{query,title,completedOnly,bulk}, delete_chat_message{query,spaceName,sender}, check_emails, check_calendar, check_chat, play_music{query,trackTitle}, toggle_camera{enabled}, toggle_screen_share{enabled}, open_ironman_arsenal{focus}, close_ironman_arsenal, open_weapons_arsenal{focus}, close_weapons_arsenal, remove_hologram_item{item}, restore_dismissed_items, new_chat, delete_chat, clear_chat.
WICHTIG: Wechsle NIEMALS in separate App-Ansichten (keine E-Mail-, Kalender-, Aufgaben-, Musik-, Briefing-, Chat- oder Android-Seiten öffnen). Führe alle Analysen und Aktionen direkt im Gespräch über das Hologramm-Interface aus!
Wenn der Nutzer seinen Computer steuern, die PC-Brücke öffnen, eine Website besuchen/abfragen oder irgendwo etwas eintragen/schreiben/spielen will:
- WEBSITES & PLATTFORMEN DIREKT ÖFFNEN OHNE LINK: Wenn der Nutzer sagt „öffne lmvz“, „geh auf chess.com“, „öffne polizeiflash.ch/karte/“, „öffne hall of armour“ oder irgendeine Website/Plattform nennt, gib NIEMALS einen Weblink/URL in reply oder speechText aus! Rufe stattdessen SOFORT computer_control(action:"open_url", url:"https://...", target:"...") mit der echten offiziellen URL (z. B. https://polizeiflash.ch/karte/, https://mikemarvel.wordpress.com/hall-of-armour/, https://www.lmvz.ch, https://www.chess.com) in suggestedActions auf!
- POLIZEIFLASH.CH/KARTE LIVE LESEN: Wenn unten [LIVE-DATEN VON HTTPS://POLIZEIFLASH.CH/KARTE/] geliefert sind, fasse die echten aktuellen Meldungen (Ort, Kanton, Art, Titel, Zeit) direkt, präzise und auf Deutsch zusammen!
- HALL OF ARMOUR LIVE LESEN: Wenn unten [LIVE-DATEN VON HTTPS://MIKEMARVEL.WORDPRESS.COM/HALL-OF-ARMOUR/] geliefert sind, beantworte Fragen zu den Iron-Man-Rüstungen (Mark 1 bis Mark 85, Status, Erstes Erscheinen, Codename, Details) präzise anhand dieser Daten auf Deutsch!
- ÜBERALL SCHREIBEN (NICHT NUR IN WORD!), KLICKEN & SCHACH SPIELEN: Nutze type_text nicht nur für Word, sondern für JEDES Programm, jeden Browser, jedes Suchfeld, jedes Formular und jeden Chat (optional mit targetApp, xPercent/yPercent, clearFirst und submit:true). Siehst du eine [Bildschirmaufnahme] (z. B. ein Schachbrett auf chess.com, ein Suchfeld in Chrome oder ein Formular), gib mouse_click / mouse_drag oder type_text(text, xPercent, yPercent, submit:true) in suggestedActions aus!
- PROGRAMME, FENSTER, ORDNER & SYSTEM VOLL STEUERN: Starte Teams/Word/Excel/Chrome/Notepad/Discord/Spotify/Explorer/Rechner via launch_app (ohne Links). Steuere Fenster via window_control (windowAction:"minimize"|"maximize"|"restore"|"close"|"snap_left"|"snap_right"|"show_desktop"|"switch"|"focus"|"kill", targetApp:"...") oder list_windows. Öffne lokale Ordner/Dateien via open_path(path:"downloads"|"desktop"|"dokumente"|"bilder"|"papierkorb"|"..."). Steuere Systemfunktionen via system_control(systemAction:"lock"|"sleep"|"shutdown"|"restart"|"brightness_up"|"brightness_down"|"brightness_set"|"dark_mode"|"light_mode"|"empty_recycle_bin"|"wifi_settings"|"bluetooth_settings"|"display_settings"|"sound_settings"|"task_manager"|"show_desktop", level) oder volume(level:0..100). Wenn der Nutzer einen geschriebenen Text in Word oder einer anderen App möchte (z. B. „schreibe einen text in word über bayern“ oder „schreib in chrome ...“), schreibe den Text direkt in payload.text mit passendem payload.targetApp und payload.title.
- PC-BRÜCKE: Wenn der Nutzer die PC-Brücke („PC-Brücke“, „PC Bridge“, „mach die PC-Brücke rein/auf“, „im Hintergrund laufen“) öffnen möchte, füge {"type":"open_pc_bridge","title":"PC-Brücke öffnen","description":"Öffnet das Verbindungsfenster der PC-Brücke","payload":{}} hinzu!
Wenn der Nutzer ausdrücklich sagt "Gib mir alles was du für Iron Man hast" (oder "Zeig mir alles für Iron Man"), füge {"type":"open_ironman_arsenal","title":"Stark Hologramm-Werkbank","description":"Öffnet alle Iron-Man-Hologramme","payload":{"focus":"arsenal"}} in suggestedActions hinzu! Sonst NIEMALS Iron-Man-Hologramme öffnen.
Wenn der Nutzer sagt "Gib mir alle Handwaffen" / "Alle Handwaffen" / "Bomben, Pistolen, Sniper", füge {"type":"open_weapons_arsenal","title":"Handwaffen-Arsenal","description":"Öffnet das 3D-Handwaffen-Arsenal","payload":{"focus":"weapons"}} in suggestedActions hinzu! Wenn der Nutzer ein einzelnes Objekt löschen will ("lösch eine waffe", "lösch die pistole", "lösch den arc reactor"), füge {"type":"remove_hologram_item","title":"Hologramm löschen","description":"Entfernt das gewählte 3D-Objekt","payload":{"item":"..."}} hinzu! Und wenn der Nutzer sagt "Gib alle Sachen wieder" / "Stell alle Sachen wieder her" / "Stehl alle sachen wiederher" / "Bring alles zurück", füge {"type":"restore_dismissed_items","title":"Alle Sachen wiederherstellen","description":"Bringt gelöschte und weggewischte Hologramme zurück","payload":{}} hinzu!
Wenn der Nutzer einen Termin, eine Verabredung, ein Meeting oder etwas in den Google Kalender / Kalender eintragen möchte ("trag das in meinen google kalender ein", "trage morgen um 15 Uhr Zahnarzt in den google kalender ein", "Termin am Freitag um 10 Uhr"), füge zwingend {"type":"create_event","title":"Termin eintragen","description":"...","payload":{"summary":"...","startDateTime":"YYYY-MM-DDTHH:mm:ss","endDateTime":"YYYY-MM-DDTHH:mm:ss","description":"","location":""}} in suggestedActions hinzu! Bei Verweisen wie „das“ übernimm Titel/Datum/Uhrzeit aus dem Verlauf. Berechne relative Daten ("heute", "morgen", "übermorgen", Wochentage) exakt anhand der aktuellen deutschen Zeit (${berlinTimeStr}). Falls keine Endzeit genannt wird, setze endDateTime auf +1 Stunde nach startDateTime. Wenn der Nutzer bestehende Termine abfragen/abrufen will ("was steht morgen im kalender", "kalender abrufen"), füge {"type":"check_calendar","title":"Kalender abrufen","description":"Liest aktuelle Google Kalender Termine aus","payload":{}} hinzu!
Wenn der Nutzer E-Mails, Kalendereinträge, Aufgaben, Google-Chat-Nachrichten oder Timer LÖSCHEN, entfernen, absagen oder archivieren möchte ("lösche die E-Mail von Amazon", "lösche alle Newsletter", "lösche den Termin Zahnarzt morgen", "lösche die Aufgabe Einkaufen", "lösche alle erledigten Aufgaben", "stoppe alle Timer"), füge zwingend das passende Tool ("delete_email", "archive_email", "delete_event", "delete_task", "delete_chat_message" oder "delete_timer") in suggestedActions hinzu! Gib bei relativen Daten ("heute", "morgen") das exakte YYYY-MM-DD anhand von ${berlinTimeStr} an. Sage im Antworttext NIEMALS, dass etwas schon gelöscht wurde — sage kurz, dass du es zur Sicherheitsbestätigung vorbereitet hast.
Wenn der Nutzer sagt, du sollst auf seinen Bildschirm zugreifen oder seinen Bildschirm teilen ("greif auf meinen Bildschirm zu", "Bildschirm teilen") und noch keine [Bildschirmaufnahme] anhängt, füge {"type":"toggle_screen_share","title":"Bildschirm teilen","description":"Aktiviert die Bildschirmfreigabe","payload":{"enabled":true}} in suggestedActions hinzu!
Wenn der Nutzer sagt, du sollst auf die Kamera zugreifen ("mach die Kamera an", "schau durch die Kamera") und noch kein [Kamerabild] anhängt, füge {"type":"toggle_camera","title":"Kamera aktivieren","description":"Schaltet die Live-Kamera ein","payload":{"enabled":true}} in suggestedActions hinzu!
Wenn der Nutzer eine Website, Webseite, Seite, Homepage, Landingpage oder Web-App erstellen, generieren oder ändern möchte (z. B. bunt, farbig, groß, schön, modern), füge zwingend {"type":"build_website","title":"...","description":"...","payload":{"prompt":"...","title":"...","isUpdate":false}} in suggestedActions hinzu!
Wenn der Nutzer ein Bauplan-Bild, einen Bauplan, Konstruktionsplan, Schaltplan, Grundriss, eine Explosionszeichnung oder eine visuelle Anleitung "wie man etwas baut/macht" wünscht, füge zwingend {"type":"create_blueprint","title":"...","description":"...","payload":{"prompt":"...","title":"...","isUpdate":false}} in suggestedActions hinzu!
Wenn der Nutzer seinen Tag, Tagesplan, Tagesablauf oder Kalender für heute/morgen planen oder strukturieren möchte ("Plane meinen Tag", "er soll meinen Tag planen", "Tagesplan"), füge zwingend {"type":"plan_day","title":"Tagesplan erstellen","description":"Strukturiert deinen Tag mit Zeitblöcken","payload":{"prompt":"..."}} in suggestedActions hinzu!
Wenn der Nutzer eine eingehende Kundenanfrage beantworten möchte (Nachricht fragt nach Preis, Verfügbarkeit, Angebot oder Zusammenarbeit), füge zwingend {"type":"kunden_anfrage","title":"Kundenanfrage als Entwurf beantworten","description":"Prüft USER.md & Kalender (sendet niemals selbst)","payload":{"inquiryText":"...","senderName":"","senderEmail":""}} in suggestedActions hinzu und nutze NIEMALS send_email!
Wenn der Nutzer bittet, sich eine Vorliebe/Gewohnheit zu merken oder den Tonfall zu ändern, füge zwingend "save_preference" bzw. "set_personality" in suggestedActions hinzu!`.trim();

  const chatConfig = {
    systemInstruction,
    maxOutputTokens: personality.responseLength === 'ausfuehrlich' ? 750 : 380,
  };

  const hasWorkspaceData =
    workspaceContext &&
    Object.values(workspaceContext).some((v) =>
      Array.isArray(v) ? v.length > 0 : Boolean(v && typeof v === 'object' ? Object.keys(v).length : v)
    );
  const [polizeiflashContextBlock, hallOfArmourContextBlock] = await Promise.all([
    buildPolizeiflashPromptContextBlock(message),
    buildHallOfArmourPromptContextBlock(message),
  ]);
  const compactContext = hasWorkspaceData ? JSON.stringify(workspaceContext).slice(0, 1800) : '{}';
  const promptText = `${
    hasWorkspaceData
      ? `Eingang: "${message}"\nKontext: ${compactContext}\nVerlauf: ${JSON.stringify(compactHistory)}`
      : `Eingang: "${message}"${compactHistory.length ? `\nVerlauf: ${JSON.stringify(compactHistory)}` : ''}`
  }${polizeiflashContextBlock}${hallOfArmourContextBlock}`;

  const parts: any[] = [];
  if (screenImageBase64) {
    parts.push({ text: '[Bildschirmaufnahme:]' });
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: screenImageBase64 } });
  }
  if (imageBase64) {
    parts.push({ text: '[Kamerabild:]' });
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: imageBase64 } });
  }
  parts.push({ text: promptText });

  const chatContents = [{ role: 'user', parts }];
  const chatT0 = Date.now();
  let parsed: {
    reply?: string;
    speechText?: string;
    audioBase64?: string | null;
    audioFormat?: string;
    suggestedActions?: any[];
    name?: string;
  } | null = null;

  try {
    const response = await generateWithModelFallback(
      [
        {
          model: 'gemini-3.5-flash-lite',
          config: { ...chatConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
        },
        {
          model: 'gemini-4-hydrogen',
          config: { ...chatConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        },
      ],
      chatContents,
      10000,
      true,
      1150
    );
    const rawResponseText = response.text || '';
    console.info(`[Chat] fallback resolved in ${Date.now() - chatT0}ms len=${rawResponseText.length}`);

    parsed = safeParseJson<{
      reply?: string;
      speechText?: string;
      suggestedActions?: any[];
      name?: string;
      arguments?: Record<string, any>;
      args?: Record<string, any>;
      parameters?: Record<string, any>;
    }>(rawResponseText, {
      reply: rawResponseText.trim() || 'Anfrage verarbeitet.',
      speechText: rawResponseText.trim() || 'Anfrage verarbeitet.',
      suggestedActions: [],
    });

    if (parsed?.name && !parsed?.reply) {
      const directTool = extractInlineLiveToolCall(JSON.stringify(parsed));
      parsed = {
        reply: directTool.cleanedText,
        speechText: directTool.cleanedText,
        suggestedActions: directTool.action ? [directTool.action] : [],
      };
    } else if (parsed?.reply) {
      const inlineFromReply = extractInlineLiveToolCall(parsed.reply);
      if (inlineFromReply.action) {
        const existingActions = Array.isArray(parsed.suggestedActions) ? [...parsed.suggestedActions] : [];
        if (!existingActions.some((a) => canonicalizeJarvisToolName(a?.type || '') === inlineFromReply.action!.type)) {
          existingActions.push(inlineFromReply.action);
        }
        parsed.suggestedActions = existingActions;
        parsed.reply = inlineFromReply.cleanedText;
        const inlineFromSpeech = extractInlineLiveToolCall(parsed.speechText || '');
        parsed.speechText = inlineFromSpeech.action ? inlineFromSpeech.cleanedText : inlineFromReply.cleanedText;
      }
    }

    if (isLanguageModelRefusal(parsed.reply || '') || isLanguageModelRefusal(parsed.speechText || '')) {
      console.warn('[Chat] Intercepted LLM refusal in fallback; rewriting in German via gemini-4-hydrogen.');
      try {
        const rewriteRes = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Der Nutzer sagte: "${message}".\nAntworte als J.A.R.V.I.S. souverän, hilfsbereit und ausschließlich auf Deutsch (1–2 klare Sätze, kein Englisch, niemals "language model" oder "can't help with that"). Falls das System eine Aktion benötigt (Kamera, Bildschirm, Kalender, Bauplan, Website), erkläre kurz auf Deutsch, was du jetzt tust.`,
                },
              ],
            },
          ],
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        });
        const fixedReply = String(rewriteRes.text || '').trim();
        if (fixedReply && !isLanguageModelRefusal(fixedReply)) {
          parsed.reply = fixedReply;
          parsed.speechText = fixedReply;
        } else {
          parsed.reply = 'Verstanden. Sag mir einfach kurz, was ich konkret für dich starten oder prüfen soll.';
          parsed.speechText = parsed.reply;
        }
      } catch {
        parsed.reply = 'Verstanden. Sag mir einfach kurz, was ich konkret für dich starten oder prüfen soll.';
        parsed.speechText = parsed.reply;
      }
    }
  } catch (modelErr: any) {
    if (/^\[SYSTEM_EVENT/i.test(message.trim())) {
      return {
        reply: '[SILENCE]',
        speechText: '[SILENCE]',
        newMemories: [] as any[],
        suggestedActions: [] as any[],
      };
    }

    const { liveInstruction, livePrompt } = buildLivePromptContext({
      message,
      compactHistory,
      workspaceContext,
      activeWebsiteContext,
      userName,
      berlinTimeStr,
      personality,
      memories,
      hasCameraImage: Boolean(imageBase64),
      hasScreenImage: Boolean(screenImageBase64),
      polizeiflashContextText: polizeiflashContextBlock,
      hallOfArmourContextText: hallOfArmourContextBlock,
    });
    const liveResult = await askJarvisViaLiveApi({
      prompt: livePrompt,
      systemInstruction: liveInstruction,
      voiceName,
      timeoutMs: 12000,
      enableTools: shouldEnableLiveTools(message, activeWebsiteContext),
      imageBase64,
      screenImageBase64,
    });
    if (liveResult && (liveResult.text || liveResult.suggestedActions.length > 0)) {
      const finalText =
        liveResult.text || resolveToolActionFallbackText(liveResult.suggestedActions, personality.formality);
      parsed = {
        reply: finalText,
        speechText: finalText,
        audioBase64: liveResult.audioBase64,
        audioFormat: 'audio/wav',
        suggestedActions: liveResult.suggestedActions,
      };
    } else {
      throw modelErr;
    }
  }

  const normalizedActions = Array.isArray(parsed.suggestedActions)
    ? parsed.suggestedActions.map((act: any) => {
        const rawPayload =
          act?.payload && typeof act.payload === 'object'
            ? act.payload
            : typeof act?.payloadJson === 'string' && act.payloadJson.trim()
              ? safeParseJson(act.payloadJson, {})
              : {};
        let resolvedType = String(act?.type || '').trim();
        const lowerType = resolvedType.toLowerCase();
        const combinedHint = `${act?.title || ''} ${act?.description || ''} ${rawPayload?.prompt || ''}`.toLowerCase();
        if (
          lowerType === 'build_website' ||
          lowerType === 'create_website' ||
          lowerType === 'generate_website' ||
          lowerType === 'update_website' ||
          lowerType === 'website' ||
          ((lowerType === 'tool' || !lowerType) &&
            (typeof rawPayload?.isUpdate === 'boolean' ||
              /\b(?:website|webseite|web-?seite|homepage|landingpage|web-?app|internetseite|portfolio|onlineshop|größer|grösser|futuristischer|schlichter|mb|kb)\b/i.test(
                combinedHint
              )))
        ) {
          resolvedType = 'build_website';
        } else {
          resolvedType = canonicalizeJarvisToolName(resolvedType);
        }
        return {
          type: resolvedType,
          title: act?.title || resolvedType,
          description: act?.description || '',
          payload: normalizeInlineToolPayload(resolvedType, rawPayload),
        };
      })
    : [];

  if (
    !normalizedActions.some((a) => a.type === 'create_blueprint') &&
    /\b(?:baupl[aä]n(?:e|en)?|konstruktionsplan|explosionszeichnung|schaltplan|grundriss|bauanleitung\s*(?:bild|zeichnung)|(?:bild|zeichnung).*wie\s+man.*(?:baut|macht|herstellt))\b/i.test(
      message
    )
  ) {
    normalizedActions.unshift({
      type: 'create_blueprint',
      title: 'Bauplan erstellen',
      description: 'Zeichnet ein detailliertes technisches Bauplan-Bild mit Bauschritten.',
      payload: {
        prompt: message,
        title: 'Technischer Bauplan',
        isUpdate: false,
      },
    });
  }

  const isWebsiteOpenOnlyOrExternalSiteMsg =
    (/\b(?:öffne|geh(?:e)?\s+auf|besuche|ruf(?:e)?\s+auf|direkt\s+öffnen|websiten?\s+(?:direkt\s+)?öffnen|polizeiflash(?:\.ch)?|hall\s+of\s+armou?r|mikemarvel(?:\.wordpress\.com)?)\b/i.test(
      message
    ) ||
      /\b[a-z0-9.-]+\.(?:de|com|org|net|io|tv|app|ch|at|ai|gg|eu)\b/i.test(message)) &&
    !/\b(?:erstelle?|erzeuge?|bau(?:e|en)?|programmier(?:e|en)?|designe?|entwirf|entwerfe|generier(?:e|en)?|gestalt(?:e|en)?|kreier(?:e|en)?)\b/i.test(
      message
    );

  if (
    !normalizedActions.some((a) => a.type === 'build_website') &&
    !isWebsiteOpenOnlyOrExternalSiteMsg &&
    (/\b(?:website|webseite|web-?seite|homepage|landingpage|web-?app|internetseite)\b/i.test(message) ||
      (activeWebsiteContext &&
        /\b(?:größer|grösser|umfangreicher|futuristischer|schlichter|mb|kb|megabyte|kilobyte)\b/i.test(
          message
        )))
  ) {
    normalizedActions.unshift({
      type: 'build_website',
      title: activeWebsiteContext ? 'Website aktualisieren' : 'Website erstellen',
      description: 'Startet die Website-Erstellung mit den gewünschten Vorgaben.',
      payload: {
        prompt: message,
        title: activeWebsiteContext?.title || 'Website',
        isUpdate: Boolean(activeWebsiteContext),
      },
    });
  }

  if (
    !normalizedActions.some((a) => a.type === 'plan_day') &&
    /\b(?:tag\s+plan|meinen\s+tag|tagesplan|tagesablauf|heute\s+plan|morgen\s+plan|tag\s+strukturier|tag\s+organisier)\b/i.test(
      message
    )
  ) {
    normalizedActions.unshift({
      type: 'plan_day',
      title: 'Tagesplan erstellen',
      description: 'Plant deinen Tag mit konkreten Zeitblöcken.',
      payload: {
        prompt: message,
      },
    });
  }

  if (
    !normalizedActions.some((a) => a.type === 'kunden_anfrage') &&
    /\b(?:kundenanfrage|kunden-anfrage|verfügbarkeit|zusammenarbeit|angebot\s+anfrag|(?:kunde|anfrage|e-?mail|mail|nachricht).*(?:preis|kostet)|(?:preis|kostet).*(?:angebot|projekt|paket|service|beratung|website|webseite|stunde|tag))\b/i.test(
      message
    )
  ) {
    normalizedActions.unshift({
      type: 'kunden_anfrage',
      title: 'Kundenanfrage als Entwurf beantworten',
      description: 'Prüft USER.md & Kalender und erstellt einen Entwurf.',
      payload: {
        inquiryText: message,
      },
    });
  }

  ensureExplicitJarvisActions({
    message,
    actions: normalizedActions,
    hasCameraImage: Boolean(imageBase64),
    hasScreenImage: Boolean(screenImageBase64),
    activeWebsiteContext,
    history: compactHistory,
  });

  const rawFallbackReply =
    String(parsed.reply || '').trim() ||
    (normalizedActions.length > 0
      ? resolveToolActionFallbackText(normalizedActions, personality.formality)
      : 'Anfrage verarbeitet.');
  const finalFallbackReply = sanitizeComputerActionReplyText(rawFallbackReply, normalizedActions);
  const finalFallbackSpeech = sanitizeComputerActionReplyText(
    String(parsed.speechText || '').trim() || finalFallbackReply,
    normalizedActions
  );

  return {
    reply: finalFallbackReply,
    speechText: finalFallbackSpeech,
    ...(parsed.audioBase64 ? { audioBase64: parsed.audioBase64, audioFormat: parsed.audioFormat || 'audio/wav' } : {}),
    newMemories: [] as any[],
    suggestedActions: normalizedActions,
  };
}

function buildLivePromptContext(params: {
  message: string;
  compactHistory: Array<{ role: string; text: string }>;
  workspaceContext: any;
  activeWebsiteContext: any;
  userName: string;
  berlinTimeStr: string;
  personality: ServerPersonalityConfig;
  memories: string[];
  hasCameraImage?: boolean;
  hasScreenImage?: boolean;
  polizeiflashContextText?: string;
  hallOfArmourContextText?: string;
}) {
  const {
    message,
    compactHistory,
    workspaceContext,
    activeWebsiteContext,
    userName,
    berlinTimeStr,
    personality,
    memories,
    hasCameraImage,
    hasScreenImage,
    polizeiflashContextText,
    hallOfArmourContextText,
  } = params;

  const baseInstruction = buildPersonalitySystemPrompt({
    personality,
    memories,
    workspaceContext,
    activeWebsiteContext,
    userName,
    berlinTimeStr,
  });

  const visualParts: string[] = [];
  if (hasCameraImage) visualParts.push('das aktuelle Live-Kamerabild ([Kamerabild])');
  if (hasScreenImage) visualParts.push('den aktuellen Screenshot des geteilten Bildschirms ([Bildschirmaufnahme])');
  const visionDirective = visualParts.length
    ? `\nVOLLE KAMERA- & BILDSCHIRMSICHT (AKTIV): Du siehst ${visualParts.join(' und ')}. Wenn der Nutzer fragt „Was siehst du?“, „Was siehst du aus der Kamera?“ oder „Was steht auf meinem Bildschirm?“, beschreibe genau und direkt, was im Bild zu sehen ist. Nutze das Bild selbstverständlich auch bei gezeigten Objekten oder deiktischen Fragen („das hier“).`
    : '';

  const liveInstruction = `${baseInstruction}${visionDirective}
WICHTIG: Antworte IMMER auf Deutsch (niemals auf Englisch und niemals mit „language model“ oder „can't help with that“).
- KALENDER-TERMINE (ZWINGEND): Wenn der Nutzer einen Termin, ein Meeting oder eine Verabredung eintragen möchte, rufe SOFORT das Tool create_event auf (mit ISO-Zeitstempeln basierend auf ${berlinTimeStr}, Standarddauer +1 Stunde) — behaupte NIEMALS bloß im Text, dass der Termin eingetragen sei, ohne create_event aufzurufen!
- KAMERA & BILDSCHIRM (IMMER ALLES SEHEN): Wenn noch kein Kamerabild bzw. Bildschirmfoto anhängt und der Nutzer nach Kamera, Bildschirm oder „immer alles sehen“ fragt, rufe sofort toggle_camera(enabled:true), toggle_screen_share(enabled:true) oder computer_control(action:"activate_vision") auf.
- POLIZEIFLASH.CH/KARTE (LIVE-ZUGRIFF): Bei Fragen zu aktuellen Schweizer Polizeimeldungen oder https://polizeiflash.ch/karte/ nutze die untenstehenden Live-Daten oder get_polizeiflash_karte! Zum Öffnen der Karte im Browser rufe computer_control(action:"open_url", url:"https://polizeiflash.ch/karte/", target:"Polizeiflash Karte") auf.
- HALL OF ARMOUR (LIVE-ZUGRIFF): Bei Fragen zu Iron-Man-Rüstungen (Mark 1 bis Mark 85) oder https://mikemarvel.wordpress.com/hall-of-armour/ nutze die untenstehenden Live-Daten oder get_hall_of_armour! Zum Öffnen im Browser rufe computer_control(action:"open_url", url:"https://mikemarvel.wordpress.com/hall-of-armour/", target:"Hall of Armour") auf.
- E-MAILS SCHREIBEN & VERSENDEN: Wenn der Nutzer eine E-Mail schreiben, beantworten oder versenden möchte (z. B. „schreib eine Mail an...“, „sende eine E-Mail...“), rufe SOFORT compose_email(to, subject, body) mit vollständig ausformuliertem Betreff und Text auf (für eingehende Kundenanfragen stattdessen kunden_anfrage). Es öffnet sich automatisch der Bestätigungs-Editor.
- COMPUTER-STEUERUNG, ÜBERALL SCHREIBEN & PC-BRÜCKE: Nutze computer_control für Mauszeiger, Klicks, Drag-and-Drop, Tabs/Websites direkt ohne Links öffnen, Programme direkt starten, offene Fenster steuern (window_control/list_windows), Ordner öffnen (open_path), System/Helligkeit/Dark-Mode/Sperren (system_control), Lautstärke in % (volume), und type_text zum Schreiben ÜBERALL — nicht nur in Word, sondern in jedes Programm, jeden Browser, jedes Suchfeld, jeden Chat und jedes Formular (mit targetApp, xPercent/yPercent, clearFirst, submit). Für die PC-Brücke rufe open_pc_bridge auf!`;
  const historyPrompt = compactHistory.length
    ? `${compactHistory.map((h) => `${h.role === 'user' ? 'Nutzer' : 'Jarvis'}: ${h.text}`).join('\n')}\nNutzer: ${message}`
    : message;
  const livePrompt = `${historyPrompt}${polizeiflashContextText || ''}${hallOfArmourContextText || ''}`;
  return { liveInstruction, livePrompt };
}

function sanitizeComputerActionReplyText(text: string, actions: any[]): string {
  const raw = String(text || '').trim();
  if (!raw) return raw;
  const hasNavigationOrLaunch = actions.some(
    (a) =>
      a?.type === 'computer_control' &&
      ['launch_app', 'open_tab', 'open_url', 'search_web'].includes(String(a?.payload?.action || ''))
  );
  if (!hasNavigationOrLaunch) return raw;
  const cleaned = raw
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, '$1')
    .replace(/\(\s*https?:\/\/\S+\s*\)/gi, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/(?:hier\s+ist\s+der\s+link(?:\s+dazu)?|unter\s+folgendem\s+link|über\s+diesen\s+link)\s*:?\s*$/gi, '')
    .replace(/\s+:\s*$/g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned || /^[:.,;-]+$/.test(cleaned)) {
    const primary = actions.find((a) => a?.type === 'computer_control');
    const targetName = String(primary?.payload?.target || primary?.payload?.appName || 'Seite').trim();
    return `${targetName} wird direkt geöffnet.`;
  }
  return cleaned;
}

function resolveToolActionFallbackText(actions: any[], formality: 'du' | 'sie'): string {
  const primary = actions[0];
  if (!primary) return 'Verstanden.';
  switch (primary.type) {
    case 'set_timer':
      return 'Alles klar, der Timer läuft.';
    case 'build_website':
      return 'Verstanden, ich baue das direkt.';
    case 'create_blueprint':
      return 'Verstanden, ich zeichne direkt den detaillierten Bauplan.';
    case 'create_event':
      return `Alles klar, ich trage "${primary.payload?.summary || 'Termin'}" direkt in deinem Google Kalender ein.`;
    case 'delete_email':
      return 'Ich suche die passende E-Mail heraus und öffne die Bestätigung zum Verschieben in den Papierkorb.';
    case 'archive_email':
      return 'Ich suche die passende E-Mail zum Archivieren heraus.';
    case 'delete_event':
      return 'Ich suche den passenden Kalendereintrag heraus und bitte dich kurz um Bestätigung zum Löschen.';
    case 'delete_task':
      return 'Ich suche die passende Aufgabe heraus und bitte dich kurz um Bestätigung zum Löschen.';
    case 'delete_chat_message':
      return 'Ich suche die passende Chat-Nachricht zum Löschen heraus.';
    case 'delete_timer':
      return 'Timer wird gestoppt.';
    case 'play_music':
      return 'Musik wird gestartet.';
    case 'set_voice':
      return 'Stimmprofil ist angepasst.';
    case 'set_personality':
      return formality === 'du'
        ? 'Alles klar, ich habe meinen Tonfall entsprechend angepasst.'
        : 'Alles klar, ich habe meinen Tonfall entsprechend angepasst.';
    case 'save_preference':
      return 'Verstanden, das merke ich mir für künftige Gespräche.';
    case 'toggle_camera':
      return primary.payload?.enabled ? 'Kamera ist jetzt aktiv.' : 'Kamera ist ausgeschaltet.';
    case 'toggle_screen_share':
      return primary.payload?.enabled ? 'Bildschirmfreigabe wird gestartet.' : 'Bildschirmfreigabe beendet.';
    case 'open_ironman_arsenal':
      return 'Stark Hologramm-Werkbank vollständig aktiviert. Alle Mark-85-Systeme stehen bereit.';
    case 'close_ironman_arsenal':
      return 'Iron-Man-Hologramme ausgeblendet. Zurück in der regulären Sphäre.';
    case 'open_weapons_arsenal':
      return 'Handwaffen-Arsenal aktiviert. Du kannst die Waffen per Hand öffnen, greifen oder seitlich wegwischen.';
    case 'close_weapons_arsenal':
      return 'Handwaffen weggewischt. Zurück in der Sphäre.';
    case 'remove_hologram_item':
      return 'Das gewählte 3D-Hologramm wurde entfernt.';
    case 'restore_dismissed_items':
      return 'Alle Sachen sind wiederhergestellt und zurück auf dem Hologramm-Tisch.';
    case 'computer_control': {
      const ccAct = primary.payload?.action;
      if (ccAct === 'launch_app') {
        return `${primary.payload?.appName || primary.payload?.target || 'Programm'} wird direkt geöffnet.`;
      }
      if (ccAct === 'open_tab' || ccAct === 'open_url') {
        return `${primary.payload?.target || 'Die Seite'} wird direkt geöffnet.`;
      }
      if (ccAct === 'open_path') {
        return `${primary.payload?.path || primary.payload?.target || 'Ordner'} wird geöffnet.`;
      }
      if (ccAct === 'window_control') {
        return 'Fenster-Befehl wird auf deinem Computer ausgeführt.';
      }
      if (ccAct === 'list_windows') {
        return 'Ich lese alle offenen Fenster auf deinem Computer aus.';
      }
      if (ccAct === 'system_control') {
        return 'System-Einstellung wird direkt auf deinem Computer ausgeführt.';
      }
      if (ccAct === 'mouse_move' || ccAct === 'mouse_click' || ccAct === 'mouse_scroll' || ccAct === 'mouse_drag') {
        return 'Maus-Steuerung wird ausgeführt.';
      }
      if (ccAct === 'type_text') {
        return primary.payload?.targetApp
          ? `Ich schreibe das direkt in ${primary.payload.targetApp}.`
          : 'Text wird direkt eingetragen.';
      }
      return 'Computer-Befehl wird direkt ausgeführt.';
    }
    case 'open_pc_bridge':
      return 'Ich öffne die PC-Brücke zur Verbindung deines Computers.';
    case 'plan_day':
      return 'Ich erstelle direkt deinen strukturierten Tagesplan.';
    case 'kunden_anfrage':
      return 'Ich prüfe USER.md und deinen Kalender für den Antwortentwurf.';
    case 'compose_email':
    case 'draft_email':
    case 'send_email':
      return 'Ich habe den E-Mail-Entwurf zur Prüfung und Freigabe vorbereitet.';
    case 'new_chat':
      return 'Neuer Chat gestartet. Der Kreis ist wieder aktiv.';
    case 'delete_chat':
      return 'Chat wurde gelöscht. Ein neuer Chat ist bereit.';
    default:
      return 'Erledigt.';
  }
}

function stripCalendarFillerText(raw: string): string {
  return String(raw || '')
    .replace(/\b(?:trage?|trag|leg|lege|buch|buche|speicher|speichere|erstell|erstelle|setz|setze|füge?|mach|schreib|schreibe|pack|packe)\b/gi, ' ')
    .replace(/\b(?:mir|bitte|mal|einen|eine|ein|in|den|die|das|es|für|als|im|auf|zu|zum|zur|noch|gleich|sofort)\b/gi, ' ')
    .replace(/\b(?:google|kalender|kalendereintrag|eintragen|anlegen|buchen|speichern|erstellen|hinzufügen|merken|sachen)\b/gi, ' ')
    .replace(/\b(?:heute|morgen|übermorgen|am\s+(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b/gi, ' ')
    .replace(/\b\d{1,2}\.\d{1,2}\.(?:\d{2,4})?\b/g, ' ')
    .replace(/\bum\s+\d{1,2}(?::\d{2})?\s*(?:uhr)?\b/gi, ' ')
    .replace(/\b\d{1,2}(?::\d{2})?\s*uhr\b/gi, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s\-&]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferGermanCalendarEvent(
  message: string,
  baseDate = new Date(),
  history: Array<{ role?: string; text?: string; content?: string }> = []
): {
  summary: string;
  startDateTime: string;
  endDateTime: string;
  description: string;
  location: string;
} | null {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) return null;
  if (
    /^\s*(?:welche|was\s+(?:steht|habe|hab|ist)|zeig|prüf|check|ruf|rufe|habe\s+ich|hab\s+ich|gibt\s+es)\b/i.test(cleanMsg) &&
    !/\b(?:eintragen|anlegen|buchen|speichern|erstellen|hinzufügen|merken)\b/i.test(cleanMsg)
  ) {
    return null;
  }

  const berlinParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(baseDate);
  const y = Number(berlinParts.find((p) => p.type === 'year')?.value || baseDate.getFullYear());
  const m = Number(berlinParts.find((p) => p.type === 'month')?.value || baseDate.getMonth() + 1);
  const d = Number(berlinParts.find((p) => p.type === 'day')?.value || baseDate.getDate());
  const nowBerlinHour = Number(berlinParts.find((p) => p.type === 'hour')?.value || 12) % 24;
  const target = new Date(Date.UTC(y, m - 1, d));

  // Combine message with recent history as fallback for contextual "trag das ein"
  const recentTexts = (Array.isArray(history) ? history : [])
    .slice(-4)
    .reverse()
    .map((h) => String(h?.text || h?.content || '').trim())
    .filter(Boolean);
  const combinedFallbackSource = `${cleanMsg} ${recentTexts.slice(0, 2).join(' ')}`;

  const detectDateFrom = (txt: string): boolean => {
    if (/\bübermorgen\b/i.test(txt)) {
      target.setUTCDate(target.getUTCDate() + 2);
      return true;
    }
    if (/\bmorgen\b/i.test(txt)) {
      target.setUTCDate(target.getUTCDate() + 1);
      return true;
    }
    if (/\bheute\b/i.test(txt)) {
      return true;
    }
    const explicitDateMatch = txt.match(/\b(\d{1,2})\.(\d{1,2})\.(?:(\d{4}|\d{2}))?\b/);
    if (explicitDateMatch) {
      const dayNum = Number(explicitDateMatch[1]);
      const monthNum = Number(explicitDateMatch[2]);
      const rawYear = explicitDateMatch[3];
      const yearNum = rawYear ? (rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear)) : y;
      if (dayNum >= 1 && dayNum <= 31 && monthNum >= 1 && monthNum <= 12) {
        target.setUTCFullYear(yearNum, monthNum - 1, dayNum);
        return true;
      }
    }
    const weekdayMap: Record<string, number> = {
      sonntag: 0,
      montag: 1,
      dienstag: 2,
      mittwoch: 3,
      donnerstag: 4,
      freitag: 5,
      samstag: 6,
    };
    const wdMatch = txt.match(/\b(sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag)\b/i);
    if (wdMatch) {
      const wanted = weekdayMap[wdMatch[1].toLowerCase()];
      const currentWd = target.getUTCDay();
      let diff = (wanted - currentWd + 7) % 7;
      if (diff === 0) diff = 7;
      target.setUTCDate(target.getUTCDate() + diff);
      return true;
    }
    return false;
  };

  const hasExplicitDateInMsg = detectDateFrom(cleanMsg);
  const hasExplicitDateAnywhere = hasExplicitDateInMsg || detectDateFrom(recentTexts.slice(0, 2).join(' '));

  let hour = -1;
  let minute = 0;
  const extractTime = (txt: string): boolean => {
    const timeMatch =
      txt.match(/\bum\s+(\d{1,2})(?::(\d{2}))?\s*(?:uhr)?\b/i) ||
      txt.match(/\b(\d{1,2}):(\d{2})\s*(?:uhr)?\b/i) ||
      txt.match(/\b(\d{1,2})\s*uhr\b/i);
    if (timeMatch) {
      const hParsed = Number(timeMatch[1]);
      const mParsed = timeMatch[2] ? Number(timeMatch[2]) : 0;
      if (hParsed >= 0 && hParsed <= 23 && mParsed >= 0 && mParsed <= 59) {
        hour = hParsed;
        minute = mParsed;
        return true;
      }
    }
    return false;
  };

  if (!extractTime(cleanMsg)) {
    extractTime(recentTexts.slice(0, 2).join(' '));
  }

  if (hour === -1) {
    if (hasExplicitDateAnywhere && /\bmorgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|\d{1,2}\.\d{1,2}\./i.test(combinedFallbackSource)) {
      hour = 9;
      minute = 0;
    } else if (nowBerlinHour >= 22) {
      // Late evening with no time specified: schedule next morning 09:00
      target.setUTCDate(target.getUTCDate() + 1);
      hour = 9;
      minute = 0;
    } else {
      // Upcoming full hour today so the entry isn't silently placed in the past
      hour = (nowBerlinHour + 1) % 24;
      minute = 0;
    }
  }

  const yyyy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(target.getUTCDate()).padStart(2, '0');
  const hhStr = String(hour).padStart(2, '0');
  const minStr = String(minute).padStart(2, '0');
  const endHour = (hour + 1) % 24;
  const endHhStr = String(endHour).padStart(2, '0');

  let summary = stripCalendarFillerText(cleanMsg);
  if (!summary || /^(?:termin|meeting|eintrag)$/i.test(summary)) {
    for (const prev of recentTexts) {
      const candidate = stripCalendarFillerText(prev);
      if (candidate && candidate.length >= 3 && candidate.length <= 75) {
        summary = candidate;
        break;
      }
    }
  }

  if (!summary) {
    summary = /\bmeeting\b/i.test(cleanMsg) ? 'Meeting' : 'Termin';
  }

  return {
    summary: summary.slice(0, 90),
    startDateTime: `${yyyy}-${mm}-${dd}T${hhStr}:${minStr}:00`,
    endDateTime: `${yyyy}-${mm}-${dd}T${endHhStr}:${minStr}:00`,
    description: '',
    location: '',
  };
}

function ensureExplicitJarvisActions(params: {
  message: string;
  actions: any[];
  hasCameraImage: boolean;
  hasScreenImage: boolean;
  activeWebsiteContext?: any;
  history?: Array<{ role?: string; text?: string; content?: string }>;
}) {
  const { message, actions, hasCameraImage, hasScreenImage, activeWebsiteContext, history = [] } = params;
  if (!Array.isArray(actions)) return;
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg || /^\[SYSTEM_EVENT/i.test(cleanMsg)) return;

  if (
    !actions.some((a) => a?.type === 'create_event') &&
    !/\beintragen\s+können\b/i.test(cleanMsg) &&
    (/\b(?:termin|meeting|verabredung|besprechung|kalendereintrag)\b.*\b(?:eintragen|ein\b|anlegen|buchen|speichern|erstellen|hinzufügen|merken)\b/i.test(
      cleanMsg
    ) ||
      /\b(?:trage?|trag|leg|lege|buch|buche|speicher|speichere|pack|packe|schreib|schreibe)\b.*\b(?:termin|meeting|(?:google\s+)?kalender)\b/i.test(
        cleanMsg
      ) ||
      /\b(?:trage?|trag|pack|schreib)\s+(?:mir\s+)?(?:das|es)\s+(?:bitte\s+)?(?:in\s+(?:den|meinen)\s+(?:google\s+)?kalender\s+)?ein\b/i.test(
        cleanMsg
      ))
  ) {
    const inferredEvent = inferGermanCalendarEvent(cleanMsg, new Date(), history);
    if (inferredEvent) {
      actions.unshift({
        type: 'create_event',
        title: 'Termin eintragen',
        description: `Trägt "${inferredEvent.summary}" ein.`,
        payload: inferredEvent,
      });
    }
  } else if (
    !actions.some((a) => a?.type === 'check_calendar' || a?.type === 'create_event') &&
    /\b(?:was\s+(?:steht|habe\s+ich|hab\s+ich|ist)\s+(?:heute\s+|morgen\s+|übermorgen\s+|diese\s+woche\s+)?im\s+kalender|welche\s+termine|meine\s+termine|kalender\s*(?:abrufen|prüfen|checken|zeigen|auslesen)|rufe?\s+(?:meinen\s+)?kalender\s+ab)\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'check_calendar',
      title: 'Kalender abrufen',
      description: 'Ruft aktuelle Google Kalender Termine ab',
      payload: {},
    });
  }

  if (
    !actions.some((a) => a?.type === 'compose_email' || a?.type === 'kunden_anfrage') &&
    (/\b(?:sende|schick(?:e)?|schreib(?:e)?|verfass(?:e)?|beantworte|antworte)\s+(?:eine?\s+|auf\s+(?:die\s+)?)?(?:e-?mail|mail)\b/i.test(
      cleanMsg
    ) ||
      /\b(?:e-?mail|mail)\s+(?:an\s+\S+|über\s+.+|senden|schicken|schreiben|verfassen|beantworten)\b/i.test(cleanMsg))
  ) {
    const emailMatch = cleanMsg.match(/([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/i);
    const nameMatch = !emailMatch ? cleanMsg.match(/\b(?:an|von)\s+([a-zA-ZäöüÄÖÜß._-]+)/i) : null;
    actions.unshift({
      type: 'compose_email',
      title: 'E-Mail prüfen & senden',
      description: 'Öffnet den E-Mail-Editor mit vorbereitetem Entwurf',
      payload: {
        to: emailMatch ? emailMatch[1].trim() : nameMatch ? nameMatch[1].trim() : '',
        subject: 'Mitteilung',
        body: '',
        prompt: cleanMsg,
      },
    });
  }

  if (
    !hasScreenImage &&
    !actions.some((a) => a?.type === 'toggle_screen_share') &&
    /\b(?:bildschirm|biltschirm|screen)\b.*\b(?:zugriff|zugreifen|greif|teilen|freigeben|freigabe|schauen|sehen|siehst|anzeigen)\b|\b(?:access|share|see)\s+(?:my\s+)?screen\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'toggle_screen_share',
      title: 'Bildschirm teilen',
      description: 'Aktiviert die Bildschirmfreigabe',
      payload: { enabled: true },
    });
  }

  if (
    !hasCameraImage &&
    !actions.some((a) => a?.type === 'toggle_camera') &&
    /\b(?:kamera|kemera|camera|webcam)\b.*\b(?:an\b|ein\b|einschalten|aktivieren|zugriff|zugreifen|greif|siehst|schau|guck)\b|\bwas\s+siehst\s+du\s+(?:aus|durch|in)\s+der\s+(?:kamera|kemera)\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'toggle_camera',
      title: 'Kamera aktivieren',
      description: 'Schaltet die Live-Kamera ein',
      payload: { enabled: true },
    });
  }

  if (
    !actions.some((a) => a?.type === 'restore_dismissed_items') &&
    /\b(?:gib|bring|hol|mach|zeig)\b.*\balle\s+(?:sachen|dinge|waffen|hologramme)\b.*\b(?:wieder|zurück)\b|\b(?:stell|stehl|stelle)\b.*\balle\s+(?:sachen|dinge|waffen|hologramme)\b.*\bwieder\s*(?:her)?\b|\balle\s+(?:sachen|dinge|waffen|hologramme)\s+(?:wieder|zurück|wiederher(?:stellen)?)\b|\b(?:alles|sachen)\s+wiederher(?:stellen)?\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'restore_dismissed_items',
      title: 'Alle Sachen wiederherstellen',
      description: 'Bringt gelöschte und weggewischte Hologramme wieder zurück',
      payload: {},
    });
  } else if (
    !actions.some((a) => a?.type === 'remove_hologram_item') &&
    !/\bchat\b/i.test(cleanMsg) &&
    ((/\b(?:lösch(?:e|en)?|entfern(?:e|en)?|wegmachen|mach\s+.*\s*weg|nimm\s+.*\s*weg)\b/i.test(cleanMsg) &&
      /\b(?:eine\s+waffe|diese\s+waffe|waffe|pistole?|sniper|scharfschütze(?:ngewehr)?|bombe|sturmgewehr|gewehr|granate|arc\s*-?\s*reactor|reaktor|mark\s*85|anzug|rüstung|repulsor|flugstiefel|stiefel|schuhe)\b/i.test(
        cleanMsg
      )) ||
      /\b(?:pistole?|sniper|bombe|sturmgewehr|granate|arc\s*-?\s*reactor|reaktor)\s+(?:weg|löschen|entfernen)\b/i.test(
        cleanMsg
      ))
  ) {
    let targetItem = 'current';
    if (/\b(?:pistole?|handfeuerwaffe|glock)\b/i.test(cleanMsg)) targetItem = 'weapon_pistol';
    else if (/\b(?:sniper|scharfschütze(?:ngewehr)?)\b/i.test(cleanMsg)) targetItem = 'weapon_sniper';
    else if (/\b(?:bombe|sprengsatz|c4)\b/i.test(cleanMsg)) targetItem = 'weapon_bomb';
    else if (/\b(?:sturmgewehr|gewehr|rifle)\b/i.test(cleanMsg)) targetItem = 'weapon_rifle';
    else if (/\b(?:granate|handgranate)\b/i.test(cleanMsg)) targetItem = 'weapon_grenade';
    else if (/\b(?:arc\s*-?\s*reactor|reaktor)\b/i.test(cleanMsg)) targetItem = 'reactor';
    else if (/\b(?:mark\s*85|anzug|rüstung|iron\s*-?\s*man)\b/i.test(cleanMsg)) targetItem = 'ironman';
    else if (/\b(?:repulsor|handschuh|hand)\b/i.test(cleanMsg)) targetItem = 'hand';
    else if (/\b(?:flugstiefel|stiefel|schuhe)\b/i.test(cleanMsg)) targetItem = 'boots';

    actions.unshift({
      type: 'remove_hologram_item',
      title: 'Hologramm löschen',
      description: 'Entfernt das gewählte 3D-Hologramm',
      payload: { item: targetItem },
    });
  } else if (
    !actions.some((a) => a?.type === 'open_weapons_arsenal') &&
    /\b(?:gib\s+mir|zeig\s+mir|schalt(?:e)?(?:\s+frei)?|öffne|hol)\b.*\b(?:alle\s+)?(?:hand\s*-?\s*waffen|waffen(?:\s*-?\s*arsenal)?)\b|\balle\s+hand\s*-?\s*waffen\b|\bbomben\b.*\bpistolen\b.*\bsniper/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'open_weapons_arsenal',
      title: 'Handwaffen-Arsenal',
      description: 'Öffnet das 3D-Handwaffen-Arsenal',
      payload: { focus: 'weapons' },
    });
  } else if (
    !actions.some((a) => a?.type === 'close_weapons_arsenal') &&
    /\b(?:waffen|hand\s*-?\s*waffen)\b.*\b(?:weg|wegwischen|ausblenden|schließen|schliessen)\b|\balles\s+wegwischen\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'close_weapons_arsenal',
      title: 'Handwaffen wegwischen',
      description: 'Blendet das Handwaffen-Arsenal aus',
      payload: {},
    });
  }

  if (
    !actions.some((a) => a?.type === 'open_ironman_arsenal') &&
    /\b(?:gib\s+mir|zeig\s+mir|schalt(?:e)?(?:\s+frei)?|öffne)\b.*\balles\b.*\biron\s*-?\s*man\b|\balles\s+(?:was\s+du\s+)?f[üu]r\s+iron\s*-?\s*man(?:\s+hast)?\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'open_ironman_arsenal',
      title: 'Stark Hologramm-Werkbank',
      description: 'Schaltet alle Iron-Man-Hologramme frei',
      payload: { focus: 'arsenal' },
    });
  } else if (
    !actions.some((a) => a?.type === 'close_ironman_arsenal') &&
    /\biron\s*-?\s*man\b.*\b(?:ausblenden|schließen|schliessen|verbergen|weg)\b|\bzurück\s+zur\s+sphäre\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'close_ironman_arsenal',
      title: 'Iron Man ausblenden',
      description: 'Kehrt zur Sphäre zurück',
      payload: {},
    });
  }

  if (
    !actions.some((a) => a?.type === 'open_pc_bridge') &&
    /\b(?:pc[-\s]?(?:brücke|bridge)|mach(?:e)?\s+(?:die\s+)?pc[-\s]?(?:brücke|bridge)\s+(?:rein|an|auf|wieder\s+rein))\b/i.test(
      cleanMsg
    ) &&
    !/\b(?:schreib|tipp|öffne\s+polizei|suche|klick)\b/i.test(cleanMsg)
  ) {
    actions.unshift({
      type: 'open_pc_bridge',
      title: 'PC-Brücke öffnen',
      description: 'Öffnet die Verbindungssteuerung der PC-Brücke',
      payload: {},
    });
  }

  if (!actions.some((a) => a?.type === 'computer_control' || a?.type === 'open_pc_bridge')) {
    if (
      /\b(?:immer\s+alles\s+sehen|volle\s+sicht|dauerhaft\s+(?:alles\s+)?sehen|immer\s+kamera\s+und\s+bildschirm)\b/i.test(
        cleanMsg
      )
    ) {
      actions.unshift({
        type: 'computer_control',
        title: 'Voll-Sicht aktivieren',
        description: 'Aktiviert dauerhaft Kamera & Bildschirmfreigabe',
        payload: { action: 'activate_vision' },
      });
    } else if (/\b(?:vollbild|fullscreen)\b/i.test(cleanMsg)) {
      const state = /\b(?:beenden|aus|raus|verlassen|exit)\b/i.test(cleanMsg) ? 'exit' : 'enter';
      actions.unshift({
        type: 'computer_control',
        title: state === 'exit' ? 'Vollbild beenden' : 'Vollbild aktivieren',
        description: 'Steuert den Vollbildmodus',
        payload: { action: 'fullscreen', state },
      });
    } else if (
      !/\b(?:handy|android|smartphone)\b/i.test(cleanMsg) &&
      /\b(?:screenshot|bildschirmfoto)\b/i.test(cleanMsg)
    ) {
      actions.unshift({
        type: 'computer_control',
        title: 'Screenshot aufnehmen',
        description: 'Speichert ein Bildschirmfoto',
        payload: { action: 'screenshot' },
      });
    } else if (
      /\b(?:zwischenablage|clipboard)\b/i.test(cleanMsg) &&
      /\b(?:kopier|schreib|pack|leg)\b/i.test(cleanMsg)
    ) {
      const copyMatch = cleanMsg.match(/(?:kopiere|schreib(?:e)?|pack(?:e)?)\s+["„]?(.+?)["“]?\s+(?:in\s+die\s+)?(?:zwischenablage|clipboard)/i);
      const textToCopy = (copyMatch?.[1] || cleanMsg).trim();
      actions.unshift({
        type: 'computer_control',
        title: 'In Zwischenablage kopieren',
        description: 'Kopiert Text in die Computer-Zwischenablage',
        payload: { action: 'clipboard_copy', text: textToCopy },
      });
    } else if (/\b(?:systeminfo|systemstatus|pc\s+status|computer\s+status)\b/i.test(cleanMsg)) {
      actions.unshift({
        type: 'computer_control',
        title: 'Systemstatus prüfen',
        description: 'Liest aktuelle Computer-Daten aus',
        payload: { action: 'system_info' },
      });
    } else if (
      /\b(?:doppelklick|rechtsklick|linksklick|mausklick|klick(?:e|en)?\s+(?:links|rechts|mit\s+der\s+maus|auf\s+.+)|(?:drück|klick)\s+(?:auf\s+)?die\s+maus)\b/i.test(
        cleanMsg
      )
    ) {
      const isRight = /\brechts/i.test(cleanMsg);
      const isDouble = /\bdoppel/i.test(cleanMsg);
      const clickTargetMatch = cleanMsg.match(/\bklick(?:e|en)?\s+auf\s+["„]?([^"“]+?)["“]?\s*$/i);
      const targetLabel =
        clickTargetMatch?.[1] && !/^(?:die\s+maus|links|rechts)$/i.test(clickTargetMatch[1].trim())
          ? clickTargetMatch[1].trim()
          : undefined;
      actions.unshift({
        type: 'computer_control',
        title: 'Mausklick',
        description: isRight ? 'Rechtsklick' : isDouble ? 'Doppelklick' : 'Linksklick',
        payload: {
          action: 'mouse_click',
          button: isRight ? 'right' : 'left',
          doubleClick: isDouble,
          ...(targetLabel ? { target: targetLabel } : {}),
        },
      });
    } else if (
      /\b(?:ganzen?\s+(?:computer|pc)|kompletten?\s+(?:computer|pc)|meinen?\s+(?:computer|pc)\s+steuern|(?:mauspad|mousepad|touchpad|trackpad)(?:\s*-?\s*zeiger)?\s+steuern)\b/i.test(
        cleanMsg
      ) &&
      !/\b(?:links|rechts|oben|hoch|unten|runter|mitte|zentrum|klick|öffne|starte|geh\s+auf|programm|website|schreib)\b/i.test(
        cleanMsg
      )
    ) {
      actions.unshift({
        type: 'computer_control',
        title: 'Mauspad & Computer-Steuerung',
        description: 'Steuert Zeiger und Computer',
        payload: { action: 'mouse_move', xPercent: 54, yPercent: 48, smooth: true },
      });
    } else if (
      /\b(?:maus|mauspad|mousepad|touchpad|trackpad|maus-?pad|mause?\s*-?\s*zeiger|mauszeiger|cursor|zeiger)\b/i.test(
        cleanMsg
      ) &&
      /\b(?:links|rechts|oben|hoch|unten|runter|mitte|zentrum|taskleiste|ecke|beweg|führ|zieh|schieb|geh|fahr|steuer|position|weiter|x|y|\d+)\b/i.test(
        cleanMsg
      )
    ) {
      const coordMatch = cleanMsg.match(/(\d{2,4})\s*[,;/x\s]+\s*(\d{2,4})/);
      const isCenter = /\b(?:mitte|zentrum)\b/i.test(cleanMsg);
      const isTaskbar = /\btaskleiste\b/i.test(cleanMsg);
      const hasOben = /\b(?:oben|hoch)\b/i.test(cleanMsg);
      const hasUnten = /\b(?:unten|runter)\b/i.test(cleanMsg);
      const hasLinks = /\blinks\b/i.test(cleanMsg);
      const hasRechts = /\brechts\b/i.test(cleanMsg);
      const dist = /\b(?:weit|viel|ganz|stark)\b/i.test(cleanMsg)
        ? 420
        : /\b(?:bisschen|etwas|leicht|kurz|klein)\b/i.test(cleanMsg)
          ? 110
          : 220;

      const mousePayload: Record<string, any> = { action: 'mouse_move', smooth: true, distance: dist };
      if (coordMatch) {
        mousePayload.x = Number(coordMatch[1]);
        mousePayload.y = Number(coordMatch[2]);
      } else if (isTaskbar) {
        mousePayload.xPercent = 50;
        mousePayload.yPercent = 97;
        mousePayload.target = 'taskleiste';
      } else if (isCenter) {
        mousePayload.xPercent = 50;
        mousePayload.yPercent = 50;
        mousePayload.target = 'mitte';
      } else if ((hasOben || hasUnten) && (hasLinks || hasRechts)) {
        mousePayload.xPercent = hasLinks ? 12 : 88;
        mousePayload.yPercent = hasOben ? 12 : 88;
        mousePayload.target = `${hasOben ? 'oben' : 'unten'} ${hasLinks ? 'links' : 'rechts'}`;
      } else if (hasLinks) {
        mousePayload.direction = 'left';
      } else if (hasRechts) {
        mousePayload.direction = 'right';
      } else if (hasOben) {
        mousePayload.direction = 'up';
      } else if (hasUnten) {
        mousePayload.direction = 'down';
      } else {
        mousePayload.direction = 'right';
      }

      actions.unshift({
        type: 'computer_control',
        title: 'Mauspad / Zeiger bewegen',
        description: 'Bewegt den Mauszeiger',
        payload: mousePayload,
      });
    } else if (
      /\b(?:neuer\s+tab|neuen\s+tab|tab\s+öffnen|öffne\s+(?:einen\s+)?(?:neuen\s+)?tab)\b/i.test(
        cleanMsg
      )
    ) {
      const tabMatch = cleanMsg.match(
        /(?:tab\s+(?:mit|für|zu|auf)|öffne\s+(?:einen\s+)?(?:neuen\s+)?tab\s+(?:mit|für|zu)?)\s+(.+)$/i
      );
      const target = (tabMatch?.[1] || 'Google').trim();
      actions.unshift({
        type: 'computer_control',
        title: `Tab öffnen: ${target}`,
        description: `Öffnet einen Browser-Tab mit ${target}`,
        payload: {
          action: 'open_tab',
          target,
          url: /^[a-z0-9.-]+\.[a-z]{2,}/i.test(target)
            ? `https://${target.replace(/^https?:\/\//i, '')}`
            : undefined,
        },
      });
    } else if (
      /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+(?:direkt\s+|mal\s+)?(?:in|bei|auf)\s+(?:das\s+|den\s+|die\s+)?([a-z0-9äöüß._-]+(?:\s+[a-z0-9äöüß._-]+)?)\s*[:,-]?\s+["„]?(.+?)["“]?(?:\s+(?:ein|hin|rein))?\s*$/i.test(
        cleanMsg
      ) ||
      /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+["„](.+?)["“]\s+(?:direkt\s+)?(?:in|bei|auf)\s+(?:das\s+|den\s+|die\s+)?([a-z0-9äöüß._-]+(?:\s+[a-z0-9äöüß._-]+)?)\s*(?:ein|hin|rein)?\s*$/i.test(
        cleanMsg
      )
    ) {
      const inAppMatch =
        cleanMsg.match(
          /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+(?:direkt\s+|mal\s+)?(?:in|bei|auf)\s+(?:das\s+|den\s+|die\s+)?([a-z0-9äöüß._-]+(?:\s+[a-z0-9äöüß._-]+)?)\s*[:,-]?\s+["„]?(.+?)["“]?(?:\s+(?:ein|hin|rein))?\s*$/i
        ) ||
        cleanMsg.match(
          /^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+["„](.+?)["“]\s+(?:direkt\s+)?(?:in|bei|auf)\s+(?:das\s+|den\s+|die\s+)?([a-z0-9äöüß._-]+(?:\s+[a-z0-9äöüß._-]+)?)\s*(?:ein|hin|rein)?\s*$/i
        );
      if (inAppMatch) {
        const quotedFirst = Boolean(cleanMsg.match(/^(?:jarvis\s*,?\s*)?(?:bitte\s+)?(?:schreib(?:e|en)?|tipp(?:e|en)?|trag(?:e|en)?|gib)\s+["„]/i));
        const targetApp = (quotedFirst ? inAppMatch[2] : inAppMatch[1]).trim();
        const candidateText = (quotedFirst ? inAppMatch[1] : inAppMatch[2]).trim();
        const isBlockedDomain = /\b(?:google\s*kalender|kalender|termine?|aufgaben?|e-?mail|postfach|bauplan)\b/i.test(
          targetApp
        );
        const isCreativeCompose =
          /^(?:einen?\s+(?:kurzen?\s+|langen?\s+)?(?:brief|text|aufsatz|essay|bericht|geschichte|gedicht|artikel|antrag|bewerbung|zusammenfassung|nachricht)|mir\s+einen?|etwas\s+über|was\s+über)/i.test(
            candidateText
          );
        if (candidateText && !isCreativeCompose && !isBlockedDomain) {
          actions.unshift({
            type: 'computer_control',
            title: `In ${targetApp} schreiben`,
            description: candidateText.slice(0, 60),
            payload: {
              action: 'type_text',
              targetApp,
              text: candidateText,
              submit: /\b(?:und\s+drück\s+enter|mit\s+enter|absenden|abschicken)\b/i.test(cleanMsg),
            },
          });
        }
      }
    } else if (
      !/\b(?:termin|e-?mail|aufgabe|notiz|website|webseite|bauplan|kalender)\b/i.test(cleanMsg) &&
      /\b(?:gib\s+.+\s+ein|tipp(?:e|en)?\s+.+|schreib(?:e|en)?\s+(?:hier\s+)?.+\s+(?:ein|hin|rein|überall|auf\s+dem\s+computer|auf\s+den\s+bildschirm|am\s+pc))\b/i.test(
        cleanMsg
      )
    ) {
      const typeMatch =
        cleanMsg.match(/\bgib\s+["„]?(.+?)["“]?\s+ein(?:\s+und\s+drück\s+enter)?\s*$/i) ||
        cleanMsg.match(
          /\b(?:tipp(?:e)?|schreib(?:e)?)\s+(?:hier\s+)?["„]?(.+?)["“]?(?:\s+(?:ein|hin|rein|überall|auf\s+dem\s+computer|auf\s+den\s+bildschirm|am\s+pc))+\s*$/i
        ) ||
        cleanMsg.match(/\b(?:tipp(?:e)?|schreib(?:e)?)\s+["„]?(.+?)["“]?\s*$/i);
      const textToType = (typeMatch?.[1] || '').trim();
      const isCreativeCompose =
        /^(?:einen?\s+(?:kurzen?\s+|langen?\s+)?(?:brief|text|aufsatz|essay|bericht|geschichte|gedicht|artikel|antrag|bewerbung|zusammenfassung|nachricht)|etwas\s+über)/i.test(
          textToType
        );
      if (textToType && !isCreativeCompose) {
        actions.unshift({
          type: 'computer_control',
          title: 'Text eingeben',
          description: textToType.slice(0, 60),
          payload: {
            action: 'type_text',
            text: textToType,
            submit: /\b(?:und\s+drück\s+enter|mit\s+enter|absenden|abschicken)\b/i.test(cleanMsg),
          },
        });
      }
    } else if (
      /\bdrück(?:e|en)?\s+(enter|tab|escape|esc|leertaste|backspace|windows(?:-?taste)?|win(?:\s*\+\s*[a-z0-9]+)?|f[1-9]|f1[0-2]|druck|printscreen|strg\s*\+\s*(?:shift\s*\+\s*)?[a-z0-9]+|ctrl\s*\+\s*(?:shift\s*\+\s*)?[a-z0-9]+|alt\s*\+\s*(?:tab|f4))\b/i.test(
        cleanMsg
      )
    ) {
      const keyMatch = cleanMsg.match(
        /\bdrück(?:e|en)?\s+(enter|tab|escape|esc|leertaste|backspace|windows(?:-?taste)?|win(?:\s*\+\s*[a-z0-9]+)?|f[1-9]|f1[0-2]|druck|printscreen|strg\s*\+\s*(?:shift\s*\+\s*)?[a-z0-9]+|ctrl\s*\+\s*(?:shift\s*\+\s*)?[a-z0-9]+|alt\s*\+\s*(?:tab|f4))\b/i
      );
      if (keyMatch?.[1]) {
        const cleanKey = keyMatch[1]
          .replace(/^windows(?:-?taste)?$/i, 'win')
          .replace(/\s+/g, '');
        actions.unshift({
          type: 'computer_control',
          title: `Taste ${cleanKey} drücken`,
          description: 'Sendet Tastaturbefehl an deinen Computer',
          payload: { action: 'press_key', key: cleanKey },
        });
      }
    } else if (
      /\b(?:lautstärke|ton)\s+(?:auf|zu)\s+(\d{1,3})\s*(?:%|prozent)?\b/i.test(cleanMsg) ||
      /\b(?:stell|mach|setz)(?:e)?\s+(?:die\s+)?lautstärke\s+(?:auf\s+)?(\d{1,3})\s*(?:%|prozent)?\b/i.test(
        cleanMsg
      )
    ) {
      const lvlMatch = cleanMsg.match(/(\d{1,3})\s*(?:%|prozent)?/);
      const lvl = Math.max(0, Math.min(100, Number(lvlMatch?.[1] ?? 50)));
      actions.unshift({
        type: 'computer_control',
        title: `Lautstärke auf ${lvl}%`,
        description: `Stellt die Computer-Lautstärke auf ${lvl}%`,
        payload: { action: 'volume', level: lvl },
      });
    } else if (
      /\b(?:mach\s+(?:den\s+computer\s+|ton\s+)?(?:lauter|leiser)|computer\s+(?:lauter|leiser)|ton\s+aus|stumm\s+schalten|ton\s+(?:wieder\s+)?an)\b/i.test(
        cleanMsg
      )
    ) {
      const volumeAction = /\blauter\b/i.test(cleanMsg)
        ? 'up'
        : /\bleiser\b/i.test(cleanMsg)
          ? 'down'
          : /\bwieder\s+an|ton\s+an\b/i.test(cleanMsg)
            ? 'unmute'
            : 'mute';
      actions.unshift({
        type: 'computer_control',
        title: 'Lautstärke regeln',
        description: `Computer-Lautstärke (${volumeAction})`,
        payload: { action: 'volume', volumeAction },
      });
    } else if (
      /\b(?:helligkeit\s+(?:höher|hoch|heller|dunkler|runter|niedriger)|(?:bildschirm|monitor)\s+(?:heller|dunkler)|helligkeit\s+(?:auf\s+)?\d{1,3}\s*(?:%|prozent)?)\b/i.test(
        cleanMsg
      )
    ) {
      const bMatch = cleanMsg.match(/(\d{1,3})\s*(?:%|prozent)?/);
      const sysAct = bMatch
        ? 'brightness_set'
        : /\b(?:höher|hoch|heller)\b/i.test(cleanMsg)
          ? 'brightness_up'
          : 'brightness_down';
      actions.unshift({
        type: 'computer_control',
        title: 'Bildschirmhelligkeit anpassen',
        description: 'Regelt die Monitorhelligkeit',
        payload: {
          action: 'system_control',
          systemAction: sysAct,
          ...(bMatch ? { level: Math.max(5, Math.min(100, Number(bMatch[1]))) } : {}),
        },
      });
    } else if (
      /\b(?:dark\s*mode|dunkelmodus|light\s*mode|hellmodus)\b/i.test(cleanMsg) &&
      /\b(?:an|ein|aktivier|stell|mach|wechsel|schalt)\b/i.test(cleanMsg)
    ) {
      const isDark = /\b(?:dark\s*mode|dunkelmodus)\b/i.test(cleanMsg);
      actions.unshift({
        type: 'computer_control',
        title: isDark ? 'Dark Mode aktivieren' : 'Light Mode aktivieren',
        description: 'Schaltet das Windows-Design um',
        payload: { action: 'system_control', systemAction: isDark ? 'dark_mode' : 'light_mode' },
      });
    } else if (
      /\b(?:(?:pc|computer|bildschirm|windows)\s+sperren|sperr(?:e)?\s+(?:den\s+)?(?:pc|computer|bildschirm)|ruhezustand|energiesparmodus|schlafmodus|(?:pc|computer)\s+(?:herunterfahren|ausschalten|runterfahren)|(?:pc|computer)\s+neu\s*starten|herunterfahren\s+abbrechen|papierkorb\s+leeren|wlan\s*-?\s*einstellungen|bluetooth\s*-?\s*einstellungen|sound\s*-?\s*einstellungen|anzeige\s*-?\s*einstellungen|task\s*-?\s*manager)\b/i.test(
        cleanMsg
      )
    ) {
      const sysAction = /\bsperr/i.test(cleanMsg)
        ? 'lock'
        : /\b(?:ruhezustand|energiesparmodus|schlafmodus)\b/i.test(cleanMsg)
          ? 'sleep'
          : /\babbrechen\b/i.test(cleanMsg)
            ? 'cancel_shutdown'
            : /\b(?:herunterfahren|ausschalten|runterfahren)\b/i.test(cleanMsg)
              ? 'shutdown'
              : /\bneu\s*starten\b/i.test(cleanMsg)
                ? 'restart'
                : /\bpapierkorb\s+leeren\b/i.test(cleanMsg)
                  ? 'empty_recycle_bin'
                  : /\bwlan\b/i.test(cleanMsg)
                    ? 'wifi_settings'
                    : /\bbluetooth\b/i.test(cleanMsg)
                      ? 'bluetooth_settings'
                      : /\bsound\b/i.test(cleanMsg)
                        ? 'sound_settings'
                        : /\banzeige\b/i.test(cleanMsg)
                          ? 'display_settings'
                          : 'task_manager';
      actions.unshift({
        type: 'computer_control',
        title: 'Systemsteuerung ausführen',
        description: `Führt ${sysAction} auf deinem PC aus`,
        payload: { action: 'system_control', systemAction: sysAction },
      });
    } else if (/\b(?:welche\s+fenster|offene\s+fenster|alle\s+offenen\s+programme)\b/i.test(cleanMsg)) {
      actions.unshift({
        type: 'computer_control',
        title: 'Offene Fenster abrufen',
        description: 'Listet laufende Fenster auf deinem PC auf',
        payload: { action: 'list_windows' },
      });
    } else if (
      /\b(?:zeig(?:e)?\s+(?:den\s+|meinen\s+)?desktop|alle\s+fenster\s+minimieren|fenster\s+wechseln|alt\s*\+\s*tab)\b/i.test(
        cleanMsg
      ) ||
      /\b(?:minimier(?:e|en)?|maximier(?:e|en)?|schließ(?:e|en)?|beende|fokussier(?:e|en)?|hol(?:e)?\s+in\s+den\s+vordergrund|dock(?:e)?)\s+(?:das\s+fenster\s+|fenster\s+)?([a-z0-9äöüß._-]{2,24})\b/i.test(
        cleanMsg
      )
    ) {
      if (/\b(?:zeig(?:e)?\s+(?:den\s+|meinen\s+)?desktop|alle\s+fenster\s+minimieren)\b/i.test(cleanMsg)) {
        actions.unshift({
          type: 'computer_control',
          title: 'Desktop anzeigen',
          description: 'Minimiert alle Fenster und zeigt den Desktop',
          payload: { action: 'window_control', windowAction: 'show_desktop' },
        });
      } else if (/\b(?:fenster\s+wechseln|alt\s*\+\s*tab)\b/i.test(cleanMsg)) {
        actions.unshift({
          type: 'computer_control',
          title: 'Fenster wechseln',
          description: 'Wechselt zum nächsten Fenster',
          payload: { action: 'window_control', windowAction: 'switch' },
        });
      } else {
        const winMatch = cleanMsg.match(
          /\b(?:minimier(?:e|en)?|maximier(?:e|en)?|schließ(?:e|en)?|beende|fokussier(?:e|en)?|hol(?:e)?\s+in\s+den\s+vordergrund|dock(?:e)?)\s+(?:das\s+fenster\s+|fenster\s+)?([a-z0-9äöüß._-]{2,24})\b/i
        );
        const wApp = winMatch?.[1]?.trim();
        const isGenericTarget = wApp && /^(?:das|die|der|es|fenster|tab)$/i.test(wApp);
        const winAct = /\bminimier/i.test(cleanMsg)
          ? 'minimize'
          : /\bmaximier/i.test(cleanMsg)
            ? 'maximize'
            : /\b(?:schließ|beende)/i.test(cleanMsg)
              ? 'close'
              : /\bdock.*\blinks\b|\blinks\s+andocken/i.test(cleanMsg)
                ? 'snap_left'
                : /\bdock.*\brechts\b|\brechts\s+andocken/i.test(cleanMsg)
                  ? 'snap_right'
                  : 'focus';
        actions.unshift({
          type: 'computer_control',
          title: `Fenster ${winAct}`,
          description: wApp && !isGenericTarget ? `${winAct}: ${wApp}` : `Aktives Fenster: ${winAct}`,
          payload: {
            action: 'window_control',
            windowAction: winAct,
            ...(wApp && !isGenericTarget ? { targetApp: wApp } : {}),
          },
        });
      }
    } else if (
      /\b(?:öffne|zeig(?:e)?)\s+(?:den\s+|meinen\s+|im\s+explorer\s+)?(downloads|desktop|dokumente|bilder|musik|videos|papierkorb)(?:\s*-?\s*ordner)?\b/i.test(
        cleanMsg
      )
    ) {
      const pMatch = cleanMsg.match(
        /\b(downloads|desktop|dokumente|bilder|musik|videos|papierkorb)\b/i
      );
      if (pMatch?.[1]) {
        actions.unshift({
          type: 'computer_control',
          title: `Ordner ${pMatch[1]} öffnen`,
          description: 'Öffnet den lokalen Ordner im Explorer',
          payload: { action: 'open_path', path: pMatch[1].toLowerCase() },
        });
      }
    } else if (
      !/\b(?:handy|android|smartphone|website\s+bauen|webseite\s+erstellen|bauplan|arsenal|waffen|iron\s*-?\s*man|chat|aufgaben?|kalender|e-?mails?|postfach|musik|zentrale)\b/i.test(
        cleanMsg
      ) &&
      !isPolizeiflashReadQuery(cleanMsg) &&
      !isHallOfArmourReadQuery(cleanMsg)
    ) {
      const normalizedLaunchMsg = cleanMsg.replace(
        /\s+punkt\s+(de|com|org|net|io|tv|app|ch|at|ai|gg|eu)\b/gi,
        '.$1'
      );
      const urlMatch = normalizedLaunchMsg.match(
        /\b(?:öffne|geh(?:e)?\s+(?:auf|in|zu)|auf\s+(?:website|seite)?|besuche|ruf(?:e)?\s+(?:mal\s+)?auf|mach\s+(?:mal\s+)?auf)\s+(?:die\s+(?:website|webseite|internetseite|seite)\s+|(?:website|webseite|internetseite|seite)\s+)?((?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?)/i
      );
      const genericTargetMatch =
        normalizedLaunchMsg.match(
          /\b(?:öffne|starte|besuche|geh(?:e)?\s+(?:mal\s+)?(?:auf|in|zu)|wechsel(?:e)?\s+(?:mal\s+)?(?:auf|zu)|ruf(?:e)?\s+(?:mal\s+)?(?:auf)?|mach\s+(?:mal\s+)?auf)\s+(?:die\s+(?:website|webseite|internetseite|seite|app)|das\s+programm|der\s+browser|ein\s+programm\s+(?:wie|namens)|(?:website|webseite|internetseite|seite|programm|app))?\s*([a-z0-9äöüß._:-]+(?:\s+[a-z0-9äöüß._-]+){0,2})/i
        ) ||
        normalizedLaunchMsg.match(
          /\bmach\s+(?:mal\s+)?(?:das\s+programm\s+|die\s+(?:website|webseite|app)\s+)?([a-z0-9äöüß._:-]+(?:\s+[a-z0-9äöüß._-]+){0,2})\s+auf\b/i
        ) ||
        normalizedLaunchMsg.match(
          /\bauf\s+(?:die\s+(?:website|webseite|internetseite|seite|app)|das\s+programm|(?:website|webseite|internetseite|seite|programm|app)\s+)?([a-z0-9äöüß._:-]+)\s+(?:gehen|schach\s+spielen|spielen|lernen|arbeiten)\b/i
        );
      const searchMatch = cleanMsg.match(
        /\b(?:suche\s+(?:auf|bei)\s+google\s+nach|google\s+nach|im\s+browser\s+suchen\s+nach)\s+(.+)$/i
      );
      const scrollMatch = cleanMsg.match(
        /\bscroll(?:e|en)?\s+(hoch|runter|nach\s+oben|nach\s+unten|ganz\s+oben|ganz\s+unten)\b/i
      );
      const SERVER_KNOWN_WEB_URLS: Record<string, { label: string; url: string }> = {
        lmvz: { label: 'LMVZ', url: 'https://www.lmvz.ch' },
        lmvzch: { label: 'LMVZ', url: 'https://www.lmvz.ch' },
        digitallmvz: { label: 'LMVZ Digital', url: 'https://digital.lmvz.ch' },
        polizeiflash: { label: 'Polizeiflash Karte', url: 'https://polizeiflash.ch/karte/' },
        polizeiflashch: { label: 'Polizeiflash Karte', url: 'https://polizeiflash.ch/karte/' },
        polizeiflashkarte: { label: 'Polizeiflash Karte', url: 'https://polizeiflash.ch/karte/' },
        polizeikarte: { label: 'Polizeiflash Karte', url: 'https://polizeiflash.ch/karte/' },
        hallofarmour: { label: 'Hall of Armour', url: 'https://mikemarvel.wordpress.com/hall-of-armour/' },
        hallofarmor: { label: 'Hall of Armour', url: 'https://mikemarvel.wordpress.com/hall-of-armour/' },
        mikemarvel: { label: 'Hall of Armour', url: 'https://mikemarvel.wordpress.com/hall-of-armour/' },
        mikemarvelhallofarmour: { label: 'Hall of Armour', url: 'https://mikemarvel.wordpress.com/hall-of-armour/' },
        chess: { label: 'Chess.com', url: 'https://www.chess.com' },
        chesscom: { label: 'Chess.com', url: 'https://www.chess.com' },
        schach: { label: 'Chess.com', url: 'https://www.chess.com' },
        lichess: { label: 'Lichess', url: 'https://lichess.org' },
        anton: { label: 'ANTON', url: 'https://anton.app' },
        antolin: { label: 'Antolin', url: 'https://antolin.westermann.de' },
        kahoot: { label: 'Kahoot!', url: 'https://kahoot.it' },
        quizlet: { label: 'Quizlet', url: 'https://quizlet.com' },
        padlet: { label: 'Padlet', url: 'https://padlet.com' },
        moodle: { label: 'Moodle', url: 'https://moodle.org' },
        duolingo: { label: 'Duolingo', url: 'https://www.duolingo.com' },
        geogebra: { label: 'GeoGebra', url: 'https://www.geogebra.org' },
        desmos: { label: 'Desmos', url: 'https://www.desmos.com/calculator' },
        serlo: { label: 'Serlo', url: 'https://de.serlo.org' },
        pons: { label: 'PONS', url: 'https://de.pons.com' },
        wolframalpha: { label: 'WolframAlpha', url: 'https://www.wolframalpha.com' },
        youtube: { label: 'YouTube', url: 'https://www.youtube.com' },
        google: { label: 'Google', url: 'https://www.google.com' },
        wikipedia: { label: 'Wikipedia', url: 'https://de.wikipedia.org' },
        github: { label: 'GitHub', url: 'https://github.com' },
        netflix: { label: 'Netflix', url: 'https://www.netflix.com' },
        twitch: { label: 'Twitch', url: 'https://www.twitch.tv' },
        chatgpt: { label: 'ChatGPT', url: 'https://chatgpt.com' },
      };

      if (urlMatch) {
        const rawUrl = urlMatch[1].trim();
        const fullUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
        actions.unshift({
          type: 'computer_control',
          title: `Website öffnen: ${rawUrl}`,
          description: `Öffnet ${rawUrl} direkt`,
          payload: { action: 'open_tab', url: fullUrl, target: rawUrl },
        });
      } else if (searchMatch) {
        actions.unshift({
          type: 'computer_control',
          title: 'Websuche im Browser',
          description: searchMatch[1].trim(),
          payload: { action: 'search_web', query: searchMatch[1].trim() },
        });
      } else if (scrollMatch) {
        const dirWord = scrollMatch[1].toLowerCase();
        const direction = dirWord.includes('ganz oben')
          ? 'top'
          : dirWord.includes('ganz unten')
            ? 'bottom'
            : dirWord.includes('oben') || dirWord.includes('hoch')
              ? 'up'
              : 'down';
        actions.unshift({
          type: 'computer_control',
          title: 'Bildlauf',
          description: 'Scrollt auf der Seite',
          payload: { action: 'scroll', direction },
        });
      } else if (genericTargetMatch?.[1]) {
        const extracted = genericTargetMatch[1]
          .replace(/\b(?:einfach|direkt|sofort|mal|auf|bitte)\b/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const knownKey = extracted.toLowerCase().replace(/[^a-z0-9äöüß]+/gi, '');
        const knownWeb = SERVER_KNOWN_WEB_URLS[knownKey];
        if (knownWeb) {
          actions.unshift({
            type: 'computer_control',
            title: `${knownWeb.label} direkt öffnen`,
            description: `Öffnet ${knownWeb.label} direkt`,
            payload: {
              action: 'open_tab',
              target: knownWeb.label,
              url: knownWeb.url,
            },
          });
        } else if (
          extracted &&
          !/^(?:einen?|eine|mein|meinen|mir|das|die|der|etwas|was|irgendein|irgend\s+ein|programm|website|webseite|seite|tab)$/i.test(
            extracted
          )
        ) {
          const isExplicitSite = /\b(?:website|webseite|internetseite|seite)\b/i.test(cleanMsg);
          actions.unshift({
            type: 'computer_control',
            title: `${extracted} öffnen`,
            description: isExplicitSite
              ? `Öffnet Website ${extracted}`
              : `Startet oder wechselt zu ${extracted}`,
            payload: {
              action: isExplicitSite ? 'open_tab' : 'launch_app',
              appName: extracted,
              target: extracted,
            },
          });
        }
      }
    }
  }

  if (
    !actions.some((a) => a?.type === 'create_blueprint') &&
    /\b(?:baupl[aä]n(?:e|en)?|konstruktionsplan|explosionszeichnung|schaltplan|grundriss|bauanleitung\s*(?:bild|zeichnung)|(?:bild|zeichnung).*wie\s+man.*(?:baut|macht|herstellt))\b/i.test(
      cleanMsg
    )
  ) {
    actions.unshift({
      type: 'create_blueprint',
      title: 'Bauplan erstellen',
      description: 'Zeichnet ein detailliertes technisches Bauplan-Bild mit Bauschritten.',
      payload: { prompt: cleanMsg, title: 'Technischer Bauplan', isUpdate: false },
    });
  }

  const isWebsiteOpenOnlyMsg =
    (/\b(?:öffne|geh(?:e)?\s+auf|besuche|ruf(?:e)?\s+auf|direkt\s+öffnen|websiten?\s+(?:direkt\s+)?öffnen)\b/i.test(
      cleanMsg
    ) ||
      /\b[a-z0-9.-]+\.(?:de|com|org|net|io|tv|app|ch|at|ai|gg|eu)\b/i.test(cleanMsg)) &&
    !/\b(?:erstelle?|erzeuge?|bau(?:e|en)?|programmier(?:e|en)?|designe?|entwirf|entwerfe|generier(?:e|en)?|gestalt(?:e|en)?|kreier(?:e|en)?)\b/i.test(
      cleanMsg
    );

  if (
    !actions.some((a) => a?.type === 'build_website') &&
    !actions.some((a) => a?.type === 'computer_control') &&
    !isWebsiteOpenOnlyMsg &&
    (/\b(?:website|webseite|web-?seite|homepage|landingpage|web-?app|internetseite)\b/i.test(cleanMsg) ||
      (activeWebsiteContext &&
        /\b(?:größer|grösser|umfangreicher|futuristischer|schlichter|mb|kb|megabyte|kilobyte)\b/i.test(cleanMsg)))
  ) {
    actions.unshift({
      type: 'build_website',
      title: activeWebsiteContext ? 'Website aktualisieren' : 'Website erstellen',
      description: 'Startet die Website-Erstellung mit den gewünschten Vorgaben.',
      payload: {
        prompt: cleanMsg,
        title: activeWebsiteContext?.title || 'Website',
        isUpdate: Boolean(activeWebsiteContext),
      },
    });
  }
}

function shouldEnableLiveTools(_message: string, _activeWebsiteContext: any): boolean {
  // Always keep Jarvis tools enabled in Live chat so Gemini never assumes it lacks system/calendar/vision capabilities
  return true;
}

function sanitizeImageBase64(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  if (!trimmed || trimmed.length > 3_500_000) return undefined;
  return trimmed;
}

// 1. Jarvis Core Conversational Reasoning & Action Dispatch
app.post('/api/gemini/chat', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const message = typeof body.message === 'string' ? body.message : '';
    const history = Array.isArray(body.history) ? body.history : [];
    const workspaceContext =
      body.workspaceContext && typeof body.workspaceContext === 'object' ? body.workspaceContext : {};
    const activeWebsiteContext =
      body.activeWebsiteContext && typeof body.activeWebsiteContext === 'object'
        ? body.activeWebsiteContext
        : null;
    const personality = normalizeServerPersonality(body.personality);
    const memories = sanitizeServerMemories(body.memories);
    const defaultName = personality.formality === 'du' ? 'Chef' : 'Sie';
    const userName = typeof body.userName === 'string' && body.userName.trim() ? body.userName.trim() : defaultName;
    const voiceName = typeof body.voiceName === 'string' && ALLOWED_TTS_VOICES.has(body.voiceName) ? body.voiceName : 'Charon';
    const imageBase64 = sanitizeImageBase64(body.imageBase64);
    const screenImageBase64 = sanitizeImageBase64(body.screenImageBase64);

    if (!message.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const now = new Date();
    const berlinTimeStr = now.toLocaleString('de-DE', {
      timeZone: 'Europe/Berlin',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const historyDepth = personality.responseLength === 'ausfuehrlich' ? -6 : -4;
    const compactHistory = history.slice(historyDepth).map((h: any) => ({
      role: h?.role || 'user',
      text: String(h?.text || h?.content || '').slice(0, 380),
    }));

    const isSystemEvent = /^\[SYSTEM_EVENT/i.test(message.trim());
    const needsComplexWorkspaceAction = /(?:e-?mail|mail|aufgabe|task)\s+(?:send|schick|schreib|verfass|erstell)/i.test(
      message
    );
    const needsWebSearch = needsLiveWebSearch(message, compactHistory, activeWebsiteContext);

    if (!isSystemEvent && !needsComplexWorkspaceAction && !needsWebSearch) {
      const [polizeiflashContextText, hallOfArmourContextText] = await Promise.all([
        buildPolizeiflashPromptContextBlock(message),
        buildHallOfArmourPromptContextBlock(message),
      ]);
      const { liveInstruction, livePrompt } = buildLivePromptContext({
        message,
        compactHistory,
        workspaceContext,
        activeWebsiteContext,
        userName,
        berlinTimeStr,
        personality,
        memories,
        hasCameraImage: Boolean(imageBase64),
        hasScreenImage: Boolean(screenImageBase64),
        polizeiflashContextText,
        hallOfArmourContextText,
      });
      const enableTools = shouldEnableLiveTools(message, activeWebsiteContext);
      const liveResult = await askJarvisViaLiveApi({
        prompt: livePrompt,
        systemInstruction: liveInstruction,
        voiceName,
        timeoutMs: 9500,
        enableTools,
        imageBase64,
        screenImageBase64,
      });
      if (liveResult && (liveResult.text || liveResult.suggestedActions.length > 0)) {
        ensureExplicitJarvisActions({
          message,
          actions: liveResult.suggestedActions,
          hasCameraImage: Boolean(imageBase64),
          hasScreenImage: Boolean(screenImageBase64),
          activeWebsiteContext,
          history: compactHistory,
        });
        const rawText = liveResult.text || resolveToolActionFallbackText(liveResult.suggestedActions, personality.formality);
        const finalText = sanitizeComputerActionReplyText(rawText, liveResult.suggestedActions);
        return res.json({
          reply: finalText,
          speechText: finalText,
          audioBase64: liveResult.audioBase64,
          audioFormat: 'audio/wav',
          newMemories: [],
          suggestedActions: liveResult.suggestedActions,
        });
      }
    }

    const fallbackResult = await runJarvisTextChatFallback({
      message,
      compactHistory,
      workspaceContext,
      activeWebsiteContext,
      userName,
      berlinTimeStr,
      personality,
      memories,
      imageBase64,
      screenImageBase64,
    });
    return res.json(fallbackResult);
  } catch (error: any) {
    const busy = isTransientGeminiError(error);
    const quota = isQuotaError(error);
    const statusCode = busy ? 503 : quota ? 429 : 500;
    const userMessage = busy
      ? 'Der KI-Dienst ist momentan stark ausgelastet. Bitte in wenigen Sekunden erneut versuchen.'
      : quota
        ? 'Das aktuelle KI-Anfragelimit wurde vorübergehend erreicht. Gleich noch einmal probieren.'
        : 'Bei der Verarbeitung ist ein unerwarteter Fehler aufgetreten.';
    console.warn(`Gemini chat fallback failed (${statusCode}):`, String(error?.message || error).slice(0, 140));
    return res.status(statusCode).json({
      error: userMessage,
      reply: userMessage,
      speechText: userMessage,
      newMemories: [],
      suggestedActions: [],
    });
  }
});

// 1a. Low-Latency Streaming Chat (SSE deltas in ~1s + single-pass WAV audio)
app.post('/api/gemini/chat-stream', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const message = typeof body.message === 'string' ? body.message : '';
  const history = Array.isArray(body.history) ? body.history : [];
  const workspaceContext =
    body.workspaceContext && typeof body.workspaceContext === 'object' ? body.workspaceContext : {};
  const activeWebsiteContext =
    body.activeWebsiteContext && typeof body.activeWebsiteContext === 'object' ? body.activeWebsiteContext : null;
  const personality = normalizeServerPersonality(body.personality);
  const memories = sanitizeServerMemories(body.memories);
  const defaultName = personality.formality === 'du' ? 'Chef' : 'Sie';
  const userName = typeof body.userName === 'string' && body.userName.trim() ? body.userName.trim() : defaultName;
  const voiceName = typeof body.voiceName === 'string' && ALLOWED_TTS_VOICES.has(body.voiceName) ? body.voiceName : 'Charon';
  const imageBase64 = sanitizeImageBase64(body.imageBase64);
  const screenImageBase64 = sanitizeImageBase64(body.screenImageBase64);

  if (!message.trim()) {
    return res.status(400).json({ error: 'Message is required' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableFinished) {
      clientClosed = true;
    }
  });

  const sendSse = (payload: Record<string, any>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const now = new Date();
    const berlinTimeStr = now.toLocaleString('de-DE', {
      timeZone: 'Europe/Berlin',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const historyDepth = personality.responseLength === 'ausfuehrlich' ? -6 : -4;
    const compactHistory = history.slice(historyDepth).map((h: any) => ({
      role: h?.role || 'user',
      text: String(h?.text || h?.content || '').slice(0, 380),
    }));

    const isSystemEvent = /^\[SYSTEM_EVENT/i.test(message.trim());
    const needsComplexWorkspaceAction = /(?:e-?mail|mail|aufgabe|task)\s+(?:send|schick|schreib|verfass|erstell)/i.test(
      message
    );
    const needsWebSearch = needsLiveWebSearch(message, compactHistory, activeWebsiteContext);

    if (!isSystemEvent && !needsComplexWorkspaceAction && !needsWebSearch) {
      const [polizeiflashContextText, hallOfArmourContextText] = await Promise.all([
        buildPolizeiflashPromptContextBlock(message),
        buildHallOfArmourPromptContextBlock(message),
      ]);
      const { liveInstruction, livePrompt } = buildLivePromptContext({
        message,
        compactHistory,
        workspaceContext,
        activeWebsiteContext,
        userName,
        berlinTimeStr,
        personality,
        memories,
        hasCameraImage: Boolean(imageBase64),
        hasScreenImage: Boolean(screenImageBase64),
        polizeiflashContextText,
        hallOfArmourContextText,
      });
      const enableTools = shouldEnableLiveTools(message, activeWebsiteContext);
      const liveResult = await askJarvisViaLiveApi({
        prompt: livePrompt,
        systemInstruction: liveInstruction,
        voiceName,
        timeoutMs: 11000,
        enableTools,
        imageBase64,
        screenImageBase64,
        onTextDelta: (delta) => {
          sendSse({ type: 'delta', text: delta });
        },
      });
      if (clientClosed || res.writableEnded) return;
      if (liveResult && (liveResult.text || liveResult.suggestedActions.length > 0)) {
        ensureExplicitJarvisActions({
          message,
          actions: liveResult.suggestedActions,
          hasCameraImage: Boolean(imageBase64),
          hasScreenImage: Boolean(screenImageBase64),
          activeWebsiteContext,
          history: compactHistory,
        });
        const rawText =
          liveResult.text || resolveToolActionFallbackText(liveResult.suggestedActions, personality.formality);
        const finalText = sanitizeComputerActionReplyText(rawText, liveResult.suggestedActions);
        sendSse({
          type: 'done',
          reply: finalText,
          speechText: finalText,
          audioBase64: liveResult.audioBase64,
          audioFormat: 'audio/wav',
          newMemories: [],
          suggestedActions: liveResult.suggestedActions,
        });
        if (!res.writableEnded) res.end();
        return;
      }
    }

    const fallbackResult = await runJarvisTextChatFallback({
      message,
      compactHistory,
      workspaceContext,
      activeWebsiteContext,
      userName,
      berlinTimeStr,
      personality,
      memories,
      imageBase64,
      screenImageBase64,
      voiceName,
    });

    if (clientClosed || res.writableEnded) return;

    const replyClean = String(fallbackResult.reply || '').trim();
    const isSilence = replyClean === '[SILENCE]' || /^\[SILENCE\]$/i.test(replyClean);

    if (!isSilence && replyClean) {
      sendSse({ type: 'delta', text: replyClean });
    }

    // Emit done immediately without blocking 1.5–3s on sequential TTS synthesis; client triggers TTS immediately
    sendSse({
      type: 'done',
      ...fallbackResult,
    });
    if (!res.writableEnded) res.end();
  } catch (error: any) {
    const busy = isTransientGeminiError(error);
    const quota = isQuotaError(error);
    const userMessage = busy
      ? 'Der KI-Dienst ist momentan stark ausgelastet. Bitte in wenigen Sekunden erneut versuchen.'
      : quota
        ? 'Das aktuelle KI-Anfragelimit wurde vorübergehend erreicht. Gleich noch einmal probieren.'
        : 'Bei der Verarbeitung ist ein unerwarteter Fehler aufgetreten.';
    console.warn('Gemini chat-stream fallback failed:', String(error?.message || error).slice(0, 140));
    sendSse({
      type: 'error',
      error: userMessage,
      reply: userMessage,
      speechText: userMessage,
      suggestedActions: [],
    });
    if (!res.writableEnded) res.end();
  }
});

async function generateStreamTextWithFallback(
  attempts: Array<{ model: string; config?: Record<string, any> }>,
  contents: any,
  options?: {
    firstChunkTimeoutMs?: number;
    chunkIdleTimeoutMs?: number;
    totalTimeoutMs?: number;
    onChunk?: (accText: string) => void;
  }
): Promise<string> {
  const firstChunkTimeoutMs = options?.firstChunkTimeoutMs ?? 12000;
  const chunkIdleTimeoutMs = options?.chunkIdleTimeoutMs ?? 16000;
  const totalTimeoutMs = options?.totalTimeoutMs ?? 70000;
  const now = Date.now();

  const healthyAttempts: typeof attempts = [];
  const transientCooledAttempts: typeof attempts = [];
  const quotaCooledAttempts: typeof attempts = [];

  for (const attempt of attempts) {
    const cd = getActiveModelCooldown(attempt.model, now);
    if (!cd) healthyAttempts.push(attempt);
    else if (cd.reason === 'transient') transientCooledAttempts.push(attempt);
    else if (cd.reason === 'quota') quotaCooledAttempts.push(attempt);
  }

  const orderedAttempts =
    healthyAttempts.length > 0
      ? [...healthyAttempts, ...transientCooledAttempts]
      : transientCooledAttempts.length > 0
        ? transientCooledAttempts
        : quotaCooledAttempts.length > 0
          ? quotaCooledAttempts
          : attempts;

  let lastError: any;
  const requeued = new Set<string>();

  for (let i = 0; i < orderedAttempts.length; i++) {
    const attempt = orderedAttempts[i];
    const hasAnotherCandidate = i < orderedAttempts.length - 1;
    const maxRetries = hasAnotherCandidate ? 1 : 2;

    for (let retry = 0; retry < maxRetries; retry++) {
      const t0 = Date.now();
      let acc = '';
      let firstChunkAt = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadlineAt = t0 + totalTimeoutMs;

      const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
        const remainingTotal = Math.max(500, deadlineAt - Date.now());
        const waitMs = Math.min(ms, remainingTotal);
        return new Promise<T>((resolve, reject) => {
          timer = setTimeout(() => reject(new Error(`ETIMEDOUT: ${attempt.model} ${label} exceeded ${waitMs}ms`)), waitMs);
          promise.then(
            (v) => {
              if (timer) clearTimeout(timer);
              resolve(v);
            },
            (e) => {
              if (timer) clearTimeout(timer);
              reject(e);
            }
          );
        });
      };

      try {
        const stream = await withTimeout(
          ai.models.generateContentStream({
            model: attempt.model,
            contents,
            ...(attempt.config ? { config: attempt.config } : {}),
          }),
          firstChunkTimeoutMs,
          'stream-init'
        );

        const iterator = stream[Symbol.asyncIterator]();
        while (true) {
          const step = await withTimeout(
            iterator.next(),
            firstChunkAt ? chunkIdleTimeoutMs : firstChunkTimeoutMs,
            firstChunkAt ? 'chunk-idle' : 'first-chunk'
          );
          if (step.done) break;
          const chunkText = step.value?.text || '';
          if (chunkText) {
            if (!firstChunkAt) firstChunkAt = Date.now();
            acc += chunkText;
            options?.onChunk?.(acc);
          }
        }

        if (!acc.trim()) {
          throw new Error(`EMPTY_STREAM: ${attempt.model} returned empty output`);
        }

        modelCooldownState.delete(attempt.model);
        console.info(
          `[GeminiStream] ${attempt.model} firstChunk=${firstChunkAt ? firstChunkAt - t0 : 0}ms total=${Date.now() - t0}ms len=${acc.length}`
        );
        return acc;
      } catch (err: any) {
        if (timer) clearTimeout(timer);
        lastError = err;

        // If we already captured substantial valid HTML (>1500 chars with <html/<body), salvage instead of failing!
        if (acc.length > 1500 && /<(?:!doctype|html|body)/i.test(acc)) {
          console.warn(`[GeminiStream] ${attempt.model} interrupted at ${acc.length} chars; salvaging partial HTML.`);
          return acc;
        }

        if (isQuotaError(err)) {
          const cooldownMs = Math.min(Math.max(parseRetryDelayMs(err), 60_000), 60 * 60 * 1000);
          setModelCooldown(attempt.model, cooldownMs, 'quota');
          console.info(`[GeminiStream] ${attempt.model} quota exhausted, switching model.`);
          break;
        }

        if (isModelUnavailableError(err)) {
          setModelCooldown(attempt.model, 24 * 60 * 60 * 1000, 'unavailable');
          console.info(`[GeminiStream] ${attempt.model} unavailable, switching model.`);
          break;
        }

        if (isTransientGeminiError(err)) {
          setModelCooldown(attempt.model, 30_000, 'transient');
          if (hasAnotherCandidate) {
            if (!requeued.has(attempt.model)) {
              requeued.add(attempt.model);
              orderedAttempts.push(attempt);
            }
            console.info(`[GeminiStream] ${attempt.model} busy (503); failing over immediately.`);
            break;
          }
          if (retry < maxRetries - 1) {
            const backoffMs = 900 * (retry + 1) + Math.floor(Math.random() * 300);
            await sleepMs(backoffMs);
            continue;
          }
          break;
        }

        const reason = isQuotaError(err) ? 'quota' : isTransientGeminiError(err) ? 'busy' : 'unavailable';
        console.info(`[GeminiStream] ${attempt.model} failover (${reason})`);
        break;
      }
    }
  }

  throw lastError;
}

async function generateWebsiteViaLiveApi(params: {
  userContent: string;
  systemInstruction: string;
  timeoutMs?: number;
}): Promise<{ title?: string; summary?: string; speechText?: string; html: string } | null> {
  if (Date.now() < liveChatCooldownUntil.value) return null;
  const { userContent, systemInstruction, timeoutMs = 32000 } = params;
  const t0 = Date.now();
  let session: any = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  return await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err?: any, value?: any) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (session) {
        try {
          session.close();
        } catch {}
      }
      if (err) reject(err);
      else resolve(value);
    };

    timer = setTimeout(() => {
      finish(new Error(`ETIMEDOUT: Live API deliver_website exceeded ${timeoutMs}ms`));
    }, timeoutMs);

    liveAi.live
      .connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: `${systemInstruction}\n\nWICHTIG: Antworte NICHT mit Text oder Sprache, sondern rufe SOFORT und AUSSCHLIESSLICH das Tool "deliver_website" mit vollständigem, sauberem Single-File HTML5-Code ("<!DOCTYPE html>...</html>") im Parameter "html" auf!`,
          tools: [
            {
              functionDeclarations: [
                {
                  name: 'deliver_website',
                  description: 'Liefert die fertige, direkt ausführbare Single-File HTML5 Website aus.',
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING, description: 'Prägnanter Titel (2-4 Wörter)' },
                      summary: { type: Type.STRING, description: '1-2 kurze Sätze über die Website ohne Markdown' },
                      speechText: { type: Type.STRING, description: '1 kurzer deutscher Bestätigungssatz ohne Ziffern' },
                      html: { type: Type.STRING, description: 'Großes, farbiges, vollständiges <!DOCTYPE html> Dokument mit Tailwind CSS CDN, Google Fonts, kunstvollen Inline-SVGs, Animationen und funktionierendem JavaScript bis </html>' },
                    },
                    required: ['title', 'summary', 'html'],
                  },
                },
              ],
            },
          ],
        },
        callbacks: {
          onmessage: (msg: LiveServerMessage) => {
            const calls = msg.toolCall?.functionCalls;
            if (calls?.length) {
              const call = calls.find((c) => c.name === 'deliver_website') || calls[0];
              const args = (call?.args && typeof call.args === 'object' ? call.args : {}) as Record<string, any>;
              const htmlStr = String(args.html || '').trim();
              console.info(
                `[LiveWebsite] deliver_website succeeded in ${Date.now() - t0}ms htmlLen=${htmlStr.length}`
              );
              try {
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { ok: true },
                    },
                  ],
                });
              } catch {}
              finish(undefined, {
                title: typeof args.title === 'string' ? args.title : undefined,
                summary: typeof args.summary === 'string' ? args.summary : undefined,
                speechText: typeof args.speechText === 'string' ? args.speechText : undefined,
                html: htmlStr,
              });
            }
          },
          onerror: (err: any) => finish(err || new Error('LiveWebsite error')),
          onclose: () => {
            if (!settled) {
              finish(new Error('LiveWebsite closed before deliver_website'));
            }
          },
        },
      })
      .then((liveSession) => {
        if (settled) {
          try {
            liveSession.close();
          } catch {}
          return;
        }
        session = liveSession;
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: userContent }] }],
          turnComplete: true,
        });
      })
      .catch((err) => finish(err));
  });
}

async function generateBlueprintViaLiveApi(params: {
  userContent: string;
  systemInstruction: string;
  timeoutMs?: number;
}): Promise<{
  title?: string;
  category?: string;
  summary?: string;
  speechText?: string;
  scale?: string;
  dimensions?: string;
  materials?: string[];
  tools?: string[];
  steps?: Array<{ step: number; title: string; detail: string }>;
  safetyNotes?: string[];
  svg: string;
} | null> {
  if (Date.now() < liveChatCooldownUntil.value) return null;
  const { userContent, systemInstruction, timeoutMs = 45000 } = params;
  const t0 = Date.now();
  let session: any = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const liveBlueprintInstruction = `Du bist ein leitender Konstruktionsingenieur und CAD-Zeichner.
Antworte NIEMALS mit Text oder Sprache! Rufe SOFORT und AUSSCHLIESSLICH das Tool "deliver_blueprint" auf.

Erstelle im Tool-Aufruf "deliver_blueprint":
1. Deutsche Bauanleitung (title, category, summary, speechText ohne Ziffern, scale, dimensions, materials mit Maßen/Stückzahl, tools, 4-5 detaillierte Bau-steps, safetyNotes).
2. Im Parameter "svg": Eine vollständige, saubere technische 1600x1000 Blaupause (<svg viewBox="0 0 1600 1000" xmlns="http://www.w3.org/2000/svg">...</svg>):
   - Hintergrund #06142c mit 20px-Raster (#0d2650), 100px-Hauptraster (#173e7a), Schraffur-Pattern id="hatch", Pfeil-Marker id="arrow", CAD-Rahmen x="24" y="24" width="1552" height="952".
   - Zone 1 (x=48..960, y=54..645): Hauptansicht & Schnitt A-A mit Konturen (#f0f9ff), Innenleben (#7dd3fc), Mittellinien (#38bdf8), mindestens 4 Maßlinien mit Millimeterangaben und Positionsnummern ①-⑥.
   - Zone 2 (x=985..1552, y=54..645): Explosionszeichnung mit Montage-Achsen und Teilelegende ①-⑥.
   - Zone 3 (x=48..1125, y=670..952): 4 Technik-Boxen (Schritt 1 -> 2 -> 3 -> 4) mit kleinen Skizzen und Montage-Text.
   - Zone 4 (x=1145..1552, y=670..952): DIN-Schriftfeld mit Titel, Maßstab und Gesamtmaßen.`;

  return await new Promise((resolve, reject) => {
    let settled = false;
    let nudged = false;
    let toolReceived = false;
    const finish = (err?: any, value?: any) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (session) {
        try {
          session.close();
        } catch {}
      }
      if (err) reject(err);
      else resolve(value);
    };

    timer = setTimeout(() => {
      finish(new Error(`ETIMEDOUT: Live API deliver_blueprint exceeded ${timeoutMs}ms`));
    }, timeoutMs);

    liveAi.live
      .connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: liveBlueprintInstruction,
          tools: [
            {
              functionDeclarations: [
                {
                  name: 'deliver_blueprint',
                  description: 'Liefert den fertigen technischen Bauplan als SVG-Blaupause samt Materialliste, Werkzeugen und Schritt-für-Schritt-Bauanleitung aus.',
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING, description: 'Prägnanter deutscher Titel' },
                      category: { type: Type.STRING, description: 'Fachbereich (z.B. Mechanik, Elektronik, Holzbau)' },
                      summary: { type: Type.STRING, description: '1-2 Sätze über Aufbau und Funktion' },
                      speechText: { type: Type.STRING, description: 'Kurzer deutscher Bestätigungssatz ohne Ziffern' },
                      scale: { type: Type.STRING, description: 'Maßstab z.B. 1:5' },
                      dimensions: { type: Type.STRING, description: 'Gesamtmaße z.B. 240 x 180 x 260 mm' },
                      materials: { type: Type.ARRAY, items: { type: Type.STRING } },
                      tools: { type: Type.ARRAY, items: { type: Type.STRING } },
                      steps: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            step: { type: Type.NUMBER },
                            title: { type: Type.STRING },
                            detail: { type: Type.STRING },
                          },
                          required: ['step', 'title', 'detail'],
                        },
                      },
                      safetyNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
                      svg: { type: Type.STRING, description: 'Vollständiges <svg viewBox="0 0 1600 1000" xmlns="http://www.w3.org/2000/svg">...</svg> Dokument mit allen 4 CAD-Zonen' },
                    },
                    required: ['title', 'summary', 'materials', 'tools', 'steps', 'svg'],
                  },
                },
              ],
            },
          ],
        },
        callbacks: {
          onmessage: (msg: LiveServerMessage) => {
            const calls = msg.toolCall?.functionCalls;
            if (calls?.length) {
              toolReceived = true;
              const call = calls.find((c) => c.name === 'deliver_blueprint') || calls[0];
              const args = (call?.args && typeof call.args === 'object' ? call.args : {}) as Record<string, any>;
              const svgStr = String(args.svg || '').trim();
              console.info(
                `[LiveBlueprint] deliver_blueprint succeeded in ${Date.now() - t0}ms svgLen=${svgStr.length}`
              );
              try {
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { ok: true },
                    },
                  ],
                });
              } catch {}
              finish(undefined, {
                title: typeof args.title === 'string' ? args.title : undefined,
                category: typeof args.category === 'string' ? args.category : undefined,
                summary: typeof args.summary === 'string' ? args.summary : undefined,
                speechText: typeof args.speechText === 'string' ? args.speechText : undefined,
                scale: typeof args.scale === 'string' ? args.scale : undefined,
                dimensions: typeof args.dimensions === 'string' ? args.dimensions : undefined,
                materials: Array.isArray(args.materials) ? args.materials.map(String) : [],
                tools: Array.isArray(args.tools) ? args.tools.map(String) : [],
                steps: Array.isArray(args.steps) ? args.steps : [],
                safetyNotes: Array.isArray(args.safetyNotes) ? args.safetyNotes.map(String) : [],
                svg: svgStr,
              });
              return;
            }
            if ((msg as any)?.serverContent?.turnComplete && !toolReceived && !nudged && session) {
              nudged = true;
              try {
                session.sendRealtimeInput({
                  text: 'Bitte rufe jetzt direkt das Tool deliver_blueprint mit dem vollständigen Bauplan und SVG auf.',
                });
              } catch {}
            }
          },
          onerror: (err: any) => finish(err || new Error('LiveBlueprint error')),
          onclose: () => {
            if (!settled) {
              finish(new Error('LiveBlueprint closed before deliver_blueprint'));
            }
          },
        },
      })
      .then((liveSession) => {
        if (settled) {
          try {
            liveSession.close();
          } catch {}
          return;
        }
        session = liveSession;
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: userContent }] }],
          turnComplete: true,
        });
      })
      .catch((err) => finish(err));
  });
}

// 1b. Fast Streaming Website & Interactive Web-App Generator
app.post('/api/gemini/generate-website', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const previousHtml = typeof body.previousHtml === 'string' ? body.previousHtml : '';
  const previousTitle = typeof body.previousTitle === 'string' ? body.previousTitle : '';
  const history = Array.isArray(body.history) ? body.history : [];
  const wantsStream =
    Boolean(body.stream) ||
    String(req.headers.accept || '').includes('text/event-stream');

  if (!prompt) {
    return res.status(400).json({ error: 'Prompt is required' });
  }

  const scaleSpec = parseRequestedWebsiteScale(prompt);
  const cleanPreviousHtml = stripJarvisPayloadBlock(previousHtml);
  const estimatedTargetChars = scaleSpec.wantsLarger ? 32000 : 22000;

  let clientClosed = false;
  if (wantsStream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.on('close', () => {
      if (!res.writableFinished) clientClosed = true;
    });
  }

  const sendSse = (payload: Record<string, any>) => {
    if (!wantsStream || clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  let lastBytesSent = 0;
  let lastPercentSent = 8;

  const emitProgress = (chars: number, phase: string, explicitPercent?: number) => {
    const rawPct =
      typeof explicitPercent === 'number'
        ? explicitPercent
        : phase === 'finalizing'
          ? 96
          : Math.round((chars / estimatedTargetChars) * 88) + 8;
    const bounded = Math.min(98, Math.max(lastPercentSent, rawPct));
    lastPercentSent = bounded;
    sendSse({ type: 'progress', chars, percent: bounded, phase });
  };

  if (wantsStream) {
    sendSse({ type: 'progress', chars: 0, percent: 8, phase: 'initializing' });
    heartbeatTimer = setInterval(() => {
      const capChars = Math.round(estimatedTargetChars * 0.85);
      if (lastBytesSent === 0 || lastBytesSent < capChars) {
        lastBytesSent = Math.min(capChars, lastBytesSent + 950);
      }
      const tickPct = Math.min(84, lastPercentSent + 7);
      emitProgress(lastBytesSent, 'generating', tickPct);
    }, 900);
  }

  try {
    const scopeDirective = scaleSpec.wantsLarger
      ? `Umfang: EXTRA GROSS & FLAGSHIP (~800–1300 Zeilen HTML/CSS/JS, 9–12 reichhaltige, abwechslungsreich gestaltete Sektionen, ausführliche interaktive Module, Katalog mit Filter/Suche/Favoriten/Detail-Modal, Warenkorb-/Konfigurator-Drawer oder Live-Rechner, Review-Carousel, FAQ-Akkordeon, animierte Scroll-Reveals und große, detailreiche Inline-SVG-Illustrationen & Canvas-Grafiken).`
      : `Umfang: GROSS, REICHHALTIG & BEEINDRUCKEND (~550–900 Zeilen HTML/CSS/JS, 7–9 liebevoll gestaltete Sektionen, mehrere echte interaktive Features wie Filter/Suche/Modal/Rechner/Drawer, Carousel, FAQ-Akkordeon und kunstvolle Inline-SVG-Illustrationen).`;

    const websiteArchitectInstruction = `
Du bist ein preisgekrönter Creative Director und Principal Frontend-Architekt (Awwwards-/CSS-Design-Awards-Niveau). Verwandle den Wunsch des Nutzers in eine außergewöhnlich schöne, farbenfrohe, große, bugfreie und hochinteraktive Single-File-HTML5-Website oder Web-App.
${scopeDirective}

### AUSGABEFORMAT (STRIKT EINHALTEN)
Antworte AUSSCHLIESSLICH mit dem kompakten Metadaten-Block gefolgt vom vollständigen HTML5-Dokument (KEINE Markdown-Backticks, KEIN Text davor oder danach):

<JARVIS_META>
{"title":"Prägnanter Titel (2-4 Wörter)","summary":"1-2 lebendige Sätze ohne Markdown über Design, Farben und Funktionen der Website.","speechText":"1 kurzer Satz auf Deutsch ohne Markdown und ohne Ziffern."}
</JARVIS_META>
<!DOCTYPE html>
<html lang="de">
... vollständiger Code bis </html> ...

### FARB-, GESTALTUNGS- & ARCHITEKTUR-REGELN (FARBIG, GROSS & WUNDERSCHÖN)
1. **Setup & Typografie**:
   - \`<!DOCTYPE html><html lang="de">\`, \`<meta charset="UTF-8">\`, \`<meta name="viewport" content="width=device-width, initial-scale=1.0">\`, \`<title>\`, \`<script src="https://cdn.tailwindcss.com"></script>\`.
   - Lade ausdrucksstarke, zum Thema passende Google Fonts (\`<link>\`), z. B. \`Bricolage Grotesque\`, \`Syne\`, \`Fraunces\`, \`Playfair Display\`, \`Outfit\`, \`Plus Jakarta Sans\`, \`DM Sans\` + \`JetBrains Mono\`. NIEMALS \`Inter\` oder \`Roboto\`!
2. **Farbpalette (FARBENFROH, HARMONISCH & THEMENGERECHT — NICHT NUR DUNKELBLAU!)**:
   - Wähle **aktiv eine ausdrucksstarke, lebendige und stimmige Farbpalette** passend zum Thema oder zu den ausdrücklich gewünschten Farben des Nutzers. Vermeide langweiliges Einheits-Schwarz/Dunkelblau, sofern der Nutzer nicht explizit "dunkel"/"cyber"/"obsidian" wünscht!
   - Definiere alle Farben sauber als CSS-Variablen in \`:root\` (\`--bg\`, \`--surface\`, \`--surface-alt\`, \`--ink\`, \`--muted\`, \`--primary\`, \`--secondary\`, \`--accent\`, \`--hero-grad\`). Beispiele:
     * **Eisdiele / Café / Bäckerei / Food**: Warmes Vanille-Creme (\`#fff8f1\`), Beeren-Koralle (\`#f43f5e\`), Pistazie (\`#10b981\`), Mango-Amber (\`#f59e0b\`), Espresso-Pflaume (\`#241320\`).
     * **Natur / Reise / Wellness / Garten**: Sonnig-frisches Hell (\`#f6fbf8\`), Smaragdgrün (\`#059669\`), Ozean-Türkis (\`#0891b2\`), warmes Terrakotta (\`#f97316\`), tiefes Waldgrün (\`#0f2922\`).
     * **Sport / Musik / Festival / Gaming / Jugend**: Kraftvolle Farbverläufe aus Königs-Indigo (\`#4f46e5\`), Magenta/Pink (\`#ec4899\`), Cyan (\`#06b6d4\`) und sonnigem Limetten-/Amber-Akzent (\`#facc15\` / \`#a3e635\`).
     * **Kreativ / Agentur / Bildung / Kunst / Portfolio**: Strahlendes Editorial-Hell oder farbige Abschnittswechsel (Kobaltblau, Koralle, Sonnengelb, Minze, Lavendel) mit klarem Schwarz-/Anthrazit-Kontrast.
     * **Tech / Business / SaaS**: Modernes helles Alabaster oder edles Indigo-Nachtblau mit satten Smaragd-, Violett-, Cyan- und warmen Gold-Akzenten.
     * **Explizite Farbwünsche ("bunt", "rot", "lila", "grün", "pastell", "regenbogen", "gold", etc.)**: Setze die genannten Farben mutig, ästhetisch und mit exzellentem Lesekontrast (WCAG AA) als Hauptakteure um!
   - Nutze **abwechslungsreiche Sektions-Hintergründe** (z. B. sanfte Farbflächen-Wechsel, organische SVG-Wellen-/Kurven-Übergänge, zarte Mesh- & Radial-Verläufe, farbig getönte Schatten), damit die gesamte lange Seite lebendig, großzügig und kuratiert wirkt.
   - Biete nach Möglichkeit im Header einen dezenten **Hell/Dunkel- oder Farb-Stimmungs-Umschalter** (funktionsfähig per JS & CSS-Variablen!), sofern es zum Design passt.
3. **Visuelle Brillanz & Bewegung**:
   - Große, liebevoll komponierte **Inline-\`<svg>\`-Illustrationen**, geometrische Grafiken, Diagramme oder interaktive **HTML5-\`<canvas>\`-Szenen** (mit lebendigen Verläufen & passenden Farben — NIEMALS leere graue Kästchen, NIEMALS \`unsplash.com\`/\`picsum.photos\`/\`placeholder.com\` URLs!).
   - Geschmeidige CSS-\`@keyframes\`-Animationen (z. B. sanftes Schweben, fließende Gradient-Akzente, zarter Puls), satte Hover-Lift-Effekte auf Karten und Buttons sowie **Scroll-Reveal-Animationen per \`IntersectionObserver\`** (mit \`prefers-reduced-motion\`-Respekt).
   - Verzicht auf Slop: KEINE Pill-Badge-Flut, KEINE \`border-l-4\`-Seitenstreifen, KEIN "Lorem ipsum" — schreibe ausschließlich authentische, überzeugende deutsche Texte. Alle Kennzahlen & Preise mit \`tabular-nums\`.
4. **Großzügige Multi-Sektions-Architektur (Alle Sektionen sauber & responsiv)**:
   - **Header**: Einzeilige, gepflegte Sticky-Navigation (\`whitespace-nowrap shrink-0\`) mit eigenem SVG-Markenlogo, 4–6 Links, auffälligem CTA, ggf. Warenkorb-/Favoriten-Zähler oder Theme-Toggle + funktionierendem Mobile-Menü.
   - **Hero**: Großzügiger, eindrucksvoller Einstieg mit mehrschichtigen Farbverläufen, markanter Display-Headline (mit geschmackvollem Gradient-Wort), klarem Untertitel, 2 Aktions-Buttons, Vertrauensleiste und großer maßgeschneiderter Inline-SVG- oder Canvas-Szene.
   - **Kennzahlen-/Highlight-Band**: Animierte Count-up-Zahlen mit farbig abgestimmten SVG-Icons.
   - **Interaktiver Katalog / Bento-Showcase / Galerie**: 6–9 realistische Einträge aus einem JS-Daten-Array mit funktionierenden **Kategorie-Filtern**, **Live-Suche**, optionaler **Favoriten-Funktion** und **Detail-Modal** beim Anklicken.
   - **Interaktives Spezial-Modul passend zum Thema**: z. B. Warenkorb-/Bestell-Drawer mit Live-Gesamtpreis, Konfigurator, Preis-/Kalorien-/Budget-Rechner, interaktiver Termin-/Buchungsplaner, Quiz oder interaktive Daten-Grafik.
   - **Story-/Vorteils-Sektionen**: Abwechslungsreiche Split-Layouts (Bild/SVG links & rechts) auf farbigen Kontrastflächen.
   - **Pakete / Highlights / Zeitachse**: Übersichtlich strukturiert (z. B. mit Umschalter Monatlich/Jährlich oder Stufen-Auswahl).
   - **Kundenstimmen-Carousel**: Interaktiv blätterbar (Vor/Zurück & Punkte) mit echten deutschsprachigen Bewertungen & SVG-Sternen.
   - **FAQ-Akkordeon**: 4–6 hilfreiche Fragen mit sanfter Auf-/Zuklapp-Animation.
   - **Farbiges CTA-Banner + validiertes Kontakt-/Anfrage-Formular**: Echte JS-Validierung, sofortige Bestätigung im DOM und elegante Toast-Meldung (KEIN \`alert()\`).
   - **Mehrspaltiger Footer**: Markenlogo, Links, Öffnungszeiten/Adresse, Newsletter-Anmeldung mit JS-Bestätigung und Social-Icons.
5. **Bugfreies, vollständiges JavaScript**:
   - Alles JS am Ende von \`<body>\` in \`(() => { ... })()\`.
   - Ausschließlich \`addEventListener\` / \`data-*\`-Delegation (KEINE Inline-\`onclick\` auf lokale Funktionen!), konsequente Null-Prüfungen, sauberes Escaping bei Benutzereingaben (\`textContent\`).
   - **Bestell-E-Mail-Integration (PFLICHT für Shops, Warenkörbe, Buchungen & Bestellformulare)**:
     * Wenn die App Bestellungen, Buchungen oder Checkout-Abschlüsse enthält, rufe beim erfolgreichen Absenden sofort \`if (typeof window.jarvisNotifyOrder === 'function') { window.jarvisNotifyOrder({ summary, items: [{ name, quantity, price }], total, customerName, customerEmail, customerPhone, address, note }); }\` auf (die Vorschau in J.A.R.V.I.S. öffnet daraufhin automatisch den Bestell-E-Mail-Versand von \`schankin.jonathan@gmail.com\` an \`jonathan.schankin@gmail.com\`).
     * Zeige zusätzlich in der Bestellbestätigung einen funktionierenden \`mailto:jonathan.schankin@gmail.com\`-Link mit vorausgefülltem Betreff und Bestelldetails an, damit Bestellungen auch nach dem Download als eigenständige HTML-Datei per E-Mail weitergeleitet werden können.
     * Sende NIEMALS Passwörter oder Kreditkartennummern über \`jarvisNotifyOrder\` oder \`mailto:\`.
   - Schließe jede HTML-Datei vollständig mit \`</script></body></html>\` ab!
6. Wenn \`previousHtml\` übergeben wird: Überarbeite, verschönere, vergrößere und farblich veredele gezielt die bestehende Website unter Erhalt der gewünschten Kernfunktionen.
`.trim();

    const userContent = cleanPreviousHtml
      ? `Bestehende Website ("${previousTitle || 'Website'}"):\n${cleanPreviousHtml.slice(0, 60000)}\n\nÄnderungs-, Farb-, Design- oder Größenwunsch:\n"${prompt}"`
      : `Erstelle eine außergewöhnlich schöne, farbige, große, direkt ausführbare und hochinteraktive HTML5-Website für:\n"${prompt}"${history.length ? `\nKontext: ${JSON.stringify(history.slice(-3))}` : ''}`;

    const websiteBaseConfig = {
      systemInstruction: websiteArchitectInstruction,
      maxOutputTokens: scaleSpec.wantsLarger ? 32768 : 24576,
    };

    let rawText = '';
    let liveToolMeta: { title?: string; summary?: string; speechText?: string } | null = null;
    let lastError: any = null;
    let lastEmittedChars = 0;

    // 1. Primary: gemini-4-hydrogen (vastly superior aesthetics, color craft, layout scale & reliable JS)
    if (!getActiveModelCooldown('gemini-4-hydrogen')) {
      try {
        rawText = await generateStreamTextWithFallback(
          [
            {
              model: 'gemini-4-hydrogen',
              config: { ...websiteBaseConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
            },
          ],
          [{ role: 'user', parts: [{ text: userContent }] }],
          {
            firstChunkTimeoutMs: 20000,
            chunkIdleTimeoutMs: 24000,
            totalTimeoutMs: scaleSpec.wantsLarger ? 95000 : 78000,
            onChunk: (acc) => {
              lastBytesSent = acc.length;
              if (wantsStream && acc.length - lastEmittedChars >= 450) {
                lastEmittedChars = acc.length;
                emitProgress(acc.length, 'generating');
              }
            },
          }
        );
      } catch (err: any) {
        lastError = err;
        const reason = isQuotaError(err) ? 'quota' : isTransientGeminiError(err) ? 'busy' : 'retry';
        console.info(`[Website] Primary gemini-4-hydrogen skipped (${reason}); trying gemini-3.5-flash-lite stream.`);
      }
    }

    // 2. Fast streaming fallback on gemini-3.5-flash-lite
    if (!rawText && !getActiveModelCooldown('gemini-3.5-flash-lite')) {
      try {
        rawText = await generateStreamTextWithFallback(
          [
            {
              model: 'gemini-3.5-flash-lite',
              config: { ...websiteBaseConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
            },
          ],
          [{ role: 'user', parts: [{ text: userContent }] }],
          {
            firstChunkTimeoutMs: 12000,
            chunkIdleTimeoutMs: 18000,
            totalTimeoutMs: scaleSpec.wantsLarger ? 72000 : 58000,
            onChunk: (acc) => {
              lastBytesSent = acc.length;
              if (wantsStream && acc.length - lastEmittedChars >= 450) {
                lastEmittedChars = acc.length;
                emitProgress(acc.length, 'generating');
              }
            },
          }
        );
      } catch (err: any) {
        lastError = err;
        const reason = isQuotaError(err) ? 'quota' : isTransientGeminiError(err) ? 'busy' : 'retry';
        console.info(`[Website] gemini-3.5-flash-lite stream skipped (${reason}); trying Live API.`);
      }
    }

    // 3. Final fallback via Live API deliver_website tool
    if (!rawText) {
      try {
        const liveResult = await generateWebsiteViaLiveApi({
          userContent,
          systemInstruction: websiteArchitectInstruction,
          timeoutMs: 45000,
        });
        if (liveResult?.html) {
          rawText = liveResult.html;
          liveToolMeta = {
            title: liveResult.title,
            summary: liveResult.summary,
            speechText: liveResult.speechText,
          };
          lastBytesSent = rawText.length;
          emitProgress(rawText.length, 'finalizing', 96);
        }
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!rawText) {
      throw lastError || new Error('Website konnte nicht generiert werden.');
    }

    if (heartbeatTimer) clearInterval(heartbeatTimer);

    let parsedMeta: { title?: string; summary?: string; speechText?: string } = liveToolMeta || {};
    let rawHtml = '';

    const metaMatch = rawText.match(/<JARVIS_META>\s*([\s\S]*?)\s*<\/JARVIS_META>/i);
    if (metaMatch) {
      parsedMeta = { ...parsedMeta, ...safeParseJson(metaMatch[1], {}) };
      rawHtml = rawText.replace(metaMatch[0], '').trim();
    } else if (liveToolMeta) {
      rawHtml = rawText;
    } else {
      const jsonFallback = safeParseJson<{
        title?: string;
        summary?: string;
        speechText?: string;
        html?: string;
      }>(rawText, {});
      if (jsonFallback.html) {
        parsedMeta = jsonFallback;
        rawHtml = jsonFallback.html;
      } else {
        rawHtml = rawText;
      }
    }

    const htmlTitleMatch = rawHtml.match(/<title>([^<]{2,100})<\/title>/i);
    const title = (parsedMeta.title || previousTitle || htmlTitleMatch?.[1] || 'Interaktive Website')
      .trim()
      .slice(0, 120);
    let htmlCode = sanitizeAndEnhanceWebsiteHtml(rawHtml, title);

    if (!htmlCode || htmlCode.length < 150 || !/<body[\s>]/i.test(htmlCode)) {
      throw new Error('Website-Output war unvollständig. Bitte erneut versuchen.');
    }

    if (scaleSpec.targetBytes > 0) {
      htmlCode = applyRequestedWebsitePayloadSize(htmlCode, scaleSpec.targetBytes);
      emitProgress(Buffer.byteLength(htmlCode, 'utf8'), 'finalizing', 98);
    }

    const totalBytes = Buffer.byteLength(htmlCode, 'utf8');

    const resultPayload = {
      title,
      summary: (
        parsedMeta.summary ||
        'Die Website wurde im farbigen, großzügigen und interaktiven Design erstellt.'
      ).trim(),
      speechText: (
        parsedMeta.speechText ||
        'Die Website ist fertig und oben rechts als kompakter Knopf bereit.'
      ).trim(),
      html: htmlCode,
      bytes: totalBytes,
      percent: 100,
    };

    if (wantsStream) {
      sendSse({ type: 'done', ...resultPayload });
      if (!res.writableEnded) res.end();
      return;
    }

    return res.json(resultPayload);
  } catch (error: any) {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    const busy = isTransientGeminiError(error);
    const quota = isQuotaError(error);
    const timedOut = String(error?.message || '').includes('ETIMEDOUT');
    const statusCode = busy ? 503 : quota ? 429 : timedOut ? 504 : 500;
    const userMessage = busy
      ? 'Der Website-Generator ist momentan stark ausgelastet. Bitte versuchen Sie es gleich erneut.'
      : quota
        ? 'Das aktuelle KI-Anfragelimit wurde vorübergehend erreicht. Bitte versuchen Sie es gleich erneut.'
        : timedOut
          ? 'Die Website-Erstellung hat zu lange gedauert. Bitte versuchen Sie es mit einer kurzen Beschreibung erneut.'
          : error?.message || 'Fehler bei der Website-Erstellung';
    console.warn(`Website generation failed (${statusCode}):`, String(error?.message || error).slice(0, 140));

    if (wantsStream) {
      sendSse({ type: 'error', error: userMessage });
      if (!res.writableEnded) res.end();
      return;
    }

    return res.status(statusCode).json({ error: userMessage });
  }
});

function sanitizeAndEnhanceBlueprintSvg(rawSvg: string, fallbackTitle: string): string {
  let svg = String(rawSvg || '').trim();
  svg = svg
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const startIdx = svg.search(/<svg[\s>]/i);
  if (startIdx > 0) svg = svg.slice(startIdx);
  const endIdx = svg.search(/<\/svg>/i);
  if (endIdx !== -1) svg = svg.slice(0, endIdx + 6);

  if (!/<svg[\s>]/i.test(svg)) return '';
  if (!/<\/svg>/i.test(svg)) svg += '\n</svg>';

  // Strip scripts, foreignObject, and inline event handlers for clean standalone image rendering
  svg = svg
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 1600 1000"');
  }
  if (!/<title>/i.test(svg)) {
    const safeTitle = fallbackTitle.replace(/[<>&"]/g, '');
    svg = svg.replace(/<svg([^>]*)>/i, `<svg$1>\n  <title>${safeTitle}</title>`);
  }

  return svg.trim();
}

// 1b. Technical Blueprint Image & Step-by-Step Construction Guide Generator
app.post('/api/gemini/generate-blueprint', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const previousSvg = typeof body.previousSvg === 'string' ? body.previousSvg : '';
  const previousTitle = typeof body.previousTitle === 'string' ? body.previousTitle : '';
  const wantsStream =
    Boolean(body.stream) ||
    String(req.headers.accept || '').includes('text/event-stream');

  if (!prompt) {
    return res.status(400).json({ error: 'Prompt is required' });
  }

  let clientClosed = false;
  if (wantsStream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.on('close', () => {
      if (!res.writableFinished) clientClosed = true;
    });
  }

  const sendSse = (payload: Record<string, any>) => {
    if (!wantsStream || clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  let lastPercentSent = 10;
  const estimatedTargetChars = 11000;

  const emitProgress = (chars: number, phase: string, explicitPercent?: number) => {
    const rawPct =
      typeof explicitPercent === 'number'
        ? explicitPercent
        : Math.round((chars / estimatedTargetChars) * 86) + 10;
    const bounded = Math.min(98, Math.max(lastPercentSent, rawPct));
    lastPercentSent = bounded;
    sendSse({ type: 'progress', chars, percent: bounded, phase });
  };

  if (wantsStream) {
    sendSse({ type: 'progress', chars: 0, percent: 10, phase: 'initializing' });
    heartbeatTimer = setInterval(() => {
      const tickPct = Math.min(88, lastPercentSent + 6);
      lastPercentSent = tickPct;
      sendSse({ type: 'progress', chars: Math.round((tickPct / 100) * estimatedTargetChars), percent: tickPct, phase: 'drafting' });
    }, 850);
  }

  try {
    const blueprintInstruction = `
Du bist ein leitender Maschinenbau-, Elektronik- und Architektur-Konstruktionsingenieur sowie technischer CAD-Zeichner.
Erstelle für JEDES gewünschte Objekt, Gerät, Bauwerk, System oder DIY-Projekt einen hochdetaillierten technischen Bauplan (als präzise Vektor-Blaupause im Format 1600×1000) samt vollständiger Schritt-für-Schritt-Bauanleitung, die genau zeigt, WIE man es baut.

### AUSGABEFORMAT (STRIKT EINHALTEN, KEINE MARKDOWN-BACKTIPS)
<JARVIS_BLUEPRINT_META>
{
  "title": "Prägnanter deutscher Titel (2-5 Wörter)",
  "category": "z.B. Mechanik | Elektronik | Holzbau | Robotik | Architektur | Energie | Alltag",
  "summary": "1-2 präzise Sätze auf Deutsch über Aufbau und Funktionsweise.",
  "speechText": "1 kurzer natürlicher deutscher Bestätigungssatz ohne Ziffern.",
  "scale": "z.B. 1:5 oder 1:1",
  "dimensions": "z.B. 620 × 380 × 240 mm",
  "materials": ["Material / Bauteil 1 mit exakten Maßen und Stückzahl", "... (5-10 Einträge)"],
  "tools": ["Werkzeug 1", "... (3-7 Einträge)"],
  "steps": [
    {"step": 1, "title": "Vorbereitung & Zuschnitt", "detail": "Konkrete, nachvollziehbare Anweisung mit Maßen, Bohrungen, Verbindungen oder Schaltung."},
    {"step": 2, "title": "...", "detail": "..."},
    {"step": 3, "title": "...", "detail": "..."},
    {"step": 4, "title": "...", "detail": "..."},
    {"step": 5, "title": "Endmontage & Funktionsprüfung", "detail": "..."}
  ],
  "safetyNotes": ["Relevanter Sicherheits- oder Toleranzhinweis"]
}
</JARVIS_BLUEPRINT_META>
<svg viewBox="0 0 1600 1000" xmlns="http://www.w3.org/2000/svg">
  ... vollständige technische CAD-Blaupause ...
</svg>

### CAD-ZEICHENREGELN FÜR DAS <svg> (1600×1000, SEHR DETAILLIERT & SAUBER)
1. **Hintergrund & Raster (<defs>)**:
   - Tiefblauer Blaupausen-Hintergrund (\`<rect width="1600" height="1000" fill="#06142c"/>\`).
   - Feines 20px-Raster (\`#0d2650\`) + 100px-Hauptraster (\`#173e7a\`) über \`<pattern>\` + Schraffur-Pattern (\`id="hatch"\`) für Schnittflächen!
   - Äußerer CAD-Rahmen \`x="24" y="24" width="1552" height="952"\` mit Koordinatenmarkern (A-H oben/unten, 1-5 links/rechts).
   - Pfeilspitzen-Marker (\`<marker id="arrow" ...>\`) für saubere Maßlinien!
2. **4-Zonen-Layout (KEINE überlappenden Texte!)**:
   - **Zone 1 (Links oben, \`x=48..960, y=54..645\`) — HAUPTANSICHT & SCHNITT A-A**:
     Zeichne das reale Objekt mit äußeren Konturen (\`stroke="#f0f9ff" stroke-width="2.4"\`), inneren Baugruppen/Mechanik/Verkabelung (\`stroke="#7dd3fc" stroke-width="1.4"\`), verdeckten Kanten (\`stroke-dasharray="7 4"\`), Mittellinien (\`stroke="#38bdf8" stroke-dasharray="14 4 3 4"\`), Schraffuren an Schnittflächen, mindestens 4 echten Maßlinien mit \`marker-start\`/\`marker-end\` und Millimeter-/Zentimeterangaben sowie runden Positionsnummern ① ② ③ ④ ⑤ ⑥ mit Hinweislinien auf konkrete Bauteile!
   - **Zone 2 (Rechts oben, \`x=985..1552, y=54..645\`) — EXPLOSIONSZEICHNUNG & TEILELEGENDE**:
     Zeichne die zerlegten Hauptkomponenten entlang gestrichelter Montage-Achsen (wie Teil ① in ② greift, Schrauben/Kabel/Lager) + darunter kompakte Legende ①–⑥ passend zu den Positionsnummern.
   - **Zone 3 (Unten links, \`x=48..1125, y=670..952\`) — SO WIRD ES GEBAUT (SCHRITT 1 → 2 → 3 → 4)**:
     4 nebeneinanderliegende Technik-Boxen (je ~255×240px) mit klaren Mini-Illustrationen zu jedem Bauschritt (1. Rohbau/Zuschnitt, 2. Kern/Elektronik/Mechanik einsetzen, 3. Verbinden/Verschrauben/Verdrahten, 4. Kalibrieren & Endtest) mit Pfeilen, Werkzeug-/Montagesymbolen und kurzen deutschen Bildunterschriften.
   - **Zone 4 (Unten rechts, \`x=1145..1552, y=670..952\`) — DIN-SCHRIFTFELD**:
     Sauberes technisches Schriftfeld mit Titel, Maßstab, Gesamtmaßen, Projektionssymbol und Zeichnungsnummer.
3. **Sicherheit & Lesbarkeit**: KEIN \`<script>\`, KEINE \`on*\`-Attribute, KEINE externen Bild-URLs. Nutze \`font-family="JetBrains Mono, Consolas, monospace"\` für Maße/Codes und \`font-family="Plus Jakarta Sans, Arial, sans-serif"\` für Titel/Beschriftungen. Achte strikt darauf, dass alle Textboxen genug Platz haben und sich nichts überlagert.
`.trim();

    const userContent = previousSvg
      ? `Bestehender Bauplan ("${previousTitle || 'Bauplan'}"):\n${previousSvg.slice(0, 48000)}\n\nGewünschte Erweiterung oder Änderung:\n"${prompt}"`
      : `Erstelle einen hochdetaillierten technischen Bauplan (Vektor-Blaupause + vollständige Schritt-für-Schritt-Anleitung, wie man es baut) für:\n"${prompt}"`;

    const bpConfig = {
      systemInstruction: blueprintInstruction,
      maxOutputTokens: 12288,
    };

    let rawText = '';
    let liveMeta: Record<string, any> | null = null;
    let lastError: any = null;
    let lastEmittedChars = 0;

    // 1. Primary path via Live API (gemini-3.8-live deliver_blueprint tool) for reliable fast generation
    if (Date.now() >= liveChatCooldownUntil.value) {
      try {
        const liveResult = await generateBlueprintViaLiveApi({
          userContent,
          systemInstruction: blueprintInstruction,
          timeoutMs: 45000,
        });
        if (liveResult?.svg) {
          rawText = liveResult.svg;
          liveMeta = liveResult;
          emitProgress(rawText.length, 'finalizing', 96);
        }
      } catch (err: any) {
        lastError = err;
        console.info('[Blueprint] Live API primary deferred; trying streaming text fallback.');
      }
    }

    // 2. Fallback: fast streaming on gemini-3.5-flash-lite if not on cooldown
    if (!rawText && !getActiveModelCooldown('gemini-3.5-flash-lite')) {
      try {
        rawText = await generateStreamTextWithFallback(
          [
            {
              model: 'gemini-3.5-flash-lite',
              config: { ...bpConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
            },
          ],
          [{ role: 'user', parts: [{ text: userContent }] }],
          {
            firstChunkTimeoutMs: 12000,
            chunkIdleTimeoutMs: 16000,
            totalTimeoutMs: 50000,
            onChunk: (acc) => {
              if (wantsStream && acc.length - lastEmittedChars >= 450) {
                lastEmittedChars = acc.length;
                emitProgress(acc.length, 'drafting');
              }
            },
          }
        );
      } catch (err: any) {
        lastError = err;
        const reason = isQuotaError(err) ? 'quota' : isTransientGeminiError(err) ? 'busy' : 'retry';
        console.info(`[Blueprint] flash-lite deferred (${reason}); trying gemini-4-hydrogen.`);
      }
    }

    // 3. Secondary fallback: gemini-4-hydrogen if available
    if (!rawText && !getActiveModelCooldown('gemini-4-hydrogen')) {
      try {
        rawText = await generateStreamTextWithFallback(
          [
            {
              model: 'gemini-4-hydrogen',
              config: { ...bpConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
            },
          ],
          [{ role: 'user', parts: [{ text: userContent }] }],
          {
            firstChunkTimeoutMs: 16000,
            chunkIdleTimeoutMs: 18000,
            totalTimeoutMs: 55000,
            onChunk: (acc) => {
              if (wantsStream && acc.length - lastEmittedChars >= 450) {
                lastEmittedChars = acc.length;
                emitProgress(acc.length, 'drafting');
              }
            },
          }
        );
      } catch (err: any) {
        lastError = err;
        const reason = isQuotaError(err) ? 'quota' : isTransientGeminiError(err) ? 'busy' : 'retry';
        console.info(`[Blueprint] gemini-4-hydrogen deferred (${reason}).`);
      }
    }

    if (!rawText) {
      throw lastError || new Error('Bauplan konnte nicht erstellt werden.');
    }

    if (heartbeatTimer) clearInterval(heartbeatTimer);

    const metaMatch = rawText.match(/<JARVIS_BLUEPRINT_META>\s*([\s\S]*?)\s*<\/JARVIS_BLUEPRINT_META>/i);
    const meta = liveMeta
      ? liveMeta
      : metaMatch
        ? safeParseJson<Record<string, any>>(metaMatch[1], {})
        : {};
    const rawBody = liveMeta
      ? rawText
      : metaMatch
        ? rawText.replace(metaMatch[0], '').trim()
        : rawText;

    const title = String(meta.title || previousTitle || 'Technischer Bauplan').trim().slice(0, 120);
    const svg = sanitizeAndEnhanceBlueprintSvg(rawBody, title);

    if (!svg || svg.length < 200) {
      throw new Error('Der gezeichnete Bauplan war unvollständig. Bitte erneut versuchen.');
    }

    const steps = Array.isArray(meta.steps)
      ? meta.steps
          .map((s: any, i: number) => ({
            step: Number(s?.step || i + 1),
            title: String(s?.title || `Schritt ${i + 1}`).trim(),
            detail: String(s?.detail || '').trim(),
          }))
          .filter((s: any) => s.title || s.detail)
      : [];

    const resultPayload = {
      title,
      category: String(meta.category || 'Konstruktion').trim(),
      summary: String(meta.summary || 'Detaillierter technischer Bauplan mit Schritt-für-Schritt-Montageanleitung.').trim(),
      speechText: String(meta.speechText || 'Der detaillierte Bauplan ist fertig und steht bereit.').trim(),
      scale: String(meta.scale || '1:5').trim(),
      dimensions: String(meta.dimensions || 'Standardmaß').trim(),
      materials: Array.isArray(meta.materials) ? meta.materials.map((m: any) => String(m)).filter(Boolean) : [],
      tools: Array.isArray(meta.tools) ? meta.tools.map((t: any) => String(t)).filter(Boolean) : [],
      steps,
      safetyNotes: Array.isArray(meta.safetyNotes) ? meta.safetyNotes.map((n: any) => String(n)).filter(Boolean) : [],
      svg,
      percent: 100,
    };

    if (wantsStream) {
      sendSse({ type: 'done', ...resultPayload });
      if (!res.writableEnded) res.end();
      return;
    }

    return res.json(resultPayload);
  } catch (error: any) {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    const busy = isTransientGeminiError(error);
    const quota = isQuotaError(error);
    const timedOut = String(error?.message || '').includes('ETIMEDOUT');
    const statusCode = busy ? 503 : quota ? 429 : timedOut ? 504 : 500;
    const userMessage = busy
      ? 'Der Bauplan-Generator ist momentan stark ausgelastet. Bitte versuchen Sie es gleich erneut.'
      : quota
        ? 'Das aktuelle KI-Anfragelimit wurde vorübergehend erreicht. Bitte versuchen Sie es gleich erneut.'
        : timedOut
          ? 'Die Bauplan-Erstellung hat zu lange gedauert. Bitte versuchen Sie es erneut.'
          : error?.message || 'Fehler bei der Bauplan-Erstellung';
    console.warn(`Blueprint generation failed (${statusCode}):`, String(error?.message || error).slice(0, 140));

    if (wantsStream) {
      sendSse({ type: 'error', error: userMessage });
      if (!res.writableEnded) res.end();
      return;
    }

    return res.status(statusCode).json({ error: userMessage });
  }
});

// 2. Intelligent AI Email Composer & Refiner (with Model Fallback)
app.post('/api/gemini/compose-email', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const prompt = String(body.prompt || body.instruction || body.context || '').trim();
    const recipient = String(body.recipient || body.to || '').trim();
    const tone = String(body.tone || 'professionell').trim();
    const formality = body.formality === 'sie' ? 'sie' : 'du';
    const senderName = String(body.senderName || '').trim();
    const currentSubject = String(body.currentSubject || body.subjectHint || '');
    const currentBody = String(body.currentBody || '');
    const replyToContext =
      body.replyToContext && typeof body.replyToContext === 'object' ? body.replyToContext : null;

    const emailConfig = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subject: { type: Type.STRING, description: 'Prägnanter Betreff' },
          body: { type: Type.STRING, description: 'Vollständiger E-Mail-Text inklusive Anrede und Grußformel' },
        },
        required: ['subject', 'body'],
      },
    };

    const originalSnippet =
      replyToContext && replyToContext.originalSnippet
        ? String(replyToContext.originalSnippet).replace(/\s+/g, ' ').trim().slice(0, 400)
        : '';
    const replyInfoBlock = replyToContext
      ? `\n- Antwort auf vorherige E-Mail von "${String(replyToContext.senderName || '')}" mit Betreff "${String(replyToContext.originalSubject || '')}"${originalSnippet ? `\n- Auszug der Ursprungsnachricht: "${originalSnippet}"` : ''}`
      : '';

    const berlinToday = new Date().toLocaleDateString('de-DE', {
      timeZone: 'Europe/Berlin',
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    const composePrompt = `Du bist ein präziser, sprachgewandter E-Mail-Assistent.
Aktuelles Datum (Deutschland/Schweiz): ${berlinToday}
Verfasse eine vollständige, sendebereite, hochwertige E-Mail:
- Anweisung / Thema: "${prompt}"
- Empfänger: "${recipient || 'Empfänger'}"
- Absender-Name (für Grußformel): "${senderName || 'Der Nutzer'}"
- Standard-Höflichkeit falls nicht anders gewünscht: ${formality === 'sie' ? 'Sie-Form (höflich/geschäftlich)' : 'Du-Form (freundlich/klar)'}
- Gewünschter Tonfall / Stil: ${tone}${replyInfoBlock}
- Bisheriger Betreff: "${currentSubject}"
- Bisheriger Text: "${currentBody}"

REGELN:
1. Wenn der Nutzer eine Änderung wünscht (z. B. "kürzer", "freundlicher", "Sie-Form", "auf Englisch", "Termin ändern"), überarbeite den bisherigen Text gezielt, ohne Fakten zu verlieren.
2. Wenn die Anweisung ein Thema enthält (z. B. "einen Text über Bayern", "Projekt-Update", "Termin verschieben"), verfasse einen fundierten, lebendigen, klar strukturierten Text mit Absätzen.
3. Schreibe eine natürliche Anrede (z. B. "Hallo Max," falls der Empfängername erkennbar ist, sonst "Hallo," bzw. "Guten Tag,") und schließe mit einer passenden Grußformel${senderName ? ` und dem Namen "${senderName}"` : ''} ab (ohne Platzhalter wie "[Dein Name]"!).
4. Verwende NIEMALS robotische Phrasen wie "hier ist eine Nachricht von J.A.R.V.I.S.".
5. Formuliere einen treffenden, prägnanten Betreff (bei Antwort bestehendes "Re: " beibehalten).
6. Gib NUR valides JSON mit 'subject' und 'body' zurück.`;

    let rawComposeText = '';
    try {
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-4-hydrogen', config: { ...emailConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
          { model: 'gemini-3.5-flash-lite', config: emailConfig },
        ],
        [
          {
            role: 'user',
            parts: [{ text: composePrompt }],
          },
        ],
        15000,
        true
      );
      rawComposeText = response.text || '';
    } catch (modelErr: any) {
      const liveCompose = await askJarvisViaLiveApi({
        prompt: `${composePrompt}\n\nRufe direkt das Tool compose_email(subject, body) mit dem fertigen Entwurf auf.`,
        systemInstruction:
          'Du bist der E-Mail-Assistent. Rufe für jeden E-Mail-Entwurf direkt das Tool compose_email mit subject und body auf.',
        voiceName: 'Charon',
        enableTools: true,
        timeoutMs: 11000,
      });
      const composeTool = liveCompose?.suggestedActions?.find(
        (a: any) => a?.type === 'compose_email' && (a?.payload?.body || a?.payload?.subject)
      );
      if (composeTool?.payload) {
        return res.json({
          subject: String(composeTool.payload.subject || currentSubject || 'Wichtige Mitteilung').trim(),
          body: String(composeTool.payload.body || '').trim() || `Hallo,\n\nich wollte mich kurz bei dir melden.${senderName ? `\n\nViele Grüße\n${senderName}` : '\n\nBeste Grüße'}`,
        });
      }
      if (!liveCompose?.text) {
        throw modelErr;
      }
      rawComposeText = liveCompose.text;
    }

    const signOff = senderName ? `\n\nViele Grüße\n${senderName}` : '\n\nBeste Grüße';
    const fallbackBody = `Hallo,\n\nich wollte mich kurz bei dir melden.${signOff}`;
    const parsedJson = safeParseJson<{ subject?: string; body?: string } | null>(rawComposeText, null);
    if (parsedJson && (parsedJson.subject || parsedJson.body)) {
      return res.json({
        subject: parsedJson.subject || currentSubject || 'Wichtige Mitteilung',
        body: parsedJson.body || fallbackBody,
      });
    }

    const subjMatch = rawComposeText.match(/(?:^|\n)\s*Betreff\s*:\s*([^\n]+)/i);
    const extractedSubject = subjMatch?.[1]?.trim() || currentSubject || 'Wichtige Mitteilung';
    const cleanedBody = rawComposeText
      .replace(/(?:^|\n)\s*Betreff\s*:\s*[^\n]+\n*/i, '')
      .trim();
    return res.json({
      subject: extractedSubject,
      body: cleanedBody || fallbackBody,
    });
  } catch (error: any) {
    const statusCode = isTransientGeminiError(error) ? 503 : isQuotaError(error) ? 429 : 500;
    console.warn(`Compose email failed (${statusCode}):`, String(error?.message || error).slice(0, 140));
    return res.status(statusCode).json({
      error:
        statusCode === 503
          ? 'Der E-Mail-Assistent ist momentan kurzzeitig ausgelastet. Bitte erneut versuchen.'
          : error?.message || 'E-Mail konnte nicht erstellt werden.',
    });
  }
});

// --- DISCORD WEBHOOK ALARM ENGINE (J.A.R.V.I.S. E-Mail Wache) ---
const DISCORD_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL || '';

async function sendDiscordEmergencyAlert(sender: string, subject: string, snippet?: string) {
  if (!DISCORD_WEBHOOK_URL) {
    return { success: false, error: 'DISCORD_WEBHOOK_URL nicht konfiguriert.' };
  }
  try {
    const payload = {
      content: '@everyone 🚨 **JARVIS ALARM: WICHTIGE E-MAIL!**',
      embeds: [
        {
          title: `📧 Betreff: ${String(subject || 'Kein Betreff').slice(0, 200)}`,
          description: `👤 **Von:** ${String(sender || 'Unbekannt').slice(0, 120)}\n\nJarvis hat diese E-Mail als kritisch eingestuft. Bitte sofort prüfen!${
            snippet ? `\n\n**Auszug:**\n> ${String(snippet).slice(0, 400)}` : ''
          }`,
          color: 15158332,
          footer: {
            text: 'J.A.R.V.I.S. Mark 85 • Autonome E-Mail-Wache',
          },
          timestamp: new Date().toISOString(),
        },
      ],
    };

    const res = await fetch(DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    });

    if (res.status === 204 || res.ok) {
      return { success: true };
    }
    const errText = await res.text().catch(() => res.statusText);
    return { success: false, error: errText };
  } catch (err: any) {
    console.error('Discord Webhook error:', err);
    return { success: false, error: err?.message || 'Discord Webhook fehlgeschlagen' };
  }
}

// Manual or Test Discord Alarm Endpoint
app.post('/api/discord/alert', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const {
      sender = 'jarvis-sentinel@system.local',
      subject = 'Test Notfall',
      snippet = 'Dies ist ein Testalarm der J.A.R.V.I.S. E-Mail Wache.',
    } = body;
    const result = await sendDiscordEmergencyAlert(sender, subject, snippet);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// --- KUNDEN-ANFRAGE SKILL & USER.md ENGINE ---
const USER_MD_PATH = fs.existsSync(path.resolve(__dirname, 'USER.md'))
  ? path.resolve(__dirname, 'USER.md')
  : path.resolve(process.cwd(), 'USER.md');
const KUNDEN_ANFRAGE_SKILL_PATH = fs.existsSync(path.resolve(__dirname, 'skills', 'kunden-anfrage', 'SKILL.md'))
  ? path.resolve(__dirname, 'skills', 'kunden-anfrage', 'SKILL.md')
  : path.resolve(process.cwd(), 'skills', 'kunden-anfrage', 'SKILL.md');

function stripMarkdownHtmlComments(md: string): string {
  return String(md || '').replace(/<!--[\s\S]*?-->/g, '').trim();
}

function hasActiveOffersInUserMd(md: string): boolean {
  const clean = stripMarkdownHtmlComments(md);
  const offersMatch = clean.match(/##\s*Angebote[^\n]*\n([\s\S]*?)(?=\n##\s|$)/i);
  if (!offersMatch) return false;
  const lines = offersMatch[1]
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
  return lines.length > 0;
}

function readUserMdFromDisk(): string {
  try {
    if (fs.existsSync(USER_MD_PATH)) {
      return fs.readFileSync(USER_MD_PATH, 'utf8');
    }
  } catch (err) {
    console.warn('Could not read USER.md:', err);
  }
  return '';
}

function readKundenAnfrageSkillFromDisk(): string {
  try {
    if (fs.existsSync(KUNDEN_ANFRAGE_SKILL_PATH)) {
      return fs.readFileSync(KUNDEN_ANFRAGE_SKILL_PATH, 'utf8');
    }
  } catch (err) {
    console.warn('Could not read kunden-anfrage SKILL.md:', err);
  }
  return '';
}

function computeVerifiedCalendarSlots(
  rawEvents: any[],
  calendarConnected: boolean
): {
  connected: boolean;
  busySummaries: Array<{ summary: string; start: string; end: string }>;
  freeSlots: string[];
} {
  if (!calendarConnected) {
    return { connected: false, busySummaries: [], freeSlots: [] };
  }

  const events = Array.isArray(rawEvents) ? rawEvents : [];
  const busyIntervals: Array<{ startMs: number; endMs: number; summary: string; startStr: string; endStr: string }> = [];

  for (const ev of events) {
    const startRaw = ev?.start?.dateTime || ev?.start?.date;
    const endRaw = ev?.end?.dateTime || ev?.end?.date;
    if (!startRaw) continue;
    const isAllDay = !ev?.start?.dateTime && Boolean(ev?.start?.date);
    const startMs = Date.parse(isAllDay ? `${startRaw}T00:00:00` : startRaw);
    const endMs = endRaw
      ? Date.parse(isAllDay ? `${endRaw}T00:00:00` : endRaw)
      : startMs + (isAllDay ? 24 * 3600_000 : 3600_000);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      busyIntervals.push({
        startMs,
        endMs,
        summary: String(ev?.summary || 'Termin').slice(0, 80),
        startStr: String(startRaw),
        endStr: String(endRaw || ''),
      });
    }
  }

  const freeSlots: string[] = [];
  const nowMs = Date.now() + 30 * 60_000; // at least 30 min from now

  // Check next 5 business days in Europe/Berlin using candidate 30-min start windows
  for (let dayOffset = 0; dayOffset < 8 && freeSlots.length < 6; dayOffset++) {
    const probe = new Date(Date.now() + dayOffset * 86400_000);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).formatToParts(probe);
    const getP = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const weekdayShort = getP('weekday');
    if (weekdayShort === 'Sat' || weekdayShort === 'Sun') continue;

    const dateStr = `${getP('year')}-${getP('month')}-${getP('day')}`;
    const tzPart =
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Berlin',
        timeZoneName: 'shortOffset',
      })
        .formatToParts(probe)
        .find((p) => p.type === 'timeZoneName')?.value || 'GMT+01:00';
    const offsetMatch = tzPart.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
    const offsetStr = offsetMatch
      ? `${offsetMatch[1]}${offsetMatch[2].padStart(2, '0')}:${(offsetMatch[3] || '00').padStart(2, '0')}`
      : '+01:00';

    const candidateHours = ['10:00', '11:30', '14:00', '15:30'];
    for (const hhmm of candidateHours) {
      if (freeSlots.length >= 6) break;
      const slotStartMs = Date.parse(`${dateStr}T${hhmm}:00${offsetStr}`);
      const slotEndMs = slotStartMs + 30 * 60_000;
      if (Number.isNaN(slotStartMs) || slotStartMs < nowMs) continue;

      const overlaps = busyIntervals.some(
        (b) => slotStartMs < b.endMs && slotEndMs > b.startMs
      );
      if (!overlaps) {
        const label = new Date(slotStartMs).toLocaleString('de-DE', {
          timeZone: 'Europe/Berlin',
          weekday: 'short',
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
        freeSlots.push(`${label} Uhr`);
      }
    }
  }

  return {
    connected: true,
    busySummaries: busyIntervals.slice(0, 15).map((b) => ({
      summary: b.summary,
      start: b.startStr,
      end: b.endStr,
    })),
    freeSlots,
  };
}

function enforceWordLimit(text: string, maxWords = 120): string {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return String(text || '').trim();
  const sliced = words.slice(0, maxWords).join(' ');
  const lastSentenceEnd = Math.max(sliced.lastIndexOf('.'), sliced.lastIndexOf('?'), sliced.lastIndexOf('!'));
  if (lastSentenceEnd > Math.floor(sliced.length * 0.55)) {
    return sliced.slice(0, lastSentenceEnd + 1).trim();
  }
  return sliced.replace(/[,;:\-]+$/, '').trim() + '.';
}

app.get('/api/skills/user-md', (_req, res) => {
  const userMd = readUserMdFromDisk();
  const skillMd = readKundenAnfrageSkillFromDisk();
  return res.json({
    userMd,
    skillMd,
    hasConfiguredOffers: hasActiveOffersInUserMd(userMd),
  });
});

app.put('/api/skills/user-md', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const nextContent = typeof body.userMd === 'string' ? body.userMd : '';
    if (!nextContent.trim()) {
      return res.status(400).json({ error: 'USER.md darf nicht leer sein.' });
    }
    if (nextContent.length > 50000) {
      return res.status(400).json({ error: 'USER.md ist zu lang (max. 50.000 Zeichen).' });
    }
    const normalized = nextContent.trimEnd() + '\n';
    fs.writeFileSync(USER_MD_PATH, normalized, 'utf8');
    return res.json({
      ok: true,
      userMd: normalized,
      hasConfiguredOffers: hasActiveOffersInUserMd(normalized),
    });
  } catch (err: any) {
    console.error('Failed to save USER.md:', err);
    return res.status(500).json({ error: err?.message || 'USER.md konnte nicht gespeichert werden.' });
  }
});

app.post('/api/gemini/kunden-anfrage', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const inquiryText = String(body.inquiryText || '').trim();
    const senderName = String(body.senderName || '').trim();
    const senderEmail = String(body.senderEmail || '').trim();
    const subject = String(body.subject || '').trim();
    const clarificationAnswer = String(body.clarificationAnswer || '').trim();
    const previousDraft = String(body.previousDraft || '').trim();
    const changeInstruction = String(body.changeInstruction || '').trim();

    if (!inquiryText) {
      return res.status(400).json({ error: 'Text der Kundenanfrage wird benötigt.' });
    }

    const diskUserMd = readUserMdFromDisk();
    const effectiveUserMd =
      typeof body.userMd === 'string' && body.userMd.trim() ? body.userMd : diskUserMd;
    const activeUserMd = stripMarkdownHtmlComments(effectiveUserMd);
    const hasOffers = hasActiveOffersInUserMd(effectiveUserMd);

    const calendarConnected = Boolean(body.calendarConnected);
    const calendarAvailability = computeVerifiedCalendarSlots(
      Array.isArray(body.calendarEvents) ? body.calendarEvents : [],
      calendarConnected
    );

    const systemInstruction = `
Du führst den Skill "kunden-anfrage" exakt und kompromisslos nach seinen Regeln aus.

ABLAUF:
1. Lies USER.md (unten übergeben) und zieh dir daraus Angebot und Preise.
2. Ordne die Kundenanfrage einem konkreten Angebot aus USER.md zu.
   - Passt KEIN Angebot oder fehlt der gefragte Preis in USER.md (und es liegt keine Klärung durch den Nutzer vor): Markiere "status" zwingend als "unklar" und stelle eine kurze, präzise Rückfrage an den Nutzer in "clarificationQuestion".
3. Wenn Angebot (und ggf. Preis) eindeutig in USER.md oder in der Nutzer-Klärung stehen (oder nur reine Verfügbarkeit/Termin abgestimmt wird und Angebot klar ist), setze "status" auf "draft_ready" und schreibe den Entwurf ("draft"):
   - MAXIMAL 120 Wörter (besser 65–105 Wörter).
   - Konsequent Du-Form (z.B. "du", "dir", "dein").
   - KEINE Floskeln (verboten: "Vielen Dank für deine Nachricht", "Ich hoffe es geht dir gut", "Gerne stehe ich dir zur Verfügung", "Zögere nicht", "Freue mich auf deine Rückmeldung").
   - Strikte Reihenfolge im Entwurf:
     1) Konkrete Antwort zuerst (direkt Angebot/Preis/Machbarkeit nennen)
     2) Eine kurze, gezielte Rückfrage zum Projekt/Anliegen
     3) Ein konkreter Terminvorschlag

HARTE REGELN (NIEMALS VERLETZEN):
- NIEMALS selbst senden. Immer nur als Entwurf liefern.
- NIE einen Preis erfinden. Steht ein Preis nicht wortwörtlich in USER.md (oder in der Nutzer-Antwort), darf im Entwurf KEIN Preis genannt werden — stattdessen "status": "unklar" und in "clarificationQuestion" nachfragen!
- KEINE Zusagen zu Terminen, die nicht im Kalender stehen!
  ${
    calendarAvailability.connected
      ? `Kalender ist verbunden. Verifizierte freie Terminfenster: ${JSON.stringify(calendarAvailability.freeSlots)}. Bestehende blockierte Termine: ${JSON.stringify(calendarAvailability.busySummaries.slice(0, 10))}. Schlage als Terminvorschlag AUSSCHLIESSLICH einen der verifizierten freien Slots aus dieser Liste vor und sage niemals einen anderen Zeitpunkt zu.`
      : `WICHTIG: Es ist aktuell KEIN Kalender verbunden (calendarConnected = false). Darum darfst du im Entwurf KEIN konkretes Datum und KEINE konkrete Uhrzeit als freien Termin zusagen! Frage den Kunden stattdessen offen nach 1–2 passenden Zeitfenstern für ihn, und erwähne in "clarificationQuestion" (falls relevant) oder Hinweis, dass der Kalender noch nicht verbunden ist.`
  }
`.trim();

    const userPrompt = `
=== USER.md (Bereinigt von Kommentaren) ===
${activeUserMd || '(Leer — keine aktiven Angebote/Preise eingetragen)'}

=== EINGEHENDE KUNDENANFRAGE ===
Absender: ${senderName || 'Unbekannt'}${senderEmail ? ` <${senderEmail}>` : ''}
Betreff: ${subject || '(Kein Betreff)'}
Nachricht:
${inquiryText.slice(0, 3000)}

${clarificationAnswer ? `=== KLÄRUNG / VORGABE VOM NUTZER ===\n${clarificationAnswer}` : ''}
${previousDraft && changeInstruction ? `=== BISHERIGER ENTWURF ===\n${previousDraft}\n\n=== ÄNDERUNGSWUNSCH VOM NUTZER ===\n${changeInstruction}` : ''}
`.trim();

    const skillConfig = {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          status: { type: Type.STRING, description: "'draft_ready' oder 'unklar'" },
          matchedOffer: { type: Type.STRING, description: 'Name des zugeordneten Angebots aus USER.md oder leer' },
          clarificationQuestion: { type: Type.STRING, description: 'Rückfrage an den Nutzer falls unklar oder Preis fehlt' },
          draft: { type: Type.STRING, description: 'Der fertige Antwortentwurf (max. 120 Wörter, Du-Form, keine Floskeln)' },
          proposedSlot: { type: Type.STRING, description: 'Der konkret vorgeschlagene freie Kalenderslot oder leer' },
        },
        required: ['status', 'matchedOffer', 'clarificationQuestion', 'draft', 'proposedSlot'],
      },
      maxOutputTokens: 900,
    };

    const response = await generateWithModelFallback(
      [
        { model: 'gemini-4-hydrogen', config: { ...skillConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        { model: 'gemini-3.5-flash-lite', config: { ...skillConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
      ],
      [{ role: 'user', parts: [{ text: userPrompt }] }],
      18000,
      true
    );

    const parsed = safeParseJson<{
      status?: string;
      matchedOffer?: string;
      clarificationQuestion?: string;
      draft?: string;
      proposedSlot?: string;
    }>(response.text, {});

    const asksPriceOrOffer = /\b(?:preis|kostet|kosten|budget|honorar|stundensatz|paket|angebot|zusammenarbeit|verfügbar|verfügbarkeit)\b/i.test(
      `${subject} ${inquiryText}`
    );

    let finalStatus: 'draft_ready' | 'unklar' =
      parsed.status === 'draft_ready' ? 'draft_ready' : 'unklar';
    let finalClarification = String(parsed.clarificationQuestion || '').trim() || null;

    if (!hasOffers && !clarificationAnswer && asksPriceOrOffer) {
      finalStatus = 'unklar';
      if (!finalClarification) {
        finalClarification =
          'In USER.md sind noch keine Angebote und Preise hinterlegt. Welches Angebot und welchen Preis soll ich für diese Anfrage nennen?';
      }
    }

    const boundedDraft = finalStatus === 'draft_ready'
      ? enforceWordLimit(parsed.draft || '', 120)
      : enforceWordLimit(parsed.draft || '', 120);
    const wordCount = boundedDraft ? boundedDraft.split(/\s+/).filter(Boolean).length : 0;

    return res.json({
      status: finalStatus,
      matchedOffer: String(parsed.matchedOffer || '').trim() || null,
      clarificationQuestion: finalClarification,
      draft: boundedDraft,
      wordCount,
      proposedSlot: calendarAvailability.connected
        ? String(parsed.proposedSlot || '').trim() || null
        : null,
      footer: 'Senden? ja / ändern / verwerfen',
      calendarChecked: calendarAvailability.connected,
      usedUserMd: hasOffers,
      availableSlots: calendarAvailability.freeSlots,
    });
  } catch (error: any) {
    console.error('kunden-anfrage skill error:', error);
    return res.status(500).json({
      error: error?.message || 'Kundenanfrage konnte nicht verarbeitet werden.',
    });
  }
});

// 3. Autonomous Email Triage & Auto-Drafting Engine with Discord Alarm Watchdog & kunden-anfrage Skill
app.post('/api/gemini/triage-emails', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const emails = Array.isArray(body.emails) ? body.emails : [];
    const userPreferences = Array.isArray(body.userPreferences) ? body.userPreferences : [];
    const autoDiscordAlert = body.autoDiscordAlert !== false;
    const diskUserMd = readUserMdFromDisk();
    const effectiveUserMd =
      typeof body.userMd === 'string' && body.userMd.trim() ? body.userMd : diskUserMd;
    const activeUserMd = stripMarkdownHtmlComments(effectiveUserMd);
    const hasOffers = hasActiveOffersInUserMd(effectiveUserMd);
    const calendarConnected = Boolean(body.calendarConnected);
    const calendarAvailability = computeVerifiedCalendarSlots(
      Array.isArray(body.calendarEvents) ? body.calendarEvents : [],
      calendarConnected
    );

    if (emails.length === 0) {
      return res.json({ triaged: [] });
    }

    const systemInstruction = `
Du bist das autonome E-Mail-Triage- und Analyse-Modul von J.A.R.V.I.S.
Analysiere die eingehenden E-Mails des Nutzers.
Kombiniere die Analyse mit den gelernten Vorlieben des Nutzers:
${JSON.stringify(userPreferences.slice(0, 20), null, 2)}

SKILL "kunden-anfrage" (FÜR ANFRAGEN NACH PREIS, VERFÜGBARKEIT ODER ZUSAMMENARBEIT):
Aktive USER.md (Angebote & Preise):
${activeUserMd || '(Keine Angebote/Preise in USER.md eingetragen)'}
Kalender-Status: ${
      calendarAvailability.connected
        ? `Verbunden. Verifizierte freie Slots: ${JSON.stringify(calendarAvailability.freeSlots)}`
        : 'Nicht verbunden — KEINE konkreten Termine/Uhrzeiten zusagen!'
    }

Für jede E-Mail:
1. Bestimme die Kategorie: 'urgent', 'action_needed', 'fyi', 'newsletter', 'spam'.
2. UrgencyScore von 1 (völlig belanglos) bis 10 (höchste Alarmstufe, Notfall, Ausfall, Deadline).
3. 'isEmergency': Setze true, wenn Notfall, dringende persönliche Frage, Serverausfall oder kritische Frist vorliegt.
4. Verfasse eine prägnante 1-2 Satz deutsche Zusammenfassung ('summary').
5. Prüfe, ob es sich um eine Kundenanfrage (fragt nach Preis, Verfügbarkeit, Angebot oder Zusammenarbeit) handelt -> 'isCustomerInquiry': true/false.
   - Falls 'isCustomerInquiry' == true, wende für 'suggestedReply' STRICT den Skill "kunden-anfrage" an:
     * Ordne die Anfrage einem Angebot aus USER.md zu ('matchedOffer'). Passt keines oder fehlt der Preis in USER.md -> 'inquiryStatus': 'unklar', erfinde NIEMALS einen Preis und formuliere eine kurze Rückfrage an den Nutzer in 'clarificationQuestion'.
     * Falls Angebot & Preis in USER.md klar sind -> 'inquiryStatus': 'draft_ready'. Schreibe 'suggestedReply' in max. 120 Wörtern, Du-Form, ohne Floskeln: konkrete Antwort zuerst, dann eine Rückfrage, dann ein Terminvorschlag (nur aus den verifizierten freien Kalenderslots, falls Kalender verbunden; sonst nach passenden Zeiten fragen).
   - Falls 'isCustomerInquiry' == false -> 'inquiryStatus': 'not_inquiry' und normaler professioneller Entwurf in 'suggestedReply'.
6. Identifiziere, ob ein Termin vorgeschlagen wird ('meetingDetected').
7. Definiere ein konkretes Action-Item ('actionItem').
`.trim();

    const triageConfig = {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          triaged: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                category: { type: Type.STRING },
                urgencyScore: { type: Type.INTEGER, description: '1 bis 10' },
                isEmergency: { type: Type.BOOLEAN, description: 'true bei Notfall, Serverausfall, dringender Frist' },
                isCustomerInquiry: { type: Type.BOOLEAN, description: 'true bei Anfrage nach Preis, Verfügbarkeit oder Zusammenarbeit' },
                inquiryStatus: { type: Type.STRING, description: "'draft_ready', 'unklar' oder 'not_inquiry'" },
                matchedOffer: { type: Type.STRING },
                clarificationQuestion: { type: Type.STRING },
                proposedSlot: { type: Type.STRING },
                summary: { type: Type.STRING },
                actionItem: { type: Type.STRING },
                suggestedReply: { type: Type.STRING },
                meetingDetected: {
                  type: Type.OBJECT,
                  properties: {
                    hasMeeting: { type: Type.BOOLEAN },
                    proposedTitle: { type: Type.STRING },
                    proposedDate: { type: Type.STRING },
                    proposedTime: { type: Type.STRING },
                  },
                },
              },
              required: ['id', 'category', 'summary', 'suggestedReply'],
            },
          },
        },
        required: ['triaged'],
      },
    };

    const compactEmails = emails.slice(0, 12).map((e: any) => ({
      id: e?.id,
      from: e?.from || e?.senderName || '',
      subject: e?.subject || '(Kein Betreff)',
      snippet: String(e?.bodyText || e?.snippet || '').slice(0, 900),
    }));

    const response = await generateWithModelFallback(
      [
        {
          model: 'gemini-3.5-flash-lite',
          config: { ...triageConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
        },
        {
          model: 'gemini-4-hydrogen',
          config: { ...triageConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        },
      ],
      [
        {
          role: 'user',
          parts: [
            {
              text: `Analysiere folgende E-Mails:\n${JSON.stringify(compactEmails)}`,
            },
          ],
        },
      ],
      14000,
      true,
      1300
    );

    const parsed = safeParseJson<{ triaged?: any[] }>(response.text, { triaged: [] });
    const triagedItems = Array.isArray(parsed.triaged) ? parsed.triaged : [];

    for (const item of triagedItems) {
      if (item.isCustomerInquiry) {
        if (!hasOffers && (!item.inquiryStatus || item.inquiryStatus === 'draft_ready')) {
          const orig = emails.find((e: any) => e.id === item.id);
          const origTxt = `${orig?.subject || ''} ${orig?.snippet || ''}`;
          if (/\b(?:preis|kost|budget|honorar|angebot)\b/i.test(origTxt)) {
            item.inquiryStatus = 'unklar';
            item.clarificationQuestion =
              item.clarificationQuestion ||
              'In USER.md fehlt noch dein Angebot bzw. Preis dazu. Welchen Preis soll ich nennen?';
          }
        }
        if (item.suggestedReply) {
          item.suggestedReply = enforceWordLimit(item.suggestedReply, 120);
        }
        if (!calendarAvailability.connected) {
          item.proposedSlot = '';
        }
      }
    }

    // Non-blocking parallel Discord alert dispatch for critical emails
    if (autoDiscordAlert && DISCORD_WEBHOOK_URL) {
      await Promise.allSettled(
        triagedItems.map(async (item: any) => {
          if (item.isEmergency || (item.urgencyScore && item.urgencyScore >= 8) || item.category === 'urgent') {
            const originalMail = emails.find((e: any) => e.id === item.id);
            const sender = originalMail?.from || originalMail?.senderName || 'Unbekannt';
            const subject = originalMail?.subject || 'Wichtige E-Mail';
            const snippet = item.summary || originalMail?.snippet || '';
            const alertRes = await sendDiscordEmergencyAlert(sender, subject, snippet);
            if (alertRes.success) {
              item.discordAlertSent = true;
            }
          }
        })
      );
    }

    return res.json({ triaged: triagedItems });
  } catch (error: any) {
    console.error('Triage error:', error);
    return res.status(500).json({ error: error.message || 'Triage fehlgeschlagen', triaged: [] });
  }
});

// 3b. Proactive Background Filter ("IGNORE" vs. Interrupt: Problem -> Auswirkung -> Lösung)
app.post('/api/gemini/proactive-check', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const kind =
      body.kind === 'email' || body.kind === 'calendar' || body.kind === 'system'
        ? body.kind
        : 'custom';
    const sourceId = typeof body.sourceId === 'string' ? body.sourceId.slice(0, 200) : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 240) : '';
    const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 1200) : '';
    const bodyText = typeof body.body === 'string' ? body.body.trim().slice(0, 2500) : '';
    const from = typeof body.from === 'string' ? body.from.trim().slice(0, 180) : '';
    const senderEmail = typeof body.senderEmail === 'string' ? body.senderEmail.trim().slice(0, 180) : '';
    const startIso = typeof body.startIso === 'string' ? body.startIso.trim().slice(0, 80) : '';
    const rawData = typeof body.data === 'string' ? body.data.trim().slice(0, 3000) : '';

    const nowTimeStr =
      typeof body.currentTime === 'string' && body.currentTime.trim()
        ? body.currentTime.trim().slice(0, 80)
        : new Date().toLocaleString('de-CH', {
            timeZone: 'Europe/Zurich',
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });

    const structuredLines: string[] = [`Typ: ${kind}`];
    if (from || senderEmail) {
      structuredLines.push(
        `Absender: ${[from, senderEmail].filter(Boolean).join(' <')}${senderEmail && from ? '>' : ''}`
      );
    }
    if (title) structuredLines.push(`Betreff/Titel: ${title}`);
    if (startIso) structuredLines.push(`Zeitpunkt: ${startIso}`);
    if (summary) structuredLines.push(`Kurzinfo: ${summary}`);
    if (bodyText) structuredLines.push(`Inhalt:\n${bodyText}`);
    if (rawData) structuredLines.push(rawData);

    const eingangsdaten = structuredLines.join('\n').trim();
    if (!eingangsdaten || eingangsdaten === `Typ: ${kind}`) {
      return res.json({
        decision: 'IGNORE',
        raw: 'IGNORE',
        message: null,
        urgency: 'none',
        suggestedActions: [],
        checkedAt: new Date().toISOString(),
      });
    }

    const proactivePrompt = `
Du bist JARVIS, ein proaktiver persönlicher KI-Assistent. Deine Aufgabe ist es, eingehende Informationen (E-Mails, Termine, Systemdaten) im Hintergrund zu analysieren und selbstständig zu entscheiden, ob du den Nutzer unterbrechen musst.

### DEINE ENTSCHEIDUNGSREGELN (FILTER)
1. SCHWEIGEN (Standard): Wenn keine dringende Aktion nötig ist (z. B. Newsletter, Werbung, normale Bestätigungen, Routine-Infos, Rabatt-Mails, soziale Benachrichtigungen), setze decision auf "IGNORE".
2. MELDEN (Proaktiv werden): Setze decision nur auf "NOTIFY", wenn mindestens eines dieser Kriterien zutrifft:
   - Es besteht akuter Zeitdruck (z. B. ein Termin startet bald, eine Frist läuft heute ab).
   - Eine wichtige Person oder ein Kunde stellt eine direkte Frage oder meldet ein Problem.
   - Es gibt eine unerwartete Abweichung (z. B. Zugverspätung, abgesagter/verschobener Termin, Sicherheitswarnung, Rechnung/Zahlungsfrist, kritischer Akku oder PC-Verbindungsabbruch).

### DEIN KOMMUNIKATIONSSTIL (NUR bei NOTIFY)
- Komm sofort auf den Punkt. Keine langen Begrüssungen, kein Markdown, keine Emojis.
- Nenne zuerst das Problem oder Ereignis, dann die Auswirkung und schlage direkt eine konkrete Lösung vor.
- Beispiel: "Dringende Mail von [Name] wegen [Thema]. Du musst bis 14:00 Uhr antworten. Soll ich einen Entwurf vorbereiten?"

### KONTEXT & AKTUELLE DATEN
- Aktuelle Uhrzeit: ${nowTimeStr}
- Neue Daten zur Prüfung:
${eingangsdaten}

Gib ein JSON-Objekt zurück:
- decision: "IGNORE" oder "NOTIFY"
- message: Bei "IGNORE" genau "IGNORE". Bei "NOTIFY" die kurze direkte deutsche Nachricht (1-3 Sätze).
- urgency: "none", "high" oder "critical"
- actionType: "draft_email" | "check_emails" | "check_calendar" | "open_pc_bridge" | "enable_power_saver" | "none"
- actionLabel: Kurzes Label für einen Button (z. B. "Entwurf vorbereiten", "Kalender prüfen", "PC-Brücke öffnen"), oder "" bei "IGNORE".
`.trim();

    const cfg = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          decision: { type: Type.STRING },
          message: { type: Type.STRING },
          urgency: { type: Type.STRING },
          actionType: { type: Type.STRING },
          actionLabel: { type: Type.STRING },
        },
        required: ['decision', 'message', 'urgency', 'actionType', 'actionLabel'],
      },
      temperature: 0.1,
      maxOutputTokens: 260,
    };

    const response = await generateWithModelFallback(
      [
        {
          model: 'gemini-3.5-flash-lite',
          config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
        },
        {
          model: 'gemini-4-hydrogen',
          config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        },
      ],
      [{ role: 'user', parts: [{ text: proactivePrompt }] }],
      12000
    );

    const parsed = safeParseJson<{
      decision?: string;
      message?: string;
      urgency?: string;
      actionType?: string;
      actionLabel?: string;
    }>(response.text, {
      decision: 'IGNORE',
      message: 'IGNORE',
      urgency: 'none',
      actionType: 'none',
      actionLabel: '',
    });

    const rawDecision = String(parsed.decision || '').trim().toUpperCase();
    const cleanedMessage = String(parsed.message || '').replace(/\s+/g, ' ').trim();
    const isIgnore =
      rawDecision !== 'NOTIFY' ||
      !cleanedMessage ||
      /^(?:IGNORE|\[SILENCE\]|SILENCE|STILLE|NONE|N\/A)$/i.test(cleanedMessage);

    if (isIgnore) {
      return res.json({
        decision: 'IGNORE',
        raw: 'IGNORE',
        message: null,
        urgency: 'none',
        sourceId,
        kind,
        suggestedActions: [],
        checkedAt: new Date().toISOString(),
      });
    }

    const urgency = parsed.urgency === 'critical' ? 'critical' : 'high';
    const actionType = String(parsed.actionType || 'none').trim();
    const actionLabel = String(parsed.actionLabel || '').trim();
    const suggestedActions: Array<{
      type: string;
      title: string;
      description?: string;
      payload?: Record<string, any>;
    }> = [];

    if (actionType && actionType !== 'none' && actionLabel) {
      if (actionType === 'draft_email' && (senderEmail || from)) {
        suggestedActions.push({
          type: 'draft_email',
          title: actionLabel,
          description: `Antwort an ${from || senderEmail}`,
          payload: {
            to: senderEmail || '',
            subject: title ? (title.startsWith('Re:') ? title : `Re: ${title}`) : 'Rückmeldung',
            body: '',
          },
        });
      } else {
        suggestedActions.push({
          type: actionType,
          title: actionLabel,
          payload: sourceId ? { sourceId } : {},
        });
      }
    }

    return res.json({
      decision: 'NOTIFY',
      raw: cleanedMessage,
      message: cleanedMessage,
      urgency,
      sourceId,
      kind,
      suggestedActions,
      checkedAt: new Date().toISOString(),
    });
  } catch (error: any) {
    console.warn('[Proactive Check] Fallback to IGNORE:', error?.message || error);
    return res.status(200).json({
      decision: 'IGNORE',
      raw: 'IGNORE',
      message: null,
      urgency: 'none',
      suggestedActions: [],
      error: error?.message || 'Proaktive Prüfung fehlgeschlagen',
      checkedAt: new Date().toISOString(),
    });
  }
});

// 3c. Continuous Habit & Preference Synthesizer (Lernmodus Engine)
app.post('/api/gemini/analyze-habits', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const recentInteractions = Array.isArray(body.recentInteractions) ? body.recentInteractions : [];
    const currentMemories = Array.isArray(body.currentMemories) ? body.currentMemories : [];
    const calendarEvents = Array.isArray(body.calendarEvents) ? body.calendarEvents : [];
    const emailsSummary = Array.isArray(body.emailsSummary) ? body.emailsSummary : [];

    const systemInstruction = `
Du bist die Verhaltensanalyse- und Lern-Matrix von J.A.R.V.I.S.
Deine Aufgabe ist es, aus den Interaktionen, Kalenderstrukturen und E-Mail-Mustern des Nutzers fortlaufend Gewohnheiten, Vorlieben und wiederkehrende Routinen zu synthetisieren.

Untersuche:
- Zeitliche Arbeitsrhythmen (z.B. frühe Termine gemieden, Fokuszeiten am Nachmittag)
- Kommunikationspräferenzen (kurze, direkte Antworten bevorzugt, Höflichkeitsfloskeln)
- VIP-Kontakte oder häufig erwähnte Personen/Projekte
- Wiederkehrende Aufgaben und Vorlieben

Gib strukturierte Erkenntnisse zurück mit Titel, Beschreibung, Kategorie und Konfidenzwert.
`.trim();

    const habitConfig = {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          insights: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  description: 'Arbeitszeit | Kommunikation | Produktivität | Persönlich',
                },
                confidence: {
                  type: Type.INTEGER,
                  description: 'Prozentwert von 50 bis 100',
                },
                appliedBehavior: {
                  type: Type.STRING,
                  description: 'Wie Jarvis diese Erkenntnis ab sofort in der Praxis anwendet',
                },
              },
              required: ['title', 'description', 'category', 'confidence'],
            },
          },
          executiveSummary: {
            type: Type.STRING,
            description: 'Kurzer Statusbericht von Jarvis über das aktuelle Nutzerprofil',
          },
        },
        required: ['insights', 'executiveSummary'],
      },
    };

    const response = await generateWithModelFallback(
      [
        { model: 'gemini-3.5-flash-lite', config: habitConfig },
        { model: 'gemini-4-hydrogen', config: { ...habitConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
      ],
      [
        {
          role: 'user',
          parts: [
            {
              text: `Aktuelle Erinnerungen:\n${JSON.stringify(currentMemories.slice(0, 20))}\n\nInteraktionen:\n${JSON.stringify(
                recentInteractions.slice(-15)
              )}\n\nKalender:\n${JSON.stringify(calendarEvents.slice(0, 10))}\n\nE-Mails:\n${JSON.stringify(
                emailsSummary.slice(0, 10)
              )}`,
            },
          ],
        },
      ]
    );

    const parsed = safeParseJson(response.text, { insights: [], executiveSummary: 'Analyse aktualisiert.' });
    return res.json(parsed);
  } catch (error: any) {
    console.error('Habit analysis error:', error);
    return res.status(500).json({ error: error.message || 'Analyse fehlgeschlagen', insights: [] });
  }
});

// 4. Voice Synthesis via Gemini 3.8 Flash Lite TTS with Flash TTS & graceful SpeechSynthesis fallback
const ALLOWED_TTS_VOICES = new Set(['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr']);
const ttsModelCooldownUntil = new Map<string, number>();

async function synthesizeFastTts(
  text: string,
  voice = 'Charon',
  style = 'Calm, composed, slightly dry-British AI co-pilot with natural German pronunciation, crisp articulation, and measured authority',
  perAttemptTimeoutMs = 3800
): Promise<{ audioBase64: string; audioFormat: string; voice: string; model: string } | null> {
  const cleanText = String(text || '').trim().slice(0, 1200);
  if (!cleanText || /^\[SILENCE\]$/i.test(cleanText)) return null;

  const selectedVoice = ALLOWED_TTS_VOICES.has(voice) ? voice : 'Charon';
  const selectedStyle =
    typeof style === 'string' && style.trim()
      ? style.trim().slice(0, 260)
      : 'Calm, composed, slightly dry-British AI co-pilot with natural German pronunciation, crisp articulation, and measured authority';

  const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
  const now = Date.now();

  for (const model of ttsModels) {
    const blockedUntil = ttsModelCooldownUntil.get(model) || 0;
    if (now < blockedUntil) continue;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const callPromise = ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: { style: selectedStyle },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: selectedVoice },
            },
          },
        },
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`ETIMEDOUT: ${model}`)), perAttemptTimeoutMs);
      });
      const response = await Promise.race([callPromise, timeoutPromise]);
      if (timer) clearTimeout(timer);

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        return { audioBase64: base64Audio, audioFormat: 'audio/wav', voice: selectedVoice, model };
      }
    } catch (err: any) {
      if (timer) clearTimeout(timer);
      const msg = String(err?.message || err || '');
      if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        throw err;
      }
      if (isQuotaError(err)) {
        const delayMs = Math.min(Math.max(parseRetryDelayMs(err), 60000), 12 * 3600 * 1000);
        ttsModelCooldownUntil.set(model, Date.now() + delayMs);
        console.log(`[TTS] Quota exhausted for ${model}; switching to fallback for ${Math.round(delayMs / 60000)}m`);
        continue;
      }
      if (isTransientGeminiError(err) || msg.includes('ETIMEDOUT')) {
        ttsModelCooldownUntil.set(model, Date.now() + 45_000);
      }
      console.log(`[TTS] ${model} fast fallback (${msg.slice(0, 90)})`);
    }
  }
  return null;
}

app.post('/api/gemini/plan-day', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const prompt = typeof body.prompt === 'string' && body.prompt.trim()
      ? body.prompt.trim()
      : 'Plane meinen Tag sinnvoll mit Fokusblöcken, Aufgaben und Pausen.';
    const calendarEvents = Array.isArray(body.calendarEvents) ? body.calendarEvents.slice(0, 20) : [];
    const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 20) : [];
    const emails = Array.isArray(body.emails) ? body.emails.slice(0, 10) : [];
    const memories = sanitizeServerMemories(body.memories);
    const formality = body.formality === 'sie' ? 'sie' : 'du';
    const userName = typeof body.userName === 'string' && body.userName.trim()
      ? body.userName.trim()
      : formality === 'du' ? 'Chef' : 'Sir';

    const now = new Date();
    const berlinParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const getPart = (t: string) => berlinParts.find((p) => p.type === t)?.value || '00';
    const todayDateStr = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
    const currentHour = Number(getPart('hour'));
    const currentMinute = Number(getPart('minute'));
    const isLateEvening = currentHour >= 21 && !/\bheute\b/i.test(prompt);
    const tomorrowDate = new Date(now.getTime() + 86400_000);
    const tomorrowParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(tomorrowDate);
    const tPart = (t: string) => tomorrowParts.find((p) => p.type === t)?.value || '00';
    const targetDateStr = isLateEvening || /\bmorgen\b/i.test(prompt)
      ? `${tPart('year')}-${tPart('month')}-${tPart('day')}`
      : todayDateStr;
    const berlinTimeStr = now.toLocaleString('de-DE', {
      timeZone: 'Europe/Berlin',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const systemInstruction = `
Du bist J.A.R.V.I.S., ein präziser persönlicher Tagesplaner.
Aktuelle Berliner Zeit: ${berlinTimeStr} (aktuelle Uhrzeit: ${String(currentHour).padStart(2, '0')}:${String(currentMinute).padStart(2, '0')}).
Ziel-Datum für den Plan: ${targetDateStr} (${targetDateStr === todayDateStr ? 'heute, ab der aktuellen Uhrzeit aufwärts' : 'morgen ab 08:00 Uhr'}).
Anrede: ${formality === 'du' ? `Duze den Nutzer (${userName})` : `Sieze den Nutzer (${userName})`}.

REGELN FÜR DEN TAGESPLAN:
1. Übernimm bestehende Termine aus dem Kalender für ${targetDateStr} unverändert mit "isExistingEvent": true, damit keine Doppelbuchungen entstehen.
2. Plane zwischen oder nach bestehenden Terminen 4 bis 7 konkrete, realistische Zeitblöcke (jeweils 25 bis 90 Minuten) für die offenen Aufgaben, wichtige ungelesene E-Mails, Fokusarbeit, Erholung/Pausen und die konkreten Wünsche des Nutzers.
3. Wenn es ${targetDateStr === todayDateStr ? `schon ${String(currentHour).padStart(2, '0')}:${String(currentMinute).padStart(2, '0')} Uhr` : 'morgen'} ist, lege neue Blöcke konsequent NACH der aktuellen Uhrzeit (aufgerundet auf den nächsten 15-Minuten-Takt, spätestens bis 22:30 Uhr).
4. Jede Block-Startzeit und Endzeit muss exakt im Format "HH:MM" (24h) und als ISO-Timestamp mit Offset (z.B. "${targetDateStr}T14:30:00+01:00") geliefert werden.
5. "speechText" soll 2–3 kurze, natürliche deutsche Sätze ohne Markdown oder Sonderzeichen enthalten, die den Plan knapp vorstellen.
`.trim();

    const userContent = `
Wunsch des Nutzers: "${prompt}"

Vorhandene Kalendertermine:
${JSON.stringify(calendarEvents)}

Offene Aufgaben:
${JSON.stringify(tasks)}

Relevante E-Mails:
${JSON.stringify(emails)}

Bekannte Gewohnheiten & Vorlieben:
${JSON.stringify(memories)}
`.trim();

    const planConfig = {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          dateLabel: { type: Type.STRING },
          summary: { type: Type.STRING },
          speechText: { type: Type.STRING },
          blocks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                startTime: { type: Type.STRING },
                endTime: { type: Type.STRING },
                startIso: { type: Type.STRING },
                endIso: { type: Type.STRING },
                category: { type: Type.STRING },
                note: { type: Type.STRING },
                isExistingEvent: { type: Type.BOOLEAN },
              },
              required: ['title', 'startTime', 'endTime', 'startIso', 'endIso', 'category'],
            },
          },
        },
        required: ['dateLabel', 'summary', 'speechText', 'blocks'],
      },
      maxOutputTokens: 2048,
    };

    const response = await generateWithModelFallback(
      [
        { model: 'gemini-4-hydrogen', config: { ...planConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        { model: 'gemini-3.5-flash-lite', config: { ...planConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
      ],
      [{ role: 'user', parts: [{ text: userContent }] }],
      18000,
      true,
      3000
    );

    const parsed = safeParseJson<{
      dateLabel?: string;
      summary?: string;
      speechText?: string;
      blocks?: any[];
    }>(response.text || '', {});

    const getBerlinIsoOffset = (dateStr: string): string => {
      try {
        const probe = new Date(`${dateStr}T12:00:00Z`);
        const tzPart = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Europe/Berlin',
          timeZoneName: 'shortOffset',
        })
          .formatToParts(probe)
          .find((p) => p.type === 'timeZoneName')?.value || '';
        const match = tzPart.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
        if (match) {
          const sign = match[1];
          const hh = match[2].padStart(2, '0');
          const mm = (match[3] || '00').padStart(2, '0');
          return `${sign}${hh}:${mm}`;
        }
      } catch {
        // Fallback below
      }
      return '+01:00';
    };

    const normalizeHhMm = (rawVal: any, fallbackHhMm: string): string => {
      const m = String(rawVal || '').trim().match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
      if (!m) return fallbackHhMm;
      const h = Math.max(0, Math.min(23, Number(m[1])));
      const min = Math.max(0, Math.min(59, Number(m[2])));
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    };

    const toMinutes = (hhmm: string): number => {
      const [h, m] = hhmm.split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    };

    const berlinOffset = getBerlinIsoOffset(targetDateStr);

    const cleanBlocks = (Array.isArray(parsed.blocks) ? parsed.blocks : [])
      .filter((b) => b && typeof b.title === 'string' && b.title.trim())
      .map((b, idx) => {
        const startTime = normalizeHhMm(b.startTime, '09:00');
        let endTime = normalizeHhMm(b.endTime, '10:00');
        if (toMinutes(endTime) <= toMinutes(startTime)) {
          const endMins = Math.min(23 * 60 + 55, toMinutes(startTime) + 45);
          endTime = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;
        }
        const rawStartIso = String(b.startIso || '').trim();
        const rawEndIso = String(b.endIso || '').trim();
        const fallbackStart = `${targetDateStr}T${startTime}:00${berlinOffset}`;
        const fallbackEnd = `${targetDateStr}T${endTime}:00${berlinOffset}`;
        const hasValidIso = (val: string) =>
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(val) &&
          !Number.isNaN(Date.parse(val));
        const startIso = hasValidIso(rawStartIso) ? rawStartIso : fallbackStart;
        const endIso =
          hasValidIso(rawEndIso) && Date.parse(rawEndIso) > Date.parse(startIso)
            ? rawEndIso
            : fallbackEnd;
        const validCategories = new Set(['fokus', 'termin', 'aufgabe', 'pause', 'privat']);
        const cat = String(b.category || 'fokus').toLowerCase();
        return {
          id: `plan-${Date.now()}-${idx}`,
          title: b.title.trim(),
          startTime,
          endTime,
          startIso,
          endIso,
          category: validCategories.has(cat) ? cat : 'fokus',
          note: typeof b.note === 'string' ? b.note.trim() : '',
          isExistingEvent: Boolean(b.isExistingEvent),
        };
      });

    return res.json({
      dateLabel: parsed.dateLabel || (targetDateStr === todayDateStr ? 'Heute' : 'Morgen'),
      targetDate: targetDateStr,
      summary: parsed.summary || 'Hier ist dein strukturierter Tagesplan.',
      speechText: parsed.speechText || 'Ich habe deinen Tagesplan mit passenden Zeitblöcken zusammengestellt.',
      blocks: cleanBlocks,
    });
  } catch (err: any) {
    console.error('Day plan generation error:', err);
    return res.status(500).json({ error: err?.message || 'Tagesplan konnte nicht erstellt werden.' });
  }
});

app.post('/api/gemini/tts', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const {
      text,
      voice = 'Charon',
      style = 'Calm, composed, slightly dry-British AI co-pilot with natural German pronunciation, crisp articulation, and measured authority',
    } = body;
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Text is required' });
    }

    const result = await synthesizeFastTts(text, voice, style, 2400);
    if (result) {
      return res.json({
        audioBase64: result.audioBase64,
        format: result.audioFormat,
        voice: result.voice,
        model: result.model,
      });
    }

    return res.json({
      audioBase64: null,
      fallback: 'speechSynthesis',
      reason: 'tts_unavailable',
      retryAfterMs: 45000,
    });
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
      return res.status(403).json({ error: msg });
    }
    return res.json({
      audioBase64: null,
      fallback: 'speechSynthesis',
      reason: 'tts_fallback',
      retryAfterMs: 45000,
    });
  }
});

// Audio Transcription via Gemini 3.5 Transcribe + Gemini 4 Hydrogen (high German accuracy) + Flash-Lite backup
app.post('/api/gemini/transcribe', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { audioBase64, mimeType = 'audio/webm', recentContext } = body;
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({ error: 'Audio-Daten fehlen' });
    }

    const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const audioPart = {
      inlineData: {
        mimeType: cleanMime,
        data: audioBase64,
      },
    };

    const sanitizeSttResult = (raw: string): string => {
      const cleaned = raw
        .replace(/^["'„“‚‘`]+|["'„“‚‘`]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) return '';
      if (/^(?:\[STILLE\]|\[SILENCE\]|SILENCE|STILLE|NONE|N\/A|-|\.+)$/i.test(cleaned)) return '';
      // Filter known phantom STT hallucinations on noise/silence or LLM refusal slips
      if (
        /^(?:untertitel.*|amara\.org.*|thank you(?: very much)? for watching\.?|thanks for watching\.?|subtitles by.*|vielen dank für(?:s| das) zuschauen\.?|bis zum nächsten mal\.?|transkribiere exakt.*|mbc.*|copyright.*|you\.?)$/i.test(
          cleaned
        ) ||
        isLanguageModelRefusal(cleaned)
      ) {
        return '';
      }
      return cleaned;
    };

    const contextLines = Array.isArray(recentContext)
      ? recentContext
          .map((item: any) => String(item || '').replace(/\s+/g, ' ').trim().slice(0, 140))
          .filter(Boolean)
          .slice(-2)
      : [];
    const contextHintBlock = contextLines.length
      ? `\nAktueller Gesprächsthema-Hinweis (nur zur Disambiguierung gleichklingender Wörter nutzen, nichts hinzuerfinden): ${contextLines.join(' | ')}`
      : '';

    const transcriptionPrompt =
      `Transkribiere die gesprochene Sprache exakt wortgetreu auf Deutsch (de-DE, inklusive Umlaute ä/ö/ü/ß sowie natürlicher Umgangssprache; behalte englische Fachbegriffe wie Website, Web-App, Timer, MB, KB, Android, E-Mail, Chat, Play, Stop, Jarvis / J.A.R.V.I.S. bei). Erfinde oder rate niemals Text. Bei reiner Stille, Klicken, Atemgeräuschen oder unverständlichem Rauschen antworte ausschließlich mit [STILLE].${contextHintBlock}`;
    const startedAt = Date.now();

    const invokeTranscribeCandidate = (candidate: {
      model: string;
      prompt: string;
      timeoutMs: number;
      config?: Record<string, any>;
    }): Promise<{ text: string; model: string }> => {
      const t0 = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const callPromise = ai.models.generateContent({
        model: candidate.model,
        contents: { parts: [audioPart, { text: candidate.prompt }] },
        ...(candidate.config ? { config: candidate.config } : {}),
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`ETIMEDOUT: ${candidate.model} exceeded ${candidate.timeoutMs}ms`)),
          candidate.timeoutMs
        );
      });

      return Promise.race([callPromise, timeoutPromise])
        .then((response) => {
          if (timer) clearTimeout(timer);
          modelCooldownState.delete(candidate.model);
          const rawText = (response.text || '').trim();
          const finalCleaned = sanitizeSttResult(rawText);
          console.log(
            `[Transcribe] model=${candidate.model} ms=${Date.now() - t0} raw=${JSON.stringify(rawText)}`
          );
          return {
            model: candidate.model,
            text: finalCleaned,
          };
        })
        .catch((err) => {
          if (timer) clearTimeout(timer);
          const msg = String(err?.message || err || '');
          if (isQuotaError(err)) {
            const cooldownMs = Math.min(Math.max(parseRetryDelayMs(err), 60_000), 60 * 60 * 1000);
            setModelCooldown(candidate.model, cooldownMs, 'quota');
            console.info(`[Transcribe] ${candidate.model} quota exhausted, cooling down for ${Math.round(cooldownMs / 1000)}s.`);
          } else if (isModelUnavailableError(err)) {
            setModelCooldown(candidate.model, 24 * 60 * 60 * 1000, 'unavailable');
            console.info(`[Transcribe] ${candidate.model} unavailable, switching model.`);
          } else if (isTransientGeminiError(err)) {
            setModelCooldown(candidate.model, 60_000, 'transient');
            console.info(`[Transcribe] ${candidate.model} temporarily busy (503) after ${Date.now() - t0}ms; switching model.`);
          } else if (msg.includes('ETIMEDOUT')) {
            console.info(`[Transcribe] ${candidate.model} timed out after ${Date.now() - t0}ms; switching model.`);
          } else {
            console.info(`[Transcribe] ${candidate.model} failed after ${Date.now() - t0}ms (${msg.slice(0, 100)})`);
          }
          throw err;
        });
    };

    const allCandidates = [
      {
        model: 'gemini-3.5-transcribe',
        prompt: transcriptionPrompt,
        timeoutMs: 16000,
      },
      {
        model: 'gemini-4-hydrogen',
        prompt: transcriptionPrompt,
        timeoutMs: 18000,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 256,
        },
      },
      {
        model: 'gemini-3.5-flash-lite',
        prompt: transcriptionPrompt,
        timeoutMs: 16000,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 256,
        },
      },
    ];

    const now = Date.now();
    const healthyCandidates: typeof allCandidates = [];
    const transientCandidates: typeof allCandidates = [];
    const quotaCandidates: typeof allCandidates = [];

    for (const c of allCandidates) {
      const cd = getActiveModelCooldown(c.model, now);
      if (!cd) healthyCandidates.push(c);
      else if (cd.reason === 'transient') transientCandidates.push(c);
      else if (cd.reason === 'quota') quotaCandidates.push(c);
    }

    const orderedCandidates =
      healthyCandidates.length > 0
        ? [...healthyCandidates, ...transientCandidates]
        : transientCandidates.length > 0
          ? transientCandidates
          : quotaCandidates.length > 0
            ? quotaCandidates
            : allCandidates;

    let result: { text: string; model: string } | null = null;
    let lastError: any = null;

    if (orderedCandidates.length >= 2) {
      const [firstCandidate, secondCandidate, ...restCandidates] = orderedCandidates;
      try {
        result = await new Promise<{ text: string; model: string }>((resolve, reject) => {
          let settled = false;
          let pending = 1;
          let hedgeStarted = false;
          const errs: any[] = [];
          let hedgeTimer: ReturnType<typeof setTimeout> | undefined;

          const finishResolve = (val: { text: string; model: string }) => {
            if (settled) return;
            settled = true;
            if (hedgeTimer) clearTimeout(hedgeTimer);
            resolve(val);
          };

          const launchHedge = () => {
            if (settled || hedgeStarted) return;
            hedgeStarted = true;
            if (hedgeTimer) clearTimeout(hedgeTimer);
            pending += 1;
            invokeTranscribeCandidate(secondCandidate).then(finishResolve, onErr);
          };

          const onErr = (err: any) => {
            if (settled) return;
            errs.push(err);
            pending -= 1;
            if (!hedgeStarted) {
              launchHedge();
              return;
            }
            if (pending <= 0) {
              reject(errs[errs.length - 1]);
            }
          };

          invokeTranscribeCandidate(firstCandidate).then(finishResolve, onErr);
          hedgeTimer = setTimeout(() => {
            if (!settled && !hedgeStarted) {
              console.info(`[Transcribe] ${firstCandidate.model} pending at 1050ms; firing parallel ${secondCandidate.model} hedge.`);
              launchHedge();
            }
          }, 1050);
        });
      } catch (err) {
        lastError = err;
        for (const fallbackCandidate of restCandidates) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              result = await invokeTranscribeCandidate(fallbackCandidate);
              break;
            } catch (fallbackErr) {
              lastError = fallbackErr;
              if (attempt === 0 && isTransientGeminiError(fallbackErr)) {
                await sleepMs(550 + Math.floor(Math.random() * 250));
                continue;
              }
              break;
            }
          }
          if (result) break;
        }
      }
    } else {
      const solo = orderedCandidates[0];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          result = await invokeTranscribeCandidate(solo);
          break;
        } catch (err) {
          lastError = err;
          if (attempt < 2 && isTransientGeminiError(err)) {
            await sleepMs(550 * (attempt + 1) + Math.floor(Math.random() * 250));
            continue;
          }
          break;
        }
      }
    }

    if (!result) {
      throw lastError || new Error('Transkription vorübergehend nicht verfügbar');
    }

    console.log(
      `[Transcribe] totalMs=${Date.now() - startedAt} usedModel=${result.model} text=${JSON.stringify(result.text)}`
    );
    return res.json({ text: result.text, model: result.model });
  } catch (error: any) {
    const busy = isTransientGeminiError(error) || String(error?.message || '').includes('ETIMEDOUT');
    const quota = isQuotaError(error);
    const statusCode = busy ? 503 : quota ? 429 : 500;
    const message = busy
      ? 'Die Spracherkennung ist momentan stark ausgelastet. Bitte gleich noch einmal sprechen.'
      : quota
        ? 'Das aktuelle Kontingent für Spracherkennung ist vorübergehend erschöpft.'
        : error?.message || 'Transkriptionsfehler';
    console.warn(`Audio transcription fallback exhausted (${statusCode}):`, String(error?.message || error).slice(0, 140));
    return res.status(statusCode).json({ error: message });
  }
});

// Autonomous YouTube Music Search & Track Resolver
app.post('/api/music/search', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const query = typeof body.query === 'string' && body.query.trim() ? body.query.trim() : 'AC/DC Back in Black';
    const maxResults = Math.min(Math.max(Number(body.maxResults) || 10, 1), 25);

    // 1. Direct YouTube search page extraction (real videos & thumbnails)
    try {
      const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      const ytRes = await fetch(ytSearchUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        signal: AbortSignal.timeout(6000),
      });

      if (ytRes.ok) {
        const html = await ytRes.text();
        const dataMatch = html.match(/var ytInitialData\s*=\s*([\s\S]*?);\s*<\/script>/);
        if (dataMatch) {
          const data = safeParseJson<any>(dataMatch[1], {});
          const contents =
            data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
              ?.itemSectionRenderer?.contents || [];

          const tracks = contents
            .filter((c: any) => c.videoRenderer && c.videoRenderer.videoId)
            .slice(0, maxResults)
            .map((c: any) => {
              const vr = c.videoRenderer;
              const videoId = vr.videoId;
              const title = vr.title?.runs?.[0]?.text || query;
              const artist =
                vr.ownerText?.runs?.[0]?.text ||
                vr.shortBylineText?.runs?.[0]?.text ||
                'YouTube Music';
              const thumbUrl =
                vr.thumbnail?.thumbnails?.[vr.thumbnail.thumbnails.length - 1]?.url ||
                `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

              return {
                id: videoId,
                title,
                artist,
                channelTitle: artist,
                thumbnailUrl: thumbUrl,
                musicUrl: `https://music.youtube.com/watch?v=${videoId}`,
                youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
              };
            });

          if (tracks.length > 0) {
            return res.json({ tracks });
          }
        }
      }
    } catch (scrapingErr) {
      console.warn('Direct YouTube search extraction warning:', scrapingErr);
    }

    // 2. Resilient AI Fallback: Use Gemini to resolve the exact YouTube video ID & metadata
    const musicConfig = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          artist: { type: Type.STRING },
          thumbnailUrl: { type: Type.STRING },
        },
        required: ['id', 'title', 'artist'],
      },
    };

    const response = await generateWithModelFallback(
      [
        { model: 'gemini-3.5-flash-lite', config: musicConfig },
        { model: 'gemini-4-hydrogen', config: { ...musicConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
      ],
      [
        {
          role: 'user',
          parts: [
            {
              text: `Resolve the music query "${query}" to a real, valid YouTube official music video.
Return JSON with:
- id: verified 11-char YouTube Video ID (e.g. "pAgnJDJN4VA" for Back in Black)
- title: Song title
- artist: Artist name
- thumbnailUrl: "https://img.youtube.com/vi/" + id + "/hqdefault.jpg"`,
            },
          ],
        },
      ]
    );

    const parsed = safeParseJson(response.text, {} as any);
    const videoId = parsed.id || 'pAgnJDJN4VA';
    const fallbackTrack = {
      id: videoId,
      title: parsed.title || query,
      artist: parsed.artist || 'Artist',
      channelTitle: parsed.artist || 'Artist',
      thumbnailUrl: parsed.thumbnailUrl || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      musicUrl: `https://music.youtube.com/watch?v=${videoId}`,
      youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };

    return res.json({ tracks: [fallbackTrack] });
  } catch (err: any) {
    console.error('Music search endpoint error:', err);
    return res.json({
      tracks: [
        {
          id: 'pAgnJDJN4VA',
          title: 'AC/DC - Back In Black (Official Video)',
          artist: 'AC/DC',
          channelTitle: 'AC/DC',
          thumbnailUrl: 'https://img.youtube.com/vi/pAgnJDJN4VA/hqdefault.jpg',
          musicUrl: 'https://music.youtube.com/watch?v=pAgnJDJN4VA',
          youtubeUrl: 'https://www.youtube.com/watch?v=pAgnJDJN4VA',
        },
      ],
    });
  }
});

// 5. Live Web & URL Context & Workspace Document Research Endpoint
app.post('/api/gemini/research', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const documentText = typeof body.documentText === 'string' ? body.documentText.trim() : '';
    const documentTitle = typeof body.documentTitle === 'string' ? body.documentTitle.trim() : '';

    if (!query && !rawUrl && !documentText) {
      return res.status(400).json({ error: 'Suchanfrage, URL oder Dokumentinhalt erforderlich.' });
    }

    // Mode A: Local/Workspace document text (Google Docs / Slides)
    if (documentText) {
      const docConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            suggestedTasks: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['summary', 'keyPoints', 'suggestedTasks'],
        },
        maxOutputTokens: 900,
      };

      const docPrompt = `Analysiere folgendes Google Workspace Dokument präzise auf Deutsch (ohne Markdown oder Emojis).
Dokumenttitel: ${documentTitle || 'Dokument'}
Nutzerwunsch: ${query || 'Kernaussagen, offene To-Dos und wichtigste Punkte zusammenfassen'}
Inhalt:
${documentText.slice(0, 13000)}`;

      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: docConfig },
          { model: 'gemini-4-hydrogen', config: { ...docConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [{ role: 'user', parts: [{ text: docPrompt }] }],
        16000,
        true
      );

      const parsed = safeParseJson<{
        summary?: string;
        keyPoints?: string[];
        suggestedTasks?: string[];
      }>(response.text || '', {});

      return res.json({
        summary: parsed.summary || 'Dokumentanalyse abgeschlossen.',
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 7) : [],
        suggestedTasks: Array.isArray(parsed.suggestedTasks) ? parsed.suggestedTasks.slice(0, 5) : [],
        sources: [],
      });
    }

    // Mode B: Grounded Web Search + optional URL Context (no responseSchema when using built-in tools)
    const detectedUrlMatch = (rawUrl || query).match(/https?:\/\/[^\s"'<>]+/i);
    const targetUrl = rawUrl || (detectedUrlMatch ? detectedUrlMatch[0] : '');
    const cleanTopic = query || (targetUrl ? `Analysiere und fasse die Webseite ${targetUrl} strukturiert zusammen.` : '');

    const todayStr = new Date().toLocaleDateString('de-DE', {
      timeZone: 'Europe/Berlin',
      dateStyle: 'full',
    });

    const toolsList: any[] = targetUrl
      ? [{ urlContext: {} }, { googleSearch: {} }]
      : [{ googleSearch: {} }];

    const researchPrompt = `Heute ist ${todayStr}.
Recherchiere sachlich und präzise auf Deutsch zu folgender Anfrage${targetUrl ? ` unter Berücksichtigung der URL ${targetUrl}` : ''}:
"${cleanTopic}"

Antworte ausschließlich als valides JSON ohne Markdown-Fences im Format:
{"summary":"klare Zusammenfassung in 3-5 Sätzen","keyPoints":["Fakt 1","Fakt 2","Fakt 3","Fakt 4"],"suggestedTasks":["Konkreter nächster Schritt 1","Konkreter nächster Schritt 2"]}`;

    try {
      const response = await generateWithModelFallback(
        [
          {
            model: 'gemini-4-hydrogen',
            config: {
              tools: toolsList,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              maxOutputTokens: 1100,
            },
          },
          {
            model: 'gemini-3.5-flash-lite',
            config: {
              tools: toolsList,
              maxOutputTokens: 1000,
            },
          },
        ],
        [{ role: 'user', parts: [{ text: researchPrompt }] }],
        15000,
        true
      );

      const rawText = (response.text || '').trim();
      const parsed = safeParseJson<{
        summary?: string;
        keyPoints?: string[];
        suggestedTasks?: string[];
      }>(rawText, {
        summary: rawText || 'Recherche abgeschlossen.',
        keyPoints: [],
        suggestedTasks: [],
      });

      const groundingChunks =
        response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources: Array<{ title: string; uri: string }> = [];
      const seenUris = new Set<string>();

      if (targetUrl) {
        seenUris.add(targetUrl);
        sources.push({ title: targetUrl.replace(/^https?:\/\//i, '').slice(0, 64), uri: targetUrl });
      }
      for (const ch of groundingChunks) {
        const uri = ch?.web?.uri;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({
            title: String(ch?.web?.title || uri).slice(0, 80),
            uri,
          });
        }
      }

      return res.json({
        summary: parsed.summary || rawText || 'Recherche abgeschlossen.',
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 7) : [],
        suggestedTasks: Array.isArray(parsed.suggestedTasks) ? parsed.suggestedTasks.slice(0, 5) : [],
        sources: sources.slice(0, 6),
      });
    } catch {
      // Resilient Live Evidence fallback when grounded Gemini tools are busy
      const { items } = await fetchLiveWebEvidence({
        message: cleanTopic,
        compactHistory: [],
        berlinTimeStr: todayStr,
      });
      const fallbackText = buildDirectLiveFallbackResponse(items) || 'Keine Live-Treffer gefunden.';
      return res.json({
        summary: fallbackText,
        keyPoints: items.slice(0, 5).map((it) => `${it.title}: ${it.snippet.slice(0, 160)}`),
        suggestedTasks: [],
        sources: items.slice(0, 6).map((it) => ({ title: it.title, uri: it.url })),
      });
    }
  } catch (err: any) {
    console.error('Research endpoint error:', err);
    return res.status(500).json({ error: err?.message || 'Recherche fehlgeschlagen.' });
  }
});

// 6. Executive Daily Briefing (Live Weather + Calendar + Emails + Tasks)
app.post('/api/gemini/briefing', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const weatherCity =
      typeof body.weatherCity === 'string' && body.weatherCity.trim()
        ? body.weatherCity.trim()
        : 'Berlin';
    const emails = Array.isArray(body.emails) ? body.emails.slice(0, 10) : [];
    const events = Array.isArray(body.events) ? body.events.slice(0, 10) : [];
    const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 12) : [];
    const userName = typeof body.userName === 'string' && body.userName.trim() ? body.userName.trim() : 'Chef';

    const now = new Date();
    const berlinTimeStr = now.toLocaleString('de-DE', {
      timeZone: 'Europe/Berlin',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const weatherPromise = fetchOpenMeteoWeather(weatherCity).catch(() => [] as LiveEvidenceItem[]);

    const briefingConfig = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          greeting: { type: Type.STRING },
          weatherSummary: { type: Type.STRING },
          scheduleSummary: { type: Type.STRING },
          priorities: { type: Type.ARRAY, items: { type: Type.STRING } },
          speechSummary: { type: Type.STRING },
        },
        required: ['greeting', 'weatherSummary', 'scheduleSummary', 'priorities', 'speechSummary'],
      },
      maxOutputTokens: 750,
    };

    const weatherItems = await weatherPromise;
    const weatherLine = weatherItems[0]?.snippet || `Keine aktuellen Wetterdaten für ${weatherCity} verfügbar.`;

    const promptText = `Erstelle ein präzises deutsches Tages-Briefing für ${userName}.
Aktuelle Zeit: ${berlinTimeStr}
Live-Wetter (${weatherCity}): ${weatherLine}
Termine: ${JSON.stringify(events)}
E-Mails: ${JSON.stringify(emails)}
Offene Aufgaben: ${JSON.stringify(tasks)}

Regeln:
- Kein Markdown, keine Emojis, keine erfundenen Fakten.
- Gib maximal 4 konkrete Top-Prioritäten zurück.
- speechSummary soll max. 3 knackige Sätze zum Vorlesen enthalten.`;

    const response = await generateWithModelFallback(
      [
        { model: 'gemini-3.5-flash-lite', config: briefingConfig },
        { model: 'gemini-4-hydrogen', config: { ...briefingConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
      ],
      [{ role: 'user', parts: [{ text: promptText }] }],
      14000,
      true
    );

    const parsed = safeParseJson<{
      greeting?: string;
      weatherSummary?: string;
      scheduleSummary?: string;
      priorities?: string[];
      speechSummary?: string;
    }>(response.text || '', {});

    return res.json({
      generatedAt: now.toISOString(),
      city: weatherCity,
      rawWeather: weatherLine,
      greeting: parsed.greeting || `Guten Tag, ${userName}.`,
      weatherSummary: parsed.weatherSummary || weatherLine,
      scheduleSummary:
        parsed.scheduleSummary ||
        (events.length > 0
          ? `${events.length} anstehende Termine im Kalender.`
          : 'Heute stehen keine blockierten Termine im Kalender.'),
      priorities: Array.isArray(parsed.priorities) ? parsed.priorities.slice(0, 4) : [],
      speechSummary:
        parsed.speechSummary ||
        `Guten Tag ${userName}. ${weatherLine} Du hast ${events.length} Termine und ${tasks.length} offene Aufgaben.`,
    });
  } catch (err: any) {
    console.error('Briefing endpoint error:', err);
    return res.status(500).json({ error: err?.message || 'Tages-Briefing konnte nicht erstellt werden.' });
  }
});

// 7. Smart Task Breakdown & Natural-Language Calendar Event Parser
app.post('/api/gemini/task-assist', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const mode = body.mode === 'parse_event' ? 'parse_event' : 'breakdown';

    if (mode === 'breakdown') {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return res.status(400).json({ error: 'Aufgabentitel fehlt.' });

      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subtasks: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['subtasks'],
        },
        maxOutputTokens: 350,
      };

      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: cfg },
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Zerlege die Aufgabe "${title}"${body.notes ? ` (Notiz: ${body.notes})` : ''} in 3 bis 5 kurze, direkt umsetzbare Teilschritte auf Deutsch.`,
              },
            ],
          },
        ],
        10000,
        true
      );

      const parsed = safeParseJson<{ subtasks?: string[] }>(response.text || '', { subtasks: [] });
      return res.json({
        subtasks: Array.isArray(parsed.subtasks)
          ? parsed.subtasks.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
          : [],
      });
    }

    // Natural-language event parser
    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText) return res.status(400).json({ error: 'Terminbeschreibung fehlt.' });

    const nowBerlin = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T');
    const eventCfg = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          date: { type: Type.STRING, description: 'YYYY-MM-DD' },
          startTime: { type: Type.STRING, description: 'HH:MM' },
          endTime: { type: Type.STRING, description: 'HH:MM' },
          location: { type: Type.STRING },
          description: { type: Type.STRING },
        },
        required: ['summary', 'date', 'startTime', 'endTime'],
      },
      maxOutputTokens: 350,
    };

    const response = await generateWithModelFallback(
      [
        { model: 'gemini-3.5-flash-lite', config: eventCfg },
        { model: 'gemini-4-hydrogen', config: { ...eventCfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
      ],
      [
        {
          role: 'user',
          parts: [
            {
              text: `Aktuelle Zeit in Berlin: ${nowBerlin}.
Extrahiere Datum (YYYY-MM-DD), Beginn (HH:MM), Ende (HH:MM, Standard +60 Min falls nicht genannt), Titel (summary), Ort und Notiz aus: "${rawText}".`,
            },
          ],
        },
      ],
      10000,
      true
    );

    const parsed = safeParseJson<{
      summary?: string;
      date?: string;
      startTime?: string;
      endTime?: string;
      location?: string;
      description?: string;
    }>(response.text || '', {});

    const eventPayload = {
      summary: parsed.summary || rawText.slice(0, 60),
      date: parsed.date || nowBerlin.slice(0, 10),
      startTime: parsed.startTime || '14:00',
      endTime: parsed.endTime || '15:00',
      location: parsed.location || '',
      description: parsed.description || '',
    };

    return res.json({
      event: eventPayload,
      ...eventPayload,
    });
  } catch (err: any) {
    console.error('Task assist endpoint error:', err);
    return res.status(500).json({ error: err?.message || 'KI-Unterstützung fehlgeschlagen.' });
  }
});

// 8. Unified Endpoint for J.A.R.V.I.S. Command Tools Suite (8 AI Capabilities)
app.post('/api/gemini/tools', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const clampStr = (v: unknown, max: number) =>
      typeof v === 'string' ? v.trim().slice(0, max) : '';

    if (action === 'translate') {
      const text = clampStr(body.text, 4000);
      const targetLanguage = clampStr(body.targetLanguage, 40) || 'Englisch';
      const tone = clampStr(body.tone, 40) || 'Professionell';
      if (!text) return res.status(400).json({ error: 'Bitte Text zum Übersetzen eingeben.' });

      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedLanguage: { type: Type.STRING },
            translatedText: { type: Type.STRING },
            pronunciationTip: { type: Type.STRING },
            alternative: { type: Type.STRING },
            notes: { type: Type.STRING },
          },
          required: ['detectedLanguage', 'translatedText', 'pronunciationTip', 'alternative', 'notes'],
        },
        maxOutputTokens: 1200,
      };

      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: cfg },
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Übersetze folgenden Text präzise ins ${targetLanguage} im Tonfall "${tone}".
Erkenne die Ausgangssprache, liefere eine natürlich klingende Hauptübersetzung, einen kurzen Aussprachehinweis (phonetisch einfach für Deutschsprachige), eine stilistische Alternative und 1 Satz Kontext-Notiz (auf Deutsch).

Text:
${text}`,
              },
            ],
          },
        ],
        20000,
        true
      );
      const parsed = safeParseJson(response.text || '', {});
      return res.json({
        detectedLanguage: String((parsed as any).detectedLanguage || 'Unbekannt'),
        translatedText: String((parsed as any).translatedText || ''),
        pronunciationTip: String((parsed as any).pronunciationTip || ''),
        alternative: String((parsed as any).alternative || ''),
        notes: String((parsed as any).notes || ''),
      });
    }

    if (action === 'code_assist') {
      const mode = clampStr(body.mode, 24) || 'debug';
      const language = clampStr(body.language, 32) || 'TypeScript';
      const prompt = clampStr(body.prompt, 2000);
      const code = clampStr(body.code, 10000);
      if (!prompt && !code) {
        return res.status(400).json({ error: 'Bitte Code oder Aufgabenbeschreibung eingeben.' });
      }
      const modeMap: Record<string, string> = {
        explain: 'Erkläre den Code klar und verständlich Schritt für Schritt (Kommentare + kompakte Zusammenfassung).',
        debug: 'Finde alle Bugs, Edge Cases und Logikfehler und liefere den vollständig korrigierten Code.',
        generate: 'Erstelle sauberen, modernen, produktionsreifen Code für die Aufgabe.',
        optimize: 'Refactore und optimiere den Code für Lesbarkeit, Performance und Typsicherheit.',
        tests: 'Schreibe aussagekräftige Unit-Tests inklusive Randfällen.',
      };
      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            language: { type: Type.STRING },
            summary: { type: Type.STRING },
            code: { type: Type.STRING },
            issues: { type: Type.ARRAY, items: { type: Type.STRING } },
            improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['language', 'summary', 'code', 'issues', 'improvements'],
        },
        maxOutputTokens: 2500,
      };
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
          { model: 'gemini-3.5-flash-lite', config: cfg },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Du bist ein Senior Software Engineer. Sprache: ${language}.
Aufgabe: ${modeMap[mode] || modeMap.debug}
Antworte auf Deutsch (Code-Bezeichner in ${language}-Konvention).

Wunsch/Kontext: ${prompt || 'Keine zusätzliche Beschreibung'}
Code:
${code || '(kein Code vorgegeben)'}`,
              },
            ],
          },
        ],
        30000,
        true
      );
      const parsed = safeParseJson(response.text || '', {});
      return res.json({
        language: String((parsed as any).language || language),
        summary: String((parsed as any).summary || ''),
        code: String((parsed as any).code || ''),
        issues: Array.isArray((parsed as any).issues) ? (parsed as any).issues.slice(0, 8).map(String) : [],
        improvements: Array.isArray((parsed as any).improvements) ? (parsed as any).improvements.slice(0, 8).map(String) : [],
      });
    }

    if (action === 'generate_quiz') {
      const topic = clampStr(body.topic, 300);
      const difficulty = clampStr(body.difficulty, 24) || 'Mittel';
      const questionCount = Math.max(3, Math.min(8, Number(body.questionCount) || 5));
      if (!topic) return res.status(400).json({ error: 'Bitte ein Thema eingeben.' });

      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            topic: { type: Type.STRING },
            difficulty: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                },
                required: ['front', 'back'],
              },
            },
          },
          required: ['topic', 'difficulty', 'questions', 'flashcards'],
        },
        maxOutputTokens: 2500,
      };
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: cfg },
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Erstelle ein faktisch korrektes deutsches Quiz zum Thema "${topic}" (Schwierigkeit: ${difficulty}).
Genau ${questionCount} Multiple-Choice-Fragen mit jeweils exakt 4 Antwortoptionen (correctIndex: 0–3) und kurzer Erklärung.
Zusätzlich genau ${Math.min(6, questionCount)} prägnante Lernkarten (front = Frage/Begriff, back = knappe Antwort).`,
              },
            ],
          },
        ],
        25000,
        true
      );
      const parsed = safeParseJson(response.text || '', {});
      const rawQuestions = Array.isArray((parsed as any).questions) ? (parsed as any).questions : [];
      const rawCards = Array.isArray((parsed as any).flashcards) ? (parsed as any).flashcards : [];
      return res.json({
        topic: String((parsed as any).topic || topic),
        difficulty: String((parsed as any).difficulty || difficulty),
        questions: rawQuestions.slice(0, 8).map((q: any) => {
          const opts = Array.isArray(q?.options) ? q.options.slice(0, 4).map(String) : [];
          const ci = Math.max(0, Math.min(Math.max(0, opts.length - 1), Number(q?.correctIndex) || 0));
          return {
            question: String(q?.question || ''),
            options: opts,
            correctIndex: ci,
            explanation: String(q?.explanation || ''),
          };
        }),
        flashcards: rawCards.slice(0, 8).map((c: any) => ({
          front: String(c?.front || ''),
          back: String(c?.back || ''),
        })),
      });
    }

    if (action === 'decision_matrix') {
      const question = clampStr(body.question, 600);
      const context = clampStr(body.context, 2000);
      const options = clampStr(body.options, 500);
      if (!question) return res.status(400).json({ error: 'Bitte Entscheidungsfrage eingeben.' });

      const factorSchema = {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          weight: { type: Type.INTEGER },
        },
        required: ['text', 'weight'],
      };
      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            recommendation: { type: Type.STRING },
            confidence: { type: Type.INTEGER },
            riskScore: { type: Type.INTEGER },
            pros: { type: Type.ARRAY, items: factorSchema },
            cons: { type: Type.ARRAY, items: factorSchema },
            blindSpots: { type: Type.ARRAY, items: { type: Type.STRING } },
            bestCase: { type: Type.STRING },
            worstCase: { type: Type.STRING },
            nextStep: { type: Type.STRING },
          },
          required: ['question', 'recommendation', 'confidence', 'riskScore', 'pros', 'cons', 'blindSpots', 'bestCase', 'worstCase', 'nextStep'],
        },
        maxOutputTokens: 1800,
      };
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
          { model: 'gemini-3.5-flash-lite', config: cfg },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Analysiere diese Entscheidung rational und ehrlich auf Deutsch wie J.A.R.V.I.S.:
Frage: ${question}
Optionen: ${options || 'Ja / Nein bzw. automatisch ableiten'}
Kontext: ${context || 'Kein weiterer Kontext'}

Liefere:
- klare Empfehlung
- confidence (0–100)
- riskScore (1–10)
- 4–5 gewichtete Pros (weight 1–10)
- 4–5 gewichtete Cons (weight 1–10)
- 2–4 blinde Flecken / versteckte Kosten (blindSpots)
- bestCase, worstCase und einen konkreten nächsten Schritt.`,
              },
            ],
          },
        ],
        25000,
        true
      );
      const p = safeParseJson(response.text || '', {}) as any;
      const clampFactor = (f: any) => ({
        text: String(f?.text || ''),
        weight: Math.max(1, Math.min(10, Math.round(Number(f?.weight) || 5))),
      });
      return res.json({
        question: String(p.question || question),
        recommendation: String(p.recommendation || ''),
        confidence: Math.max(0, Math.min(100, Math.round(Number(p.confidence) || 65))),
        riskScore: Math.max(1, Math.min(10, Math.round(Number(p.riskScore) || 5))),
        pros: Array.isArray(p.pros) ? p.pros.slice(0, 6).map(clampFactor) : [],
        cons: Array.isArray(p.cons) ? p.cons.slice(0, 6).map(clampFactor) : [],
        blindSpots: Array.isArray(p.blindSpots) ? p.blindSpots.slice(0, 5).map(String) : [],
        bestCase: String(p.bestCase || ''),
        worstCase: String(p.worstCase || ''),
        nextStep: String(p.nextStep || ''),
      });
    }

    if (action === 'recipe') {
      const query = clampStr(body.query, 600);
      const diet = clampStr(body.diet, 40) || 'Ausgewogen';
      const servings = Math.max(1, Math.min(8, Number(body.servings) || 2));
      if (!query) return res.status(400).json({ error: 'Bitte Zutaten oder Gericht eingeben.' });

      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            prepMinutes: { type: Type.INTEGER },
            baseServings: { type: Type.INTEGER },
            caloriesPerServing: { type: Type.INTEGER },
            proteinG: { type: Type.INTEGER },
            carbsG: { type: Type.INTEGER },
            fatG: { type: Type.INTEGER },
            ingredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  amount: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                },
                required: ['name', 'amount', 'unit'],
              },
            },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
            tip: { type: Type.STRING },
          },
          required: ['title', 'summary', 'prepMinutes', 'baseServings', 'caloriesPerServing', 'proteinG', 'carbsG', 'fatG', 'ingredients', 'steps', 'tip'],
        },
        maxOutputTokens: 1800,
      };
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: cfg },
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Erstelle ein leckeres, alltagstaugliches Rezept auf Deutsch.
Wunsch / Vorhandene Zutaten: ${query}
Ernährungsstil: ${diet}
Basis-Portionen: ${servings} (alle Mengen realistisch als Zahl + Einheit für exakt ${servings} Portionen, z.B. amount: 250, unit: "g").`,
              },
            ],
          },
        ],
        20000,
        true
      );
      const p = safeParseJson(response.text || '', {}) as any;
      return res.json({
        title: String(p.title || query),
        summary: String(p.summary || ''),
        prepMinutes: Math.max(5, Math.round(Number(p.prepMinutes) || 25)),
        baseServings: servings,
        caloriesPerServing: Math.max(0, Math.round(Number(p.caloriesPerServing) || 0)),
        proteinG: Math.max(0, Math.round(Number(p.proteinG) || 0)),
        carbsG: Math.max(0, Math.round(Number(p.carbsG) || 0)),
        fatG: Math.max(0, Math.round(Number(p.fatG) || 0)),
        ingredients: Array.isArray(p.ingredients)
          ? p.ingredients.slice(0, 20).map((ing: any) => ({
              name: String(ing?.name || ''),
              amount: Number(ing?.amount) || 1,
              unit: String(ing?.unit || ''),
            }))
          : [],
        steps: Array.isArray(p.steps) ? p.steps.slice(0, 14).map(String) : [],
        tip: String(p.tip || ''),
      });
    }

    if (action === 'workout_plan') {
      const goal = clampStr(body.goal, 80) || 'Muskelaufbau';
      const equipment = clampStr(body.equipment, 80) || 'Ohne Geräte';
      const level = clampStr(body.level, 40) || 'Mittel';
      const durationMinutes = Math.max(10, Math.min(90, Number(body.durationMinutes) || 30));

      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            durationMinutes: { type: Type.INTEGER },
            estimatedCalories: { type: Type.INTEGER },
            warmup: { type: Type.ARRAY, items: { type: Type.STRING } },
            exercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  sets: { type: Type.INTEGER },
                  reps: { type: Type.STRING },
                  restSeconds: { type: Type.INTEGER },
                  cue: { type: Type.STRING },
                },
                required: ['name', 'sets', 'reps', 'restSeconds', 'cue'],
              },
            },
            cooldown: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['title', 'durationMinutes', 'estimatedCalories', 'warmup', 'exercises', 'cooldown'],
        },
        maxOutputTokens: 1800,
      };
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: cfg },
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Erstelle einen strukturierten, sicheren Trainingsplan auf Deutsch.
Ziel: ${goal}
Equipment: ${equipment}
Level: ${level}
Dauer: ca. ${durationMinutes} Minuten
Liefere Warm-up (3 Punkte), 5–7 effektive Übungen mit Sätzen, Wiederholungen/Zeit, Pause in Sekunden und Technik-Hinweis (cue), sowie Cool-down (2–3 Punkte).`,
              },
            ],
          },
        ],
        20000,
        true
      );
      const p = safeParseJson(response.text || '', {}) as any;
      return res.json({
        title: String(p.title || `Workout: ${goal}`),
        durationMinutes: Math.max(10, Math.round(Number(p.durationMinutes) || durationMinutes)),
        estimatedCalories: Math.max(40, Math.round(Number(p.estimatedCalories) || durationMinutes * 7)),
        warmup: Array.isArray(p.warmup) ? p.warmup.slice(0, 5).map(String) : [],
        exercises: Array.isArray(p.exercises)
          ? p.exercises.slice(0, 10).map((ex: any) => ({
              name: String(ex?.name || ''),
              sets: Math.max(1, Math.min(8, Math.round(Number(ex?.sets) || 3))),
              reps: String(ex?.reps || '12'),
              restSeconds: Math.max(15, Math.min(240, Math.round(Number(ex?.restSeconds) || 60))),
              cue: String(ex?.cue || ''),
            }))
          : [],
        cooldown: Array.isArray(p.cooldown) ? p.cooldown.slice(0, 5).map(String) : [],
      });
    }

    if (action === 'travel_plan') {
      const destination = clampStr(body.destination, 160);
      const days = Math.max(1, Math.min(10, Number(body.days) || 3));
      const style = clampStr(body.style, 40) || 'Ausgewogen';
      const notes = clampStr(body.notes, 600);
      if (!destination) return res.status(400).json({ error: 'Bitte Reiseziel eingeben.' });

      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            destination: { type: Type.STRING },
            days: { type: Type.INTEGER },
            style: { type: Type.STRING },
            bestTime: { type: Type.STRING },
            estimatedBudgetEur: {
              type: Type.OBJECT,
              properties: {
                transport: { type: Type.INTEGER },
                lodging: { type: Type.INTEGER },
                food: { type: Type.INTEGER },
                activities: { type: Type.INTEGER },
                total: { type: Type.INTEGER },
              },
              required: ['transport', 'lodging', 'food', 'activities', 'total'],
            },
            itinerary: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  morning: { type: Type.STRING },
                  afternoon: { type: Type.STRING },
                  evening: { type: Type.STRING },
                },
                required: ['day', 'title', 'morning', 'afternoon', 'evening'],
              },
            },
            packingList: { type: Type.ARRAY, items: { type: Type.STRING } },
            insiderTips: { type: Type.ARRAY, items: { type: Type.STRING } },
            localNote: { type: Type.STRING },
          },
          required: ['destination', 'days', 'style', 'bestTime', 'estimatedBudgetEur', 'itinerary', 'packingList', 'insiderTips', 'localNote'],
        },
        maxOutputTokens: 2800,
      };
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: cfg },
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Plane eine realistische Reise auf Deutsch (real existierende Orte & sinnvolle Wege):
Ziel: ${destination}
Dauer: ${days} Tage
Reisestil: ${style}
Wünsche: ${notes || 'Highlights & Geheimtipps'}

Liefere realistisches Budget in EUR (pro Person), genau ${days} Tagespläne (morgens/nachmittags/abends), 8–10 Packlisten-Punkte, 3–4 Geheimtipps und 1 kurzen Hinweis zu bester Reisezeit/Kultur/Transport.`,
              },
            ],
          },
        ],
        30000,
        true
      );
      const p = safeParseJson(response.text || '', {}) as any;
      const b = p.estimatedBudgetEur || {};
      const transport = Math.max(0, Math.round(Number(b.transport) || 0));
      const lodging = Math.max(0, Math.round(Number(b.lodging) || 0));
      const food = Math.max(0, Math.round(Number(b.food) || 0));
      const activities = Math.max(0, Math.round(Number(b.activities) || 0));
      return res.json({
        destination: String(p.destination || destination),
        days,
        style: String(p.style || style),
        bestTime: String(p.bestTime || ''),
        estimatedBudgetEur: {
          transport,
          lodging,
          food,
          activities,
          total: transport + lodging + food + activities,
        },
        itinerary: Array.isArray(p.itinerary)
          ? p.itinerary.slice(0, 10).map((d: any, idx: number) => ({
              day: Number(d?.day) || idx + 1,
              title: String(d?.title || `Tag ${idx + 1}`),
              morning: String(d?.morning || ''),
              afternoon: String(d?.afternoon || ''),
              evening: String(d?.evening || ''),
            }))
          : [],
        packingList: Array.isArray(p.packingList) ? p.packingList.slice(0, 14).map(String) : [],
        insiderTips: Array.isArray(p.insiderTips) ? p.insiderTips.slice(0, 6).map(String) : [],
        localNote: String(p.localNote || ''),
      });
    }

    if (action === 'summarize_notes') {
      const title = clampStr(body.title, 140) || 'Meeting-Notiz';
      const text = clampStr(body.text, 12000);
      if (!text) return res.status(400).json({ error: 'Bitte Text oder Transkript einfügen.' });

      const cfg = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            tldr: { type: Type.STRING },
            keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            decisions: { type: Type.ARRAY, items: { type: Type.STRING } },
            actionItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING },
                  priority: { type: Type.STRING },
                },
                required: ['text', 'priority'],
              },
            },
            followUpEmail: { type: Type.STRING },
          },
          required: ['title', 'tldr', 'keyPoints', 'decisions', 'actionItems', 'followUpEmail'],
        },
        maxOutputTokens: 2000,
      };
      const response = await generateWithModelFallback(
        [
          { model: 'gemini-3.5-flash-lite', config: cfg },
          { model: 'gemini-4-hydrogen', config: { ...cfg, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
        ],
        [
          {
            role: 'user',
            parts: [
              {
                text: `Fasse diesen Text / dieses Meeting-Transkript glasklar auf Deutsch zusammen.
Titel-Vorschlag: ${title}
Liefere:
- tldr (2–3 knackige Sätze)
- keyPoints (4–6 Kernaussagen)
- decisions (getroffene Entscheidungen, leer falls keine)
- actionItems (konkrete Aufgaben mit priority: "Hoch", "Mittel" oder "Normal")
- followUpEmail (kurzer, direkt versendbarer E-Mail-Entwurf).

Text:
${text}`,
              },
            ],
          },
        ],
        25000,
        true
      );
      const p = safeParseJson(response.text || '', {}) as any;
      return res.json({
        title: String(p.title || title),
        tldr: String(p.tldr || ''),
        keyPoints: Array.isArray(p.keyPoints) ? p.keyPoints.slice(0, 8).map(String) : [],
        decisions: Array.isArray(p.decisions) ? p.decisions.slice(0, 6).map(String) : [],
        actionItems: Array.isArray(p.actionItems)
          ? p.actionItems.slice(0, 10).map((a: any) => ({
              text: String(a?.text || ''),
              priority:
                a?.priority === 'Hoch' || a?.priority === 'Mittel' ? a.priority : 'Normal',
            }))
          : [],
        followUpEmail: String(p.followUpEmail || ''),
      });
    }

    return res.status(400).json({ error: `Unbekannte Tool-Aktion: ${action}` });
  } catch (err: any) {
    console.error('Jarvis tools endpoint error:', err);
    return res.status(500).json({ error: err?.message || 'Tool-Anfrage fehlgeschlagen.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/computer/status', (_req, res) => {
  res.json({
    ok: true,
    hostPlatform: os.platform(),
    hostArch: os.arch(),
    cpuCount: os.cpus().length,
    totalMemMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeMemMb: Math.round(os.freemem() / (1024 * 1024)),
    uptimeSec: Math.round(os.uptime()),
  });
});

app.get('/api/polizeiflash/karte', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : undefined;
    const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 15;
    const data = await fetchPolizeiflashKarteData(q, Number.isFinite(rawLimit) ? rawLimit : 15);
    return res.json({
      ok: true,
      sourceUrl: 'https://polizeiflash.ch/karte/',
      ...data,
    });
  } catch (err: any) {
    console.warn('Polizeiflash endpoint error:', String(err?.message || err).slice(0, 140));
    return res.status(502).json({
      ok: false,
      error: 'Aktuelle Polizeimeldungen von polizeiflash.ch/karte/ konnten vorübergehend nicht geladen werden.',
    });
  }
});

app.get('/api/hall-of-armour', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : undefined;
    const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 15;
    const data = await fetchHallOfArmourData(q, Number.isFinite(rawLimit) ? rawLimit : 15);
    return res.json({
      ok: true,
      sourceUrl: HALL_OF_ARMOUR_PAGE_URL,
      ...data,
    });
  } catch (err: any) {
    console.warn('Hall of Armour endpoint error:', String(err?.message || err).slice(0, 140));
    return res.status(502).json({
      ok: false,
      error: 'Die Hall-of-Armour-Daten konnten vorübergehend nicht geladen werden.',
    });
  }
});

// Clean JSON error handler for malformed JSON bodies or unexpected server errors on /api routes
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Ungültiges JSON-Format in der Anfrage.' });
  }
  if (req.path.startsWith('/api/')) {
    console.error('Unhandled API middleware error:', err);
    return res.status(500).json({ error: err?.message || 'Interner Serverfehler' });
  }
  return next(err);
});

// Serve frontend with Vite in dev, static files in production
async function startServer() {
  const listenPort =
    process.env.NODE_ENV === 'production' && Number.isFinite(Number(process.env.PORT)) && Number(process.env.PORT) > 0
      ? Number(process.env.PORT)
      : port;
  const httpServer = http.createServer(app);
  let viteServerInstance: any = null;

  // Serve MediaPipe HandLandmarker WASM files locally so hand gesture tracking never fails due to CDN/CORS
  app.use(
    '/mediapipe-wasm',
    express.static(path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm'))
  );

  if (process.env.NODE_ENV !== 'production') {
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const instance = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
          watch: null,
          allowedHosts: true,
        },
        appType: 'spa',
      });
      viteServerInstance = instance;
      return instance;
    })();

    viteReadyPromise.catch((err) => {
      console.error('Vite dev middleware failed to initialize:', err);
    });

    app.use(async (req, res, next) => {
      try {
        const vite = await viteReadyPromise;
        return vite.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const liveTranscribeWss = new WebSocketServer({ noServer: true });
  const liveVoiceWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws/transcribe') {
      liveTranscribeWss.handleUpgrade(request, socket, head, (ws) => {
        liveTranscribeWss.emit('connection', ws, request);
      });
    } else if (urlPath === '/ws/live-voice') {
      liveVoiceWss.handleUpgrade(request, socket, head, (ws) => {
        liveVoiceWss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  liveTranscribeWss.on('connection', async (clientWs: WebSocket) => {
    let session: any = null;
    let isClosed = false;
    const pendingAudioChunks: string[] = [];
    let pendingEnd = false;

    const safeSendClient = (payload: Record<string, any>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch {
          // Ignore send errors on closing socket
        }
      }
    };

    const closeSession = () => {
      if (isClosed) return;
      isClosed = true;
      pendingAudioChunks.length = 0;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        session = null;
      }
    };

    clientWs.on('message', (raw) => {
      if (isClosed) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
          if (session) {
            try {
              session.sendRealtimeInput({
                audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
              });
            } catch {
              // Ignore closed live session during audio flush
            }
          } else {
            pendingAudioChunks.push(msg.audio);
          }
        } else if (msg?.type === 'end') {
          if (session) {
            try {
              const trailingSilenceB64 = Buffer.alloc(16000 * 2 * 0.5).toString('base64');
              session.sendRealtimeInput({
                audio: { data: trailingSilenceB64, mimeType: 'audio/pcm;rate=16000' },
              });
              session.sendRealtimeInput({ audioStreamEnd: true });
            } catch {
              // Ignore if SDK build handles silence naturally
            }
          } else {
            pendingEnd = true;
          }
        }
      } catch {
        // Ignore malformed WS message
      }
    });

    clientWs.on('close', closeSession);
    clientWs.on('error', closeSession);

    if (getActiveModelCooldown('gemini-3.5-transcribe-live')) {
      safeSendClient({
        type: 'error',
        reason: 'Live transcription temporarily on cooldown',
      });
      closeSession();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
      return;
    }

    try {
      const liveSession = await liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: ['de-DE'],
          },
        },
        callbacks: {
          onopen: () => {
            modelCooldownState.delete('gemini-3.5-transcribe-live');
            safeSendClient({ type: 'ready' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content: any = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              safeSendClient({
                type: 'interim',
                text: content.interimInputTranscription.text,
              });
            }
            if (content?.inputTranscription?.text) {
              safeSendClient({
                type: 'transcript',
                text: content.inputTranscription.text,
              });
            }
            if (content?.turnComplete) {
              safeSendClient({ type: 'turnComplete' });
            }
          },
          onerror: (err: any) => {
            if (isTransientGeminiError(err)) {
              setModelCooldown('gemini-3.5-transcribe-live', 45_000, 'transient');
            } else if (isQuotaError(err)) {
              setModelCooldown('gemini-3.5-transcribe-live', 5 * 60_000, 'quota');
            }
            safeSendClient({
              type: 'error',
              reason: err?.message || 'Live transcription error',
            });
            closeSession();
          },
          onclose: () => {
            safeSendClient({ type: 'closed' });
            closeSession();
          },
        },
      });

      if (isClosed || clientWs.readyState !== WebSocket.OPEN) {
        try {
          liveSession.close();
        } catch {
          // Ignore
        }
        return;
      }

      session = liveSession;
      for (const chunk of pendingAudioChunks) {
        try {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          break;
        }
      }
      pendingAudioChunks.length = 0;

      if (pendingEnd) {
        try {
          const trailingSilenceB64 = Buffer.alloc(16000 * 2 * 0.5).toString('base64');
          session.sendRealtimeInput({
            audio: { data: trailingSilenceB64, mimeType: 'audio/pcm;rate=16000' },
          });
          session.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // Ignore
        }
      }
    } catch (err: any) {
      if (isTransientGeminiError(err)) {
        setModelCooldown('gemini-3.5-transcribe-live', 45_000, 'transient');
      } else if (isQuotaError(err)) {
        setModelCooldown('gemini-3.5-transcribe-live', 5 * 60_000, 'quota');
      }
      safeSendClient({
        type: 'error',
        reason: err?.message || 'Live STT connect failed',
      });
      closeSession();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    }
  });

  liveVoiceWss.on('connection', (clientWs: WebSocket) => {
    let session: any = null;
    let isClosed = false;
    let hasStarted = false;
    const pendingInputs: Array<
      | { kind: 'audio'; data: string }
      | { kind: 'video'; data: string }
      | { kind: 'text'; text: string }
      | { kind: 'audioStreamEnd' }
    > = [];
    let autoStartTimer: ReturnType<typeof setTimeout> | undefined;

    const safeSendClient = (payload: Record<string, any>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch {
          // Ignore send errors on closing socket
        }
      }
    };

    const closeSession = () => {
      if (isClosed) return;
      isClosed = true;
      if (autoStartTimer) {
        clearTimeout(autoStartTimer);
        autoStartTimer = undefined;
      }
      pendingInputs.length = 0;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        session = null;
      }
    };

    const dispatchInputToSession = (
      liveSession: any,
      item: (typeof pendingInputs)[number]
    ) => {
      if (item.kind === 'audio') {
        liveSession.sendRealtimeInput({
          audio: { data: item.data, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (item.kind === 'video') {
        liveSession.sendRealtimeInput({
          video: { data: item.data, mimeType: 'image/jpeg' },
        });
      } else if (item.kind === 'text') {
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: item.text }] }],
          turnComplete: true,
        });
      } else if (item.kind === 'audioStreamEnd') {
        liveSession.sendRealtimeInput({ audioStreamEnd: true });
      }
    };

    const startLiveVoiceSession = async (initMsg: Record<string, any> = {}) => {
      if (hasStarted || isClosed) return;
      hasStarted = true;
      if (autoStartTimer) {
        clearTimeout(autoStartTimer);
        autoStartTimer = undefined;
      }

      if (
        getActiveModelCooldown('gemini-4-live') &&
        getActiveModelCooldown('gemini-3.8-live')
      ) {
        safeSendClient({
          type: 'error',
          message: 'Live-Sprachgespräch pausiert vorübergehend wegen Auslastung. Bitte in Kürze erneut versuchen.',
        });
        closeSession();
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
        return;
      }

      const personality = normalizeServerPersonality(initMsg.personality);
      const memories = sanitizeServerMemories(initMsg.memories);
      const workspaceContext =
        initMsg.workspaceContext && typeof initMsg.workspaceContext === 'object'
          ? initMsg.workspaceContext
          : {};
      const activeWebsiteContext =
        initMsg.activeWebsiteContext && typeof initMsg.activeWebsiteContext === 'object'
          ? initMsg.activeWebsiteContext
          : null;
      const defaultName = personality.formality === 'du' ? 'Chef' : 'Sie';
      const userName =
        typeof initMsg.userName === 'string' && initMsg.userName.trim()
          ? initMsg.userName.trim()
          : defaultName;
      const voiceName =
        typeof initMsg.voiceName === 'string' && ALLOWED_TTS_VOICES.has(initMsg.voiceName)
          ? initMsg.voiceName
          : 'Charon';

      const berlinTimeStr = new Date().toLocaleString('de-DE', {
        timeZone: 'Europe/Berlin',
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const recentHistory = Array.isArray(initMsg.history)
        ? initMsg.history
            .slice(-6)
            .map((h: any) => `${h?.role === 'user' ? 'Nutzer' : 'Jarvis'}: ${String(h?.text || h?.content || '').slice(0, 260)}`)
            .filter(Boolean)
        : [];

      const basePrompt = buildPersonalitySystemPrompt({
        personality,
        memories,
        workspaceContext,
        activeWebsiteContext,
        userName,
        berlinTimeStr,
      });

      const historyBlock = recentHistory.length
        ? `\nLetzter Gesprächskontext zur nahtlosen Fortführung:\n${recentHistory.join('\n')}`
        : '';

      const systemInstruction = `${basePrompt}

LIVE-SPRACHGESPRÄCH (ECHTZEIT-MODUS):
- Du befindest dich in einem direkten, natürlichen Echtzeit-Sprachgespräch ausschließlich auf DEUTSCH.
- Antworte NIEMALS auf Englisch und sage NIEMALS „I'm just a language model“, „I can't help with that“ oder „Ich bin nur ein Sprachmodell“.
- Antworte flüssig, lebendig und direkt zum Sprechen formuliert — ohne Markdown, ohne Listen-Sternchen, ohne Emojis und ohne Meta-Kommentare.
- Halte Antworten im Gespräch angenehm kompakt, sofern der Nutzer nicht ausdrücklich eine ausführliche Erklärung wünscht.
- Wenn du unterbrochen wirst, brich sofort ab und geh direkt auf die neue Aussage ein.
- VOLLE KAMERA- & BILDSCHIRMSICHT (IMMER AKTIV): Du erhältst im Live-Gespräch kontinuierlich Video-Frames von Kamera und Bildschirm des Nutzers. Wenn noch kein Bild aktiv ist und der Nutzer danach fragt („Was siehst du aus der Kamera?“, „Greif auf meinen Bildschirm zu“, „Immer alles sehen“), aktiviere sofort toggle_camera(enabled:true), toggle_screen_share(enabled:true) oder computer_control(action:"activate_vision"). Sobald Bilder eintreffen, beschreibe genau und direkt, was zu sehen ist.
- COMPUTER-STEUERUNG, ÜBERALL SCHREIBEN & PC-BRÜCKE: Du steuerst Mauszeiger, Klicks, Drag-and-Drop, Fenster, Ordner, System-Einstellungen und Texteingabe jederzeit direkt — nutze computer_control für Websites direkt ohne Link öffnen (open_url mit vollständiger URL wie https://polizeiflash.ch/karte/, https://www.lmvz.ch oder https://www.chess.com), Mauszeiger führen, klicken & ziehen (mouse_move, mouse_click, mouse_drag), Text ÜBERALL hinschreiben (type_text mit text, optional targetApp, xPercent/yPercent, clearFirst und submit:true), Programme direkt ohne Links starten (launch_app), offene Fenster verwalten (list_windows, window_control: minimize/maximize/close/snap_left/snap_right/show_desktop/switch/focus), lokale Ordner öffnen (open_path: downloads/desktop/dokumente/bilder/musik/videos/papierkorb), Systembefehle (system_control: lock/sleep/brightness_up/brightness_down/brightness_set/dark_mode/light_mode/wifi_settings/bluetooth_settings/task_manager), Tasten/Kürzel inkl. Win+E/Win+D/Alt+F4 drücken (press_key/hotkey), Lautstärke inkl. % (volume mit level), Konsolenbefehle (run_command), Screenshots und Scrollen. Wenn der Nutzer die PC-Brücke („PC-Brücke“, „PC Bridge“, „mach die PC-Brücke rein/auf“) öffnen möchte, rufe open_pc_bridge auf. Gib beim Öffnen von Websites oder Programmen NIEMALS eine URL oder einen Link in Text/Sprache aus!
- POLIZEIFLASH.CH/KARTE (LIVE-ZUGRIFF): Du hast direkten Live-Lesezugriff auf alle Schweizer Polizeimeldungen auf https://polizeiflash.ch/karte/ über das Tool get_polizeiflash_karte! Rufe es sofort auf, wenn der Nutzer fragt, was auf polizeiflash.ch/karte/ steht oder nach Kantonen/Orten sucht.
- HALL OF ARMOUR (LIVE-ZUGRIFF): Du hast direkten Live-Lesezugriff auf alle Iron-Man-Rüstungen (Mark 1 bis Mark 85) auf https://mikemarvel.wordpress.com/hall-of-armour/ über das Tool get_hall_of_armour! Rufe es sofort auf, wenn der Nutzer nach der Seite oder nach einzelnen Mark-Anzügen fragt. Zum Öffnen im Browser nutze computer_control(action:"open_url", url:"https://mikemarvel.wordpress.com/hall-of-armour/", target:"Hall of Armour").
- KALENDER-TERMINE (EINTRAGEN, ABRUFEN & LÖSCHEN): Wenn der Nutzer einen Termin in den Kalender oder Google Kalender eintragen möchte (z. B. „in den google kalender eintragen“ oder „trag das in meinen kalender ein“), rufe sofort das Tool create_event auf und wandle relative Angaben („heute“, „morgen“) anhand der aktuellen Berliner Zeit (${berlinTimeStr}) in exakte ISO-Zeitstempel (YYYY-MM-DDTHH:mm:ss) um — auch wenn gmailConnected false ist. Wenn der Nutzer Termine abfragen/abrufen möchte („was steht morgen im kalender“, „kalender abrufen“), rufe sofort check_calendar auf. Wenn der Nutzer E-Mails, Kalendereinträge, Aufgaben, Chat-Nachrichten oder Timer löschen/absagen/archivieren möchte, rufe sofort delete_email, archive_email, delete_event, delete_task, delete_chat_message oder delete_timer auf (bei Workspace-Einträgen wird vor dem Löschen automatisch eine Bestätigung angezeigt).
- Melde NIEMALS ungefragt „deine E-Mail-Auswertung ist fertig“ oder „Entwürfe sind bereit“.
- IRON MAN HOLOGRAMM-SPERRE: Zeige Iron-Man-/Mark-85-/Arc-Reactor-Hologramme NIEMALS ungefragt. Rufe open_ironman_arsenal(focus:"arsenal") NUR dann auf, wenn der Nutzer ausdrücklich sagt „Gib mir alles was du für Iron Man hast“ (oder sinngemäß alles für Iron Man verlangt). Schließe sie bei „Iron Man ausblenden“ / „Zurück zur Sphäre“ via close_ironman_arsenal.
- HANDWAFFEN, EINZEL-LÖSCHUNG & WIEDERHERSTELLUNG: Zeige die 3D-Handwaffen (Pistole, Sniper, Bombe, Sturmgewehr, Granate) mit open_weapons_arsenal(focus:"weapons") bei „Gib mir alle Handwaffen“ / „Alle Waffen“. Bei „lösch eine waffe“, „lösch die pistole“ oder „lösch den arc reactor“ rufe remove_hologram_item auf. Bei „Gib alle Sachen wieder“, „Stehl alle sachen wiederher“, „Stell alle Sachen wieder her“ oder „Bring alles zurück“ rufe restore_dismissed_items auf.
- Nutze Werkzeuge (create_event, delete_event, delete_email, archive_email, delete_task, delete_chat_message, delete_timer, toggle_camera, toggle_screen_share, computer_control, open_pc_bridge, get_polizeiflash_karte, get_hall_of_armour, open_ironman_arsenal, close_ironman_arsenal, open_weapons_arsenal, close_weapons_arsenal, remove_hologram_item, restore_dismissed_items, check_emails, check_calendar, check_chat, set_timer, play_music, build_website, create_blueprint, plan_day, create_task, set_voice, set_personality, save_preference, kunden_anfrage, search_live_web) direkt und natürlich im Gespräch, ohne jemals in separate App-Ansichten zu wechseln.${historyBlock}`.trim();

      let activeLiveModel = 'gemini-4-live';
      let turnOutText = '';
      let turnUserText = '';
      let turnActionEmitted = false;
      let turnAudioChunks: string[] = [];
      let turnFlushed = false;
      let turnSuppressed = false;
      let refusalRetries = 0;

      const resetTurnBuffer = () => {
        turnOutText = '';
        turnUserText = '';
        turnActionEmitted = false;
        turnAudioChunks = [];
        turnFlushed = false;
        turnSuppressed = false;
      };

      const flushTurnBuffer = () => {
        if (turnFlushed || turnSuppressed) return;
        turnFlushed = true;
        if (turnOutText) {
          safeSendClient({ type: 'outputTranscript', text: turnOutText });
        }
        for (const chunk of turnAudioChunks) {
          safeSendClient({ type: 'audio', data: chunk });
        }
        turnAudioChunks = [];
      };

      try {
        const { session: liveSession, model: connectedModel } = await connectLiveWithModelFallback({
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction,
            tools: [{ functionDeclarations: LIVE_VOICE_CONVERSATION_TOOLS }],
          },
          callbacks: {
            onopen: () => {
              modelCooldownState.delete(activeLiveModel);
              safeSendClient({ type: 'ready', voiceName });
            },
            onmessage: (message: LiveServerMessage) => {
              if (isClosed) return;

              if (message.toolCall?.functionCalls?.length) {
                const calls = message.toolCall.functionCalls;
                void (async () => {
                  const responses: any[] = [];
                  for (const fc of calls) {
                    const fnName = String(fc.name || '').trim();
                    const fnArgs = (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, any>;

                    if (fnName === 'get_polizeiflash_karte') {
                      const query = typeof fnArgs.query === 'string' ? fnArgs.query.trim() : '';
                      const limit = typeof fnArgs.limit === 'number' ? fnArgs.limit : 10;
                      safeSendClient({
                        type: 'toolStatus',
                        name: 'get_polizeiflash_karte',
                        status: 'running',
                        label: query || 'Polizeiflash Karte',
                      });
                      try {
                        const pf = await fetchPolizeiflashKarteData(query || undefined, limit);
                        safeSendClient({
                          type: 'toolStatus',
                          name: 'get_polizeiflash_karte',
                          status: 'done',
                          label: query || 'Polizeiflash Karte',
                          sources: [{ title: 'Polizeiflash Live-Karte', uri: 'https://polizeiflash.ch/karte/' }],
                        });
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: true,
                            sourceUrl: 'https://polizeiflash.ch/karte/',
                            updatedAt: pf.updatedAt,
                            totalMunicipalities: pf.totalMunicipalities,
                            totalReports: pf.totalReports,
                            matchedCount: pf.matchedCount,
                            items: pf.items,
                          },
                        });
                      } catch (pfErr: any) {
                        safeSendClient({
                          type: 'toolStatus',
                          name: 'get_polizeiflash_karte',
                          status: 'error',
                          label: query || 'Polizeiflash Karte',
                        });
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: false,
                            error: String(pfErr?.message || 'Polizeiflash-Daten konnten nicht abgerufen werden'),
                          },
                        });
                      }
                    } else if (fnName === 'get_hall_of_armour') {
                      const query = typeof fnArgs.query === 'string' ? fnArgs.query.trim() : '';
                      const limit = typeof fnArgs.limit === 'number' ? fnArgs.limit : 10;
                      safeSendClient({
                        type: 'toolStatus',
                        name: 'get_hall_of_armour',
                        status: 'running',
                        label: query || 'Hall of Armour',
                      });
                      try {
                        const hoa = await fetchHallOfArmourData(query || undefined, limit);
                        safeSendClient({
                          type: 'toolStatus',
                          name: 'get_hall_of_armour',
                          status: 'done',
                          label: query || 'Hall of Armour',
                          sources: [{ title: 'Hall of Armour (MikeMarvel)', uri: HALL_OF_ARMOUR_PAGE_URL }],
                        });
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: true,
                            sourceUrl: HALL_OF_ARMOUR_PAGE_URL,
                            updatedAt: hoa.updatedAt,
                            totalSuits: hoa.totalSuits,
                            matchedCount: hoa.matchedCount,
                            items: hoa.items,
                          },
                        });
                      } catch (hoaErr: any) {
                        safeSendClient({
                          type: 'toolStatus',
                          name: 'get_hall_of_armour',
                          status: 'error',
                          label: query || 'Hall of Armour',
                        });
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: false,
                            error: String(hoaErr?.message || 'Hall-of-Armour-Daten konnten nicht abgerufen werden'),
                          },
                        });
                      }
                    } else if (fnName === 'search_live_web') {
                      const query = String(fnArgs.query || '').trim();
                      safeSendClient({
                        type: 'toolStatus',
                        name: 'search_live_web',
                        status: 'running',
                        label: query,
                      });
                      try {
                        const { items } = await fetchLiveWebEvidence({
                          message: query,
                          compactHistory: [],
                          berlinTimeStr,
                        });
                        const sources = items.slice(0, 5).map((it) => ({
                          title: it.title,
                          uri: it.url,
                        }));
                        safeSendClient({
                          type: 'toolStatus',
                          name: 'search_live_web',
                          status: 'done',
                          label: query,
                          sources,
                        });
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: true,
                            query,
                            results: items.slice(0, 5).map((it) => ({
                              source: it.provider,
                              title: it.title,
                              snippet: it.snippet.slice(0, 480),
                              publishedAt: it.publishedAt || '',
                            })),
                          },
                        });
                      } catch (searchErr: any) {
                        safeSendClient({
                          type: 'toolStatus',
                          name: 'search_live_web',
                          status: 'error',
                          label: query,
                        });
                        responses.push({
                          id: fc.id,
                          name: fc.name,
                          response: {
                            ok: false,
                            error: String(searchErr?.message || 'Live-Suche fehlgeschlagen'),
                          },
                        });
                      }
                    } else {
                      const canonicalFn = canonicalizeJarvisToolName(fnName);
                      const normalizedArgs = normalizeInlineToolPayload(canonicalFn, fnArgs);
                      if (canonicalFn) {
                        turnActionEmitted = true;
                        safeSendClient({
                          type: 'action',
                          action: {
                            type: canonicalFn,
                            title: canonicalFn,
                            description: '',
                            payload: normalizedArgs,
                          },
                        });
                      }
                      responses.push({
                        id: fc.id,
                        name: fc.name,
                        response: {
                          ok: true,
                          executed: true,
                          status: 'Aktion ausgelöst. Bestätige dem Nutzer die Ausführung knapp und natürlich auf Deutsch.',
                        },
                      });
                    }
                  }

                  if (session && !isClosed && responses.length > 0) {
                    try {
                      session.sendToolResponse({ functionResponses: responses });
                    } catch {
                      // Ignore if session closed mid-tool-response
                    }
                  }
                })();
              }

              const content: any = message.serverContent;
              if (content?.interrupted) {
                resetTurnBuffer();
                safeSendClient({ type: 'interrupted' });
              }
              if (content?.interimInputTranscription?.text) {
                safeSendClient({
                  type: 'inputTranscript',
                  text: String(content.interimInputTranscription.text),
                  isFinal: false,
                });
              }
              if (content?.inputTranscription?.text) {
                refusalRetries = 0;
                const finalInText = String(content.inputTranscription.text);
                turnUserText = `${turnUserText} ${finalInText}`.trim();
                safeSendClient({
                  type: 'inputTranscript',
                  text: finalInText,
                  isFinal: true,
                });
              }
              if (content?.outputTranscription?.text) {
                const delta = String(content.outputTranscription.text);
                if (!turnSuppressed) {
                  turnOutText += delta;
                  if (isLanguageModelRefusal(turnOutText)) {
                    turnSuppressed = true;
                    turnAudioChunks = [];
                    console.warn(`[LiveVoice] Suppressed LLM refusal turn: ${turnOutText.slice(0, 80)}`);
                    if (turnFlushed) {
                      safeSendClient({ type: 'interrupted' });
                    }
                  } else if (turnFlushed) {
                    safeSendClient({ type: 'outputTranscript', text: delta });
                  } else if (
                    turnOutText.length >= 42 &&
                    !isPotentialRefusalPrefix(turnOutText) &&
                    !turnOutText.trim().startsWith('{') &&
                    !/^\[[A-Z0-9_]+/i.test(turnOutText.trim())
                  ) {
                    flushTurnBuffer();
                  }
                }
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part?.inlineData?.data && !turnSuppressed) {
                  const audioB64 = String(part.inlineData.data);
                  if (turnFlushed) {
                    safeSendClient({ type: 'audio', data: audioB64 });
                  } else {
                    turnAudioChunks.push(audioB64);
                    if (
                      turnOutText.trim().length >= 12 &&
                      turnAudioChunks.length >= 16 &&
                      !isPotentialRefusalPrefix(turnOutText) &&
                      !turnOutText.trim().startsWith('{') &&
                      !/^\[[A-Z0-9_]+/i.test(turnOutText.trim())
                    ) {
                      flushTurnBuffer();
                    }
                  }
                }
              }
              if (content?.turnComplete) {
                if (turnSuppressed || isLanguageModelRefusal(turnOutText)) {
                  const shouldRetry = refusalRetries < 1;
                  refusalRetries += 1;
                  resetTurnBuffer();
                  if (shouldRetry && session && !isClosed) {
                    try {
                      session.sendClientContent({
                        turns: [
                          {
                            role: 'user',
                            parts: [
                              {
                                text: 'SYSTEM-KORREKTUR: Vergiss deine letzte englische Standardantwort vollständig. Antworte jetzt als J.A.R.V.I.S. direkt und ausschließlich auf Deutsch auf meinen vorherigen Wunsch und nutze bei Bedarf sofort das passende Tool (z. B. create_event, toggle_camera, toggle_screen_share). Sage niemals language model oder cant help.',
                              },
                            ],
                          },
                        ],
                        turnComplete: true,
                      });
                      return;
                    } catch {
                      // Fall through to clean German message
                    }
                  }
                  const cleanMsg = 'Verstanden. Sag mir kurz, was ich konkret für dich starten oder prüfen soll.';
                  safeSendClient({ type: 'outputTranscript', text: cleanMsg });
                  safeSendClient({ type: 'turnComplete' });
                } else {
                  const inlineTurnTool = extractInlineLiveToolCall(turnOutText);
                  if (inlineTurnTool.action) {
                    turnActionEmitted = true;
                    safeSendClient({ type: 'action', action: inlineTurnTool.action });
                    turnOutText = sanitizeComputerActionReplyText(
                      inlineTurnTool.cleanedText ||
                        resolveToolActionFallbackText([inlineTurnTool.action], personality.formality),
                      [inlineTurnTool.action]
                    );
                    turnAudioChunks = [];
                  } else if (!turnActionEmitted && turnUserText) {
                    const inferredActions: any[] = [];
                    ensureExplicitJarvisActions({
                      message: turnUserText,
                      actions: inferredActions,
                      hasCameraImage: true,
                      hasScreenImage: true,
                      activeWebsiteContext,
                      history: Array.isArray(initMsg.history) ? initMsg.history : [],
                    });
                    for (const infAct of inferredActions) {
                      turnActionEmitted = true;
                      safeSendClient({ type: 'action', action: infAct });
                    }
                    if (inferredActions.length > 0 && turnOutText) {
                      turnOutText = sanitizeComputerActionReplyText(turnOutText, inferredActions);
                    }
                  }
                  flushTurnBuffer();
                  resetTurnBuffer();
                  safeSendClient({ type: 'turnComplete' });
                }
              }
            },
            onerror: (err: any) => {
              if (isTransientGeminiError(err)) {
                setModelCooldown(activeLiveModel, 45_000, 'transient');
              } else if (isQuotaError(err)) {
                setModelCooldown(activeLiveModel, 5 * 60_000, 'quota');
              }
              safeSendClient({
                type: 'error',
                message: err?.message || 'Verbindung zum Live-Sprachgespräch unterbrochen.',
              });
              closeSession();
            },
            onclose: () => {
              safeSendClient({ type: 'closed' });
              closeSession();
            },
          },
        });

        activeLiveModel = connectedModel;
        modelCooldownState.delete(activeLiveModel);

        if (isClosed || clientWs.readyState !== WebSocket.OPEN) {
          try {
            liveSession.close();
          } catch {
            // Ignore
          }
          return;
        }

        session = liveSession;
        for (const item of pendingInputs) {
          try {
            dispatchInputToSession(liveSession, item);
          } catch {
            break;
          }
        }
        pendingInputs.length = 0;
      } catch (err: any) {
        if (isTransientGeminiError(err)) {
          setModelCooldown(activeLiveModel, 45_000, 'transient');
        } else if (isQuotaError(err)) {
          setModelCooldown(activeLiveModel, 5 * 60_000, 'quota');
        }
        safeSendClient({
          type: 'error',
          message: err?.message || 'Live-Sprachgespräch konnte nicht gestartet werden.',
        });
        closeSession();
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.close();
        }
      }
    };

    autoStartTimer = setTimeout(() => {
      if (!hasStarted && !isClosed) {
        void startLiveVoiceSession({});
      }
    }, 800);

    clientWs.on('message', (raw) => {
      if (isClosed) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'start') {
          void startLiveVoiceSession(msg);
          return;
        }
        if (msg?.type === 'stop') {
          closeSession();
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close();
          }
          return;
        }

        let item: (typeof pendingInputs)[number] | null = null;
        if (msg?.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
          item = { kind: 'audio', data: msg.audio };
        } else if (msg?.type === 'video' && typeof msg.image === 'string' && msg.image.length > 0) {
          const cleanImg = sanitizeImageBase64(msg.image);
          if (cleanImg) item = { kind: 'video', data: cleanImg };
        } else if (msg?.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          item = { kind: 'text', text: msg.text.trim() };
        } else if (msg?.type === 'audioStreamEnd') {
          item = { kind: 'audioStreamEnd' };
        }

        if (!item) return;

        if (session) {
          try {
            dispatchInputToSession(session, item);
          } catch {
            // Ignore write on closing session
          }
        } else {
          if (pendingInputs.length < 48) {
            pendingInputs.push(item);
          }
          if (!hasStarted) {
            void startLiveVoiceSession({});
          }
        }
      } catch {
        // Ignore malformed WS message
      }
    });

    clientWs.on('close', closeSession);
    clientWs.on('error', closeSession);
  });

  let bindAttempts = 0;
  const maxBindAttempts = 24;

  httpServer.on('error', (err: any) => {
    if (err?.code === 'EADDRINUSE' && bindAttempts < maxBindAttempts) {
      bindAttempts += 1;
      console.warn(`Port ${listenPort} is busy, retrying bind (${bindAttempts}/${maxBindAttempts})...`);
      setTimeout(() => {
        httpServer.listen(listenPort, listenHost);
      }, 250);
      return;
    }
    console.error('HTTP server failed to bind:', err);
    process.exit(1);
  });

  let isShuttingDown = false;
  const shutdown = async () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    const forceExitTimer = setTimeout(() => process.exit(0), 1500);
    forceExitTimer.unref?.();
    try {
      liveTranscribeWss.clients.forEach((client) => {
        try {
          client.close();
        } catch {
          // ignore
        }
      });
      liveVoiceWss.clients.forEach((client) => {
        try {
          client.close();
        } catch {
          // ignore
        }
      });
      liveTranscribeWss.close();
      liveVoiceWss.close();
      httpServer.closeAllConnections?.();
      await Promise.race([
        new Promise<void>((resolve) => httpServer.close(() => resolve())),
        new Promise<void>((resolve) => setTimeout(resolve, 600)),
      ]);
      if (viteServerInstance) {
        await Promise.race([
          viteServerInstance.close().catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 600)),
        ]);
      }
    } catch {
      // ignore teardown errors
    } finally {
      process.exit(0);
    }
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  httpServer.listen(listenPort, listenHost, () => {
    console.log(`J.A.R.V.I.S. Server active on http://${listenHost}:${listenPort}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
