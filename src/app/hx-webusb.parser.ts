import { decode, decodeMulti } from '@msgpack/msgpack';
import type { PresetName, SetlistName } from './hx-webusb.models';
import { RESPONSE_LEN_OFFSET, RESPONSE_PAYLOAD_OFFSET } from './hx-webusb.protocol';

type MsgpackMap = Map<unknown, unknown> | Record<string, unknown>;

export class HxWebUsbError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HxWebUsbError';
  }
}

function expectMap(value: unknown, context: string): MsgpackMap {
  if (value instanceof Map) {
    return value;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  throw new HxWebUsbError(`${context} ist kein MessagePack-Map.`);
}

function entries(map: MsgpackMap): [unknown, unknown][] {
  return map instanceof Map ? [...map.entries()] : Object.entries(map);
}

function get(map: MsgpackMap, key: number): unknown {
  return map instanceof Map ? map.get(key) : map[String(key)];
}

function integer(value: unknown, context: string): number {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value)) {
    return Number.parseInt(value, 10);
  }
  if (typeof value === 'bigint') {
    return Number(value);
  }
  throw new HxWebUsbError(`${context} ist keine Ganzzahl.`);
}

function stringValue(value: unknown, context: string): string {
  if (typeof value !== 'string') {
    throw new HxWebUsbError(`${context} ist kein String.`);
  }
  return value;
}

export function responsePayload(packet: Uint8Array): Uint8Array {
  if (packet.length < RESPONSE_PAYLOAD_OFFSET) {
    throw new HxWebUsbError('Antwort ist zu kurz.');
  }

  const declaredLength = new DataView(packet.buffer, packet.byteOffset, packet.byteLength).getUint32(
    RESPONSE_LEN_OFFSET,
    true,
  );
  const end = RESPONSE_PAYLOAD_OFFSET + declaredLength;
  if (end > packet.length) {
    throw new HxWebUsbError('Antwort ist abgeschnitten.');
  }
  return packet.subarray(RESPONSE_PAYLOAD_OFFSET, end);
}

export function parseSetlists(packet: Uint8Array): SetlistName[] {
  const payload = decode(responsePayload(packet));
  const envelope = expectMap(payload, 'Response Envelope');
  const status = get(envelope, 103);
  if (status !== undefined && integer(status, 'Response Status') !== 0) {
    throw new HxWebUsbError('Das Gerät meldet einen Fehlerstatus.');
  }

  const result = get(envelope, 104);
  if (!Array.isArray(result)) {
    throw new HxWebUsbError('Setlist-Response enthält kein Array.');
  }

  return result
    .map((item, position) => {
      const first = entries(expectMap(item, `Setlist ${position}`))[0];
      if (!first) {
        throw new HxWebUsbError(`Setlist ${position} ist leer.`);
      }
      return {
        index: integer(first[0], `Setlist-Index ${position}`),
        name: stringValue(first[1], `Setlist-Name ${position}`).replace(/\0+$/, '').trimEnd(),
      };
    })
    .sort((a, b) => a.index - b.index);
}

export function parsePresetStream(
  stream: Uint8Array,
  presetCount: number,
  setlist: number,
): PresetName[] {
  const marker = [0xdc, (presetCount >> 8) & 0xff, presetCount & 0xff];
  let start = -1;
  for (let index = 0; index <= stream.length - marker.length; index += 1) {
    if (
      stream[index] === marker[0] &&
      stream[index + 1] === marker[1] &&
      stream[index + 2] === marker[2]
    ) {
      start = index;
      break;
    }
  }
  if (start < 0) {
    throw new HxWebUsbError('Preset-Marker nicht gefunden.');
  }

  const decoded = decodeMulti(stream.subarray(start)).next().value;
  if (!Array.isArray(decoded)) {
    throw new HxWebUsbError('Preset-Stream enthält kein Array.');
  }

  const base = setlist * presetCount;
  return decoded
    .map((item, position) => {
      const first = entries(expectMap(item, `Preset ${position}`))[0];
      if (!first) {
        throw new HxWebUsbError(`Preset ${position} ist leer.`);
      }

      const globalIndex = integer(first[0], `Preset-Index ${position}`);
      const slot = globalIndex - base;
      if (slot < 0 || slot >= presetCount) {
        throw new HxWebUsbError(
          `Preset-Index ${globalIndex} gehört nicht zu Setlist ${setlist}.`,
        );
      }

      const details = expectMap(first[1], `Preset-Details ${position}`);
      return {
        index: slot,
        name: stringValue(get(details, 109), `Preset-Name ${position}`).replace(/\0+$/, ''),
      };
    })
    .sort((a, b) => a.index - b.index);
}
