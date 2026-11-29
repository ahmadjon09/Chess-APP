/**
 * Chrome / Edge Web Bluetooth (GATT Central) Chess Transport.
 * Connects to a nearby BLE GATT Peripheral running Nordic UART Service (NUS),
 * Farzin Chess GATT service, or HM-10 BLE serial, exchanging newline-delimited JSON packets.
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
  properties: { write?: boolean; writeWithoutResponse?: boolean; notify?: boolean };
  writeValue: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  startNotifications: () => Promise<BluetoothRemoteGATTCharacteristicLike>;
  addEventListener: (type: string, listener: (e: Event) => void) => void;
  value?: DataView;
}

interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryService: (uuid: string) => Promise<{
        getCharacteristic: (uuid: string) => Promise<BluetoothRemoteGATTCharacteristicLike>;
        getCharacteristics?: () => Promise<BluetoothRemoteGATTCharacteristicLike[]>;
      }>;
    }>;
    disconnect: () => void;
  };
  addEventListener: (type: string, listener: () => void) => void;
}

class BluetoothChessSession {
  private device: BluetoothDeviceLike | null = null;
  private writeChar: BluetoothRemoteGATTCharacteristicLike | null = null;
  private rxBuffer = '';
  private decoder = new TextDecoder();
  private encoder = new TextEncoder();

  public peerName = 'Bluetooth Peer';
  public onMessage: ((msg: BleChessMessage) => void) | null = null;
  public onDisconnected: (() => void) | null = null;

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

    const device = await navBle.requestDevice({
      acceptAllDevices: true,
      optionalServices: [FARZIN_SERVICE_UUID, NUS_SERVICE_UUID, HM10_SERVICE_UUID],
    });

    this.close();
    this.device = device;
    this.peerName = device.name || 'BLE Chess Peer';

    device.addEventListener('gattserverdisconnected', () => {
      this.writeChar = null;
      this.onDisconnected?.();
    });

    if (!device.gatt) throw new Error('GATT_UNAVAILABLE');
    const server = await device.gatt.connect();

    // Try Farzin Chess GATT -> Nordic UART (NUS) -> HM-10 Serial BLE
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

    const matched =
      (await tryService(FARZIN_SERVICE_UUID, FARZIN_RX_UUID, FARZIN_TX_UUID)) ||
      (await tryService(NUS_SERVICE_UUID, NUS_RX_UUID, NUS_TX_UUID)) ||
      (await tryService(HM10_SERVICE_UUID, HM10_CHAR_UUID, HM10_CHAR_UUID));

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
          this.onMessage?.(parsed);
        } catch {
          // Support plain UCI moves e.g. "e2e4" over BLE serial
          if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(trimmed)) {
            this.onMessage?.({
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
    // Chunk safely into 20-byte BLE ATT MTU packets
    const chunkSize = 20;
    for (let i = 0; i < raw.length; i += chunkSize) {
      const slice = raw.slice(i, i + chunkSize);
      if (this.writeChar.properties.writeWithoutResponse && this.writeChar.writeValueWithoutResponse) {
        await this.writeChar.writeValueWithoutResponse(slice);
      } else {
        await this.writeChar.writeValue(slice);
      }
    }
  }

  close() {
    this.writeChar = null;
    this.rxBuffer = '';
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
