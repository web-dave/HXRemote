import { parsePresetStream, parseSetlists, responsePayload } from './hx-webusb.parser';
import {
  OPEN_STREAM_SEQ,
  STREAM_INITIAL_OFFSET,
  buildOpenStreamRequest,
  buildPaginationRequest,
  buildSelectPresetRequest,
} from './hx-webusb.protocol';

function response(payload: Uint8Array): Uint8Array {
  const packet = new Uint8Array(24 + payload.length);
  new DataView(packet.buffer).setUint32(20, payload.length, true);
  packet.set(payload, 24);
  return packet;
}

describe('HX WebUSB protocol', () => {
  it('builds stream, pagination and select packets', () => {
    const stream = buildOpenStreamRequest(OPEN_STREAM_SEQ, 5);
    const page = buildPaginationRequest(0x08, STREAM_INITIAL_OFFSET);
    const select = buildSelectPresetRequest(0x06, 2, 42);

    expect(stream[34]).toBe(5);
    expect([...page.slice(12)]).toEqual([0x38, 0x11, 0x00, 0x00]);
    expect(select[34]).toBe(2);
    expect(select[36]).toBe(42);
  });

  it('extracts response payload by its declared length', () => {
    expect([...responsePayload(response(Uint8Array.of(1, 2, 3)))]).toEqual([1, 2, 3]);
  });

  it('parses device setlists', () => {
    const payload = Uint8Array.of(
      0x83, 0x66, 0xcd, 0x03, 0xe9, 0x67, 0x00, 0x68, 0x92,
      0x81, 0x00, 0xaa, 0x46, 0x41, 0x43, 0x54, 0x4f, 0x52, 0x59, 0x20, 0x31, 0x00,
      0x81, 0x01, 0xa7, 0x55, 0x53, 0x45, 0x52, 0x20, 0x31, 0x00,
    );

    expect(parseSetlists(response(payload))).toEqual([
      { index: 0, name: 'FACTORY 1' },
      { index: 1, name: 'USER 1' },
    ]);
  });

  it('parses the preset array and tolerates following tail bytes', () => {
    const stream = Uint8Array.of(
      0x00, 0x01, 0xdc, 0x00, 0x02,
      0x81, 0x00, 0x81, 0x6d, 0xa6, 0x43, 0x6c, 0x65, 0x61, 0x6e, 0x00,
      0x81, 0x01, 0x81, 0x6d, 0xa5, 0x4c, 0x65, 0x61, 0x64, 0x00,
      0xc0,
    );

    expect(parsePresetStream(stream, 2, 0)).toEqual([
      { index: 0, name: 'Clean' },
      { index: 1, name: 'Lead' },
    ]);
  });
});
