/**
 * Chrome / Edge Web Bluetooth (GATT Central) Chess Transport.
 * Note: Web browsers can only act as a BLE GATT Client (Central) and cannot advertise
 * a BLE GATT Peripheral service. Therefore this connects to compatible hardware BLE chess
 * boards or native BLE peripherals (Farzin Chess GATT, Nordic UART Service, HM-10 Serial).
 */

export interface BleChessMessage {
  type: 'move' | 'resign' | 'chat' | 'rematch' | 'profile' | 'profile_request';
  payload?: Record<string, unknown>;
}

const FARZIN_SERVICE_UUID = 'f4a21000-0000-1000-8000-00805f9b34fb';
const FARZIN_TX_UUID = 'f4a21001-0000-1000-8000-00805f9b34fb';
const FARZIN_RX_UUID = 'f4a21002-0000-1000-8000-00805f9b34fb';

const NUS_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // Write
const NUS_TX_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // Notify

const HM10_SERVICE_UUID = '0000ffe0-0000-1000-8000-00805f9b34fb';
const HM10_CHAR_UUID = '0000ffe1-0000-1000-8000-00805f9b34fb';

interface BluetoothRemoteGATTCharacteristicLike {
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
    indicate?: boolean;
  };
  writeValue?: (data: BufferSource) => Promise<void>;
  writeValueWithResponse?: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  startNotifications: () => Promise<BluetoothRemoteGATTCharacteristicLike>;
  addEventListener: (type: string, listener: (e: Event) => void) => void;
  value?: DataView;
}

interface BluetoothRemoteGATTServiceLike {
  getCharacteristic: (uuid: string) => Promise<BluetoothRemoteGATTCharacteristicLike>;
  getCharacteristics?: () => Promise<BluetoothRemoteGATTCharacteristicLike[]>;
}

interface BluetoothRemoteGATTServerLike {
  connected: boolean;
  connect: () => Promise<BluetoothRemoteGATTServerLike>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<BluetoothRemoteGATTServiceLike>;
  getPrimaryServices?: () => Promise<BluetoothRemoteGATTServiceLike[]>;
}

interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: BluetoothRemoteGATTServerLike;
  addEventListener: (type: string, listener: () => void) => void;
}

class BluetoothChessSession {
  private device: BluetoothDeviceLike | null = null;
  private writeChar: BluetoothRemoteGATTCharacteristicLike | null = null;
  private rxBuffer = '';
  private decoder = new TextDecoder();
  private encoder = new TextEncoder();
  private _onMessage: ((msg: BleChessMessage) => void) | null = null;
  private pendingMessages: BleChessMessage[] = [];

  public peerName = 'Bluetooth Peer';
  public onDisconnected: (() => void) | null = null;

  public get onMessage(): ((msg: BleChessMessage) => void) | null {
    return this._onMessage;
  }

  public set onMessage(fn: ((msg: BleChessMessage) => void) | null) {
    this._onMessage = fn;
    if (fn && this.pendingMessages.length > 0) {
      const queued = this.pendingMessages.splice(0, this.pendingMessages.length);
      for (const m of queued) fn(m);
    }
  }

  private emitMessage(msg: BleChessMessage) {
    if (this._onMessage) {
      this._onMessage(msg);
    } else {
      this.pendingMessages.push(msg);
      if (this.pendingMessages.length > 50) this.pendingMessages.shift();
    }
  }

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  isConnected(): boolean {
    return Boolean(this.device?.gatt?.connected && this.writeChar);
  }

  async connectAndPair(): Promise<{ deviceName: string }> {
    if (!this.isSupported()) {
      throw new Error('WEB_BLUETOOTH_UNSUPPORTED');
    }

    const navBle = (navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }) => Promise<BluetoothDeviceLike>;
      };
    }).bluetooth;

    let device: BluetoothDeviceLike;
    try {
      device = await navBle.requestDevice({
        acceptAllDevices: true,
        optionalServices: [FARZIN_SERVICE_UUID, NUS_SERVICE_UUID, HM10_SERVICE_UUID],
      });
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotFoundError') throw err;
      if (name === 'NotSupportedError' || name === 'SecurityError') {
        throw new Error('WEB_BLUETOOTH_UNSUPPORTED');
      }
      throw new Error('GATT_CONNECT_FAILED');
    }

    this.close();
    this.device = device;
    this.peerName = device.name || 'BLE Chess Peer';

    device.addEventListener('gattserverdisconnected', () => {
      this.writeChar = null;
      this.onDisconnected?.();
    });

    if (!device.gatt) throw new Error('GATT_UNAVAILABLE');

    let server: BluetoothRemoteGATTServerLike | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        server = await device.gatt.connect();
        if (server?.connected) break;
      } catch {
        if (attempt === 1) {
          this.close();
          throw new Error('GATT_CONNECT_FAILED');
        }
        await new Promise((r) => setTimeout(r, 350));
      }
    }
    if (!server) {
      this.close();
      throw new Error('GATT_CONNECT_FAILED');
    }

    let notifyChar: BluetoothRemoteGATTCharacteristicLike | null = null;
    let writeChar: BluetoothRemoteGATTCharacteristicLike | null = null;

    const tryService = async (svcUuid: string, rxUuid: string, txUuid: string) => {
      try {
        const svc = await server.getPrimaryService(svcUuid);
        writeChar = await svc.getCharacteristic(rxUuid);
        notifyChar = await svc.getCharacteristic(txUuid);
        return true;
      } catch {
        return false;
      }
    };

    let matched =
      (await tryService(FARZIN_SERVICE_UUID, FARZIN_RX_UUID, FARZIN_TX_UUID)) ||
      (await tryService(NUS_SERVICE_UUID, NUS_RX_UUID, NUS_TX_UUID)) ||
      (await tryService(HM10_SERVICE_UUID, HM10_CHAR_UUID, HM10_CHAR_UUID));

    // Fallback: scan any advertised GATT service with both writable & notifiable characteristics
    if (!matched && server.getPrimaryServices) {
      try {
        const services = await server.getPrimaryServices();
        for (const svc of services) {
          const chars = (await svc.getCharacteristics?.()) || [];
          const w = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse) || null;
          const n = chars.find((c) => c.properties.notify || c.properties.indicate) || null;
          if (w && n) {
            writeChar = w;
            notifyChar = n;
            matched = true;
            break;
          }
        }
      } catch {
        // ignore fallback discovery error
      }
    }

    if (!matched || !writeChar || !notifyChar) {
      this.close();
      throw new Error('NO_COMPATIBLE_CHESS_GATT_SERVICE');
    }

    this.writeChar = writeChar;
    const activeNotify = notifyChar as BluetoothRemoteGATTCharacteristicLike;
    await activeNotify.startNotifications();
    activeNotify.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const char = ev.target as unknown as BluetoothRemoteGATTCharacteristicLike;
      if (!char?.value) return;
      this.rxBuffer += this.decoder.decode(char.value, { stream: true });
      const lines = this.rxBuffer.split('\n');
      this.rxBuffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as BleChessMessage;
          this.emitMessage(parsed);
        } catch {
          // Support plain UCI moves e.g. "e2e4" over BLE serial
          if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(trimmed)) {
            this.emitMessage({
              type: 'move',
              payload: {
                from: trimmed.slice(0, 2).toLowerCase(),
                to: trimmed.slice(2, 4).toLowerCase(),
                promotion: trimmed[4]?.toLowerCase(),
              },
            });
          }
        }
      }
    });

    return { deviceName: this.peerName };
  }

  async send(msg: BleChessMessage) {
    if (!this.writeChar) return;
    const raw = this.encoder.encode(JSON.stringify(msg) + '\n');
    const chunkSize = 20;
    for (let i = 0; i < raw.length; i += chunkSize) {
      const slice = raw.slice(i, i + chunkSize);
      if (this.writeChar.properties.writeWithoutResponse && this.writeChar.writeValueWithoutResponse) {
        await this.writeChar.writeValueWithoutResponse(slice);
      } else if (this.writeChar.writeValueWithResponse) {
        await this.writeChar.writeValueWithResponse(slice);
      } else if (this.writeChar.writeValue) {
        await this.writeChar.writeValue(slice);
      }
    }
  }

  close() {
    this.writeChar = null;
    this.rxBuffer = '';
    this.pendingMessages = [];
    if (this.device?.gatt?.connected) {
      try {
        this.device.gatt.disconnect();
      } catch {
        // ignore
      }
    }
    this.device = null;
  }
}

export const activeBluetoothP2P = new BluetoothChessSession();
