import { decode, decodeMulti } from '@msgpack/msgpack';
import type { PresetName, SetlistName } from './hx-models.js';
import { RESPONSE_LEN_OFFSET, RESPONSE_PAYLOAD_OFFSET } from './hx-protocol.js';

const MSGPACK_KEY_PRESET_NAME = 109;
const MSGPACK_KEY_STATUS = 103;
const MSGPACK_KEY_RESULT = 104;
type MsgpackMapLike = Map<unknown, unknown> | Record<string, unknown>;

export class HxProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HxProtocolError';
  }
}

function expectMap(value: unknown, context: string): MsgpackMapLike {
  if (value instanceof Map) {
    return value;
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HxProtocolError(`${context} ist kein MessagePack-Map.`);
  }

  return value as Record<string, unknown>;
}

function mapGet(map: MsgpackMapLike, key: number): unknown {
  if (map instanceof Map) {
    return map.get(key);
  }

  return map[String(key)];
}

function mapEntries(map: MsgpackMapLike): [unknown, unknown][] {
  if (map instanceof Map) {
    return [...map.entries()];
  }

  return Object.entries(map);
}

function asNumber(value: unknown, context: string): number {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }

  if (typeof value === 'string' && /^-?\d+$/.test(value)) {
    return Number.parseInt(value, 10);
  }

  if (typeof value === 'bigint') {
    const numeric = Number(value);
    if (Number.isInteger(numeric)) {
      return numeric;
    }
  }

  throw new HxProtocolError(`${context} ist keine Ganzzahl.`);
}

function asString(value: unknown, context: string): string {
  if (typeof value !== 'string') {
    throw new HxProtocolError(`${context} ist kein String.`);
  }
  return value;
}

function decodeResponseResult(payload: Buffer): unknown {
  const decoded = decode(payload);
  const envelope = expectMap(decoded, 'Response Envelope');
  const status = mapGet(envelope, MSGPACK_KEY_STATUS);

  if (status !== undefined) {
    const numericStatus = asNumber(status, 'Response Status');
    if (numericStatus !== 0) {
      throw new HxProtocolError(`Gerät meldet Fehlerstatus ${numericStatus}.`);
    }
  }

  return mapGet(envelope, MSGPACK_KEY_RESULT) ?? null;
}

export function responsePayload(packet: Buffer): Buffer {
  if (packet.length < RESPONSE_PAYLOAD_OFFSET) {
    throw new HxProtocolError('Antwort ist zu kurz.');
  }

  const declaredLength = packet.readUInt32LE(RESPONSE_LEN_OFFSET);
  const end = RESPONSE_PAYLOAD_OFFSET + declaredLength;

  if (end > packet.length) {
    throw new HxProtocolError('Antwort ist abgeschnitten.');
  }

  return packet.subarray(RESPONSE_PAYLOAD_OFFSET, end);
}

export function parseSetlists(packet: Buffer): SetlistName[] {
  const payload = responsePayload(packet);
  const result = decodeResponseResult(payload);

  if (!Array.isArray(result)) {
    throw new HxProtocolError('Setlist-Response enthält kein Array.');
  }

  const setlists: SetlistName[] = result.map((item, index) => {
    const itemMap = expectMap(item, `Setlist-Eintrag ${index}`);
    const entries = mapEntries(itemMap);
    const first = entries[0];
    if (!first) {
      throw new HxProtocolError(`Setlist-Eintrag ${index} ist leer.`);
    }

    const [rawIndex, rawName] = first;
    const setlistIndex = asNumber(rawIndex, `Setlist-Index ${index}`);
    const setlistName = asString(rawName, `Setlist-Name ${index}`).replace(/\0+$/, '').trimEnd();

    return { index: setlistIndex, name: setlistName };
  });

  setlists.sort((a, b) => a.index - b.index);
  return setlists;
}

export function parsePresetStream(stream: Buffer, presetCount: number, setlist: number): PresetName[] {
  const marker = Buffer.from([0xdc, (presetCount >> 8) & 0xff, presetCount & 0xff]);
  const start = stream.indexOf(marker);

  if (start < 0) {
    throw new HxProtocolError('Preset-Marker (array16) nicht gefunden.');
  }

  const decoded = decodeMulti(stream.subarray(start)).next().value;
  if (!Array.isArray(decoded)) {
    throw new HxProtocolError('Preset-Stream enthält kein Array.');
  }

  const base = setlist * presetCount;

  const presets: PresetName[] = decoded.map((item, position) => {
    const outerMap = expectMap(item, `Preset-Eintrag ${position}`);
    const entries = mapEntries(outerMap);
    const first = entries[0];
    if (!first) {
      throw new HxProtocolError(`Preset-Eintrag ${position} ist leer.`);
    }

    const [globalIndexRaw, detailsRaw] = first;
    const globalIndex = asNumber(globalIndexRaw, `Preset-Index ${position}`);
    const slot = globalIndex - base;

    if (slot < 0 || slot >= presetCount) {
      throw new HxProtocolError(`Preset-Index ${globalIndex} gehört nicht zu Setlist ${setlist}.`);
    }

    const details = expectMap(detailsRaw, `Preset-Details ${position}`);
    const rawName = mapGet(details, MSGPACK_KEY_PRESET_NAME);
    const name = asString(rawName, `Preset-Name ${position}`).replace(/\0+$/, '');

    return { index: slot, name };
  });

  presets.sort((a, b) => a.index - b.index);
  return presets;
}
