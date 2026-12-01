import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

async function loadP2PModule() {
  const code = await build({
    entryPoints: ['src/utils/p2pWebRtc.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
  });
  return import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].text).toString('base64')}`);
}

const SAMPLE_OFFER_SDP = [
  'v=0',
  'o=- 8123456789012345 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'a=extmap-allow-mixed',
  'a=msid-semantic: WMS',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=ice-ufrag:AbCd',
  'a=ice-pwd:1234567890abcdefghijklmn',
  'a=ice-options:trickle',
  'a=fingerprint:sha-256 AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99',
  'a=setup:actpass',
  'a=mid:0',
  'a=sctp-port:5000',
  'a=max-message-size:262144',
  'a=candidate:111111 1 udp 2122260223 192.168.43.1 54321 typ host generation 0 ufrag AbCd network-id 1',
  'a=candidate:222222 1 udp 1686052607 203.0.113.10 54321 typ srflx raddr 192.168.43.1 rport 54321 generation 0 ufrag AbCd network-id 1',
  'a=candidate:333333 1 tcp 1518280447 192.168.43.1 9 typ host tcptype active generation 0 ufrag AbCd',
  '',
].join('\r\n');

test('compact F2 offer/answer signals keep CRLF SDP intact and stay QR-friendly (<320 chars)', async () => {
  const mod = await loadP2PModule();

  const offerToken = mod.encodeOfferSignal(SAMPLE_OFFER_SDP, 'Nodirбек', 'w', '10+0');
  assert.ok(offerToken.startsWith('F2|o|'), offerToken);
  assert.ok(offerToken.length < 320, `Expected compact QR token, got ${offerToken.length} chars`);

  const decodedOffer = mod.decodeSignal(offerToken);
  assert.equal(decodedOffer.type, 'o');
  assert.equal(decodedOffer.hostName, 'Nodirбек');
  assert.equal(decodedOffer.hostColor, 'w');
  assert.equal(decodedOffer.timeControl, '10+0');
  assert.ok(!decodedOffer.sdp.includes('\n') || decodedOffer.sdp.includes('\r\n'));
  assert.ok(!/(?<!\r)\n/.test(decodedOffer.sdp), 'SDP must use strict CRLF line endings');
  assert.ok(decodedOffer.sdp.includes('a=ice-ufrag:AbCd\r\n'));
  assert.ok(decodedOffer.sdp.includes('a=ice-pwd:1234567890abcdefghijklmn\r\n'));
  assert.ok(
    decodedOffer.sdp.includes(
      'a=fingerprint:sha-256 AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99\r\n'
    )
  );
  assert.ok(decodedOffer.sdp.includes('typ srflx raddr 0.0.0.0 rport 0\r\n'));
  assert.ok(decodedOffer.sdp.includes('typ host tcptype active\r\n'));

  const answerSdp = SAMPLE_OFFER_SDP.replace('a=setup:actpass', 'a=setup:active');
  const answerToken = mod.encodeAnswerSignal(answerSdp);
  assert.ok(answerToken.startsWith('F2|a|'), answerToken);
  assert.ok(answerToken.length < 300, `Expected compact answer token, got ${answerToken.length} chars`);
  const decodedAnswer = mod.decodeSignal(answerToken);
  assert.equal(decodedAnswer.type, 'a');
  assert.ok(decodedAnswer.sdp.includes('a=setup:active\r\n'));
});

test('decodeSignal remains backwards compatible with legacy v1 Base64 JSON and normalizes LF to CRLF', async () => {
  const mod = await loadP2PModule();
  const legacyToken = Buffer.from(
    JSON.stringify({
      v: 1,
      t: 'o',
      n: 'LegacyHost',
      c: 'b',
      tc: '5+0',
      s: 'v=0\no=- 1 2 IN IP4 127.0.0.1\ns=-\nt=0 0\n',
    })
  ).toString('base64');

  const decoded = mod.decodeSignal(legacyToken);
  assert.equal(decoded.type, 'o');
  assert.equal(decoded.hostName, 'LegacyHost');
  assert.equal(decoded.hostColor, 'b');
  assert.equal(decoded.timeControl, '5+0');
  assert.ok(!/(?<!\r)\n/.test(decoded.sdp), 'Legacy LF SDP should be normalized to CRLF');
});

test('QR gathering retains a delayed hotspot candidate and does not advertise trickle ICE', async () => {
  const mod = await loadP2PModule();
  const original = globalThis.RTCPeerConnection;
  class Peer extends EventTarget {
    iceGatheringState = 'new';
    localDescription = null;
    createDataChannel() { return { readyState: 'connecting', close() {} }; }
    async createOffer() { return { type: 'offer', sdp: SAMPLE_OFFER_SDP }; }
    async setLocalDescription(offer) {
      this.localDescription = offer;
      this.iceGatheringState = 'gathering';
      setTimeout(() => {
        this.localDescription = { ...offer, sdp: offer.sdp + 'a=candidate:444 1 udp 2122260222 192.168.88.1 50001 typ host\r\n' };
        this.iceGatheringState = 'complete';
        this.dispatchEvent(new Event('icegatheringstatechange'));
      }, 1900);
    }
    close() {}
  }
  globalThis.RTCPeerConnection = Peer;
  const bridge = new mod.LocalP2PBridge();
  try {
    const token = await bridge.createHostOffer('Host', 'w', 'untimed');
    const decoded = mod.decodeSignal(token);
    assert.match(decoded.sdp, /192\.168\.88\.1 50001/);
    assert.doesNotMatch(decoded.sdp, /ice-options:trickle/);
    assert.match(decoded.sdp, /a=end-of-candidates/);
  } finally { bridge.close(); globalThis.RTCPeerConnection = original; }
});

test('no-candidate offline session reports an error rather than sharing an unusable QR', async () => {
  const mod = await loadP2PModule();
  const original = globalThis.RTCPeerConnection;
  class Peer extends EventTarget {
    iceGatheringState = 'complete';
    localDescription = null;
    createDataChannel() { return { readyState: 'connecting', close() {} }; }
    async createOffer() { return { type: 'offer', sdp: SAMPLE_OFFER_SDP.split('\r\n').filter(l => !l.startsWith('a=candidate:')).join('\r\n') }; }
    async setLocalDescription(offer) { this.localDescription = offer; }
    close() {}
  }
  globalThis.RTCPeerConnection = Peer;
  const bridge = new mod.LocalP2PBridge();
  try {
    await assert.rejects(bridge.createHostOffer('Host', 'w', 'untimed'), /NO_LOCAL_CANDIDATES/);
    assert.equal(bridge.pc, null);
  } finally { bridge.close(); globalThis.RTCPeerConnection = original; }
});
