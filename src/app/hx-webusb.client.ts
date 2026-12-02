import { HxWebUsbError, parsePresetStream, parseSetlists } from './hx-webusb.parser';
import {
  DEVICE_CATALOG,
  HX_DEVICE_FILTERS,
  type DeviceProfile,
  type PresetName,
  type SetlistName,
} from './hx-webusb.models';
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
} from './hx-webusb.protocol';

const MAX_STALE_DROPS = 64;
const HANDSHAKE_TIMEOUT_MS = 400;
const HANDSHAKE_RETRIES = 4;
const WEB_EP_IN = EP_IN & 0x0f;
const WEB_EP_OUT = EP_OUT & 0x0f;

class WebUsbTimeoutError extends Error {
  constructor() {
    super('USB-Transfer-Zeitüberschreitung.');
    this.name = 'WebUsbTimeoutError';
  }
}

function sleepThenReject(timeoutMs: number): Promise<never> {
  return new Promise((_, reject) => {
    window.setTimeout(() => reject(new WebUsbTimeoutError()), timeoutMs);
  });
}

function asBytes(result: USBInTransferResult): Uint8Array {
  if (result.status !== 'ok' || !result.data) {
    throw new HxWebUsbError(`USB-IN fehlgeschlagen (${result.status}).`);
  }
  return new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength);
}

export class HxWebUsbClient {
  private device: USBDevice | null = null;
  private profile: DeviceProfile | null = null;
  private pendingRead: Promise<USBInTransferResult> | null = null;
  private queue: Promise<void> = Promise.resolve();

  async connectAuthorized(): Promise<boolean> {
    if (!navigator.usb) {
      throw new HxWebUsbError(
        'WebUSB wird von diesem Browser nicht unterstützt. Verwende Chrome oder Edge über HTTPS/localhost.',
      );
    }

    const devices = await navigator.usb.getDevices();
    const device = devices.find((candidate) =>
      DEVICE_CATALOG.some(
        (profile) =>
          profile.vendorId === candidate.vendorId && profile.productId === candidate.productId,
      ),
    );

    if (!device) {
      return false;
    }

    await this.connectDevice(device);
    return true;
  }

  async requestDevice(): Promise<DeviceProfile> {
    if (!navigator.usb) {
      throw new HxWebUsbError(
        'WebUSB wird von diesem Browser nicht unterstützt. Verwende Chrome oder Edge über HTTPS/localhost.',
      );
    }

    let device: USBDevice;
    try {
      device = await navigator.usb.requestDevice({ filters: [...HX_DEVICE_FILTERS] });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        throw new HxWebUsbError('Kein HX-Gerät ausgewählt.');
      }
      throw error;
    }

    await this.connectDevice(device);
    return this.getProfile();
  }

  async disconnect(): Promise<void> {
    const device = this.device;
    this.device = null;
    this.profile = null;
    this.pendingRead = null;

    if (device?.opened) {
      await device.close();
    }
  }

  isConnected(): boolean {
    return this.device?.opened === true;
  }

  getProfile(): DeviceProfile {
    if (!this.profile) {
      throw new HxWebUsbError('Kein HX-Gerät verbunden.');
    }
    return this.profile;
  }

  listSetlists(): Promise<SetlistName[]> {
    return this.exclusive(async () => {
      this.requireDevice();
      await this.drainStaleData();
      await this.sessionInit();
      await this.writePacket(OPEN_PRESETS);
      const packet = await this.readForSequence(OPEN_PRESETS[SEQ_BYTE_OFFSET]);
      const setlists = parseSetlists(packet);
      await this.drainStaleData();
      return setlists;
    });
  }

  listPresets(setlist: number): Promise<PresetName[]> {
    return this.exclusive(async () => {
      const profile = this.requireProfile();
      this.validateSetlist(setlist, profile);

      await this.drainStaleData();
      await this.sessionInit();
      await this.writePacket(OPEN_PRESETS);
      await this.readForSequence(OPEN_PRESETS[SEQ_BYTE_OFFSET]);

      await this.writePacket(buildOpenStreamRequest(OPEN_STREAM_SEQ, setlist));
      let packet = await this.readForSequence(OPEN_STREAM_SEQ);
      const chunks = [this.collectPayload(packet)];
      let seq = PAGINATION_INITIAL_SEQ;
      let offset = STREAM_INITIAL_OFFSET;

      while (packet.length >= MAX_CHUNK_SIZE) {
        await this.writePacket(buildPaginationRequest(seq, offset));
        packet = await this.readForSequence(seq);
        chunks.push(this.collectPayload(packet));
        offset += OFFSET_STEP;
        seq = (seq + 1) & 0xff;
      }

      return parsePresetStream(this.concat(chunks), profile.presetCount, setlist);
    });
  }

  selectPreset(setlist: number, preset: number): Promise<void> {
    return this.exclusive(async () => {
      const profile = this.requireProfile();
      this.validateSetlist(setlist, profile);
      if (!Number.isInteger(preset) || preset < 0 || preset >= profile.presetCount) {
        throw new HxWebUsbError(
          `Ungültiger Preset-Slot ${preset}. Erlaubt: 0-${profile.presetCount - 1}.`,
        );
      }

      await this.drainStaleData();
      await this.sessionInit();
      const seq = 0x06;
      await this.writePacket(buildSelectPresetRequest(seq, setlist, preset));
      await this.readForSequence(seq);
      await this.drainStaleData();
    });
  }

  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async connectDevice(device: USBDevice): Promise<void> {
    if (this.device?.opened && this.device !== device) {
      await this.disconnect();
    }

    const profile = DEVICE_CATALOG.find(
      (candidate) =>
        candidate.vendorId === device.vendorId && candidate.productId === device.productId,
    );
    if (!profile) {
      throw new HxWebUsbError('Das ausgewählte USB-Gerät ist kein unterstütztes HX-Gerät.');
    }

    try {
      if (!device.opened) {
        await device.open();
      }
      if (device.configuration?.configurationValue !== 1) {
        await device.selectConfiguration(1);
      }
      await device.claimInterface(INTERFACE);
      await device.clearHalt('in', WEB_EP_IN);
      await device.clearHalt('out', WEB_EP_OUT);
    } catch (error) {
      if (device.opened) {
        await device.close().catch(() => undefined);
      }
      throw new HxWebUsbError(`HX-USB-Interface konnte nicht geöffnet werden: ${String(error)}`);
    }

    this.device = device;
    this.profile = profile;
  }

  private requireDevice(): USBDevice {
    if (!this.device?.opened) {
      throw new HxWebUsbError('Kein HX-Gerät verbunden. Klicke zuerst auf „HX verbinden“.');
    }
    return this.device;
  }

  private requireProfile(): DeviceProfile {
    if (!this.profile) {
      throw new HxWebUsbError('Kein HX-Geräteprofil verfügbar.');
    }
    return this.profile;
  }

  private validateSetlist(setlist: number, profile: DeviceProfile): void {
    if (!Number.isInteger(setlist) || setlist < 0 || setlist >= profile.setlistCount) {
      throw new HxWebUsbError(
        `Ungültige Setlist ${setlist}. Erlaubt: 0-${profile.setlistCount - 1}.`,
      );
    }
  }

  private async sessionInit(): Promise<void> {
    await this.handshake();
    for (const packet of SESSION_INIT_SEQUENCE.slice(1)) {
      await this.writePacket(packet);
      await this.readForSequence(packet[SEQ_BYTE_OFFSET]);
    }
  }

  private async handshake(): Promise<void> {
    for (let attempt = 0; attempt < HANDSHAKE_RETRIES; attempt += 1) {
      await this.writePacket(HANDSHAKE);
      try {
        await this.readForSequence(HANDSHAKE[SEQ_BYTE_OFFSET], HANDSHAKE_TIMEOUT_MS);
        return;
      } catch (error) {
        if (!(error instanceof WebUsbTimeoutError) || attempt + 1 === HANDSHAKE_RETRIES) {
          throw error;
        }
      }
    }
  }

  private async writePacket(packet: Uint8Array): Promise<void> {
    const data = new Uint8Array(packet.length);
    data.set(packet);
    const result = await this.requireDevice().transferOut(WEB_EP_OUT, data);
    if (result.status !== 'ok') {
      throw new HxWebUsbError(`USB-OUT fehlgeschlagen (${result.status}).`);
    }
  }

  private readForSequence(expected: number, timeoutMs = TIMEOUT_MS): Promise<Uint8Array> {
    return this.exclusiveRead(async () => {
      for (let drops = 0; drops <= MAX_STALE_DROPS; drops += 1) {
        const packet = await this.readPacket(timeoutMs);
        if (packet.length > SEQ_BYTE_OFFSET && packet[SEQ_BYTE_OFFSET] === expected) {
          return packet;
        }
      }
      throw new HxWebUsbError(`Kein Paket mit Sequenz 0x${expected.toString(16)} gefunden.`);
    });
  }

  private readQueue: Promise<void> = Promise.resolve();

  private exclusiveRead<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.readQueue.then(operation, operation);
    this.readQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async readPacket(timeoutMs: number): Promise<Uint8Array> {
    const device = this.requireDevice();
    if (!this.pendingRead) {
      const transfer = device.transferIn(WEB_EP_IN, 512);
      this.pendingRead = transfer;
      void transfer
        .finally(() => {
          if (this.pendingRead === transfer) {
            this.pendingRead = null;
          }
        })
        .catch(() => undefined);
    }

    const packet = await Promise.race([this.pendingRead, sleepThenReject(timeoutMs)]);
    return asBytes(packet);
  }

  private async drainStaleData(): Promise<void> {
    while (true) {
      try {
        await this.readPacket(DRAIN_TIMEOUT_MS);
      } catch (error) {
        if (error instanceof WebUsbTimeoutError) {
          return;
        }
        throw error;
      }
    }
  }

  private collectPayload(packet: Uint8Array): Uint8Array {
    return packet.length > RESPONSE_HEADER_SIZE
      ? packet.subarray(RESPONSE_HEADER_SIZE)
      : new Uint8Array();
  }

  private concat(chunks: Uint8Array[]): Uint8Array {
    const size = chunks.reduce((total, chunk) => total + chunk.length, 0);
    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    return result;
  }
}
