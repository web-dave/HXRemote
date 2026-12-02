export interface PresetName {
  index: number;
  name: string;
}

export interface SetlistName {
  index: number;
  name: string;
}

export interface DeviceProfile {
  name: string;
  vendorId: number;
  productId: number;
  presetCount: number;
  setlistCount: number;
}

export const HX_DEVICE_FILTERS: readonly USBDeviceFilter[] = [
  { vendorId: 0x0e41, productId: 0x4246 },
  { vendorId: 0x0e41, productId: 0x4253 },
  { vendorId: 0x0e41, productId: 0x4248 },
];

export const DEVICE_CATALOG: readonly DeviceProfile[] = [
  {
    name: 'HX Stomp',
    vendorId: 0x0e41,
    productId: 0x4246,
    presetCount: 126,
    setlistCount: 1,
  },
  {
    name: 'HX Stomp XL',
    vendorId: 0x0e41,
    productId: 0x4253,
    presetCount: 128,
    setlistCount: 1,
  },
  {
    name: 'Helix Floor',
    vendorId: 0x0e41,
    productId: 0x4248,
    presetCount: 128,
    setlistCount: 8,
  },
];

