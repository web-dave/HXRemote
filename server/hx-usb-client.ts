import { getDeviceList, type Device, type InEndpoint, type Interface, type OutEndpoint } from 'usb';
import type { DeviceProfile, PresetName, SetlistName } from './hx-models.js';
import { DEVICE_CATALOG } from './hx-models.js';
import {
  DRAIN_TIMEOUT_MS,
  EP_IN,
  EP_OUT,
  HANDSHAKE,
  INTERFACE,
  MAX_CHUNK_SIZE,
  OFFSET_STEP,
  OPEN_PRESETS,
  OPEN_STREAM_SEQ,
  PAGINATION_INITIAL_SEQ,
  RESPONSE_HEADER_SIZE,
  SEQ_BYTE_OFFSET,
  SESSION_INIT_SEQUENCE,
  STREAM_INITIAL_OFFSET,
  TIMEOUT_MS,
  buildOpenStreamRequest,
  buildPaginationRequest,
  buildSelectPresetRequest,
} from './hx-protocol.js';
import { HxProtocolError, parsePresetStream, parseSetlists } from './hx-parser.js';

const MAX_RETRIES = 5;
const MAX_STALE_DROPS = 64;
const BASE_BACKOFF_MS = 300;
const HANDSHAKE_RETRY_TIMEOUT_MS = 400;
const HANDSHAKE_RETRIES = 4;
const DEBUG_USB = process.env['HXREMOTE_DEBUG'] === '1';

function toHex(buffer: Buffer): string {
  return buffer.toString('hex').match(/.{1,2}/g)?.join(' ').toUpperCase() ?? '';
}

function debugUsb(direction: 'OUT' | 'IN', packet: Buffer, timeoutMs?: number): void {
  if (!DEBUG_USB) {
    return;
  }

  const suffix = timeoutMs === undefined ? '' : ` timeout=${timeoutMs}ms`;
  console.log(`[USB ${direction}] ${packet.length} bytes${suffix} ${toHex(packet)}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function endpointErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function usbError(error: unknown, stage: string): HxProtocolError {
  const message = endpointErrorMessage(error);
  if (message.includes('LIBUSB_ERROR_ACCESS') || message.includes('-3')) {
    return new HxProtocolError(
      `USB-Zugriff verweigert (${stage}). macOS blockiert das Claiming der HX-Schnittstelle oder ein anderes Programm/Kernel-Driver verwendet sie. Schließe HX Edit und starte den Server als Administrator/sudo.`,
    );
  }
  return new HxProtocolError(`USB-Fehler bei ${stage}: ${message}`);
}

function isTransferTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();
  return (
    message.includes('timed out') ||
    message.includes('timeout') ||
    message.includes('libusb_transfer_timed_out')
  );
}

function setEndpointTimeout(endpoint: InEndpoint | OutEndpoint, timeoutMs: number): void {
  endpoint.timeout = timeoutMs;
}

function transferIn(endpoint: InEndpoint, size: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    endpoint.transfer(size, (error, data) => {
      if (error) {
        if (DEBUG_USB) {
          console.log(`[USB IN] timeout/error ${endpointErrorMessage(error)}`);
        }
        reject(error);
        return;
      }
      if (!data) {
        reject(new HxProtocolError('USB IN Transfer ohne Nutzdaten.'));
        return;
      }
      debugUsb('IN', data, endpoint.timeout);
      resolve(data);
    });
  });
}

function transferOut(endpoint: OutEndpoint, payload: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    debugUsb('OUT', payload, endpoint.timeout);
    endpoint.transfer(payload, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function clearHalt(endpoint: InEndpoint | OutEndpoint): Promise<void> {
  return new Promise((resolve, reject) => {
    endpoint.clearHalt((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function setConfiguration(device: Device, configuration: number): Promise<void> {
  return new Promise((resolve, reject) => {
    device.setConfiguration(configuration, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function releaseInterface(iface: Interface): Promise<void> {
  return new Promise((resolve, reject) => {
    iface.release(true, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function detectDevice(): { device: Device; profile: DeviceProfile } {
  const devices = getDeviceList();
  for (const profile of DEVICE_CATALOG) {
    const found = devices.find(
      (device) =>
        device.deviceDescriptor.idVendor === profile.vendorId &&
        device.deviceDescriptor.idProduct === profile.productId,
    );
    if (found) {
      return { device: found, profile };
    }
  }

  throw new HxProtocolError('Kein unterstütztes HX Gerät gefunden.');
}

export class HxUsbClient {
  private readonly profile: DeviceProfile;
  private readonly device: Device;
  private readonly iface: Interface;
  private readonly inEndpoint: InEndpoint;
  private readonly outEndpoint: OutEndpoint;

  private constructor(
    profile: DeviceProfile,
    device: Device,
    iface: Interface,
    inEndpoint: InEndpoint,
    outEndpoint: OutEndpoint,
  ) {
    this.profile = profile;
    this.device = device;
    this.iface = iface;
    this.inEndpoint = inEndpoint;
    this.outEndpoint = outEndpoint;
  }

  static async connectAuto(): Promise<HxUsbClient> {
    const { device, profile } = detectDevice();

    try {
      device.open();
    } catch (error) {
      throw usbError(error, 'Öffnen des Geräts');
    }

    try {
      device.setAutoDetachKernelDriver(true);
    } catch (error) {
      device.close();
      throw usbError(error, 'USB-Kernel-Driver-Konfiguration');
    }

    const activeConfiguration = device.configDescriptor?.bConfigurationValue ?? 0;
    if (activeConfiguration !== 1) {
      try {
        await setConfiguration(device, 1);
      } catch (error) {
        device.close();
        throw usbError(error, 'USB-Konfiguration 1');
      }
    }

    let iface: Interface;
    try {
      iface = device.interface(INTERFACE);
    } catch (error) {
      device.close();
      throw usbError(error, 'Auswahl der Interface 0');
    }

    try {
      iface.claim();
    } catch (error) {
      device.close();
      throw usbError(error, 'Claiming der HX-Interface 0');
    }

    const inEndpoint = iface.endpoint(EP_IN) as InEndpoint;
    const outEndpoint = iface.endpoint(EP_OUT) as OutEndpoint;

    setEndpointTimeout(inEndpoint, TIMEOUT_MS);
    setEndpointTimeout(outEndpoint, TIMEOUT_MS);

    await clearHalt(inEndpoint);
    await clearHalt(outEndpoint);

    const client = new HxUsbClient(profile, device, iface, inEndpoint, outEndpoint);
    await client.drainStaleData();
    return client;
  }

  async close(): Promise<void> {
    try {
      await releaseInterface(this.iface);
    } catch (error) {
      console.warn('Konnte USB Interface nicht freigeben:', endpointErrorMessage(error));
    }
    this.device.close();
  }

  getProfile(): DeviceProfile {
    return this.profile;
  }

  async listSetlists(): Promise<SetlistName[]> {
    return this.withRetries(async () => {
      await this.drainStaleData();
      await this.sessionInit();
      await this.writePacket(OPEN_PRESETS);
      const packet = await this.readForSeq(OPEN_PRESETS[SEQ_BYTE_OFFSET]);
      const setlists = parseSetlists(packet);
      await this.drainStaleData();
      return setlists;
    });
  }

  async listPresets(setlist: number): Promise<PresetName[]> {
    this.validateSetlist(setlist);

    return this.withRetries(async () => {
      await this.drainStaleData();
      await this.sessionInit();

      await this.writePacket(OPEN_PRESETS);
      await this.readForSeq(OPEN_PRESETS[SEQ_BYTE_OFFSET]);

      const openStream = buildOpenStreamRequest(OPEN_STREAM_SEQ, setlist);
      await this.writePacket(openStream);
      const firstChunk = await this.readForSeq(OPEN_STREAM_SEQ);

      const stream = Buffer.alloc(0);
      let rawStream = this.collectPayload(stream, firstChunk);
      let seq = PAGINATION_INITIAL_SEQ;
      let offset = STREAM_INITIAL_OFFSET;
      let packet = firstChunk;

      while (packet.length >= MAX_CHUNK_SIZE) {
        const chunkRequest = buildPaginationRequest(seq, offset);
        await this.writePacket(chunkRequest);
        packet = await this.readForSeq(seq);
        rawStream = this.collectPayload(rawStream, packet);
        offset += OFFSET_STEP;
        seq = (seq + 1) & 0xff;
      }

      return parsePresetStream(rawStream, this.profile.presetCount, setlist);
    });
  }

  async selectPreset(setlist: number, preset: number): Promise<void> {
    this.validateSetlist(setlist);
    this.validatePreset(preset);

    await this.withRetries(async () => {
      await this.drainStaleData();
      await this.sessionInit();

      const seq = 0x06;
      const packet = buildSelectPresetRequest(seq, setlist, preset);
      await this.writePacket(packet);
      await this.readForSeq(seq);
      await this.drainStaleData();
    });
  }

  private validateSetlist(setlist: number): void {
    if (!Number.isInteger(setlist) || setlist < 0 || setlist >= this.profile.setlistCount) {
      throw new HxProtocolError(
        `Ungültige Setlist ${setlist}. Erlaubt: 0-${this.profile.setlistCount - 1}.`,
      );
    }
  }

  private validatePreset(preset: number): void {
    if (!Number.isInteger(preset) || preset < 0 || preset >= this.profile.presetCount) {
      throw new HxProtocolError(
        `Ungültiger Preset-Slot ${preset}. Erlaubt: 0-${this.profile.presetCount - 1}.`,
      );
    }
  }

  private collectPayload(stream: Buffer, packet: Buffer): Buffer {
    if (packet.length <= RESPONSE_HEADER_SIZE) {
      return stream;
    }
    return Buffer.concat([stream, packet.subarray(RESPONSE_HEADER_SIZE)]);
  }

  private async withRetries<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      if (attempt > 0) {
        const waitMs = BASE_BACKOFF_MS * (1 << attempt);
        await sleep(waitMs);
      }

      try {
        return await operation();
      } catch (error) {
        if (!isTransferTimeout(error) || attempt + 1 >= MAX_RETRIES) {
          throw error;
        }
      }
    }

    throw new HxProtocolError('HX Gerät antwortet nicht.');
  }

  private async writePacket(packet: Buffer): Promise<void> {
    await transferOut(this.outEndpoint, packet);
  }

  private async readPacket(timeoutMs: number = TIMEOUT_MS): Promise<Buffer> {
    setEndpointTimeout(this.inEndpoint, timeoutMs);
    return transferIn(this.inEndpoint, 512);
  }

  private async readForSeq(expected: number, timeoutMs: number = TIMEOUT_MS): Promise<Buffer> {
    for (let drops = 0; drops <= MAX_STALE_DROPS; drops += 1) {
      const packet = await this.readPacket(timeoutMs);
      if (packet.length > SEQ_BYTE_OFFSET && packet[SEQ_BYTE_OFFSET] === expected) {
        return packet;
      }
    }

    throw new HxProtocolError(`Kein Paket mit Sequenz 0x${expected.toString(16)} gefunden.`);
  }

  private async drainStaleData(): Promise<void> {
    setEndpointTimeout(this.inEndpoint, DRAIN_TIMEOUT_MS);
    while (true) {
      try {
        await transferIn(this.inEndpoint, 512);
      } catch (error) {
        if (isTransferTimeout(error)) {
          break;
        }
        throw new HxProtocolError(`USB Read-Fehler: ${endpointErrorMessage(error)}`);
      }
    }
    setEndpointTimeout(this.inEndpoint, TIMEOUT_MS);
  }

  private async sessionInit(): Promise<void> {
    await this.handshake();
    for (const packet of SESSION_INIT_SEQUENCE.slice(1)) {
      await this.writePacket(packet);
      await this.readForSeq(packet[SEQ_BYTE_OFFSET]);
    }
  }

  private async handshake(): Promise<void> {
    const expected = HANDSHAKE[SEQ_BYTE_OFFSET];

    for (let attempt = 0; attempt < HANDSHAKE_RETRIES; attempt += 1) {
      await this.writePacket(HANDSHAKE);

      try {
        const packet = await this.readForSeq(expected, HANDSHAKE_RETRY_TIMEOUT_MS);
        if (packet.length > 0) {
          return;
        }
      } catch (error) {
        if (isTransferTimeout(error) && attempt + 1 < HANDSHAKE_RETRIES) {
          continue;
        }
        throw error;
      }
    }

    throw new HxProtocolError('Handshake fehlgeschlagen.');
  }
}
