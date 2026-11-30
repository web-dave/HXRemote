import { describe, expect, it } from 'vitest';
import { parsePresetStream, parseSetlists, responsePayload } from './hx-parser.js';

function withResponseEnvelope(payload: Uint8Array): Buffer {
  const response = Buffer.alloc(24 + payload.length);
  response.writeUInt32LE(payload.length, 20);
  Buffer.from(payload).copy(response, 24);
  return response;
}

describe('hx-parser', () => {
  it('extracts payload using declared response length', () => {
    const packet = withResponseEnvelope(Uint8Array.from([1, 2, 3, 4]));
    expect([...responsePayload(packet)]).toEqual([1, 2, 3, 4]);
  });

  it('parses setlist names from open-presets response', () => {
    const envelope = Buffer.from([
      0x83, 0x66, 0xcd, 0x03, 0xe9, 0x67, 0x00, 0x68, 0x92, 0x81, 0x00, 0xaa, 0x46, 0x41, 0x43,
      0x54, 0x4f, 0x52, 0x59, 0x20, 0x31, 0x00, 0x81, 0x01, 0xa7, 0x55, 0x53, 0x45, 0x52, 0x20,
      0x31, 0x00,
    ]);

    const setlists = parseSetlists(withResponseEnvelope(envelope));
    expect(setlists).toEqual([
      { index: 0, name: 'FACTORY 1' },
      { index: 1, name: 'USER 1' },
    ]);
  });

  it('parses preset stream and strips null-terminated names', () => {
    const stream = Buffer.concat([
      Buffer.from([0x11, 0x22, 0x33, 0x44]),
      Buffer.from([0xdc, 0x00, 0x02]),
      Buffer.from([0x81, 0x00, 0x81, 0x6d, 0xa6, 0x43, 0x6c, 0x65, 0x61, 0x6e, 0x00]),
      Buffer.from([0x81, 0x01, 0x81, 0x6d, 0xa5, 0x4c, 0x65, 0x61, 0x64, 0x00]),
    ]);

    const presets = parsePresetStream(stream, 2, 0);
    expect(presets).toEqual([
      { index: 0, name: 'Clean' },
      { index: 1, name: 'Lead' },
    ]);
  });
});
