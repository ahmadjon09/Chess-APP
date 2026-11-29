import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  RiBluetoothLine,
  RiCameraLine,
  RiCheckLine,
  RiFileCopyLine,
  RiGroupLine,
  RiQrCodeLine,
} from 'react-icons/ri';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { activeBluetoothP2P } from '../../utils/bluetoothP2p';
import { activeLocalP2P } from '../../utils/p2pWebRtc';
import { RouteModal } from '../layout/RouteModal';

export const LocalP2PModal: React.FC = () => {
  const { t } = useSettings();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'host' | 'guest' | 'ble'>('host');
  const [hostColor, setHostColor] = useState<'w' | 'b'>('w');
  const [busy, setBusy] = useState(false);

  const [qrDataUrl, setQrDataUrl] = useState('');
  const [tokenText, setTokenText] = useState('');
  const [inputCode, setInputCode] = useState('');
  const [copied, setCopied] = useState(false);

  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [guestMeta, setGuestMeta] = useState<{
    hostName: string;
    hostColor: 'w' | 'b';
    timeControl: string;
  } | null>(null);

  const bleSupported = activeBluetoothP2P.isSupported();

  const stopCamera = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setScanning(false);
  };

  useEffect(() => () => stopCamera(), []);

  const renderQr = async (text: string) => {
    const url = await QRCode.toDataURL(text, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: 'L',
      color: { dark: '#111111', light: '#FFFFFF' },
    });
    setQrDataUrl(url);
  };

  const generateHostOffer = async () => {
    setBusy(true);
    try {
      const offer = await activeLocalP2P.createHostOffer(
        user?.displayName || 'Host',
        hostColor,
        '10+0'
      );
      setTokenText(offer);
      await renderQr(offer);
    } catch (e: any) {
      pushToast(e?.message || t.common.error, 'error');
    } finally {
      setBusy(false);
    }
  };

  const acceptOfferFromGuest = async (rawCode?: string) => {
    const code = (rawCode ?? inputCode).trim();
    if (!code) return;
    setBusy(true);
    try {
      const res = await activeLocalP2P.acceptHostOffer(code);
      setGuestMeta({ hostName: res.hostName, hostColor: res.hostColor, timeControl: res.timeControl });
      setTokenText(res.answerToken);
      await renderQr(res.answerToken);
      activeLocalP2P.onConnected = () => {
        pushToast(t.localModal.connected, 'success');
        const guestColor = res.hostColor === 'w' ? 'b' : 'w';
        navigate(`/game/p2p?side=${guestColor}&peer=${encodeURIComponent(res.hostName)}`, {
          replace: true,
        });
      };
    } catch (e: any) {
      pushToast(e?.message || t.common.error, 'error');
    } finally {
      setBusy(false);
    }
  };

  const finalizeHost = async (rawAnswer?: string) => {
    const code = (rawAnswer ?? inputCode).trim();
    if (!code) return;
    setBusy(true);
    try {
      activeLocalP2P.onConnected = () => {
        pushToast(t.localModal.connected, 'success');
        navigate(`/game/p2p?side=${hostColor}&peer=Local+Peer`, { replace: true });
      };
      await activeLocalP2P.finalizeWithAnswer(code);
    } catch (e: any) {
      pushToast(e?.message || t.common.error, 'error');
    } finally {
      setBusy(false);
    }
  };

  const connectBluetooth = async () => {
    setBusy(true);
    try {
      const { deviceName } = await activeBluetoothP2P.connectAndPair();
      pushToast(`${t.localModal.bleDeviceConnected}: ${deviceName}`, 'success');
      navigate(`/game/ble?side=${hostColor}&peer=${encodeURIComponent(deviceName)}`, {
        replace: true,
      });
    } catch (e: any) {
      if (e?.name !== 'NotFoundError') {
        pushToast(e?.message || t.common.error, 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const startScanner = async (onDecoded: (val: string) => void) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);

      setTimeout(() => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const detector =
          'BarcodeDetector' in window
            ? new (window as unknown as {
                BarcodeDetector: new (opts: { formats: string[] }) => {
                  detect: (img: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
                };
              }).BarcodeDetector({ formats: ['qr_code'] })
            : null;

        scanTimerRef.current = window.setInterval(async () => {
          const v = videoRef.current;
          if (!v || v.readyState < 2) return;
          if (detector) {
            try {
              const found = await detector.detect(v);
              if (found[0]?.rawValue) {
                stopCamera();
                onDecoded(found[0].rawValue);
                return;
              }
            } catch {
              // fallback to jsQR
            }
          }
          if (ctx && v.videoWidth > 0) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, canvas.width, canvas.height);
            if (code?.data) {
              stopCamera();
              onDecoded(code.data);
            }
          }
        }, 250);
      }, 100);
    } catch {
      pushToast(t.localModal.cameraError, 'error');
      stopCamera();
    }
  };

  const copyToken = async () => {
    if (!tokenText) return;
    await navigator.clipboard.writeText(tokenText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <RouteModal title={t.localModal.title} subtitle={t.localModal.subtitle} maxWidth="max-w-xl">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-1 rounded-lg apk-elevated p-1">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setQrDataUrl('');
              setTokenText('');
              setInputCode('');
              setTab('host');
            }}
            className={`rounded-md py-2 px-1 text-[11px] sm:text-xs font-extrabold transition ${
              tab === 'host' ? 'bg-[#81B64C] text-white' : 'txt-muted'
            }`}
          >
            {t.localModal.stepHost}
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setQrDataUrl('');
              setTokenText('');
              setInputCode('');
              setTab('guest');
            }}
            className={`rounded-md py-2 px-1 text-[11px] sm:text-xs font-extrabold transition ${
              tab === 'guest' ? 'bg-[#81B64C] text-white' : 'txt-muted'
            }`}
          >
            {t.localModal.stepJoin}
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setTab('ble');
            }}
            className={`rounded-md py-2 px-1 text-[11px] sm:text-xs font-extrabold transition inline-flex items-center justify-center gap-1 ${
              tab === 'ble' ? 'bg-sky-600 text-white' : 'txt-muted'
            }`}
          >
            <RiBluetoothLine className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t.localModal.bleTab}</span>
          </button>
        </div>

        {scanning && (
          <div className="relative overflow-hidden rounded-lg border border-[#81B64C] bg-black">
            <video ref={videoRef} playsInline muted className="w-full max-h-60 object-cover" />
            <button
              type="button"
              onClick={stopCamera}
              className="absolute bottom-2 right-2 rounded-lg bg-black/80 px-3 py-1.5 text-xs font-bold text-white"
            >
              {t.common.close}
            </button>
          </div>
        )}

        {tab === 'host' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(['w', 'b'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHostColor(c)}
                  className={`rounded-lg py-2 text-xs font-bold border ${
                    hostColor === c
                      ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                      : 'apk-elevated txt-muted'
                  }`}
                >
                  {c === 'w' ? t.playModal.sideWhite : t.playModal.sideBlack}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={generateHostOffer}
              className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-extrabold"
            >
              <RiQrCodeLine className="h-5 w-5" />
              {busy ? t.localModal.waitingIce : t.localModal.generateOffer}
            </button>

            {qrDataUrl && (
              <div className="rounded-xl apk-elevated p-4 text-center space-y-3">
                <p className="text-xs txt-secondary">{t.localModal.offerReady}</p>
                <img src={qrDataUrl} alt="Host QR" className="mx-auto rounded-lg bg-white p-2 max-w-[240px]" />
                <button
                  type="button"
                  onClick={copyToken}
                  className="inline-flex items-center gap-1.5 rounded-lg apk-surface px-3 py-1.5 text-xs font-bold txt-primary"
                >
                  {copied ? <RiCheckLine className="h-4 w-4 text-[#81B64C]" /> : <RiFileCopyLine className="h-4 w-4" />}
                  {copied ? t.localModal.copied : t.localModal.copyCode}
                </button>

                <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2 text-left">
                  <button
                    type="button"
                    onClick={() =>
                      startScanner((decoded) => {
                        setInputCode(decoded);
                        finalizeHost(decoded);
                      })
                    }
                    className="w-full btn-chess-secondary flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold"
                  >
                    <RiCameraLine className="h-4 w-4 text-[#81B64C]" />
                    {t.localModal.scanReplyBtn}
                  </button>
                  <textarea
                    rows={2}
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value)}
                    placeholder={t.localModal.pasteReplyPlaceholder}
                    className="w-full rounded-lg apk-input p-2.5 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => finalizeHost()}
                    className="w-full btn-chess-primary rounded-lg py-2.5 text-xs font-extrabold"
                  >
                    {t.localModal.connectBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'guest' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() =>
                startScanner((decoded) => {
                  setInputCode(decoded);
                  acceptOfferFromGuest(decoded);
                })
              }
              className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-extrabold"
            >
              <RiCameraLine className="h-5 w-5" />
              {t.localModal.scanOfferBtn}
            </button>

            <textarea
              rows={2}
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
              placeholder={t.localModal.pasteOfferPlaceholder}
              className="w-full rounded-lg apk-input p-3 font-mono text-[11px]"
            />

            <button
              type="button"
              disabled={busy || !inputCode.trim()}
              onClick={() => acceptOfferFromGuest()}
              className="w-full btn-chess-secondary rounded-lg disabled:opacity-40 py-2.5 text-xs font-bold"
            >
              {busy ? t.localModal.waitingIce : t.localModal.acceptOfferBtn}
            </button>

            {qrDataUrl && (
              <div className="rounded-xl apk-elevated p-4 text-center space-y-2.5">
                {guestMeta && (
                  <p className="text-xs font-bold text-[#81B64C]">
                    {guestMeta.hostName} ({guestMeta.timeControl})
                  </p>
                )}
                <p className="text-xs txt-secondary">{t.localModal.answerReady}</p>
                <img src={qrDataUrl} alt="Reply QR" className="mx-auto rounded-lg bg-white p-2 max-w-[240px]" />
                <button
                  type="button"
                  onClick={copyToken}
                  className="inline-flex items-center gap-1.5 rounded-lg apk-surface px-3 py-1.5 text-xs font-bold txt-primary"
                >
                  {copied ? <RiCheckLine className="h-4 w-4 text-[#81B64C]" /> : <RiFileCopyLine className="h-4 w-4" />}
                  {copied ? t.localModal.copied : t.localModal.copyCode}
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'ble' && (
          <div className="rounded-xl apk-elevated p-4 space-y-4">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-sky-500/15 p-2.5 text-sky-500 shrink-0">
                <RiBluetoothLine className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold txt-primary">{t.localModal.bleTitle}</h3>
                <p className="text-xs txt-muted mt-1 leading-relaxed">{t.localModal.bleDesc}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['w', 'b'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHostColor(c)}
                  className={`rounded-lg py-2 text-xs font-bold border ${
                    hostColor === c
                      ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                      : 'apk-surface txt-muted'
                  }`}
                >
                  {c === 'w' ? t.playModal.sideWhite : t.playModal.sideBlack}
                </button>
              ))}
            </div>

            {bleSupported ? (
              <button
                type="button"
                disabled={busy}
                onClick={connectBluetooth}
                className="w-full btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-extrabold"
              >
                <RiBluetoothLine className="h-5 w-5" />
                {busy ? t.localModal.bleConnecting : t.localModal.bleConnectBtn}
              </button>
            ) : (
              <div className="rounded-lg bg-amber-500/15 border border-amber-500/35 p-3 text-xs font-semibold text-amber-500">
                {t.localModal.bleUnsupported}
              </div>
            )}
          </div>
        )}

        <div className="border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={() => navigate('/game/passplay', { replace: true })}
            className="w-full btn-chess-secondary flex items-center justify-center gap-2 rounded-lg py-2.5 px-3 text-xs font-bold"
          >
            <RiGroupLine className="h-4 w-4 text-[#81B64C]" />
            {t.localModal.passPlayBtn}
          </button>
        </div>
      </div>
    </RouteModal>
  );
};
