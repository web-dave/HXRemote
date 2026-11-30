import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { parseOpenHxPresetList } from './preset-parser.js';

const execFileAsync = promisify(execFile);

const PORT = Number.parseInt(process.env['HXREMOTE_SERVER_PORT'] ?? '8787', 10);
const OPENHX_CLI_BIN = process.env['OPENHX_CLI_BIN'] ?? 'openhx-cli';
const DEFAULT_SETLIST = Number.parseInt(process.env['HXREMOTE_SETLIST'] ?? '0', 10);
const MAX_SETLIST = 7;

function writeJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
  res.end(JSON.stringify(payload));
}

function getSetlistIndex(req: IncomingMessage): number | null {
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

async function listPresets(setlist: number) {
  const args = ['preset', 'list', '--setlist', String(setlist)];
  const result = await execFileAsync(OPENHX_CLI_BIN, args, {
    timeout: 15_000,
    windowsHide: true,
    maxBuffer: 512 * 1024,
  });
  const presets = parseOpenHxPresetList(result.stdout);

  if (presets.length === 0) {
    throw new Error(
      'Kein Preset-Output erkannt. Prüfe, ob ein HX Gerät verbunden ist und openhx-cli funktioniert.',
    );
  }

  return presets;
}

async function requestHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    writeJson(res, 204, null);
    return;
  }

  if (req.method !== 'GET' || !req.url?.startsWith('/api/presets')) {
    writeJson(res, 404, { error: 'Nicht gefunden.' });
    return;
  }

  const setlist = getSetlistIndex(req);
  if (setlist === null) {
    writeJson(res, 400, { error: `Ungültiger setlist Parameter. Erlaubt: 0-${MAX_SETLIST}.` });
    return;
  }

  try {
    const presets = await listPresets(setlist);
    writeJson(res, 200, {
      source: 'openhx-cli',
      setlist,
      count: presets.length,
      presets,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeJson(res, 502, { error: message, command: OPENHX_CLI_BIN });
  }
}

createServer((req, res) => {
  void requestHandler(req, res);
}).listen(PORT, () => {
  console.log(`HX preset server läuft auf http://localhost:${PORT}`);
});
