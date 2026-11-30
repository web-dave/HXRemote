import { TestBed } from '@angular/core/testing';
import { MidiService } from './midi.service';
import { PresetService } from './preset.service';

describe('MidiService', () => {
  it('should process incoming control change and program change messages', async () => {
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    const loadSpy = vi.fn().mockResolvedValue(undefined);
    const presetService = {
      currentSetlist: () => 0,
      updateActivePresetFromProgramChange: updateSpy,
      loadPresetForIndex: loadSpy,
    };

    await TestBed.configureTestingModule({
      providers: [
        MidiService,
        { provide: PresetService, useValue: presetService },
      ],
    }).compileComponents();

    const service = TestBed.inject(MidiService);
    const ccMessage = { data: new Uint8Array([0xb4, 49, 127]) } as MIDIMessageEvent;
    const pcMessage = { data: new Uint8Array([0xc4, 32]) } as MIDIMessageEvent;

    service.handleMIDIMessage(ccMessage);
    service.handleMIDIMessage(pcMessage);

    expect(service.receivedMessages()).toBe(2);
    expect(updateSpy).toHaveBeenCalledWith(0, 32);
    expect(loadSpy).toHaveBeenCalledWith(0, 32);
  });
});
