import { BackgroundImage } from '../common/BackgroundImage';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  RiBluetoothLine,
  RiCameraLine,
  RiCheckLine,
  RiErrorWarningLine,
  RiFileCopyLine,
  RiGroupLine,
  RiImageAddLine,
  RiLoader4Line,
  RiQrCodeLine,
  RiWifiLine,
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
  const [p2pState, setP2pState] = useState<'idle' | 'waiting_peer' | 'connecting' | 'error'>('idle');
  const [p2pError, setP2pError] = useState('');

  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanCallbackRef = useRef<((val: string) => void) | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const navigatedToGameRef = useRef(false);
  const qrUploadRef = useRef<HTMLInputElement | null>(null);
  const uploadCallbackRef = useRef<((val: string) => void) | null>(null);

  const [guestMeta, setGuestMeta] = useState<{
    hostName: string;
    hostColor: 'w' | 'b';
    timeControl: string;
  } | null>(null);

  const bleSupported = activeBluetoothP2P.isSupported();

  const translateP2PError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err || '');
    if (msg === 'ICE_CONNECTION_FAILED' || msg === 'DATA_CHANNEL_ERROR') return t.localModal.iceFailed;
    if (
      msg === 'INVALID_OFFER_CODE' ||
      msg === 'INVALID_ANSWER_CODE' ||
      msg === 'INVALID_SIGNAL_FORMAT' ||
      msg === 'NO_HOST_SESSION'
    ) {
      return t.localModal.invalidSignalCode;
    }
    if (msg === 'NO_COMPATIBLE_CHESS_GATT_SERVICE') return t.localModal.bleNoServiceError;
    if (msg === 'WEB_BLUETOOTH_UNSUPPORTED') return t.localModal.bleUnsupported;
    if (msg === 'GATT_CONNECT_FAILED' || msg === 'GATT_UNAVAILABLE') return t.localModal.bleConnectError;
    return msg || t.common.error;
  };

  const clearConnectTimeout = () => {
    if (connectTimeoutRef.current) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
  };

  const armConnectTimeout = () => {
    clearConnectTimeout();
    connectTimeoutRef.current = window.setTimeout(() => {
      setP2pState((cur) => {
        if (cur === 'connecting') {
          setP2pError(t.localModal.iceFailed);
          return 'error';
        }
        return cur;
      });
    }, 16_000);
  };

  const stopCamera = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    scanCallbackRef.current = null;
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      clearConnectTimeout();
      stopCamera();
      activeLocalP2P.onConnected = null;
      activeLocalP2P.onError = null;
      if (!navigatedToGameRef.current) {
        activeLocalP2P.close();
      }
    };
  }, []);

  // Attach MediaStream once <video> mounts inside the scanning view.
  useEffect(() => {
    if (!scanning || !streamRef.current || !videoRef.current) return;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    video.play().catch(() => {});

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const detector =
      'BarcodeDetector' in window
        ? new (window as unknown as {
            BarcodeDetector: new (opts: { formats: string[] }) => {
              detect: (img: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
            };
          }).BarcodeDetector({ formats: ['qr_code'] })
        : null;

    scanTimerRef.current = window.setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      const cb = scanCallbackRef.current;
      if (!cb) return;

      if (detector) {
        try {
          const found = await detector.detect(videoRef.current);
          if (found[0]?.rawValue) {
            const val = found[0].rawValue;
            stopCamera();
            cb(val);
            return;
          }
        } catch {
          // fallback to jsQR
        }
      }

      if (ctx && videoRef.current.videoWidth > 0) {
        const vw = videoRef.current.videoWidth;
        const vh = videoRef.current.videoHeight;
        // Scale down very large camera feeds for crisp fast jsQR decoding
        const scale = Math.min(1, 900 / Math.max(vw, vh));
        canvas.width = Math.round(vw * scale);
        canvas.height = Math.round(vh * scale);
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, canvas.width, canvas.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (code?.data) {
          const val = code.data;
          stopCamera();
          cb(val);
        }
      }
    }, 180);

    return () => {
      if (scanTimerRef.current) {
        window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [scanning]);

  const renderQr = async (text: string) => {
    const url = await QRCode.toDataURL(text, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111111', light: '#FFFFFF' },
    });
    setQrDataUrl(url);
  };

  const generateHostOffer = async () => {
    setBusy(true);
    setP2pError('');
    setP2pState('idle');
    clearConnectTimeout();
    try {
      const offer = await activeLocalP2P.createHostOffer(
        user?.displayName || 'Host',
        hostColor,
        '10+0'
      );
      setTokenText(offer);
      await renderQr(offer);
      setP2pState('waiting_peer');
    } catch (e: unknown) {
      const msg = translateP2PError(e);
      setP2pState('error');
      setP2pError(msg);
      pushToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const acceptOfferFromGuest = async (rawCode?: string) => {
    const code = (rawCode ?? inputCode).trim();
    if (!code) return;
    setBusy(true);
    setP2pError('');
    setP2pState('idle');
    clearConnectTimeout();
    try {
      const res = await activeLocalP2P.acceptHostOffer(code);
      activeLocalP2P.onConnected = () => {
        clearConnectTimeout();
        navigatedToGameRef.current = true;
        pushToast(t.localModal.connected, 'success');
        const guestColor = res.hostColor === 'w' ? 'b' : 'w';
        navigate(`/game/p2p?side=${guestColor}&peer=${encodeURIComponent(res.hostName)}`, {
          replace: true,
        });
      };
      activeLocalP2P.onError = (errCode) => {
        clearConnectTimeout();
        const msg = translateP2PError(new Error(errCode));
        setP2pState('error');
        setP2pError(msg);
        pushToast(msg, 'error');
      };
      setGuestMeta({ hostName: res.hostName, hostColor: res.hostColor, timeControl: res.timeControl });
      setTokenText(res.answerToken);
      await renderQr(res.answerToken);
      setP2pState('connecting');
      armConnectTimeout();
    } catch (e: unknown) {
      const msg = translateP2PError(e);
      setP2pState('error');
      setP2pError(msg);
      pushToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const finalizeHost = async (rawAnswer?: string) => {
    const code = (rawAnswer ?? inputCode).trim();
    if (!code) return;
    setBusy(true);
    setP2pError('');
    setP2pState('connecting');
    armConnectTimeout();
    try {
      activeLocalP2P.onConnected = () => {
        clearConnectTimeout();
        navigatedToGameRef.current = true;
        pushToast(t.localModal.connected, 'success');
        navigate(`/game/p2p?side=${hostColor}&peer=Local+Peer`, { replace: true });
      };
      activeLocalP2P.onError = (errCode) => {
        clearConnectTimeout();
        const msg = translateP2PError(new Error(errCode));
        setP2pState('error');
        setP2pError(msg);
        pushToast(msg, 'error');
      };
      await activeLocalP2P.finalizeWithAnswer(code);
    } catch (e: unknown) {
      clearConnectTimeout();
      const msg = translateP2PError(e);
      setP2pState('error');
      setP2pError(msg);
      pushToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const connectBluetooth = async () => {
    setBusy(true);
    try {
      const { deviceName } = await activeBluetoothP2P.connectAndPair();
      navigatedToGameRef.current = true;
      pushToast(`${t.localModal.bleDeviceConnected}: ${deviceName}`, 'success');
      navigate(`/game/ble?side=${hostColor}&peer=${encodeURIComponent(deviceName)}`, {
        replace: true,
      });
    } catch (e: unknown) {
      if (!(e instanceof Error && e.name === 'NotFoundError')) {
        pushToast(translateP2PError(e), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const startScanner = async (onDecoded: (val: string) => void) => {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      pushToast(t.localModal.cameraError, 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      scanCallbackRef.current = onDecoded;
      setScanning(true);
    } catch {
      pushToast(t.localModal.cameraError, 'error');
      stopCamera();
    }
  };

  const triggerQrImageUpload = (onDecoded: (val: string) => void) => {
    uploadCallbackRef.current = onDecoded;
    if (qrUploadRef.current) {
      qrUploadRef.current.value = '';
      qrUploadRef.current.click();
    }
  };

  const handleQrImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const cb = uploadCallbackRef.current;
    if (!file || !cb) return;
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
        img.src = url;
      });
      URL.revokeObjectURL(url);

      const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('NO_CANVAS');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(data.data, canvas.width, canvas.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (!decoded?.data) {
        pushToast(t.localModal.qrNotFoundInImage, 'error');
        return;
      }
      cb(decoded.data);
    } catch {
      pushToast(t.localModal.qrNotFoundInImage, 'error');
    }
  };

  const copyToken = async () => {
    if (!tokenText) return;
    await navigator.clipboard.writeText(tokenText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const switchTab = (nextTab: 'host' | 'guest' | 'ble') => {
    stopCamera();
    clearConnectTimeout();
    activeLocalP2P.close();
    setQrDataUrl('');
    setTokenText('');
    setInputCode('');
    setGuestMeta(null);
    setP2pState('idle');
    setP2pError('');
    setTab(nextTab);
  };

  return (
    <RouteModal title={t.localModal.title} subtitle={t.localModal.subtitle} maxWidth="max-w-xl">
      <div className="space-y-4">
        <input
          ref={qrUploadRef}
          type="file"
          accept="image/*"
          onChange={handleQrImageFile}
          className="hidden"
        />

        <div className="grid grid-cols-3 gap-1 rounded-lg apk-elevated p-1">
          <button
            type="button"
            onClick={() => switchTab('host')}
            className={`rounded-md py-2 px-1 text-[11px] sm:text-xs font-extrabold transition ${
              tab === 'host' ? 'bg-[#81B64C] text-white' : 'txt-muted'
            }`}
          >
            {t.localModal.stepHost}
          </button>
          <button
            type="button"
            onClick={() => switchTab('guest')}
            className={`rounded-md py-2 px-1 text-[11px] sm:text-xs font-extrabold transition ${
              tab === 'guest' ? 'bg-[#81B64C] text-white' : 'txt-muted'
            }`}
          >
            {t.localModal.stepJoin}
          </button>
          <button
            type="button"
            onClick={() => switchTab('ble')}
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
            <video ref={videoRef} playsInline muted className="w-full max-h-64 object-cover" />
            <button
              type="button"
              onClick={stopCamera}
              className="absolute bottom-2 right-2 rounded-lg bg-black/80 px-3 py-1.5 text-xs font-bold text-white"
            >
              {t.common.close}
            </button>
          </div>
        )}

        {p2pState === 'connecting' && (
          <div className="flex items-center gap-2 rounded-lg bg-[#81B64C]/15 border border-[#81B64C]/35 px-3 py-2 text-xs font-bold text-[#81B64C]">
            <RiLoader4Line className="h-4 w-4 animate-spin shrink-0" />
            <span>{t.localModal.connectingPeer}</span>
          </div>
        )}

        {p2pState === 'error' && p2pError && (
          <div className="flex items-start gap-2 rounded-lg bg-rose-500/15 border border-rose-500/35 px-3 py-2.5 text-xs font-semibold text-rose-400">
            <RiErrorWarningLine className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{p2pError}</span>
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
                <BackgroundImage src={qrDataUrl} label="Host QR" inset="calc(100% - 20px)" className="mx-auto aspect-square rounded-lg bg-white w-full max-w-[270px]" />
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={copyToken}
                    className="inline-flex items-center gap-1.5 rounded-lg apk-surface px-3 py-1.5 text-xs font-bold txt-primary"
                  >
                    {copied ? <RiCheckLine className="h-4 w-4 text-[#81B64C]" /> : <RiFileCopyLine className="h-4 w-4" />}
                    {copied ? t.localModal.copied : t.localModal.copyCode}
                  </button>
                </div>

                <p className="text-[11px] txt-muted leading-relaxed">{t.localModal.mdnsHint}</p>

                <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2 text-left">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        startScanner((decoded) => {
                          setInputCode(decoded);
                          finalizeHost(decoded);
                        })
                      }
                      className="btn-chess-secondary flex items-center justify-center gap-2 rounded-lg py-2.5 px-3 text-xs font-bold"
                    >
                      <RiCameraLine className="h-4 w-4 text-[#81B64C]" />
                      {t.localModal.scanReplyBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerQrImageUpload((decoded) => {
                          setInputCode(decoded);
                          finalizeHost(decoded);
                        })
                      }
                      className="btn-chess-secondary flex items-center justify-center gap-2 rounded-lg py-2.5 px-3 text-xs font-bold"
                    >
                      <RiImageAddLine className="h-4 w-4 text-[#81B64C]" />
                      {t.localModal.uploadQrBtn}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value)}
                    placeholder={t.localModal.pasteReplyPlaceholder}
                    className="w-full rounded-lg apk-input p-2.5 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    disabled={busy || !inputCode.trim()}
                    onClick={() => finalizeHost()}
                    className="w-full btn-chess-primary rounded-lg disabled:opacity-40 py-2.5 text-xs font-extrabold"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  startScanner((decoded) => {
                    setInputCode(decoded);
                    acceptOfferFromGuest(decoded);
                  })
                }
                className="btn-chess-primary flex items-center justify-center gap-2 rounded-lg py-3 px-3 text-xs sm:text-sm font-extrabold"
              >
                <RiCameraLine className="h-5 w-5" />
                {t.localModal.scanOfferBtn}
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerQrImageUpload((decoded) => {
                    setInputCode(decoded);
                    acceptOfferFromGuest(decoded);
                  })
                }
                className="btn-chess-secondary flex items-center justify-center gap-2 rounded-lg py-3 px-3 text-xs sm:text-sm font-bold"
              >
                <RiImageAddLine className="h-5 w-5 text-[#81B64C]" />
                {t.localModal.uploadQrBtn}
              </button>
            </div>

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
                <BackgroundImage src={qrDataUrl} label="Reply QR" inset="calc(100% - 20px)" className="mx-auto aspect-square rounded-lg bg-white w-full max-w-[270px]" />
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

            <div className="rounded-lg bg-sky-500/10 border border-sky-500/30 p-3 text-xs leading-relaxed text-sky-300 space-y-2">
              <p>{t.localModal.bleTwoPhoneHint}</p>
              <button
                type="button"
                onClick={() => switchTab('host')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#81B64C] px-3 py-1.5 text-xs font-extrabold text-white"
              >
                <RiWifiLine className="h-4 w-4" />
                {t.localModal.bleSwitchToQr}
              </button>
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
