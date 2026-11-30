export interface PresetName {
  index: number;
  name: string;
}

const PRESET_LINE_PATTERN = /^\s*(\d+):\s*(.+)$/;

export function parseOpenHxPresetList(stdout: string): PresetName[] {
  const presets: PresetName[] = [];

  for (const line of stdout.split(/\r?\n/)) {
    const match = PRESET_LINE_PATTERN.exec(line);

    if (!match) {
      continue;
    }

    const index = Number.parseInt(match[1], 10);
    const name = match[2].trim();

    if (Number.isNaN(index) || name.length === 0) {
      continue;
    }

    presets.push({ index, name });
  }

  return presets;
}
