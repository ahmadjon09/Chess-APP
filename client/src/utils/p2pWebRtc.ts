/**
 * Serverless Local Wi-Fi / Hotspot WebRTC P2P Transport
 * ---------------------------------------------------------------------------
 * Uses RTCPeerConnection with iceServers: [] so zero internet / STUN is needed
 * when two phones share a local Wi-Fi network or one phone's Hotspot.
 * Compresses SDP offer/answer into a compact Base64 JSON payload for quick QR
 * scanning or 1-tap text copy/paste.
 */

export interface P2PMessage {
  type: 'hello' | 'move' | 'resign' | 'draw_offer' | 'draw_accept' | 'draw_decline' | 'chat' | 'rematch' | 'profile' | 'profile_request';
  payload?: Record<string, unknown>;
}

function encodePayload(obj: unknown): string {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodePayload<T>(str: string): T {
  const clean = str.trim();
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

// Keep only essential SDP lines (ice-ufrag, ice-pwd, fingerprint, setup, sctp-port, host/srflx candidates)
// so the QR code remains compact and rapidly scannable by low-end Android cameras.
function minifySdp(sdp: string): string {
  const lines = sdp.split(/\r?\n/).filter(Boolean);
  const kept = lines.filter(
    (l) =>
      l.startsWith('v=') ||
      l.startsWith('o=') ||
      l.startsWith('s=') ||
      l.startsWith('t=') ||
      l.startsWith('m=') ||
      l.startsWith('c=') ||
      l.startsWith('a=ice-ufrag:') ||
      l.startsWith('a=ice-pwd:') ||
      l.startsWith('a=fingerprint:') ||
      l.startsWith('a=setup:') ||
      l.startsWith('a=mid:') ||
      l.startsWith('a=sctp-port:') ||
      l.startsWith('a=max-message-size:') ||
      l.startsWith('a=group:') ||
      l.startsWith('a=candidate:')
  );
  return kept.join('\n') + '\n';
}

function waitIceGatheringComplete(pc: RTCPeerConnection, timeoutMs = 1500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    const handler = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', handler);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', handler);
  });
}

export class LocalP2PBridge {
  public pc: RTCPeerConnection | null = null;
  public dc: RTCDataChannel | null = null;
  public broadcast: BroadcastChannel | null = null;
  public onMessage: ((msg: P2PMessage) => void) | null = null;
  public onConnected: (() => void) | null = null;
  public onDisconnected: (() => void) | null = null;

  private wireChannel(ch: RTCDataChannel) {
    this.dc = ch;
    ch.onopen = () => this.onConnected?.();
    ch.onclose = () => this.onDisconnected?.();
    ch.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as P2PMessage;
        this.onMessage?.(msg);
      } catch {
        // ignore malformed packet
      }
    };
  }

  public async createHostOffer(hostName: string, hostColor: 'w' | 'b', timeControl: string): Promise<string> {
    this.close();
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    const ch = pc.createDataChannel('farzin-chess', { ordered: true });
    this.wireChannel(ch);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIceGatheringComplete(pc, 1600);

    const localSdp = minifySdp(pc.localDescription?.sdp || offer.sdp || '');
    return encodePayload({
      v: 1,
      t: 'o',
      n: hostName.slice(0, 20),
      c: hostColor,
      tc: timeControl,
      s: localSdp,
    });
  }

  public async acceptHostOffer(
    offerToken: string
  ): Promise<{ answerToken: string; hostName: string; hostColor: 'w' | 'b'; timeControl: string }> {
    this.close();
    const parsed = decodePayload<{ v: number; t: string; n: string; c: 'w' | 'b'; tc: string; s: string }>(
      offerToken
    );
    if (!parsed || parsed.t !== 'o' || !parsed.s) throw new Error('INVALID_OFFER_CODE');

    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    pc.ondatachannel = (ev) => this.wireChannel(ev.channel);

    await pc.setRemoteDescription({ type: 'offer', sdp: parsed.s });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitIceGatheringComplete(pc, 1600);

    const answerToken = encodePayload({
      v: 1,
      t: 'a',
      s: minifySdp(pc.localDescription?.sdp || answer.sdp || ''),
    });
    return {
      answerToken,
      hostName: parsed.n || 'Host',
      hostColor: parsed.c === 'b' ? 'b' : 'w',
      timeControl: parsed.tc || '10+0',
    };
  }

  public async finalizeWithAnswer(answerToken: string): Promise<void> {
    if (!this.pc) throw new Error('NO_HOST_SESSION');
    const parsed = decodePayload<{ v: number; t: string; s: string }>(answerToken);
    if (!parsed || parsed.t !== 'a' || !parsed.s) throw new Error('INVALID_ANSWER_CODE');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: parsed.s });
  }

  public connectBroadcastRoom(roomName = 'farzin-local-tab') {
    this.close();
    const bc = new BroadcastChannel(roomName);
    this.broadcast = bc;
    bc.onmessage = (ev) => {
      if (ev.data) this.onMessage?.(ev.data as P2PMessage);
    };
    setTimeout(() => this.onConnected?.(), 50);
  }

  public send(msg: P2PMessage) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
    } else if (this.broadcast) {
      this.broadcast.postMessage(msg);
    }
  }

  public close() {
    try {
      this.dc?.close();
      this.pc?.close();
      this.broadcast?.close();
    } catch {
      // ignore
    }
    this.dc = null;
    this.pc = null;
    this.broadcast = null;
  }
}

export const activeLocalP2P = new LocalP2PBridge();
