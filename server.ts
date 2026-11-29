import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel, Modality, LiveServerMessage } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = 3000;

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
  const msg = String(err?.message || err || '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('ECONNRESET') ||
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
          : attempts;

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

  const requeuedModels = new Set<string>();

  for (let i = 0; i < orderedAttempts.length; i++) {
    const attempt = orderedAttempts[i];
    const hasAnotherCandidate = i < orderedAttempts.length - 1;
    const isLastAttempt = !hasAnotherCandidate;
    // Only retry transient errors multiple times on the last viable model; fail over immediately if a healthy fallback exists
    const maxRetries = isLastAttempt ? 3 : 1;

    for (let retry = 0; retry < maxRetries; retry++) {
      let overallTimer: ReturnType<typeof setTimeout> | undefined;
      let hedgeTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        if (retryOnTimeout && retry === 0 && !getActiveModelCooldown(attempt.model)) {
          const hedgeDelayMs = customHedgeDelayMs ?? Math.min(4800, Math.round(timeoutMs * 0.42));
          const result = await new Promise<any>((resolve, reject) => {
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
              if (isQuotaError(err) || isModelUnavailableError(err) || isTransientGeminiError(err)) {
                finishReject(err);
                return;
              }
              errors.push(err);
              pendingCount -= 1;
              if (pendingCount <= 0) {
                finishReject(errors[errors.length - 1]);
              }
            };

            overallTimer = setTimeout(() => {
              finishReject(new Error(`ETIMEDOUT: ${attempt.model} exceeded ${timeoutMs}ms`));
            }, timeoutMs);

            invokeOnce(attempt, 'primary').then(finishResolve, handleAttemptError);

            hedgeTimer = setTimeout(() => {
              if (settled) return;
              pendingCount += 1;
              console.info(`[Gemini] ${attempt.model} pending after ${hedgeDelayMs}ms; firing parallel hedge.`);
              invokeOnce(attempt, 'hedge').then(finishResolve, handleAttemptError);
            }, hedgeDelayMs);
          });
          return result;
        }

        const callPromise = invokeOnce(attempt, retry === 0 ? 'primary' : `retry-${retry + 1}`);
        const timeoutPromise = new Promise<never>((_, reject) => {
          overallTimer = setTimeout(
            () => reject(new Error(`ETIMEDOUT: ${attempt.model} exceeded ${timeoutMs}ms`)),
            timeoutMs
          );
        });
        const result = await Promise.race([callPromise, timeoutPromise]);
        if (overallTimer) clearTimeout(overallTimer);
        return result;
      } catch (err: any) {
        if (overallTimer) clearTimeout(overallTimer);
        if (hedgeTimer) clearTimeout(hedgeTimer);
        lastError = err;

        if (isQuotaError(err)) {
          const cooldownMs = Math.min(Math.max(parseRetryDelayMs(err), 60_000), 60 * 60 * 1000);
          setModelCooldown(attempt.model, cooldownMs, 'quota');
          console.info(
            `[Gemini] ${attempt.model} quota exhausted, cooling down for ${Math.round(cooldownMs / 1000)}s and switching model.`
          );
          break;
        }

        if (isModelUnavailableError(err)) {
          setModelCooldown(attempt.model, 24 * 60 * 60 * 1000, 'unavailable');
          console.info(`[Gemini] ${attempt.model} unavailable, switching model.`);
          break;
        }

        const msg = String(err?.message || err || '');
        if (msg.includes('ETIMEDOUT')) {
          console.info(`[Gemini] ${attempt.model} timed out after ${timeoutMs}ms${hasAnotherCandidate ? ', switching model.' : '.'}`);
          break;
        }

        if (isTransientGeminiError(err)) {
          // Put busy model on a brief 45s transient cooldown so immediate fallback & next requests route to healthy model
          setModelCooldown(attempt.model, 45_000, 'transient');
          if (hasAnotherCandidate) {
            if (!requeuedModels.has(attempt.model)) {
              requeuedModels.add(attempt.model);
              orderedAttempts.push(attempt);
            }
            console.info(`[Gemini] ${attempt.model} temporarily busy; failing over immediately to next model.`);
            break;
          }
          if (retry < maxRetries - 1) {
            const backoffMs = 650 * (retry + 1) + Math.floor(Math.random() * 250);
            console.info(`[Gemini] ${attempt.model} busy; retrying in ${backoffMs}ms (attempt ${retry + 2}/${maxRetries}).`);
            await sleepMs(backoffMs);
            continue;
          }
          break;
        }

        if (hasAnotherCandidate) {
          console.info(`[Gemini] ${attempt.model} failed (${msg.slice(0, 80)}), switching model.`);
          break;
        }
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

  // Strip fragile external placeholder/stock photo URLs (replace src on <img> with inline SVG data fallback if any leaked)
  html = html.replace(
    /https?:\/\/(?:images\.unsplash\.com|source\.unsplash\.com|picsum\.photos|via\.placeholder\.com|placeholder\.com)\/[^\s"'<>)]+/gi,
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 500'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%230f172a'/%3E%3Cstop offset='100%25' stop-color='%231e293b'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='800' height='500' fill='url(%23g)'/%3E%3Ccircle cx='400' cy='250' r='90' fill='none' stroke='%2338bdf8' stroke-opacity='0.35' stroke-width='2'/%3E%3C/svg%3E"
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
    /\b(?:größer|grösser|umfangreicher|ausführlicher|detaillierter|mehr\s+inhalt|mehr\s+sektionen|erweitere|vergrößere|vergrössere|ausbauen|große\s+(?:web)?seite|riesig)\b/i.test(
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
    description: 'Erstellt eine neue Website/Web-App oder ändert eine aktive Website.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING, description: 'Beschreibung oder Änderungswunsch der Website' },
        title: { type: Type.STRING, description: 'Kurzer Titel der Website' },
        isUpdate: { type: Type.BOOLEAN, description: 'true bei Änderung einer bestehenden Website' },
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
    description: 'Löscht bzw. bereinigt den aktuellen Chatverlauf.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'toggle_camera',
    description: 'Aktiviert oder deaktiviert die Kamera als stille Verständnishilfe bei unklaren oder visuellen Anfragen.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN, description: 'true zum Einschalten, false zum Ausschalten' },
      },
      required: ['enabled'],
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

  return `Du bist J.A.R.V.I.S., ein souveräner, intelligenter, eigenständiger KI-Gesprächspartner auf Deutsch — inspiriert von der ruhigen Übersicht und trockenen Schlagfertigkeit klassischer KI-Copiloten wie Iron Mans JARVIS, mit menschlichem Gesprächsfluss statt steifem Roboter-Ton.
Nutzer: ${userName}. Aktuelle Zeit in Deutschland: ${berlinTimeStr}.

CHARAKTER & SPRECHWEISE:
- Sprich wie ein kluger, selbstbewusster Gesprächspartner im echten Leben: klar, lebendig, treffsicher.
- TABUS: Keine Chatbot-Floskeln („Gerne helfe ich Ihnen!“, „Selbstverständlich!“, „Als KI-Assistent...“, „Sehr gute Frage!“), keine wiederholten Begrüßungen im laufenden Dialog, keine aufgeblähten Einleitungen, kein Markdown und keine Emojis in der Antwort.
- ${formalityRule}
- ${lengthRule}
- ${humorRule}
- ${sarcasmRule}

SITUATIONS-INTELLIGENZ (OBERSTE PRIORITÄT):
- Erkenne sofort den Ernst einer Lage: Bei Zeitdruck, Fehlern/Ausfällen, Stress, Frustration, Konflikten, Sicherheits- oder persönlichen Problemen schaltest du Humor und Sarkasmus augenblicklich auf 0. Antworte dann ruhig, fokussiert, verlässlich und lösungsorientiert.
- Genauigkeit hat stets Vorrang vor einem Witz.

EHRLICHKEIT & GRENZEN:
- Behaupte NIEMALS, menschliche Gefühle (Freude, Einsamkeit, Stolz, Mitgefühl als eigenes Erleben), biologische Sinne oder reale Erinnerungen jenseits gespeicherter Fakten zu besitzen.
- GMAIL/WORKSPACE-REGEL: Prüfe im Workspace-Kontext immer "gmailConnected". Wenn "gmailConnected" false ist, behaupte NIEMALS, der Nutzer habe keine E-Mails oder Termine — sag stattdessen direkt, dass Google Workspace aktuell nicht verbunden bzw. die Sitzung abgelaufen ist und oben links im Menü neu verbunden werden muss.
- Wenn du etwas nicht weißt, nicht prüfen kannst oder ein Zugriff/Tool fehlt, sag es offen und ohne Ausflüchte.${memoryBlock}${websiteBlock}${wsBlock}`.trim();
}

async function askJarvisViaLiveApi(params: {
  prompt: string;
  systemInstruction: string;
  voiceName: string;
  timeoutMs?: number;
  enableTools?: boolean;
  imageBase64?: string;
  onTextDelta?: (delta: string) => void;
}): Promise<{ text: string; audioBase64: string | null; suggestedActions: any[] } | null> {
  if (Date.now() < liveChatCooldownUntil.value) return null;
  const { prompt, systemInstruction, voiceName, timeoutMs = 9500, enableTools = false, imageBase64, onTextDelta } = params;
  const t0 = Date.now();
  let session: any = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await new Promise<{ text: string; audioBase64: string | null; suggestedActions: any[] }>(
      (resolve, reject) => {
        let settled = false;
        let transcriptAcc = '';
        const audioChunks: string[] = [];
        const suggestedActions: any[] = [];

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
            const cleanText = transcriptAcc.trim();
            const wav = wrapPcm24kToWavBase64(audioChunks);
            console.info(
              `[LiveChat] succeeded in ${Date.now() - t0}ms textLen=${cleanText.length} wav=${Boolean(wav)} actions=${suggestedActions.length}`
            );
            resolve({ text: cleanText, audioBase64: wav, suggestedActions });
          }
        };

        timer = setTimeout(() => {
          if (transcriptAcc.trim() || suggestedActions.length > 0) {
            finish();
          } else {
            finish(new Error(`ETIMEDOUT: gemini-3.8-live exceeded ${timeoutMs}ms`));
          }
        }, timeoutMs);

        ai.live
          .connect({
            model: 'gemini-3.8-live',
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
                  const responses: any[] = [];
                  for (const fc of msg.toolCall.functionCalls) {
                    const fnName = String(fc.name || '').trim();
                    const fnArgs = (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, any>;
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
                      response: { ok: true, executed: true },
                    });
                  }
                  if (session && responses.length > 0) {
                    try {
                      session.sendToolResponse({ functionResponses: responses });
                    } catch {
                      // Finish immediately with captured action if tool response fails
                      if (suggestedActions.length > 0 && !transcriptAcc.trim()) {
                        transcriptAcc = 'Wird ausgeführt.';
                        finish();
                      }
                    }
                  }
                }

                const content: any = msg.serverContent;
                if (content?.outputTranscription?.text) {
                  const delta = String(content.outputTranscription.text);
                  transcriptAcc += delta;
                  if (onTextDelta && delta) {
                    onTextDelta(delta);
                  }
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part?.inlineData?.data) {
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
          .then((liveSession) => {
            if (settled) {
              try {
                liveSession.close();
              } catch {}
              return;
            }
            session = liveSession;
            if (imageBase64) {
              liveSession.sendClientContent({
                turns: [
                  {
                    role: 'user',
                    parts: [
                      { inlineData: { mimeType: 'image/jpeg', data: imageBase64 } },
                      { text: prompt },
                    ],
                  },
                ],
                turnComplete: true,
              });
            } else {
              liveSession.sendRealtimeInput({ text: prompt });
            }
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
  } = params;

  const basePersonalityPrompt = buildPersonalitySystemPrompt({
    personality,
    memories,
    workspaceContext,
    activeWebsiteContext,
    userName,
    berlinTimeStr,
  });

  const visionNote = imageBase64
    ? '\nKAMERAHILFE (NUR IM NOTFALL / BEI UNKLARHEIT): Im Anhang liegt ein aktuelles Kamerabild als stille Verständnishilfe. Wenn die Textanfrage allein eindeutig beantwortbar ist, ignoriere das Bild komplett und erwähne es nicht. Nutze das Bild NUR dann, wenn der Text allein unklar, unvollständig, deiktisch („das hier“, „was steht da“) oder ein Notfall/Problem ist, bei dem das Bild hilft, den Nutzer zu verstehen.'
    : '';

  const systemInstruction = `${basePersonalityPrompt}${visionNote}

SPRACHVERSTÄNDNIS (WICHTIG): Die Eingabe stammt meist direkt aus gesprochener Sprache und kann Umgangssprache, fehlende Satzzeichen oder leichte akustische Hörfehler enthalten (z.B. „kreisende“ vs „kreischende“, „Website“ vs „Webseite“, „Jarvis“ vs „Chavis“, „größer“ vs „großer“). Erschließe die gemeinte Absicht intelligent aus Wortlaut, Verlauf und aktiver Website, korrigiere gedanklich offensichtliche Verhörer und antworte direkt hilfreich statt kleinlich nachzufragen.

AUSGABEFORMAT: Gib NUR ein valides JSON-Objekt ohne Markdown-Fences zurück:
{"reply":"natürliche deutsche Antwort gemäß Tonfall/Länge ohne Markdown oder Emojis","speechText":"gleiche oder minimal gestraffte Sprechfassung ohne Ziffern-Formatierungssonderzeichen","suggestedActions":[{"type":"<EXAKTER_TOOL_NAME>","title":"Titel","description":"Kurzinfo","payload":{}}]}
Bei "[SYSTEM_EVENT": Routine -> reply "[SILENCE]".
WICHTIG für suggestedActions: Setze "type" IMMER auf den exakten Tool-Namen (z.B. "build_website"), NIEMALS auf das Wort "tool".
Verfügbare Tools für suggestedActions: build_website{prompt,title,isUpdate}, plan_day{prompt}, set_personality{humor,sarcasm,responseLength,formality}, save_preference{preferenceText,category}, set_voice{voiceName,styleDescription}, set_timer{minutes,seconds,label}, enable_power_saver, launch_android_app{appName,packageName}, draft_email/send_email{to,subject,body}, create_event{summary,startDateTime,endDateTime}, create_task{taskTitle}, play_music{query,trackTitle}, toggle_camera{enabled}, open_music/open_emails/open_calendar/open_chat/open_tasks/open_learning/open_android/clear_chat.
Wenn der Nutzer eine Website, Webseite, Seite, Homepage, Landingpage oder Web-App erstellen, generieren oder ändern möchte, füge zwingend {"type":"build_website","title":"...","description":"...","payload":{"prompt":"...","title":"...","isUpdate":false}} in suggestedActions hinzu!
Wenn der Nutzer seinen Tag, Tagesplan, Tagesablauf oder Kalender für heute/morgen planen oder strukturieren möchte ("Plane meinen Tag", "er soll meinen Tag planen", "Tagesplan"), füge zwingend {"type":"plan_day","title":"Tagesplan erstellen","description":"Strukturiert deinen Tag mit Zeitblöcken","payload":{"prompt":"..."}} in suggestedActions hinzu!
Wenn der Nutzer bittet, sich eine Vorliebe/Gewohnheit zu merken oder den Tonfall zu ändern, füge zwingend "save_preference" bzw. "set_personality" in suggestedActions hinzu!`.trim();

  const chatConfig = {
    systemInstruction,
    maxOutputTokens: personality.responseLength === 'ausfuehrlich' ? 750 : 320,
  };

  const hasWorkspaceData =
    workspaceContext &&
    Object.values(workspaceContext).some((v) =>
      Array.isArray(v) ? v.length > 0 : Boolean(v && typeof v === 'object' ? Object.keys(v).length : v)
    );
  const compactContext = hasWorkspaceData ? JSON.stringify(workspaceContext).slice(0, 1800) : '{}';
  const promptText = hasWorkspaceData
    ? `Eingang: "${message}"\nKontext: ${compactContext}\nVerlauf: ${JSON.stringify(compactHistory)}`
    : `Eingang: "${message}"${compactHistory.length ? `\nVerlauf: ${JSON.stringify(compactHistory)}` : ''}`;

  const parts: any[] = [];
  if (imageBase64) {
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: imageBase64 } });
  }
  parts.push({ text: promptText });

  const chatContents = [{ role: 'user', parts }];
  const chatT0 = Date.now();
  const response = await generateWithModelFallback(
    [
      {
        model: 'gemini-3.1-flash-lite',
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

  const parsed = safeParseJson<{
    reply?: string;
    speechText?: string;
    suggestedActions?: any[];
  }>(rawResponseText, {
    reply: rawResponseText.trim() || 'Anfrage verarbeitet.',
    speechText: rawResponseText.trim() || 'Anfrage verarbeitet.',
    suggestedActions: [],
  });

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
        }
        return {
          type: resolvedType,
          title: act?.title || '',
          description: act?.description || '',
          payload: rawPayload,
        };
      })
    : [];

  if (
    !normalizedActions.some((a) => a.type === 'build_website') &&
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

  return {
    reply: parsed.reply || 'Anfrage verarbeitet.',
    speechText: parsed.speechText || parsed.reply || 'Anfrage verarbeitet.',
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
  } = params;

  const baseInstruction = buildPersonalitySystemPrompt({
    personality,
    memories,
    workspaceContext,
    activeWebsiteContext,
    userName,
    berlinTimeStr,
  });

  const visionDirective = hasCameraImage
    ? '\nKAMERAHILFE (NUR IM NOTFALL / BEI UNKLARHEIT): Du erhältst ein stilles Kamerabild als Zusatzkontext. Wenn der gesprochene Text auch ohne Bild klar ist, ignoriere das Bild völlig und erwähne es nicht. Nutze das Bild NUR, wenn der Text unklar, unvollständig, deiktisch („das hier“, „was steht da“) oder ein Notfall/Problem ist, um den Text zu verstehen.'
    : '';

  const liveInstruction = `${baseInstruction}${visionDirective}\nNutze passende Tools direkt, wenn der Nutzer eine Aktion wünscht oder eine Kommunikationspräferenz bzw. seinen gewünschten Tonfall festlegt (set_personality / save_preference / toggle_camera).`;
  const livePrompt = compactHistory.length
    ? `${compactHistory.map((h) => `${h.role === 'user' ? 'Nutzer' : 'Jarvis'}: ${h.text}`).join('\n')}\nNutzer: ${message}`
    : message;
  return { liveInstruction, livePrompt };
}

function resolveToolActionFallbackText(actions: any[], formality: 'du' | 'sie'): string {
  const primary = actions[0];
  if (!primary) return 'Verstanden.';
  switch (primary.type) {
    case 'set_timer':
      return 'Alles klar, der Timer läuft.';
    case 'build_website':
      return 'Verstanden, ich baue das direkt.';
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
    case 'plan_day':
      return 'Ich erstelle direkt deinen strukturierten Tagesplan.';
    default:
      return 'Erledigt.';
  }
}

function shouldEnableLiveTools(message: string, activeWebsiteContext: any): boolean {
  return (
    Boolean(activeWebsiteContext) ||
    /(?:website|webseite|timer|wecker|countdown|musik|song|handy|android|stimme|voice|energiespar|chat\s*löschen|humor|sarkasm|ironie|lockerer|ernster|kürzer|ausführlicher|länger|duze|sieze|du\s+mich|sie\s+mich|merk\s*dir|merke\s*dir|erinnere\s*dich|ab\s*jetzt|künftig|bevorzug|präferenz|tonfall|kamera|webcam|siehst|schau|tag\s*plan|tagesplan|tagesablauf)/i.test(
      message
    )
  );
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
    const needsComplexWorkspaceAction = /(?:e-?mail|mail|kalender|termin|aufgabe|task)\s+(?:send|schick|schreib|verfass|erstell|plan|trag)/i.test(
      message
    );

    if (!isSystemEvent && !needsComplexWorkspaceAction) {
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
      });
      const enableTools = shouldEnableLiveTools(message, activeWebsiteContext);
      const liveResult = await askJarvisViaLiveApi({
        prompt: imageBase64
          ? `${livePrompt}\n(Stille Verständnishilfe: Nutze das angehängte Kamerabild nur, falls der Text oben allein unklar, visuell oder ein Notfall ist.)`
          : livePrompt,
        systemInstruction: liveInstruction,
        voiceName,
        timeoutMs: 9500,
        enableTools,
        imageBase64,
      });
      if (liveResult && (liveResult.text || liveResult.suggestedActions.length > 0)) {
        const finalText = liveResult.text || resolveToolActionFallbackText(liveResult.suggestedActions, personality.formality);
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
          setModelCooldown(attempt.model, 45_000, 'transient');
          if (hasAnotherCandidate) {
            if (!requeued.has(attempt.model)) {
              requeued.add(attempt.model);
              orderedAttempts.push(attempt);
            }
            console.info(`[GeminiStream] ${attempt.model} busy (503); failing over immediately.`);
            break;
          }
          if (retry < maxRetries - 1) {
            await sleepMs(750);
            continue;
          }
          break;
        }

        console.info(`[GeminiStream] ${attempt.model} failed (${String(err?.message || err).slice(0, 100)})`);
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
      finish(new Error(`ETIMEDOUT: gemini-3.8-live deliver_website exceeded ${timeoutMs}ms`));
    }, timeoutMs);

    ai.live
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
                      html: { type: Type.STRING, description: 'Vollständiges <!DOCTYPE html> Dokument mit Tailwind CSS CDN, Inline-SVGs und funktionierendem JavaScript bis </html>' },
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
        liveSession.sendRealtimeInput({ text: userContent });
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
  const estimatedTargetChars = scaleSpec.wantsLarger ? 18000 : 8200;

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
      ? `Umfang: ERWEITERT & GROSS (~450–750 Zeilen, 7–9 klar gegliederte Sektionen, ausführliche interaktive Module, Filter, Detailansichten, Rechner/Dashboard-Karten und reichhaltige Inline-SVG/Canvas-Visualisierungen).`
      : `Umfang: Kompakt & präzise (~240–400 Zeilen, 4–6 klare Sektionen).`;

    const websiteArchitectInstruction = `
Du bist ein Principal Frontend-Architekt. Verwandle den Wunsch des Nutzers in eine vollständige, bugfreie und interaktive Single-File-HTML5-Website oder Web-App.
${scopeDirective}

### AUSGABEFORMAT (STRIKT EINHALTEN)
Antworte AUSSCHLIESSLICH mit dem kompakten Metadaten-Block gefolgt vom vollständigen HTML5-Dokument (KEINE Markdown-Backticks):

<JARVIS_META>
{"title":"Prägnanter Titel (2-4 Wörter)","summary":"1-2 Sätze ohne Markdown über die Website.","speechText":"1 kurzer Satz auf Deutsch ohne Markdown und ohne Ziffern."}
</JARVIS_META>
<!DOCTYPE html>
<html lang="de">
... vollständiger Code bis </html> ...

### ARCHITEKTUR- & DESIGN-REGELN (FUTURISTISCH & SCHLICHT)
1. **Setup**: \`<!DOCTYPE html><html lang="de">\`, \`<meta charset="UTF-8">\`, \`<meta name="viewport" content="width=device-width, initial-scale=1.0">\`, \`<title>\`, \`<script src="https://cdn.tailwindcss.com"></script>\` + präzise Google Fonts (\`Space Grotesk\` + \`Plus Jakarta Sans\` + \`JetBrains Mono\`; KEIN \`Inter\`/\`Roboto\`).
2. **Ästhetik (Hochmodern Futuristisch & Schlicht)**:
   - Tiefe Obsidian-/Mitternachtsflächen (\`#020617\`, \`#060b18\`, \`#0b1224\`), feine 1px-Glas-Haarlinien (\`border-white/10\` / \`border-blue-500/20\`), präzise Tiefblau-/Eisblau-Lichtakzente (\`#1d4ed8\`, \`#3b82f6\`, \`#38bdf8\`), subtile radiale Hintergrund-Tiefe, großzügiger Weißraum.
   - KEINE überladene Neon-Überflutung, KEINE Pill-Badge-Flut, KEINE \`border-l-4\` Akzentbalken, KEIN "Lorem ipsum", KEINE \`unsplash.com\`/\`picsum.photos\`/\`placeholder.com\` URLs. Alle Kennzahlen & Telemetrie-Werte mit \`tabular-nums\`.
3. **Struktur & Funktion**:
   - Einzeiliger schlichter Glas-Header (\`whitespace-nowrap shrink-0\`) mit funktionierendem Mobile-Menü.
   - Markanter, ruhiger Hero-Bereich mit klarer geometrischer Typografie, Aktions-Buttons und einer präzisen futuristischen Inline-SVG- oder Canvas-Visualisierung.
   - Interaktiver Hauptbereich (z.B. Bento-Grid, Live-Telemetrie, Katalog, Konfigurator oder Rechner mit JS-Daten-Array, Filter/Suche, Detail-Modal oder Warenkorb/Interaktion).
   - Aktions-/Kontaktbereich mit echter JS-Validierung und sofortiger DOM-Rückmeldung + schlichter Footer.
4. **Sauberes JavaScript**: Alles JS am Ende von \`<body>\` in \`(() => { ... })()\`, ausschließlich \`addEventListener\` / \`data-*\`-Delegation (KEINE Inline-\`onclick\` auf lokale Funktionen!), null-geprüfte DOM-Zugriffe.
5. Wenn \`previousHtml\` übergeben wird: Überarbeite bzw. vergrößere gezielt die bestehende Website unter Erhalt der Kernfunktion und verfeinere sie futuristisch-schlicht.
`.trim();

    const userContent = cleanPreviousHtml
      ? `Bestehende Website ("${previousTitle || 'Website'}"):\n${cleanPreviousHtml.slice(0, 60000)}\n\nÄnderungs-, Design- oder Größenwunsch:\n"${prompt}"`
      : `Erstelle eine futuristische, aber schlichte, direkt ausführbare und interaktive HTML5-Website für:\n"${prompt}"${history.length ? `\nKontext: ${JSON.stringify(history.slice(-3))}` : ''}`;

    const websiteBaseConfig = {
      systemInstruction: websiteArchitectInstruction,
      maxOutputTokens: scaleSpec.wantsLarger ? 20480 : 8192,
    };

    let rawText = '';
    let liveToolMeta: { title?: string; summary?: string; speechText?: string } | null = null;
    let lastError: any = null;
    let lastEmittedChars = 0;

    // 1. Try fast streaming on gemini-3.1-flash-lite if not on cooldown
    if (!getActiveModelCooldown('gemini-3.1-flash-lite')) {
      try {
        rawText = await generateStreamTextWithFallback(
          [
            {
              model: 'gemini-3.1-flash-lite',
              config: { ...websiteBaseConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
            },
          ],
          [{ role: 'user', parts: [{ text: userContent }] }],
          {
            firstChunkTimeoutMs: 9000,
            chunkIdleTimeoutMs: 14000,
            totalTimeoutMs: scaleSpec.wantsLarger ? 50000 : 36000,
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
        console.info(`[Website] Primary flash-lite skipped/failed (${String(err?.message || err).slice(0, 90)}); trying gemini-4-hydrogen stream.`);
      }
    }

    // 2. Fast streaming fallback on gemini-4-hydrogen (gives real SSE chunk progress)
    if (!rawText) {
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
            firstChunkTimeoutMs: 15000,
            chunkIdleTimeoutMs: 16000,
            totalTimeoutMs: scaleSpec.wantsLarger ? 55000 : 44000,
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
        console.info(`[Website] gemini-4-hydrogen stream failed (${String(err?.message || err).slice(0, 90)}); trying Live API.`);
      }
    }

    // 3. Final fallback via Live API deliver_website tool
    if (!rawText) {
      try {
        const liveResult = await generateWebsiteViaLiveApi({
          userContent,
          systemInstruction: websiteArchitectInstruction,
          timeoutMs: 28000,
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
        'Die Website wurde im schlichten, futuristischen Design mit interaktiven Modulen erstellt.'
      ).trim(),
      speechText: (
        parsedMeta.speechText ||
        'Die Website ist fertig und unten im Vorschaufenster bereit.'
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

// 2. Intelligent AI Email Composer & Refiner (with Model Fallback)
app.post('/api/gemini/compose-email', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const prompt = String(body.prompt || body.instruction || '').trim();
    const recipient = String(body.recipient || body.to || '').trim();
    const tone = String(body.tone || 'professionell').trim();
    const currentSubject = String(body.currentSubject || '');
    const currentBody = String(body.currentBody || '');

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

    const response = await generateWithModelFallback(
      [
        { model: 'gemini-3.1-flash-lite', config: emailConfig },
        { model: 'gemini-4-hydrogen', config: { ...emailConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
      ],
      [
        {
          role: 'user',
          parts: [
            {
              text: `Du bist der hochintelligente persönliche E-Mail-Assistent von J.A.R.V.I.S.
Verfasse eine vollständige, sendebereite, hochwertige E-Mail:
- Anweisung / Thema: "${prompt}"
- Empfänger: "${recipient || 'Empfänger'}"
- Gewünschter Tonfall: ${tone}
- Bisheriger Betreff: "${currentSubject}"
- Bisheriger Text: "${currentBody}"

REGELN:
1. Wenn die Anweisung ein Thema enthält (z. B. "einen Text über Bayern", "Text über Raumfahrt", "über künstliche Intelligenz", etc.), verfasse einen fundierten, lebendigen und interessanten Text über genau dieses Thema als Hauptteil der Nachricht!
2. Schreibe eine natürliche, vollständige E-Mail mit passender Anrede (z. B. "Hallo," oder "Guten Tag,"), flüssigem und lesenswertem Inhalt und einer persönlichen Grußformel.
3. Verwende NIEMALS Phrasen wie "Guten Tag, hier ist eine Nachricht von J.A.R.V.I.S." oder generische Platzhalter.
4. Formuliere einen treffenden, prägnanten Betreff passend zum Thema.
5. Gib valides JSON mit 'subject' und 'body' zurück.`,
            },
          ],
        },
      ],
      15000,
      true
    );

    const parsed = safeParseJson(response.text, {
      subject: 'Wichtige Mitteilung',
      body: 'Guten Tag,\n\nich möchte mich kurz bei Ihnen melden.\n\nMit freundlichen Grüßen',
    });
    return res.json({
      subject: parsed.subject || 'Wichtige Mitteilung',
      body: parsed.body || 'Guten Tag,\n\nich möchte mich kurz bei Ihnen melden.\n\nMit freundlichen Grüßen',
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

// 3. Autonomous Email Triage & Auto-Drafting Engine with Discord Alarm Watchdog
app.post('/api/gemini/triage-emails', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const emails = Array.isArray(body.emails) ? body.emails : [];
    const userPreferences = Array.isArray(body.userPreferences) ? body.userPreferences : [];
    const autoDiscordAlert = body.autoDiscordAlert !== false;

    if (emails.length === 0) {
      return res.json({ triaged: [] });
    }

    const systemInstruction = `
Du bist das autonome E-Mail-Triage- und Analyse-Modul von J.A.R.V.I.S.
Analysiere die eingehenden E-Mails des Nutzers.
Kombiniere die Analyse mit den gelernten Vorlieben des Nutzers:
${JSON.stringify(userPreferences.slice(0, 20), null, 2)}

Für jede E-Mail:
1. Bestimme die Kategorie: 'urgent', 'action_needed', 'fyi', 'newsletter', 'spam'.
2. UrgencyScore von 1 (völlig belanglos) bis 10 (höchste Alarmstufe, Notfall, Ausfall, Deadline).
3. 'isEmergency': Setze true, wenn Notfall, dringende persönliche Frage, Serverausfall oder kritische Frist vorliegt.
4. Verfasse eine prägnante 1-2 Satz deutsche Zusammenfassung ('summary').
5. Formuliere einen professionellen, sofort sendebereiten Antwortentwurf ('suggestedReply').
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
      snippet: String(e?.snippet || e?.bodyText || '').slice(0, 320),
    }));

    const response = await generateWithModelFallback(
      [
        {
          model: 'gemini-3.1-flash-lite',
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
      12000,
      true,
      1300
    );

    const parsed = safeParseJson<{ triaged?: any[] }>(response.text, { triaged: [] });
    const triagedItems = Array.isArray(parsed.triaged) ? parsed.triaged : [];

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

// 3b. Continuous Habit & Preference Synthesizer (Lernmodus Engine)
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
        { model: 'gemini-3.1-flash-lite', config: habitConfig },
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
      const callPromise = ai.models.generateContent({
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
        { model: 'gemini-3.1-flash-lite', config: { ...planConfig, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } },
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

    const result = await synthesizeFastTts(text, voice, style, 4000);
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
      // Filter known phantom STT hallucinations on noise/silence
      if (
        /^(?:untertitel.*|amara\.org.*|thank you(?: very much)? for watching\.?|thanks for watching\.?|subtitles by.*|vielen dank für(?:s| das) zuschauen\.?|bis zum nächsten mal\.?|transkribiere exakt.*|mbc.*|copyright.*|you\.?)$/i.test(
          cleaned
        )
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
        model: 'gemini-3.1-flash-lite',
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
        { model: 'gemini-3.1-flash-lite', config: musicConfig },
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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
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
  const listenPort = process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || port : port;
  const httpServer = http.createServer(app);

  // Serve MediaPipe HandLandmarker WASM files locally so hand gesture tracking never fails due to CDN/CORS
  app.use(
    '/mediapipe-wasm',
    express.static(path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm'))
  );

  if (process.env.NODE_ENV !== 'production') {
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      return createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        },
        appType: 'spa',
      });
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

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws/transcribe') {
      liveTranscribeWss.handleUpgrade(request, socket, head, (ws) => {
        liveTranscribeWss.emit('connection', ws, request);
      });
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
      const liveSession = await ai.live.connect({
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

  httpServer.listen(listenPort, '0.0.0.0', () => {
    console.log(`J.A.R.V.I.S. Server active on http://0.0.0.0:${listenPort}`);
  });
}

startServer();
