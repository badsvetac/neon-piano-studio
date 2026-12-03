import type { MidiDeviceInfo } from '../types/gameplay';

export interface WebMidiCallbacks {
  onNoteOn: (midi: number, velocity: number, deviceName: string) => void;
  onNoteOff: (midi: number, deviceName: string) => void;
  onSustain?: (down: boolean, deviceName: string) => void;
  onDevicesChange?: (devices: MidiDeviceInfo[]) => void;
}

export class WebMidiManager {
  private access: MIDIAccess | null = null;
  private callbacks: WebMidiCallbacks;
  private boundInputs = new Map<string, MIDIInput>();
  private disposed = false;

  constructor(callbacks: WebMidiCallbacks) {
    this.callbacks = callbacks;
  }

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  public async connect(): Promise<boolean> {
    if (this.disposed || !this.isSupported()) {
      this.callbacks.onDevicesChange?.([]);
      return false;
    }

    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      if (this.disposed) return false;
      this.access = access;
      this.access.onstatechange = () => {
        this.refreshInputs();
      };
      this.refreshInputs();
      return true;
    } catch {
      // Permission denied or blocked in insecure context — degrade silently
      this.callbacks.onDevicesChange?.([]);
      return false;
    }
  }

  public getDevices(): MidiDeviceInfo[] {
    if (!this.access) return [];
    const devices: MidiDeviceInfo[] = [];
    this.access.inputs.forEach((input) => {
      devices.push({
        id: input.id,
        name: input.name || 'MIDI Keyboard',
        manufacturer: input.manufacturer || 'Generic',
        state: input.state === 'connected' ? 'connected' : 'disconnected',
      });
    });
    return devices;
  }

  private refreshInputs(): void {
    if (!this.access || this.disposed) return;

    // Detach stale inputs
    const currentIds = new Set<string>();
    this.access.inputs.forEach((input) => currentIds.add(input.id));

    for (const [id, prevInput] of this.boundInputs.entries()) {
      if (!currentIds.has(id)) {
        prevInput.onmidimessage = null;
        this.boundInputs.delete(id);
      }
    }

    // Attach active inputs
    this.access.inputs.forEach((input) => {
      if (!this.boundInputs.has(input.id)) {
        const deviceName = input.name || 'MIDI Keyboard';
        input.onmidimessage = (event: MIDIMessageEvent) => {
          this.handleMessage(event, deviceName);
        };
        this.boundInputs.set(input.id, input);
      }
    });

    this.callbacks.onDevicesChange?.(this.getDevices());
  }

  private handleMessage(event: MIDIMessageEvent, deviceName: string): void {
    const data = event.data;
    if (!data || data.length < 2) return;

    const status = data[0];
    const command = status & 0xf0;
    const data1 = data[1];
    const data2 = data.length > 2 ? data[2] : 0;

    if (command === 0x90) {
      if (data2 > 0) {
        const velocity = Math.max(0.05, Math.min(1, data2 / 127));
        this.callbacks.onNoteOn(data1, velocity, deviceName);
      } else {
        this.callbacks.onNoteOff(data1, deviceName);
      }
    } else if (command === 0x80) {
      this.callbacks.onNoteOff(data1, deviceName);
    } else if (command === 0xb0 && data1 === 64) {
      this.callbacks.onSustain?.(data2 >= 64, deviceName);
    }
  }

  public disconnect(): void {
    for (const input of this.boundInputs.values()) {
      input.onmidimessage = null;
    }
    this.boundInputs.clear();
    if (this.access) {
      this.access.onstatechange = null;
      this.access = null;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.disconnect();
  }
}
