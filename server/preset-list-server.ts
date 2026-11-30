import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HxUsbClient } from './hx-usb-client.js';

const PORT = Number.parseInt(process.env['HXREMOTE_SERVER_PORT'] ?? '8787', 10);
const DEFAULT_SETLIST = Number.parseInt(process.env['HXREMOTE_SETLIST'] ?? '0', 10);
const MAX_SETLIST = 7 as const;
const DEBUG_SERVER = process.env['HXREMOTE_DEBUG'] === '1';
const ACTIVE_PRESET_FILE = join(process.cwd(), '.hxremote-active-preset.json');

interface ActivePresetState {
  setlist: number;
  preset: number;
}

let activePreset: ActivePresetState | null = null;

async function loadActivePreset(): Promise<void> {
  try {
    const json = await readFile(ACTIVE_PRESET_FILE, 'utf-8');
    const state = JSON.parse(json) as Partial<ActivePresetState>;
    if (Number.isInteger(state.setlist) && Number.isInteger(state.preset)) {
      activePreset = { setlist: state.setlist as number, preset: state.preset as number };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('Aktives Preset konnte nicht geladen werden:', error);
    }
  }
}

async function saveActivePreset(): Promise<void> {
  if (!activePreset) {
    return;
  }
  await writeFile(ACTIVE_PRESET_FILE, JSON.stringify(activePreset), 'utf-8');
}

void loadActivePreset();

function writeJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
  res.end(JSON.stringify(payload));
}

function parseSetlistFromQuery(req: IncomingMessage): number | null {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const setlistParam = url.searchParams.get('setlist');

  if (!setlistParam) {
    return DEFAULT_SETLIST;
  }

  const setlist = Number.parseInt(setlistParam, 10);
  if (Number.isNaN(setlist) || setlist < 0 || setlist > MAX_SETLIST) {
    return null;
  }

  return setlist;
}

async function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => {
      chunks.push(Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

interface SelectPresetPayload {
  setlist: number;
  preset: number;
}

class RequestValidationError extends Error {}

function parseSelectPayload(json: string): SelectPresetPayload {
  const parsed = JSON.parse(json) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new RequestValidationError('JSON Body fehlt.');
  }

  const record = parsed as Record<string, unknown>;
  const setlist = Number.parseInt(String(record['setlist']), 10);
  const preset = Number.parseInt(String(record['preset']), 10);

  if (Number.isNaN(setlist) || Number.isNaN(preset)) {
    throw new RequestValidationError('setlist und preset müssen Zahlen sein.');
  }

  return { setlist, preset };
}

function getPathname(req: IncomingMessage): string {
  const url = new URL(req.url ?? '/', 'http://localhost');
  return url.pathname;
}

async function withHxClient<T>(work: (client: HxUsbClient) => Promise<T>): Promise<T> {
  const client = await HxUsbClient.connectAuto();
  try {
    return await work(client);
  } finally {
    await client.close();
  }
}

function handleError(res: ServerResponse, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const status =
    error instanceof RequestValidationError
      ? 400
      : 502;
  writeJson(res, status, { error: message });
}

async function requestHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    writeJson(res, 204, null);
    return;
  }

  const pathname = getPathname(req);
  if (DEBUG_SERVER) {
    console.log(`[HTTP] ${req.method ?? 'UNKNOWN'} ${pathname}${req.url?.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}`);
  }

  if (req.method === 'GET' && pathname === '/api/setlists') {
    try {
      const payload = await withHxClient(async (client) => {
        const setlists = await client.listSetlists();
        return {
          source: 'node-usb',
          device: client.getProfile(),
          count: setlists.length,
          setlists,
        };
      });
      writeJson(res, 200, payload);
    } catch (error) {
      handleError(res, error);
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/api/presets') {
    const setlist = parseSetlistFromQuery(req);
    if (setlist === null) {
      writeJson(res, 400, { error: `Ungültiger setlist Parameter. Erlaubt: 0-${MAX_SETLIST}.` });
      return;
    }

    try {
      const payload = await withHxClient(async (client) => {
        const presets = await client.listPresets(setlist);
        return {
          source: 'node-usb',
          device: client.getProfile(),
          setlist,
          count: presets.length,
          presets,
        };
      });
      writeJson(res, 200, payload);
    } catch (error) {
      handleError(res, error);
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/api/presets/select') {
    try {
      const body = await readBody(req);
      const payload = parseSelectPayload(body);

      const result = await withHxClient(async (client) => {
        await client.selectPreset(payload.setlist, payload.preset);
        activePreset = { setlist: payload.setlist, preset: payload.preset };
        await saveActivePreset();
        return {
          source: 'node-usb',
          device: client.getProfile(),
          ...payload,
          ok: true,
        };
      });

      writeJson(res, 200, result);
    } catch (error) {
      handleError(res, error);
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/api/device') {
    try {
      const payload = await withHxClient(async (client) => ({ device: client.getProfile() }));
      writeJson(res, 200, payload);
    } catch (error) {
      handleError(res, error);
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/api/presets/current') {
    writeJson(res, 200, activePreset ?? { setlist: null, preset: null });
    return;
  }

  if (req.method === 'PUT' && pathname === '/api/presets/current') {
    try {
      const body = await readBody(req);
      const payload = parseSelectPayload(body);
      activePreset = { setlist: payload.setlist, preset: payload.preset };
      await saveActivePreset();
      writeJson(res, 200, activePreset);
    } catch (error) {
      handleError(res, error);
    }
    return;
  }

  if (!pathname.startsWith('/api/')) {
    writeJson(res, 404, { error: 'Nicht gefunden.' });
    return;
  }

  writeJson(res, 404, { error: 'Unbekannter API Endpoint.' });
}

createServer((req, res) => {
  void requestHandler(req, res);
}).listen(PORT, () => {
  console.log(`HX preset server läuft auf http://localhost:${PORT}`);
});
