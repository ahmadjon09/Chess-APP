/**
 * Serverless Local Wi-Fi / Hotspot WebRTC P2P Transport
 * ---------------------------------------------------------------------------
 * Supports pure offline Wi-Fi / Hotspot connections AND online Wi-Fi with STUN
 * fallback (bounded gather timeout so offline hotspots never hang waiting for STUN).
 * Encodes SDP offers/answers into a compact ~200-char `F2|` token so phone cameras
 * scan crisp low-density QR codes reliably, while preserving legacy `v: 1` decoding.
 */

export interface P2PMessage {
  type:
    | 'hello'
    | 'move'
    | 'resign'
    | 'draw_offer'
    | 'draw_accept'
    | 'draw_decline'
    | 'chat'
    | 'rematch'
    | 'profile'
    | 'profile_request';
  payload?: Record<string, unknown>;
}

export interface P2PDiagnostics {
  candidateCount: number;
  hasHostIp: boolean;
  hasSrflx: boolean;
  mdnsOnly: boolean;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function encodePayload(obj: unknown): string {
  const json = JSON.stringify(obj);
  return bytesToBase64Url(new TextEncoder().encode(json));
}

function decodePayload<T>(str: string): T {
  const clean = str.trim();
  const padded = clean.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((clean.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

// Keep only essential SDP lines with RFC-compliant CRLF endings.
export function minifySdp(sdp: string): string {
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
      l.startsWith('a=ice-options:') ||
      l.startsWith('a=fingerprint:') ||
      l.startsWith('a=setup:') ||
      l.startsWith('a=mid:') ||
      l.startsWith('a=sctp-port:') ||
      l.startsWith('a=max-message-size:') ||
      l.startsWith('a=group:') ||
      l.startsWith('a=candidate:')
  );
  return kept.join('\r\n') + '\r\n';
}

interface ParsedCandidate {
  proto: 'udp' | 'tcp';
  ip: string;
  port: string;
  type: 'host' | 'srflx' | 'prflx' | 'relay';
  priority: string;
  tcptype?: string;
}

function parseCandidateLine(line: string): ParsedCandidate | null {
  // Format: a=candidate:<foundation> <component> <proto> <priority> <ip> <port> typ <type> ...
  const raw = line.replace(/^a=candidate:/, '').trim();
  const parts = raw.split(/\s+/);
  if (parts.length < 8) return null;
  const component = parts[1];
  const proto = parts[2].toLowerCase();
  const priority = parts[3];
  const ip = parts[4];
  const port = parts[5];
  const typIdx = parts.indexOf('typ');
  const type = (typIdx >= 0 ? parts[typIdx + 1] : '').toLowerCase();
  if (component !== '1') return null;
  if (proto !== 'udp' && proto !== 'tcp') return null;
  if (type !== 'host' && type !== 'srflx' && type !== 'prflx' && type !== 'relay') return null;

  let tcptype: string | undefined;
  const tcpIdx = parts.indexOf('tcptype');
  if (tcpIdx >= 0 && parts[tcpIdx + 1]) tcptype = parts[tcpIdx + 1].toLowerCase();

  return { proto, ip, port, type, priority, tcptype };
}

function scoreCandidate(c: ParsedCandidate): number {
  const isIpv4 = /^\d+\.\d+\.\d+\.\d+$/.test(c.ip);
  const isMdns = c.ip.endsWith('.local');
  let score = 0;
  if (c.proto === 'udp') score += 100;
  if (c.type === 'srflx') score += 60;
  else if (c.type === 'host') score += isIpv4 ? 50 : isMdns ? 30 : 20;
  else if (c.type === 'prflx') score += 40;
  if (isIpv4) score += 25;
  if (c.proto === 'tcp' && c.tcptype === 'passive') score += 10;
  return score;
}

function encodeFingerprint(fpLine: string): string {
  // a=fingerprint:sha-256 AA:BB:...
  const val = fpLine.slice('a=fingerprint:'.length).trim();
  const [alg, hexColon] = val.split(/\s+/, 2);
  if (alg?.toLowerCase() === 'sha-256' && hexColon && /^[0-9a-fA-F:]+$/.test(hexColon)) {
    const hexPairs = hexColon.split(':');
    if (hexPairs.length === 32) {
      const bytes = new Uint8Array(32);
      for (let i = 0; i < 32; i++) bytes[i] = parseInt(hexPairs[i], 16);
      return `s:${bytesToBase64Url(bytes)}`;
    }
  }
  return `r:${encodeURIComponent(val)}`;
}

function decodeFingerprint(encoded: string): string {
  if (encoded.startsWith('s:')) {
    const bytes = base64UrlToBytes(encoded.slice(2));
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(':');
    return `sha-256 ${hex}`;
  }
  if (encoded.startsWith('r:')) {
    return decodeURIComponent(encoded.slice(2));
  }
  throw new Error('INVALID_FINGERPRINT');
}

function compressSdpToFields(sdp: string): string | null {
  const lines = sdp.split(/\r?\n/).filter(Boolean);
  let ufrag = '';
  let pwd = '';
  let fp = '';
  let setup = 'actpass';
  let mid = '0';
  let sctpPort = '5000';
  const rawCands: ParsedCandidate[] = [];

  for (const line of lines) {
    if (line.startsWith('a=ice-ufrag:')) ufrag = line.slice('a=ice-ufrag:'.length).trim();
    else if (line.startsWith('a=ice-pwd:')) pwd = line.slice('a=ice-pwd:'.length).trim();
    else if (line.startsWith('a=fingerprint:')) fp = encodeFingerprint(line);
    else if (line.startsWith('a=setup:')) setup = line.slice('a=setup:'.length).trim();
    else if (line.startsWith('a=mid:')) mid = line.slice('a=mid:'.length).trim();
    else if (line.startsWith('a=sctp-port:')) sctpPort = line.slice('a=sctp-port:'.length).trim();
    else if (line.startsWith('a=candidate:')) {
      const parsed = parseCandidateLine(line);
      if (parsed) rawCands.push(parsed);
    }
  }

  if (!ufrag || !pwd || !fp) return null;

  // Deduplicate and keep up to 6 highest-priority candidates so the QR stays compact.
  const seen = new Set<string>();
  const uniqueCands: ParsedCandidate[] = [];
  for (const c of rawCands.sort((a, b) => scoreCandidate(b) - scoreCandidate(a))) {
    const key = `${c.proto}|${c.ip}|${c.port}|${c.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueCands.push(c);
    if (uniqueCands.length >= 6) break;
  }

  const setupCode = setup === 'actpass' ? 'a' : setup === 'active' ? 'c' : 'p';
  const candsCompact = uniqueCands
    .map((c) => {
      const p = c.proto === 'udp' ? 'u' : 't';
      const t = c.type === 'host' ? 'h' : c.type === 'srflx' ? 's' : c.type === 'prflx' ? 'p' : 'r';
      const prio = Number.isFinite(Number(c.priority)) ? Number(c.priority).toString(36) : c.priority;
      const tcpSuffix = c.proto === 'tcp' && c.tcptype ? `,${c.tcptype[0]}` : '';
      return `${p},${c.ip},${c.port},${t},${prio}${tcpSuffix}`;
    })
    .join(';');

  return [ufrag, pwd, fp, setupCode, mid, sctpPort, candsCompact].join('|');
}

function reconstructSdpFromFields(fields: string[]): string {
  const [ufrag, pwd, fpEncoded, setupCode, mid, sctpPort, candsCompact = ''] = fields;
  const setup = setupCode === 'a' ? 'actpass' : setupCode === 'c' ? 'active' : 'passive';
  const fp = decodeFingerprint(fpEncoded);
  const cleanMid = mid || '0';
  const cleanSctp = sctpPort || '5000';

  const lines = [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    `a=group:BUNDLE ${cleanMid}`,
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    'a=ice-options:trickle',
    `a=fingerprint:${fp}`,
    `a=setup:${setup}`,
    `a=mid:${cleanMid}`,
    `a=sctp-port:${cleanSctp}`,
    'a=max-message-size:262144',
  ];

  if (candsCompact) {
    const items = candsCompact.split(';').filter(Boolean);
    items.forEach((item, idx) => {
      const [p, ip, port, t, prio36, tcpChar] = item.split(',');
      if (!ip || !port) return;
      const proto = p === 't' ? 'tcp' : 'udp';
      const type = t === 's' ? 'srflx' : t === 'p' ? 'prflx' : t === 'r' ? 'relay' : 'host';
      const parsedPrio = prio36 ? parseInt(prio36, 36) : 2113937151;
      const priority = Number.isFinite(parsedPrio) ? parsedPrio : 2113937151;
      let cand = `a=candidate:${idx + 1} 1 ${proto} ${priority} ${ip} ${port} typ ${type}`;
      if (type === 'srflx' || type === 'prflx' || type === 'relay') {
        cand += ' raddr 0.0.0.0 rport 0';
      }
      if (proto === 'tcp') {
        const tcptype = tcpChar === 'a' ? 'active' : tcpChar === 's' ? 'so' : 'passive';
        cand += ` tcptype ${tcptype}`;
      }
      lines.push(cand);
    });
  }

  return lines.join('\r\n') + '\r\n';
}

export function encodeOfferSignal(
  sdp: string,
  hostName: string,
  hostColor: 'w' | 'b',
  timeControl: string
): string {
  const safeName = hostName.replace(/[\r\n]/g, ' ').trim().slice(0, 20) || 'Host';
  const compact = compressSdpToFields(sdp);
  if (compact) {
    return `F2|o|${hostColor}|${encodeURIComponent(timeControl)}|${encodeURIComponent(safeName)}|${compact}`;
  }
  return encodePayload({
    v: 1,
    t: 'o',
    n: safeName,
    c: hostColor,
    tc: timeControl,
    s: minifySdp(sdp),
  });
}

export function encodeAnswerSignal(sdp: string): string {
  const compact = compressSdpToFields(sdp);
  if (compact) {
    return `F2|a|${compact}`;
  }
  return encodePayload({
    v: 1,
    t: 'a',
    s: minifySdp(sdp),
  });
}

export function decodeSignal(token: string):
  | { type: 'o'; sdp: string; hostName: string; hostColor: 'w' | 'b'; timeControl: string }
  | { type: 'a'; sdp: string } {
  const clean = token.trim();
  if (clean.startsWith('F2|')) {
    const parts = clean.split('|');
    if (parts[1] === 'o' && parts.length >= 11) {
      const hostColor = parts[2] === 'b' ? 'b' : 'w';
      const timeControl = decodeURIComponent(parts[3] || '10+0');
      const hostName = decodeURIComponent(parts[4] || 'Host');
      const sdp = reconstructSdpFromFields(parts.slice(5));
      return { type: 'o', sdp, hostName, hostColor, timeControl };
    }
    if (parts[1] === 'a' && parts.length >= 9) {
      const sdp = reconstructSdpFromFields(parts.slice(2));
      return { type: 'a', sdp };
    }
    throw new Error('INVALID_SIGNAL_FORMAT');
  }

  const parsed = decodePayload<{ v: number; t: string; n?: string; c?: 'w' | 'b'; tc?: string; s: string }>(
    clean
  );
  if (!parsed || !parsed.s) throw new Error('INVALID_SIGNAL_FORMAT');
  const sdp = parsed.s.replace(/\r?\n/g, '\r\n');
  if (parsed.t === 'o') {
    return {
      type: 'o',
      sdp,
      hostName: parsed.n || 'Host',
      hostColor: parsed.c === 'b' ? 'b' : 'w',
      timeControl: parsed.tc || '10+0',
    };
  }
  if (parsed.t === 'a') {
    return { type: 'a', sdp };
  }
  throw new Error('INVALID_SIGNAL_FORMAT');
}

function analyzeSdpDiagnostics(sdp: string): P2PDiagnostics {
  const lines = sdp.split(/\r?\n/).filter((l) => l.startsWith('a=candidate:'));
  let hasHostIp = false;
  let hasSrflx = false;
  let hasMdns = false;

  for (const line of lines) {
    const parsed = parseCandidateLine(line);
    if (!parsed) continue;
    if (parsed.type === 'srflx' || parsed.type === 'relay') hasSrflx = true;
    if (parsed.type === 'host') {
      if (parsed.ip.endsWith('.local')) hasMdns = true;
      else hasHostIp = true;
    }
  }

  return {
    candidateCount: lines.length,
    hasHostIp,
    hasSrflx,
    mdnsOnly: lines.length > 0 && hasMdns && !hasHostIp && !hasSrflx,
  };
}

function waitIceGatheringComplete(pc: RTCPeerConnection, hardTimeoutMs = 1800): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    let hostGraceTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      if (hostGraceTimer) clearTimeout(hostGraceTimer);
      pc.removeEventListener('icegatheringstatechange', onState);
      pc.removeEventListener('icecandidate', onCandidate);
      resolve();
    };
    const hardTimer = setTimeout(finish, hardTimeoutMs);
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) {
        finish();
        return;
      }
      // Once a local candidate exists, cap STUN wait at 850ms so offline hotspots don't stall.
      if (!hostGraceTimer) {
        hostGraceTimer = setTimeout(finish, 850);
      }
      if (ev.candidate.candidate.includes(' typ srflx ')) {
        // STUN succeeded — wait briefly for remaining interfaces, then finish fast.
        if (hostGraceTimer) clearTimeout(hostGraceTimer);
        hostGraceTimer = setTimeout(finish, 200);
      }
    };
    pc.addEventListener('icegatheringstatechange', onState);
    pc.addEventListener('icecandidate', onCandidate);
  });
}

export class LocalP2PBridge {
  public pc: RTCPeerConnection | null = null;
  public dc: RTCDataChannel | null = null;
  public broadcast: BroadcastChannel | null = null;
  public onConnected: (() => void) | null = null;
  public onDisconnected: (() => void) | null = null;
  public onError: ((code: string) => void) | null = null;
  public lastDiagnostics: P2PDiagnostics = {
    candidateCount: 0,
    hasHostIp: false,
    hasSrflx: false,
    mdnsOnly: false,
  };

  private _onMessage: ((msg: P2PMessage) => void) | null = null;
  private pendingMessages: P2PMessage[] = [];
  private connectedFired = false;

  public get onMessage(): ((msg: P2PMessage) => void) | null {
    return this._onMessage;
  }

  public set onMessage(fn: ((msg: P2PMessage) => void) | null) {
    this._onMessage = fn;
    if (fn && this.pendingMessages.length > 0) {
      const queued = this.pendingMessages.splice(0, this.pendingMessages.length);
      for (const msg of queued) fn(msg);
    }
  }

  private fireConnectedOnce() {
    if (this.connectedFired) return;
    this.connectedFired = true;
    this.onConnected?.();
  }

  private monitorPeerConnection(pc: RTCPeerConnection) {
    pc.oniceconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.iceConnectionState === 'failed') {
        this.onError?.('ICE_CONNECTION_FAILED');
      } else if (pc.iceConnectionState === 'disconnected' && this.connectedFired) {
        this.onDisconnected?.();
      }
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'failed') {
        this.onError?.('ICE_CONNECTION_FAILED');
      } else if (pc.connectionState === 'connected' && this.dc?.readyState === 'open') {
        this.fireConnectedOnce();
      }
    };
  }

  private wireChannel(ch: RTCDataChannel) {
    this.dc = ch;
    ch.onopen = () => this.fireConnectedOnce();
    ch.onclose = () => this.onDisconnected?.();
    ch.onerror = () => this.onError?.('DATA_CHANNEL_ERROR');
    ch.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as P2PMessage;
        if (this._onMessage) {
          this._onMessage(msg);
        } else {
          this.pendingMessages.push(msg);
          if (this.pendingMessages.length > 50) this.pendingMessages.shift();
        }
      } catch {
        // ignore malformed packet
      }
    };
    if (ch.readyState === 'open') {
      queueMicrotask(() => this.fireConnectedOnce());
    }
  }

  public async createHostOffer(hostName: string, hostColor: 'w' | 'b', timeControl: string): Promise<string> {
    this.close();
    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    this.pc = pc;
    this.monitorPeerConnection(pc);
    const ch = pc.createDataChannel('farzin-chess', { ordered: true });
    this.wireChannel(ch);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIceGatheringComplete(pc, 1800);

    const sdp = pc.localDescription?.sdp || offer.sdp || '';
    this.lastDiagnostics = analyzeSdpDiagnostics(sdp);
    return encodeOfferSignal(sdp, hostName, hostColor, timeControl);
  }

  public async acceptHostOffer(
    offerToken: string
  ): Promise<{ answerToken: string; hostName: string; hostColor: 'w' | 'b'; timeControl: string }> {
    this.close();
    const parsed = decodeSignal(offerToken);
    if (parsed.type !== 'o') throw new Error('INVALID_OFFER_CODE');

    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    this.pc = pc;
    this.monitorPeerConnection(pc);
    pc.ondatachannel = (ev) => this.wireChannel(ev.channel);

    await pc.setRemoteDescription({ type: 'offer', sdp: parsed.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitIceGatheringComplete(pc, 1800);

    const sdp = pc.localDescription?.sdp || answer.sdp || '';
    this.lastDiagnostics = analyzeSdpDiagnostics(sdp);
    const answerToken = encodeAnswerSignal(sdp);
    return {
      answerToken,
      hostName: parsed.hostName,
      hostColor: parsed.hostColor,
      timeControl: parsed.timeControl,
    };
  }

  public async finalizeWithAnswer(answerToken: string): Promise<void> {
    if (!this.pc) throw new Error('NO_HOST_SESSION');
    const parsed = decodeSignal(answerToken);
    if (parsed.type !== 'a') throw new Error('INVALID_ANSWER_CODE');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: parsed.sdp });
  }

  public connectBroadcastRoom(roomName = 'farzin-local-tab') {
    this.close();
    const bc = new BroadcastChannel(roomName);
    this.broadcast = bc;
    bc.onmessage = (ev) => {
      if (ev.data) {
        const msg = ev.data as P2PMessage;
        if (this._onMessage) this._onMessage(msg);
        else this.pendingMessages.push(msg);
      }
    };
    setTimeout(() => this.fireConnectedOnce(), 50);
  }

  public send(msg: P2PMessage) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
    } else if (this.broadcast) {
      this.broadcast.postMessage(msg);
    }
  }

  public close() {
    this.connectedFired = false;
    this.pendingMessages = [];
    try {
      if (this.pc) {
        this.pc.oniceconnectionstatechange = null;
        this.pc.onconnectionstatechange = null;
      }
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
