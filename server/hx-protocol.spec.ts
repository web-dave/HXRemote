import { describe, expect, it } from 'vitest';
import {
  OPEN_STREAM_SEQ,
  STREAM_INITIAL_OFFSET,
  buildOpenStreamRequest,
  buildPaginationRequest,
  buildSelectPresetRequest,
} from './hx-protocol.js';

describe('hx-protocol', () => {
  it('builds open-stream packet with setlist at byte 34', () => {
    const packet = buildOpenStreamRequest(OPEN_STREAM_SEQ, 5);
    expect(packet).toHaveLength(40);
    expect(packet[9]).toBe(OPEN_STREAM_SEQ);
    expect(packet[11]).toBe(0x0c);
    expect(packet[34]).toBe(5);
  });

  it('builds pagination packet with little-endian offset', () => {
    const packet = buildPaginationRequest(0x08, STREAM_INITIAL_OFFSET);
    expect(packet).toHaveLength(16);
    expect(packet[9]).toBe(0x08);
    expect(packet.subarray(12, 16)).toEqual(Buffer.from([0x38, 0x11, 0x00, 0x00]));
  });

  it('builds select-preset packet with setlist and preset args', () => {
    const packet = buildSelectPresetRequest(0x06, 2, 42);
    expect(packet).toHaveLength(40);
    expect(packet[9]).toBe(0x06);
    expect(packet[11]).toBe(0x04);
    expect(packet[34]).toBe(2);
    expect(packet[36]).toBe(42);
  });
});

