import { CustomSelect } from '../components/common/CustomSelect';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { isCurrentBotResponse, type BotRequest, type BotResponse } from '../workers/botProtocol';
import {
  RiArrowGoBackLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiDownload2Line,
  RiExchangeLine,
  RiFlagLine,
  RiHandHeartLine,
  RiRefreshLine,
  RiSendPlane2Fill,
  RiShieldFlashLine,
  RiSkipBackLine,
  RiSkipForwardLine,
  RiWifiOffLine,
} from 'react-icons/ri';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import type { ChatMessage, GamePlayerMeta, LiveGameState, ShopItem } from '../types';
import { apiFetch } from '../utils/api';
import { getActiveOnlineGameId, setActiveOnlineGameId } from '../utils/onlineGameSession';
import { activeBluetoothP2P } from '../utils/bluetoothP2p';
import { saveOfflineGame } from '../utils/offlineDb';
import { activeLocalP2P } from '../utils/p2pWebRtc';
import { soundEngine, triggerHaptic } from '../utils/sound';
import { ChessBoard } from '../components/chess/ChessBoard';
import { GameAnalysisBadge, useGameAnalysis } from '../components/review/GameAnalysis';
import { PlayerBar } from '../components/chess/PlayerBar';
import { LoadingState } from '../components/common/LoadingState';
import { GameOverModal } from '../components/modals/GameOverModal';
import { createResultTimer } from '../utils/gameResult';

function parseTc(tc: string): { baseMs: number; incMs: number; untimed: boolean } {
  if (!tc || tc === 'untimed') return { baseMs: 0, incMs: 0, untimed: true };
  const [m, i] = tc.split('+').map(Number);
  return { baseMs: (m || 5) * 60_000, incMs: (i || 0) * 1000, untimed: false };
}

function safePeerAssetUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2_048) return null;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(value)) return value;
  if (/^\/(api\/uploads|frames)\/[a-zA-Z0-9._/-]+$/.test(value)) return value;
  if (/^data:image\/(png|gif|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/i.test(value) && value.length <= 100_000) {
    return value;
  }
  return null;
}

function sanitizePeerShopItem(value: unknown, expectedType: ShopItem['type']): ShopItem | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  if (item.type !== expectedType || typeof item.id !== 'string' || item.id.length > 64) return null;
  const safeText = (entry: unknown, max: number) =>
    typeof entry === 'string' ? entry.slice(0, max) : '';
  const rawConfig = item.cssConfig && typeof item.cssConfig === 'object'
    ? item.cssConfig as Record<string, unknown>
    : {};
  const safeCss = (entry: unknown, max: number, pattern = /^[^{};<>]*$/) =>
    typeof entry === 'string' && entry.length <= max && pattern.test(entry) ? entry : undefined;
  const animation = ['shimmer', 'pulse', 'rainbow', 'none'].includes(String(rawConfig.animation))
    ? rawConfig.animation as NonNullable<ShopItem['cssConfig']['animation']>
    : undefined;
  const frameShape = ['rectangular', 'chamfered', 'ornate', 'pixel'].includes(String(item.frameShape))
    ? item.frameShape as NonNullable<ShopItem['frameShape']>
    : null;
  return {
    id: item.id,
    slug: safeText(item.slug, 64),
    type: expectedType,
    nameUz: safeText(item.nameUz, 80),
    nameRu: safeText(item.nameRu, 80),
    nameEn: safeText(item.nameEn, 80),
    descriptionUz: safeText(item.descriptionUz, 300),
    descriptionRu: safeText(item.descriptionRu, 300),
    descriptionEn: safeText(item.descriptionEn, 300),
    priceCoins: typeof item.priceCoins === 'number' && Number.isFinite(item.priceCoins) ? item.priceCoins : 0,
    imageUrl: safePeerAssetUrl(item.imageUrl),
    frameShape: expectedType === 'frame' ? frameShape : null,
    cssClass: safeCss(item.cssClass, 64, /^[a-zA-Z0-9 _-]*$/) || null,
    cssConfig: {
      gradient: safeCss(rawConfig.gradient, 300, /^(linear|radial|conic)-gradient\([a-zA-Z0-9\s,#.%()+\-/]*\)$/i),
      glow: safeCss(rawConfig.glow, 200),
      animation,
      borderColor: safeCss(rawConfig.borderColor, 40),
      accentColor: safeCss(rawConfig.accentColor, 40),
    },
    isActive: true,
    sortOrder: 0,
  };
}

function sanitizePeerProfile(value: unknown): Partial<GamePlayerMeta> | null {
  if (!value || typeof value !== 'object') return null;
  const profile = value as Record<string, unknown>;
  const displayName = typeof profile.displayName === 'string' ? profile.displayName.trim().slice(0, 48) : '';
  if (!displayName) return null;
  const rating = typeof profile.rating === 'number' && Number.isFinite(profile.rating)
    ? Math.max(0, Math.min(4_000, Math.round(profile.rating)))
    : 1_200;
  return {
    username: typeof profile.username === 'string' ? profile.username.slice(0, 24) : 'peer',
    displayName,
    avatarUrl: safePeerAssetUrl(profile.avatarUrl),
    rating,
    equippedFrame: sanitizePeerShopItem(profile.equippedFrame, 'frame'),
    equippedEffect: sanitizePeerShopItem(profile.equippedEffect, 'effect'),
    equippedAvatar: sanitizePeerShopItem(profile.equippedAvatar, 'avatar'),
  };
}

const FirstMoveNotice: React.FC<{ remainingMs: number; lang: string }> = ({ remainingMs, lang }) => {
  const [seconds, setSeconds] = useState(Math.ceil(remainingMs / 1000));
  useEffect(() => {
    const started = Date.now();
    const update = () => setSeconds(Math.max(0, Math.ceil((remainingMs - (Date.now() - started)) / 1000)));
    update(); const timer = window.setInterval(update, 250); return () => clearInterval(timer);
  }, [remainingMs]);
  return <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-500">{lang === 'uz' ? `Oqning birinchi yurishi: ${seconds} soniya` : lang === 'ru' ? `Первый ход белых: ${seconds} сек.` : `White's first move: ${seconds}s`}</div>;
};

export const GameScreen: React.FC = () => {
  const { roomId = '' } = useParams<{ roomId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const { user, refreshProfile } = useAuth();
  const { t, lang, pieceTheme, boardTheme, showCoords, allowPremove, soundEnabled, hapticsEnabled } =
    useSettings();
  const { socket, connected, getCachedMatch, cacheMatchState } = useSocket();
  const { pushToast } = useToast();

  const isBot = roomId === 'bot';
  const isPassPlay = roomId === 'passplay';
  const isP2P = roomId === 'p2p';
  const isBle = roomId === 'ble';
  const isLocalPeer = isP2P || isBle;
  const isOnlineRoom = !isBot && !isPassPlay && !isLocalPeer;

  const botLevel = Number(searchParams.get('level') || 3);
  const paramSide = (searchParams.get('side') === 'b' ? 'b' : 'w') as 'w' | 'b';
  const botTc = searchParams.get('tc') || 'untimed';
  const peerName = searchParams.get('peer') || 'Local Peer';

  const localChessRef = useRef(new Chess());
  const workerRef = useRef<Worker | null>(null);
  const botRequestIdRef = useRef(0);
  const pendingBotRequestRef = useRef<{ id: number; fen: string } | null>(null);
  const [localFen, setLocalFen] = useState(localChessRef.current.fen());
  const [localHistory, setLocalHistory] = useState<Array<{ san: string; from: string; to: string; fen: string }>>([]);
  const [localStatus, setLocalStatus] = useState<'active' | 'finished'>('active');
  const [localResult, setLocalResult] = useState<string>('*');
  const [localReason, setLocalReason] = useState<string>('');
  const [botThinking, setBotThinking] = useState(false);

  // Move replay cursor: null = live head position; number = viewing ply index (0..N)
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const lowTimePlayedRef = useRef(false);

  const tcCfg = useMemo(
    () => parseTc(isBot ? botTc : isLocalPeer ? '10+0' : 'untimed'),
    [isBot, isLocalPeer, botTc]
  );
  const [localClocks, setLocalClocks] = useState<{ w: number; b: number }>({
    w: tcCfg.baseMs,
    b: tcCfg.baseMs,
  });

  // Online State
  const [onlineState, setOnlineState] = useState<LiveGameState | null>(null);
  const analysis = useGameAnalysis(isOnlineRoom && onlineState?.status === 'completed' ? roomId : null);
  const [pendingMove, setPendingMove] = useState<{ fen: string; from: string; to: string; expectedPly: number } | null>(null);
  const pendingMoveRef = useRef<typeof pendingMove>(null);
  const [moveRejected, setMoveRejected] = useState(false);
  const clearPendingMove = useCallback(() => { pendingMoveRef.current = null; setPendingMove(null); }, []);
  useEffect(() => { clearPendingMove(); }, [roomId, connected, clearPendingMove]);
  useEffect(() => {
    if (!moveRejected) return;
    const timer = window.setTimeout(() => setMoveRejected(false), 650);
    return () => window.clearTimeout(timer);
  }, [moveRejected]);
  const [onlineSide, setOnlineSide] = useState<'w' | 'b' | null>(null);
  const onlineSideRef = useRef<'w' | 'b' | null>(null);
  const [displayClocks, setDisplayClocks] = useState<{ w: number; b: number }>({
    w: 300_000,
    b: 300_000,
  });
  const [chatMsgs, setChatMsgs] = useState<ChatMessage[]>([]);
  const [pendingChat, setPendingChat] = useState<ChatMessage[]>([]);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  useEffect(() => { setPendingChat([]); }, [roomId]);
  const [chatInput, setChatInput] = useState('');
  const [remotePeerMeta, setRemotePeerMeta] = useState<Partial<GamePlayerMeta> | null>(null);
  const localPeerProfileRef = useRef<Pick<
    GamePlayerMeta,
    'username' | 'displayName' | 'avatarUrl' | 'rating' | 'equippedFrame' | 'equippedEffect' | 'equippedAvatar'
  >>({
    username: user?.username || 'guest',
    displayName: user?.displayName || 'Guest Player',
    avatarUrl: user?.avatarUrl || null,
    rating: user?.rating || 1_200,
    equippedFrame: user?.equippedFrame || null,
    equippedEffect: user?.equippedEffect || null,
    equippedAvatar: user?.equippedAvatar || null,
  });
  localPeerProfileRef.current = {
    username: user?.username || 'guest',
    displayName: user?.displayName || 'Guest Player',
    avatarUrl: user?.avatarUrl || null,
    rating: user?.rating || 1_200,
    equippedFrame: user?.equippedFrame || null,
    equippedEffect: user?.equippedEffect || null,
    equippedAvatar: user?.equippedAvatar || null,
  };
  const [ratingDelta, setRatingDelta] = useState<{ white: number; black: number } | null>(null);
  const [coinRewards, setCoinRewards] = useState<{ white: number; black: number } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [autoFlipPassPlay, setAutoFlipPassPlay] = useState(false);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const shownOnlineResultRef = useRef<string | null>(null);
  const resultTimerRef = useRef<ReturnType<typeof createResultTimer> | null>(null);
  if (!resultTimerRef.current) resultTimerRef.current = createResultTimer(() => setResultModalOpen(true));
  const cancelResultTimer = useCallback(() => resultTimerRef.current?.cancel(), []);
  const showResultAfterMove = useCallback(() => resultTimerRef.current?.schedule(), []);
  useEffect(() => () => cancelResultTimer(), [roomId, cancelResultTimer]);

  const fireMoveFeedback = useCallback(
    (opts: {
      san: string;
      captured: boolean;
      isCheck: boolean;
      isCastle: boolean;
      isPromotion: boolean;
      isSelf: boolean;
    }) => {
      if (soundEnabled) {
        if (opts.isCheck) soundEngine.play('move-check');
        else if (opts.isPromotion) soundEngine.play('promote');
        else if (opts.isCastle) soundEngine.play('castle');
        else if (opts.captured) soundEngine.play('capture');
        else soundEngine.play(opts.isSelf ? 'move-self' : 'move-opponent');
      }
      triggerHaptic(hapticsEnabled, opts.captured ? 18 : 10);
    },
    [soundEnabled, hapticsEnabled]
  );

  // Reset only when changing games, not when sound settings change.
  useEffect(() => {
    lowTimePlayedRef.current = false;
    setViewPly(null);
    setResultModalOpen(false);
    shownOnlineResultRef.current = null;
  }, [roomId]);
  useEffect(() => { if (soundEnabled) soundEngine.play('game-start'); }, [roomId]);

  useEffect(() => {
    const cached = isOnlineRoom ? getCachedMatch(roomId) : null;
    setOnlineState(cached?.game || null);
    const cachedSide = cached?.playerSide ?? null;
    setOnlineSide(cachedSide);
    onlineSideRef.current = cachedSide;
    setDisplayClocks(
      cached?.game
        ? { w: cached.game.whiteMs, b: cached.game.blackMs }
        : { w: 300_000, b: 300_000 }
    );
    setChatMsgs(cached?.game?.chat || []);
    setChatInput('');
    setRemotePeerMeta(null);
    setRatingDelta(null);
    setCoinRewards(null);
    setConfirmResign(false);
    setResultModalOpen(false);
  }, [roomId, isOnlineRoom, getCachedMatch]);

  const checkLocalTermination = useCallback(
    async (reasonOverride?: string, resultOverride?: string) => {
      const ch = localChessRef.current;
      let res = resultOverride || '';
      let rsn = reasonOverride || '';

      if (!res) {
        if (ch.isCheckmate()) {
          res = ch.turn() === 'w' ? '0-1' : '1-0';
          rsn = 'checkmate';
        } else if (ch.isStalemate()) {
          res = '1/2-1/2';
          rsn = 'stalemate';
        } else if (ch.isThreefoldRepetition()) {
          res = '1/2-1/2';
          rsn = 'repetition';
        } else if (ch.isInsufficientMaterial()) {
          res = '1/2-1/2';
          rsn = 'insufficient';
        } else if (ch.isDrawByFiftyMoves() || ch.isDraw()) {
          res = '1/2-1/2';
          rsn = 'fifty_moves';
        }
      }

      if (res) {
        pendingBotRequestRef.current = null;
        setBotThinking(false);
        setLocalStatus('finished');
        setLocalResult(res);
        setLocalReason(rsn);
        showResultAfterMove();
        if (soundEnabled) soundEngine.play('game-end');
        triggerHaptic(hapticsEnabled, [25, 40, 25]);

        const mode = isBot ? 'bot' : isBle ? 'ble' : isP2P ? 'p2p' : 'passplay';
        const whiteName =
          isBot && paramSide === 'b'
            ? `Farzin AI L${botLevel}`
            : isLocalPeer && paramSide === 'b'
            ? peerName
            : user?.displayName || 'White';
        const blackName =
          isBot && paramSide === 'w'
            ? `Farzin AI L${botLevel}`
            : isLocalPeer && paramSide === 'w'
            ? peerName
            : isPassPlay
            ? 'Black'
            : user?.displayName || 'Black';

        const userColor: 'w' | 'b' = isPassPlay ? 'w' : paramSide;
        const userOutcome: 'win' | 'draw' | 'loss' =
          res === '1/2-1/2'
            ? 'draw'
            : (userColor === 'w' && res === '1-0') || (userColor === 'b' && res === '0-1')
            ? 'win'
            : 'loss';

        await saveOfflineGame({
          id: `${mode}-${Date.now()}`,
          userId: user?.id || null,
          mode,
          whiteName,
          blackName,
          userColor,
          userOutcome,
          result: res,
          termination: rsn,
          pgn: ch.pgn(),
          fen: ch.fen(),
          moveCount: ch.history().length,
          endedAt: new Date().toISOString(),
        });
      }
    },
    [botLevel, hapticsEnabled, isBle, isBot, isLocalPeer, isP2P, isPassPlay, paramSide, peerName, soundEnabled, user?.displayName, user?.id, showResultAfterMove]
  );

  const requestBotMove = useCallback((worker: Worker, fen: string) => {
    const request: BotRequest = { requestId: ++botRequestIdRef.current, fen, level: botLevel };
    pendingBotRequestRef.current = { id: request.requestId, fen };
    setBotThinking(true);
    worker.postMessage(request);
  }, [botLevel]);

  // Offline Web Worker AI initialization
  useEffect(() => {
    if (!isBot) return;
    localChessRef.current = new Chess();
    setLocalFen(localChessRef.current.fen());
    setLocalHistory([]);
    setLocalStatus('active');
    setLocalResult('*');
    setLocalReason('');
    setViewPly(null);
    setLocalClocks({ w: tcCfg.baseMs, b: tcCfg.baseMs });

    const w = new Worker(new URL('../workers/chessAi.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = w;

    w.onmessage = (e: MessageEvent<BotResponse>) => {
      const pending = pendingBotRequestRef.current;
      if (!isCurrentBotResponse(pending, e.data, localChessRef.current.fen())) return;
      pendingBotRequestRef.current = null;
      setBotThinking(false);
      const move = e.data.result;
      if (!move) {
        if (e.data.error) console.error('Chess bot error:', e.data.error);
        return;
      }
      const { from, to, promotion } = move;
      try {
        const mv = localChessRef.current.move({ from, to, promotion });
        const fenNow = localChessRef.current.fen();
        setLocalFen(fenNow);
        setLocalHistory((prev) => [...prev, { san: mv.san, from: mv.from, to: mv.to, fen: fenNow }]);
        setViewPly(null);
        if (!tcCfg.untimed) {
          const botSide = paramSide === 'w' ? 'b' : 'w';
          setLocalClocks((prev) => ({ ...prev, [botSide]: prev[botSide] + tcCfg.incMs }));
        }
        fireMoveFeedback({
          san: mv.san,
          captured: Boolean(mv.captured),
          isCheck: localChessRef.current.isCheck(),
          isCastle: mv.san.includes('O-O'),
          isPromotion: Boolean(mv.promotion),
          isSelf: false,
        });
        checkLocalTermination();
      } catch {
        // ignore stale move
      }
    };

    w.onerror = (error) => {
      console.error('Chess bot worker failed:', error.message);
      pendingBotRequestRef.current = null;
      setBotThinking(false);
    };
    setBotThinking(false);
    if (paramSide === 'b') requestBotMove(w, localChessRef.current.fen());

    return () => {
      pendingBotRequestRef.current = null;
      w.terminate();
      workerRef.current = null;
    };
  }, [isBot, botLevel, paramSide, tcCfg.baseMs, tcCfg.incMs, tcCfg.untimed, fireMoveFeedback, checkLocalTermination, requestBotMove]);

  // Initialize the local board once per local match; profile changes must not restart it.
  useEffect(() => {
    if (!isLocalPeer) return;
    localChessRef.current = new Chess();
    setLocalFen(localChessRef.current.fen());
    setLocalHistory([]);
    setLocalStatus('active');
    setLocalResult('*');
    setLocalReason('');
    setViewPly(null);
    setLocalClocks({ w: tcCfg.baseMs, b: tcCfg.baseMs });
  }, [roomId, isLocalPeer, paramSide, tcCfg.baseMs]);

  // Refresh peer cosmetics whenever the local account profile changes.
  useEffect(() => {
    if (!isLocalPeer) return;
    const message = { type: 'profile' as const, payload: localPeerProfileRef.current };
    if (isP2P) activeLocalP2P.send(message);
    else if (isBle) void activeBluetoothP2P.send(message);
  }, [
    isLocalPeer,
    isP2P,
    isBle,
    user?.username,
    user?.displayName,
    user?.avatarUrl,
    user?.rating,
    user?.equippedFrame,
    user?.equippedEffect,
    user?.equippedAvatar,
  ]);

  // Local P2P & Web Bluetooth Receiver
  useEffect(() => {
    if (!isLocalPeer) return;

    const sendProfile = () => {
      const message = { type: 'profile' as const, payload: localPeerProfileRef.current };
      if (isP2P) activeLocalP2P.send(message);
      else activeBluetoothP2P.send(message);
    };

    const handlePeerMsg = (msg: { type: string; payload?: Record<string, unknown> }) => {
      if (msg.type === 'profile') {
        const profile = sanitizePeerProfile(msg.payload);
        if (profile) setRemotePeerMeta(profile);
      } else if (msg.type === 'profile_request') {
        sendProfile();
      } else if (msg.type === 'move' && msg.payload) {
        try {
          const mv = localChessRef.current.move({
            from: String(msg.payload.from),
            to: String(msg.payload.to),
            promotion: msg.payload.promotion ? String(msg.payload.promotion) : undefined,
          });
          const fenNow = localChessRef.current.fen();
          setLocalFen(fenNow);
          setLocalHistory((prev) => [...prev, { san: mv.san, from: mv.from, to: mv.to, fen: fenNow }]);
          setViewPly(null);
          fireMoveFeedback({
            san: mv.san,
            captured: Boolean(mv.captured),
            isCheck: localChessRef.current.isCheck(),
            isCastle: mv.san.includes('O-O'),
            isPromotion: Boolean(mv.promotion),
            isSelf: false,
          });
          checkLocalTermination();
        } catch {
          // ignore
        }
      } else if (msg.type === 'resign') {
        const winnerRes = paramSide === 'w' ? '1-0' : '0-1';
        checkLocalTermination('resignation', winnerRes);
      } else if (msg.type === 'chat' && msg.payload) {
        setChatMsgs((prev) => [
          ...prev,
          {
            id: String(Date.now()),
            senderSide: paramSide === 'w' ? 'b' : 'w',
            senderName: peerName,
            text: String(msg.payload?.text || ''),
            ts: Date.now(),
          },
        ]);
      } else if (msg.type === 'rematch') {
        cancelResultTimer();
        setResultModalOpen(false);
        localChessRef.current = new Chess();
        setLocalFen(localChessRef.current.fen());
        setLocalHistory([]);
        setLocalStatus('active');
        setLocalResult('*');
        setLocalReason('');
        setViewPly(null);
      }
    };

    if (isP2P) {
      activeLocalP2P.onMessage = handlePeerMsg;
      activeLocalP2P.onDisconnected = () => {
        pushToast('Local peer disconnected', 'error');
      };
    } else if (isBle) {
      activeBluetoothP2P.onMessage = handlePeerMsg;
      activeBluetoothP2P.onDisconnected = () => {
        pushToast('Bluetooth peer disconnected', 'error');
      };
    }

    let attempts = 0;
    let sentAttempts = 0;
    const handshakeTimer = window.setInterval(() => {
      attempts += 1;
      const ready = isP2P
        ? activeLocalP2P.dc?.readyState === 'open' || Boolean(activeLocalP2P.broadcast)
        : activeBluetoothP2P.isConnected();
      if (ready) {
        sendProfile();
        const request = { type: 'profile_request' as const };
        if (isP2P) activeLocalP2P.send(request);
        else activeBluetoothP2P.send(request);
        sentAttempts += 1;
      }
      if (sentAttempts >= 4 || attempts >= 20) window.clearInterval(handshakeTimer);
    }, 300);

    return () => {
      window.clearInterval(handshakeTimer);
      if (isP2P && activeLocalP2P.onMessage === handlePeerMsg) activeLocalP2P.onMessage = null;
      if (isBle && activeBluetoothP2P.onMessage === handlePeerMsg) activeBluetoothP2P.onMessage = null;
      if (isP2P) activeLocalP2P.onDisconnected = null;
      if (isBle) activeBluetoothP2P.onDisconnected = null;
    };
  }, [
    isLocalPeer,
    isP2P,
    isBle,
    paramSide,
    peerName,
    fireMoveFeedback,
    checkLocalTermination,
    cancelResultTimer,
    pushToast,
  ]);

  // Offline Clock Tick
  useEffect(() => {
    if (isOnlineRoom || tcCfg.untimed || localStatus !== 'active') return;
    const timer = window.setInterval(() => {
      const turn = localChessRef.current.turn();
      setLocalClocks((prev) => {
        const nextVal = prev[turn] - 100;
        if (nextVal <= 10_000 && nextVal > 9_850 && soundEnabled && !lowTimePlayedRef.current) {
          lowTimePlayedRef.current = true;
          soundEngine.play('low-time');
        }
        if (nextVal <= 0) {
          checkLocalTermination('timeout', turn === 'w' ? '0-1' : '1-0');
          return { ...prev, [turn]: 0 };
        }
        return { ...prev, [turn]: nextVal };
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isOnlineRoom, tcCfg.untimed, localStatus, checkLocalTermination, soundEnabled]);

  const myOnlineSide: 'w' | 'b' | null = useMemo(() => {
    if (!isOnlineRoom || !onlineState) return null;
    if (user) {
      if (onlineState.white.userId === user.id) return 'w';
      if (onlineState.black.userId === user.id) return 'b';
    }
    return onlineSide;
  }, [isOnlineRoom, onlineState, onlineSide, user]);

  // Online Socket Room Subscription: join on first mount and on every transport reconnect.
  useEffect(() => {
    if (!isOnlineRoom || !socket) return;

    let hasOnlineState = Boolean(getCachedMatch(roomId)?.game);
    let joinRetryCount = 0;

    const joinCurrentGame = () => {
      if (socket.connected) socket.emit('game:join', { gameId: roomId });
    };

    const joinRetryTimer = window.setInterval(() => {
      if (hasOnlineState || joinRetryCount >= 4) {
        window.clearInterval(joinRetryTimer);
        return;
      }
      if (socket.connected) {
        joinRetryCount += 1;
        socket.emit('game:join', { gameId: roomId });
      }
    }, 1500);

    const onState = ({
      game,
      playerSide,
    }: {
      game: LiveGameState;
      playerSide?: 'w' | 'b' | null;
    }) => {
      if (!game || game.id !== roomId) return;
      hasOnlineState = true;
      if (pendingMoveRef.current && (game.moves.length >= pendingMoveRef.current.expectedPly || game.status !== 'active')) clearPendingMove();
      if (playerSide) {
        onlineSideRef.current = playerSide;
        setOnlineSide(playerSide);
        setActiveOnlineGameId(game.id);
      }
      cacheMatchState(game, playerSide);

      setOnlineState((prev) => {
        if (prev?.id === game.id && game.moves.length > prev.moves.length) {
          const last = game.moves[game.moves.length - 1];
          const ch = new Chess(game.fen);
          const isSelf = onlineSideRef.current ? last.color === onlineSideRef.current : true;
          fireMoveFeedback({
            san: last.san,
            captured: last.san.includes('x'),
            isCheck: ch.isCheck(),
            isCastle: last.san.includes('O-O'),
            isPromotion: Boolean(last.promotion),
            isSelf,
          });
          setViewPly(null);
        }
        return game;
      });
      setDisplayClocks({ w: game.whiteMs, b: game.blackMs });
      if (game.chat) setChatMsgs(game.chat);
      if (game.ratingChanges) setRatingDelta({ white: game.ratingChanges.white.after - game.ratingChanges.white.before, black: game.ratingChanges.black.after - game.ratingChanges.black.before });
      if (game.status !== 'active' && getActiveOnlineGameId() === game.id) {
        setActiveOnlineGameId(null);
      }
      if (game.status === 'completed' && shownOnlineResultRef.current !== game.id) {
        shownOnlineResultRef.current = game.id;
        showResultAfterMove();
      }
    };

    const onInvalidMove = ({
      reason,
      game,
      playerSide,
    }: {
      fen?: string;
      reason?: string;
      game?: LiveGameState;
      playerSide?: 'w' | 'b' | null;
    }) => {
      clearPendingMove();
      setMoveRejected(true);
      if (game && game.id === roomId) {
        hasOnlineState = true;
        setOnlineState(game);
        setDisplayClocks({ w: game.whiteMs, b: game.blackMs });
        if (playerSide !== undefined) {
          onlineSideRef.current = playerSide;
          setOnlineSide(playerSide);
        }
        cacheMatchState(game, playerSide);
      } else {
        joinCurrentGame();
      }
      pushToast(reason === 'NOT_YOUR_TURN' ? t.game.opponentTurn : t.common.error, 'error');
    };

    const onOpponentStatus = ({ side, connected: playerConnected }: {
      side: 'w' | 'b';
      connected: boolean;
    }) => {
      setOnlineState((prev) =>
        prev
          ? {
              ...prev,
              ...(side === 'w'
                ? { whiteDisconnected: !playerConnected }
                : { blackDisconnected: !playerConnected }),
            }
          : prev
      );
    };

    const onSpectators = ({ count }: { count: number }) => {
      setOnlineState((prev) => (prev ? { ...prev, spectatorCount: count } : prev));
    };

    const onChatMsg = (msg: ChatMessage) => {
      if (msg.clientId) setPendingChat((prev) => prev.filter((item) => item.clientId !== msg.clientId));
      setChatMsgs((prev) => prev.some((item) => item.id === msg.id) ? prev : [...prev.slice(-49), msg]);
    };

    const onGameOver = (payload: {
      game: LiveGameState;
      ratingDelta?: { white: number; black: number };
      coinRewards?: { white: number; black: number };
    }) => {
      if (payload.game?.id !== roomId) return;
      clearPendingMove();
      hasOnlineState = true;
      setOnlineState(payload.game);
      cacheMatchState(payload.game);
      if (getActiveOnlineGameId() === payload.game.id) setActiveOnlineGameId(null);
      if (payload.ratingDelta) setRatingDelta(payload.ratingDelta);
      if (payload.coinRewards) setCoinRewards(payload.coinRewards);
      if (shownOnlineResultRef.current !== payload.game.id && payload.game.status === 'completed') {
        shownOnlineResultRef.current = payload.game.id;
        showResultAfterMove();
      }
      if (soundEnabled) soundEngine.play('game-end');
      triggerHaptic(hapticsEnabled, [25, 40, 25]);
      refreshProfile();
    };

    const onRematchStarted = ({
      gameId,
      game,
      playerSide,
    }: {
      gameId: string;
      game?: LiveGameState;
      playerSide?: 'w' | 'b' | null;
    }) => {
      if (game) cacheMatchState(game, playerSide);
      setActiveOnlineGameId(gameId);
      navigate(`/game/${gameId}`, { replace: true });
    };

    socket.on('game:state', onState);
    socket.on('game:invalid_move', onInvalidMove);
    socket.on('game:opponent_status', onOpponentStatus);
    socket.on('game:spectators', onSpectators);
    socket.on('game:chat_message', onChatMsg);
    socket.on('game:over', onGameOver);
    socket.on('game:rematch_started', onRematchStarted);
    socket.on('connect', joinCurrentGame);

    if (socket.connected) joinCurrentGame();

    return () => {
      window.clearInterval(joinRetryTimer);
      socket.off('game:state', onState);
      socket.off('game:invalid_move', onInvalidMove);
      socket.off('game:opponent_status', onOpponentStatus);
      socket.off('game:spectators', onSpectators);
      socket.off('game:chat_message', onChatMsg);
      socket.off('game:over', onGameOver);
      socket.off('game:rematch_started', onRematchStarted);
      socket.off('connect', joinCurrentGame);
    };
  }, [
    isOnlineRoom,
    roomId,
    socket,
    clearPendingMove,
    getCachedMatch,
    cacheMatchState,
    fireMoveFeedback,
    showResultAfterMove,
    hapticsEnabled,
    soundEnabled,
    refreshProfile,
    navigate,
    pushToast,
    t.common.error,
    t.game.opponentTurn,
  ]);

  // Smooth local clock countdown for Online Room
  useEffect(() => {
    if (!isOnlineRoom || !connected || !onlineState || onlineState.status !== 'active') return;
    if (onlineState.moves.length < 2) return;
    if (onlineState.turn === 'w' ? onlineState.whiteDisconnected : onlineState.blackDisconnected) return;
    const timer = window.setInterval(() => {
      setDisplayClocks((prev) => {
        const nextVal = Math.max(0, prev[onlineState.turn] - 100);
        if (
          myOnlineSide === onlineState.turn &&
          nextVal <= 10_000 &&
          nextVal > 9_850 &&
          soundEnabled &&
          !lowTimePlayedRef.current
        ) {
          lowTimePlayedRef.current = true;
          soundEngine.play('low-time');
        }
        return { ...prev, [onlineState.turn]: nextVal };
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isOnlineRoom, connected, onlineState, myOnlineSide, soundEnabled]);

  const baseOrientation: 'w' | 'b' = useMemo(() => {
    if (isBot || isLocalPeer) return paramSide;
    if (isPassPlay) {
      return autoFlipPassPlay ? localChessRef.current.turn() : 'w';
    }
    return myOnlineSide || 'w';
  }, [isBot, isLocalPeer, isPassPlay, paramSide, autoFlipPassPlay, localFen, myOnlineSide]);

  const orientation: 'w' | 'b' = flipped
    ? baseOrientation === 'w'
      ? 'b'
      : 'w'
    : baseOrientation;

  const totalMoves = isOnlineRoom ? onlineState?.moves.length || 0 : localHistory.length;
  const isViewingHistory = viewPly !== null && viewPly < totalMoves;

  const displayedFen = useMemo(() => {
    if (viewPly !== null && viewPly < totalMoves) {
      if (viewPly === 0) return new Chess().fen();
      if (isOnlineRoom && onlineState) {
        return onlineState.moves[viewPly - 1]?.fenAfter || onlineState.fen;
      }
      return localHistory[viewPly - 1]?.fen || localFen;
    }
    return isOnlineRoom ? pendingMove?.fen || onlineState?.fen || new Chess().fen() : localFen;
  }, [viewPly, totalMoves, isOnlineRoom, onlineState, pendingMove, localHistory, localFen]);

  const displayedLastMove = useMemo(() => {
    if (viewPly !== null) {
      if (viewPly === 0) return null;
      const idx = Math.min(viewPly, totalMoves) - 1;
      if (idx < 0) return null;
      const mv = isOnlineRoom ? onlineState?.moves[idx] : localHistory[idx];
      return mv ? { from: mv.from, to: mv.to } : null;
    }
    if (isOnlineRoom) {
      if (pendingMove) return { from: pendingMove.from, to: pendingMove.to };
      const m = onlineState?.moves[onlineState.moves.length - 1];
      return m ? { from: m.from, to: m.to } : null;
    }
    const m = localHistory[localHistory.length - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [viewPly, totalMoves, isOnlineRoom, onlineState, pendingMove, localHistory]);

  const isGameActive = isOnlineRoom ? onlineState?.status === 'active' : localStatus === 'active';
  useEffect(() => {
    if (!replayPlaying || isGameActive) return;
    const current = viewPly ?? totalMoves;
    if (current >= totalMoves) { setReplayPlaying(false); return; }
    const timer = window.setTimeout(() => setViewPly(current + 1 >= totalMoves ? null : current + 1), 1000 / replaySpeed);
    return () => window.clearTimeout(timer);
  }, [replayPlaying, replaySpeed, viewPly, totalMoves, isGameActive]);
  useEffect(() => { setReplayPlaying(false); }, [roomId]);

  const interactiveSide: 'w' | 'b' | 'both' | null =
    !isGameActive || isViewingHistory || (isOnlineRoom && Boolean(pendingMove))
      ? null
      : isBot
      ? paramSide
      : isLocalPeer
      ? paramSide
      : isPassPlay
      ? 'both'
      : myOnlineSide;

  // Keyboard arrow stepping through move history
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') {
        setViewPly((p) => Math.max(0, (p ?? totalMoves) - 1));
      } else if (e.key === 'ArrowRight') {
        setViewPly((p) => {
          if (p === null) return null;
          return p + 1 >= totalMoves ? null : p + 1;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [totalMoves]);

  const handleMove = useCallback(
    (move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
      if (isOnlineRoom) {
        if (!socket || !connected) {
          pushToast(t.status.reconnecting, 'error');
          return;
        }
        if (!onlineState || pendingMoveRef.current) return;
        try {
          const next = new Chess(onlineState.fen);
          next.move(move);
          const pending = { fen: next.fen(), from: move.from, to: move.to, expectedPly: onlineState.moves.length + 1 };
          pendingMoveRef.current = pending;
          setPendingMove(pending);
          setViewPly(null);
          socket.timeout(5000).emit('game:move', { gameId: roomId, ...move }, (err: Error | null, response?: { ok: boolean; game?: LiveGameState; reason?: string }) => {
            if (pendingMoveRef.current !== pending) return;
            if (err || !response || !response.ok) {
              clearPendingMove();
              setMoveRejected(true);
              if (response?.game?.id === roomId) {
                setOnlineState(response.game);
                setDisplayClocks({ w: response.game.whiteMs, b: response.game.blackMs });
              } else if (socket.connected) socket.emit('game:join', { gameId: roomId });
              pushToast(err ? t.status.reconnecting : response?.reason === 'NOT_YOUR_TURN' ? t.game.opponentTurn : t.common.error, 'error');
            }
          });
        } catch {
          setMoveRejected(true);
        }
        return;
      }

      const ch = localChessRef.current;
      try {
        const mv = ch.move(move);
        const fenNow = ch.fen();
        setLocalFen(fenNow);
        setLocalHistory((prev) => [...prev, { san: mv.san, from: mv.from, to: mv.to, fen: fenNow }]);
        setViewPly(null);
        if (!tcCfg.untimed) {
          setLocalClocks((prev) => ({
            ...prev,
            [mv.color]: prev[mv.color] + tcCfg.incMs,
          }));
        }
        fireMoveFeedback({
          san: mv.san,
          captured: Boolean(mv.captured),
          isCheck: ch.isCheck(),
          isCastle: mv.san.includes('O-O'),
          isPromotion: Boolean(mv.promotion),
          isSelf: isPassPlay ? mv.color === 'w' : true,
        });

        if (isP2P) {
          activeLocalP2P.send({ type: 'move', payload: move });
        } else if (isBle) {
          activeBluetoothP2P.send({ type: 'move', payload: move });
        }

        const ended = ch.isGameOver();
        checkLocalTermination();

        if (isBot && !ended && workerRef.current) {
          requestBotMove(workerRef.current, ch.fen());
        }
      } catch {
        // ignore illegal
      }
    },
    [
      isOnlineRoom,
      socket,
      connected,
      roomId,
      onlineState,
      clearPendingMove,
      t.game.opponentTurn,
      t.common.error,
      tcCfg.untimed,
      tcCfg.incMs,
      fireMoveFeedback,
      isPassPlay,
      isP2P,
      isBle,
      checkLocalTermination,
      isBot,
      requestBotMove,
      pushToast,
      t.status.reconnecting,
    ]
  );

  const handleUndoBot = () => {
    if (!isBot || botThinking || localStatus !== 'active') return;
    const ch = localChessRef.current;
    ch.undo();
    if (ch.turn() !== paramSide) ch.undo();
    const fenNow = ch.fen();
    setLocalFen(fenNow);
    setLocalHistory((prev) => prev.slice(0, ch.history().length));
    setViewPly(null);
  };

  const handleRestartLocal = () => {
    cancelResultTimer();
    pendingBotRequestRef.current = null;
    setBotThinking(false);
    localChessRef.current = new Chess();
    setLocalFen(localChessRef.current.fen());
    setLocalHistory([]);
    setLocalStatus('active');
    setLocalResult('*');
    setLocalReason('');
    setViewPly(null);
    setResultModalOpen(false);
    setLocalClocks({ w: tcCfg.baseMs, b: tcCfg.baseMs });
    if (soundEnabled) soundEngine.play('game-start');
    if (isP2P) activeLocalP2P.send({ type: 'rematch' });
    if (isBle) activeBluetoothP2P.send({ type: 'rematch' });
    if (isBot && paramSide === 'b' && workerRef.current) {
      requestBotMove(workerRef.current, localChessRef.current.fen());
    }
  };

  const handleModalRematch = () => {
    if (isOnlineRoom) {
      socket?.emit('game:rematch', { gameId: roomId });
      pushToast(t.game.rematchSent, 'info');
    } else {
      handleRestartLocal();
    }
  };

  const viewerSide: 'w' | 'b' | null = isOnlineRoom
    ? myOnlineSide
    : isPassPlay
    ? null
    : paramSide;

  const sendGameAction = (event: 'game:resign' | 'game:draw_offer' | 'game:draw_respond', extra: Record<string, unknown> = {}) => {
    if (!socket || !connected) { pushToast(t.status.reconnecting, 'error'); return; }
    if (pendingAction) return;
    setPendingAction(event);
    socket.timeout(8000).emit(event, { gameId: roomId, ...extra }, (err: Error | null, response?: { ok: boolean }) => {
      setPendingAction(null);
      if (err || !response?.ok) {
        pushToast(err ? t.status.reconnecting : t.common.error, 'error');
        if (socket.connected) socket.emit('game:join', { gameId: roomId });
      }
    });
  };

  const handleResign = () => {
    if (!confirmResign) {
      setConfirmResign(true);
      window.setTimeout(() => setConfirmResign(false), 3000);
      return;
    }
    setConfirmResign(false);
    if (isOnlineRoom) {
      sendGameAction('game:resign');
    } else if (isLocalPeer) {
      if (isP2P) activeLocalP2P.send({ type: 'resign' });
      if (isBle) activeBluetoothP2P.send({ type: 'resign' });
      checkLocalTermination('resignation', paramSide === 'w' ? '0-1' : '1-0');
    } else {
      const turn = localChessRef.current.turn();
      const winner = isBot ? (paramSide === 'w' ? '0-1' : '1-0') : turn === 'w' ? '0-1' : '1-0';
      checkLocalTermination('resignation', winner);
    }
  };

  const handleReportCheating = async () => {
    if (!isOnlineRoom || !onlineState || !user) return;
    const opp = myOnlineSide === 'w' ? onlineState.black : onlineState.white;
    if (!opp.userId) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          reportedUserId: opp.userId,
          gameId: onlineState.id,
          category: 'cheating',
          details: `Reported during/after game ${onlineState.id}`,
        }),
      });
      pushToast(t.game.reportPlayer, 'success');
    } catch (err: any) {
      pushToast(err?.message || t.common.error, 'error');
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput.trim();
    if (isOnlineRoom) {
      if (!socket || !connected) { pushToast(t.status.reconnecting, 'error'); return; }
      const clientId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      setPendingChat((prev) => [...prev, { id: clientId, clientId, senderSide: myOnlineSide || 'spectator', senderName: user?.displayName || t.status.guest, text: text.replace(/[<>]/g, '').slice(0, 240), ts: Date.now() }]);
      socket.timeout(5000).emit('game:chat', { gameId: roomId, text, clientId }, (err: Error | null, response?: { ok: boolean; reason?: string }) => {
        if (err || !response?.ok) {
          setPendingChat((prev) => prev.filter((item) => item.clientId !== clientId));
          setChatInput((prev) => prev || text);
          pushToast(err ? t.status.reconnecting : response?.reason || t.common.error, 'error');
        }
      });
    } else if (isLocalPeer) {
      if (isP2P) activeLocalP2P.send({ type: 'chat', payload: { text } });
      if (isBle) activeBluetoothP2P.send({ type: 'chat', payload: { text } });
      setChatMsgs((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          senderSide: paramSide,
          senderName: user?.displayName || 'Me',
          text,
          ts: Date.now(),
        },
      ]);
    }
    setChatInput('');
  };

  const downloadPgn = () => {
    const pgn = isOnlineRoom ? onlineState?.pgn || '' : localChessRef.current.pgn();
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `farzin-${roomId}.pgn`;
    a.click();
  };

  const localPeerPlayerForSide = (side: 'w' | 'b'): GamePlayerMeta => {
    if (side === paramSide) {
      return {
        userId: user?.id || null,
        username: user?.username || 'guest',
        displayName: user?.displayName || 'Guest Player',
        rating: user?.rating || 1_200,
        avatarUrl: user?.avatarUrl || null,
        equippedFrame: user?.equippedFrame || null,
        equippedEffect: user?.equippedEffect || null,
        equippedAvatar: user?.equippedAvatar || null,
        isGuest: !user,
      };
    }
    return {
      userId: null,
      username: remotePeerMeta?.username || 'local_peer',
      displayName: remotePeerMeta?.displayName || peerName,
      rating: remotePeerMeta?.rating || 1_200,
      avatarUrl: remotePeerMeta?.avatarUrl || null,
      equippedFrame: remotePeerMeta?.equippedFrame || null,
      equippedEffect: remotePeerMeta?.equippedEffect || null,
      equippedAvatar: remotePeerMeta?.equippedAvatar || null,
    };
  };

  const whiteMeta: GamePlayerMeta =
    isOnlineRoom && onlineState
      ? onlineState.white
      : isLocalPeer
        ? localPeerPlayerForSide('w')
        : {
            userId: null,
            username: 'white',
            displayName:
              isBot && paramSide === 'b'
                ? t.botModal.levels[botLevel as 1 | 2 | 3 | 4 | 5]
                : user?.displayName || t.playModal.sideWhite,
            rating: isBot && paramSide === 'b' ? 700 + botLevel * 250 : user?.rating || 1_200,
            avatarUrl: isBot && paramSide === 'b' ? null : user?.avatarUrl || null,
            equippedFrame: isBot && paramSide === 'b' ? null : user?.equippedFrame || null,
            equippedEffect: isBot && paramSide === 'b' ? null : user?.equippedEffect || null,
            equippedAvatar: isBot && paramSide === 'b' ? null : user?.equippedAvatar || null,
          };

  const blackMeta: GamePlayerMeta =
    isOnlineRoom && onlineState
      ? onlineState.black
      : isLocalPeer
        ? localPeerPlayerForSide('b')
        : {
            userId: null,
            username: 'black',
            displayName:
              isBot && paramSide === 'w'
                ? t.botModal.levels[botLevel as 1 | 2 | 3 | 4 | 5]
                : isPassPlay
                  ? t.playModal.sideBlack
                  : user?.displayName || t.playModal.sideBlack,
            rating: isBot && paramSide === 'w' ? 700 + botLevel * 250 : 1_200,
            avatarUrl: isBot && paramSide === 'w' ? null : isPassPlay ? null : user?.avatarUrl || null,
            equippedFrame:
              isBot && paramSide === 'w' ? null : isPassPlay ? null : user?.equippedFrame || null,
            equippedEffect:
              isBot && paramSide === 'w' ? null : isPassPlay ? null : user?.equippedEffect || null,
            equippedAvatar:
              isBot && paramSide === 'w' ? null : isPassPlay ? null : user?.equippedAvatar || null,
          };

  const topColor: 'w' | 'b' = orientation === 'w' ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = orientation;
  const topPlayer = topColor === 'w' ? whiteMeta : blackMeta;
  const bottomPlayer = bottomColor === 'w' ? whiteMeta : blackMeta;

  const activeTurn = isOnlineRoom ? onlineState?.turn || 'w' : localChessRef.current.turn();

  const moveHistorySan = isOnlineRoom
    ? onlineState?.moves.map((m) => m.san) || []
    : localHistory.map((m) => m.san);

  const finalResult = isOnlineRoom ? onlineState?.result : localResult;
  const finalReason = isOnlineRoom ? onlineState?.termination : localReason;

  const topDisconnected =
    isOnlineRoom &&
    (topColor === 'w' ? onlineState?.whiteDisconnected : onlineState?.blackDisconnected);
  const bottomDisconnected =
    isOnlineRoom &&
    (bottomColor === 'w' ? onlineState?.whiteDisconnected : onlineState?.blackDisconnected);
  const opponentDisconnected = Boolean(
    isOnlineRoom &&
      onlineState &&
      myOnlineSide &&
      (myOnlineSide === 'w' ? onlineState.blackDisconnected : onlineState.whiteDisconnected)
  );

  const incomingDrawOffer =
    isOnlineRoom &&
    onlineState?.drawOfferBy &&
    myOnlineSide &&
    onlineState.drawOfferBy !== myOnlineSide;

  const currentPlyIdx = viewPly ?? totalMoves;
  const currentAnnotation = !isGameActive ? analysis?.analysis?.annotations.find((item) => item.ply === currentPlyIdx) : undefined;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Board Column */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-2 max-w-[580px] w-full mx-auto">
        {isOnlineRoom && !connected && (
          <div role="status" className="rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-2 text-xs font-bold text-amber-500 flex items-center gap-2">
            <RiWifiOffLine className="h-4 w-4 shrink-0 animate-pulse" />
            {t.status.reconnecting}
          </div>
        )}
        {isOnlineRoom && connected && !onlineState && (
          <LoadingState label={t.common.loading} className="min-h-16 rounded-lg apk-surface py-3" />
        )}
        {onlineState?.status === 'active' && onlineState.moves.length === 0 && onlineState.firstMoveRemainingMs != null && <FirstMoveNotice remainingMs={onlineState.firstMoveRemainingMs} lang={lang} />}
        {onlineState?.status === 'aborted' && onlineState.termination === 'no_first_move' && (
          <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/15 p-3 text-sm font-bold text-amber-500">{lang === 'uz' ? 'Oq 15 soniyada yurmagani uchun o‘yin bekor qilindi.' : lang === 'ru' ? 'Игра отменена: белые не сделали первый ход за 15 секунд.' : 'Game aborted: White did not move within 15 seconds.'}</div>
        )}
        {opponentDisconnected && (
          <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-500">
            <RiWifiOffLine className="h-4 w-4 shrink-0" />
            {t.game.opponentDisconnected}
          </div>
        )}

        <PlayerBar
          player={topPlayer}
          color={topColor}
          clockMs={isOnlineRoom ? displayClocks[topColor] : localClocks[topColor]}
          isTurn={activeTurn === topColor}
          isGameActive={isGameActive}
          untimed={!isOnlineRoom && tcCfg.untimed}
          disconnected={Boolean(topDisconnected)}
          disconnectLabel={t.status.offline}
          fen={displayedFen}
          pieceTheme={pieceTheme}
        />

        <div className={`relative ${moveRejected ? 'ring-4 ring-red-500 rounded-lg' : ''}`}>
          <ChessBoard
            fen={displayedFen}
            orientation={orientation}
            interactiveSide={interactiveSide}
            pieceTheme={pieceTheme}
            boardTheme={boardTheme}
            showCoords={showCoords}
            allowPremove={allowPremove}
            lastMove={displayedLastMove}
            analysisMarker={displayedLastMove && currentAnnotation ? { square: displayedLastMove.to, kind: currentAnnotation.kind, symbol: currentAnnotation.symbol } : null}
            promoteTitle={t.game.promoteTitle}
            onMove={handleMove}
          />

          {!isGameActive && <GameAnalysisBadge data={analysis} ply={currentPlyIdx} />}
          {incomingDrawOffer && isGameActive && (
            <div className="mt-2 rounded-lg bg-amber-500/15 border border-amber-500/40 p-3 flex items-center justify-between gap-2 text-xs">
              <span className="font-bold txt-primary">{t.game.drawOffered}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={Boolean(pendingAction)}
                  onClick={() => sendGameAction('game:draw_respond', { accept: true })}
                  className="rounded-md bg-[#81B64C] px-3 py-1 font-bold text-white"
                >
                  {t.game.acceptDraw}
                </button>
                <button
                  type="button"
                  disabled={Boolean(pendingAction)}
                  onClick={() => sendGameAction('game:draw_respond', { accept: false })}
                  className="rounded-md apk-elevated px-3 py-1 font-bold txt-primary"
                >
                  {t.game.declineDraw}
                </button>
              </div>
            </div>
          )}
        </div>

        <PlayerBar
          player={bottomPlayer}
          color={bottomColor}
          clockMs={isOnlineRoom ? displayClocks[bottomColor] : localClocks[bottomColor]}
          isTurn={activeTurn === bottomColor}
          isGameActive={isGameActive}
          untimed={!isOnlineRoom && tcCfg.untimed}
          disconnected={Boolean(bottomDisconnected)}
          disconnectLabel={t.status.offline}
          fen={displayedFen}
          pieceTheme={pieceTheme}
        />

        {/* Game Over Summary Strip + Reopen Modal Button */}
        {!isGameActive && finalResult && finalResult !== '*' && (
          <div className="rounded-xl apk-surface border border-[#81B64C]/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#81B64C]">
                  {t.game.gameOver} •{' '}
                  {t.game.terminations[(finalReason || 'normal') as keyof typeof t.game.terminations] ||
                    finalReason}
                </div>
                <div className="text-2xl font-black font-mono mt-0.5 txt-primary">{finalResult}</div>
              </div>
              <div className="text-right text-xs font-mono txt-secondary space-y-1">
                {ratingDelta && (
                  <div>
                    W: {ratingDelta.white >= 0 ? `+${ratingDelta.white}` : ratingDelta.white} | B:{' '}
                    {ratingDelta.black >= 0 ? `+${ratingDelta.black}` : ratingDelta.black}
                  </div>
                )}
                {coinRewards && myOnlineSide && (
                  <div className="text-amber-500 font-bold">
                    +{myOnlineSide === 'w' ? coinRewards.white : coinRewards.black} {t.status.coins}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => { cancelResultTimer(); setResultModalOpen(true); }}
                  className="rounded-md apk-elevated px-2.5 py-1 text-[11px] font-bold text-[#81B64C] hover:bg-[var(--bg-hover)]"
                >
                  {t.game.showSummary}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(!isOnlineRoom || myOnlineSide) && (
                <button
                  type="button"
                  onClick={handleModalRematch}
                  className="flex-1 btn-chess-primary rounded-lg py-2.5 text-xs font-extrabold flex items-center justify-center gap-1"
                >
                  <RiRefreshLine className="h-4 w-4" />
                  {t.game.rematch}
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate(isBot ? '/play/bot' : '/play/new')}
                className="btn-chess-secondary rounded-lg px-4 py-2.5 text-xs font-extrabold"
              >
                {t.game.newGame}
              </button>
              <button
                type="button"
                onClick={downloadPgn}
                className="btn-chess-secondary rounded-lg px-4 py-2.5 text-xs font-bold inline-flex items-center gap-1"
              >
                <RiDownload2Line className="h-4 w-4" /> {t.game.pgnCopy}
              </button>
            </div>
          </div>
        )}

        <GameOverModal
          open={Boolean(!isGameActive && finalResult && finalResult !== '*' && resultModalOpen)}
          result={finalResult || '*'}
          termination={finalReason || 'normal'}
          viewerSide={viewerSide}
          white={whiteMeta}
          black={blackMeta}
          ratingDelta={ratingDelta}
          ratingChanges={onlineState?.ratingChanges}
          coinRewards={coinRewards}
          isOnlineRoom={isOnlineRoom}
          rematchOfferBy={onlineState?.rematchOfferBy}
          onClose={() => setResultModalOpen(false)}
          onReview={() => { setResultModalOpen(false); setViewPly(0); setReplayPlaying(true); if (isOnlineRoom) navigate(`/game/${encodeURIComponent(roomId)}/review`); }}
          onRematch={handleModalRematch}
          onNewGame={() => {
            setResultModalOpen(false);
            navigate(isBot ? '/play/bot' : isLocalPeer ? '/play/local' : '/play/new');
          }}
          onDownloadPgn={downloadPgn}
        />

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RiExchangeLine className="h-4 w-4" />
            {t.game.flip}
          </button>

          {isPassPlay && (
            <button
              type="button"
              onClick={() => setAutoFlipPassPlay((v) => !v)}
              className={`rounded-lg px-3 py-2 text-xs font-bold border ${
                autoFlipPassPlay
                  ? 'bg-[#81B64C]/20 border-[#81B64C] text-[#81B64C]'
                  : 'apk-surface txt-secondary'
              }`}
            >
              Auto-Flip
            </button>
          )}

          {isBot && isGameActive && (
            <button
              type="button"
              onClick={handleUndoBot}
              className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RiArrowGoBackLine className="h-4 w-4" />
              Undo
            </button>
          )}

          {isOnlineRoom && myOnlineSide && isGameActive && (
            <button
              type="button"
              disabled={Boolean(pendingAction)}
              onClick={() => sendGameAction('game:draw_offer')}
              className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RiHandHeartLine className="h-4 w-4" />
              {pendingAction === 'game:draw_offer' ? t.common.loading : t.game.draw}
            </button>
          )}

          {isGameActive && (myOnlineSide || !isOnlineRoom) && (
            <button
              type="button"
              disabled={Boolean(pendingAction)}
              onClick={handleResign}
              className={`rounded-lg px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition ${
                confirmResign
                  ? 'bg-rose-600 text-white'
                  : 'apk-surface text-rose-500 hover:bg-rose-500/15'
              }`}
            >
              <RiFlagLine className="h-4 w-4" />
              {pendingAction === 'game:resign' ? t.common.loading : confirmResign ? t.game.confirmResign : t.game.resign}
            </button>
          )}

          {isOnlineRoom && myOnlineSide && user && (
            <button
              type="button"
              onClick={handleReportCheating}
              className="rounded-lg apk-surface px-3 py-2 text-xs font-bold text-amber-500 inline-flex items-center gap-1"
            >
              <RiShieldFlashLine className="h-4 w-4" />
              {t.game.reportPlayer}
            </button>
          )}
        </div>
      </div>

      {/* Right Side Panel: Chess.com-style Notation Table + Replay + Chat */}
      <div className="lg:col-span-5 xl:col-span-4 space-y-3">
        {botThinking && (
          <div className="rounded-lg bg-amber-500/15 border border-amber-500/35 px-3 py-2 text-xs font-bold text-amber-500 animate-pulse">
            {t.game.botThinking}
          </div>
        )}

        <div className="rounded-xl apk-surface overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--border-hairline)]">
            <h2 className="text-xs font-extrabold uppercase tracking-wider txt-muted">
              {t.game.moves} ({moveHistorySan.length})
            </h2>
            {isOnlineRoom && onlineState && (
              <span className="text-[11px] font-mono txt-muted">
                {onlineState.spectatorCount} {t.home.spectators}
              </span>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto p-2 space-y-0.5 font-mono text-xs">
            {Array.from({ length: Math.ceil(moveHistorySan.length / 2) }).map((_, idx) => {
              const wPly = idx * 2 + 1;
              const bPly = idx * 2 + 2;
              return (
                <div
                  key={idx}
                  className={`grid grid-cols-[2.2rem_1fr_1fr] items-center rounded px-1.5 py-0.5 ${
                    idx % 2 === 1 ? 'bg-[var(--bg-elevated)]/45' : ''
                  }`}
                >
                  <span className="txt-muted font-semibold">{idx + 1}.</span>
                  <button
                    type="button"
                    onClick={() => setViewPly(wPly >= totalMoves ? null : wPly)}
                    className={`text-left rounded px-1.5 py-0.5 font-bold transition ${
                      currentPlyIdx === wPly
                        ? 'bg-[#81B64C] text-white'
                        : 'txt-primary hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {moveHistorySan[idx * 2]}{analysis?.analysis?.annotations.find((item) => item.ply === wPly)?.symbol || ''}
                  </button>
                  {moveHistorySan[idx * 2 + 1] ? (
                    <button
                      type="button"
                      onClick={() => setViewPly(bPly >= totalMoves ? null : bPly)}
                      className={`text-left rounded px-1.5 py-0.5 font-bold transition ${
                        currentPlyIdx === bPly
                          ? 'bg-[#81B64C] text-white'
                          : 'txt-primary hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      {moveHistorySan[idx * 2 + 1]}{analysis?.analysis?.annotations.find((item) => item.ply === bPly)?.symbol || ''}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              );
            })}
          </div>

          {!isGameActive && totalMoves > 0 && <div className="space-y-2 border-t border-[var(--border-hairline)] p-3">
            <input type="range" min={0} max={totalMoves} value={currentPlyIdx} aria-label={t.game.reviewBoard} className="w-full" onChange={(e) => { setReplayPlaying(false); const ply = Number(e.target.value); setViewPly(ply === totalMoves ? null : ply); }} />
            <div className="flex items-center gap-3 text-xs">
              <button type="button" className="btn-chess-secondary rounded px-3 py-1" onClick={() => { if (currentPlyIdx === totalMoves) setViewPly(0); setReplayPlaying(!replayPlaying); }}>{replayPlaying ? (lang === 'uz' ? 'To‘xtatish' : lang === 'ru' ? 'Пауза' : 'Pause') : (lang === 'uz' ? 'O‘ynatish' : lang === 'ru' ? 'Играть' : 'Play')}</button>
              <CustomSelect label={lang === 'uz' ? 'Tezlik' : lang === 'ru' ? 'Скорость' : 'Speed'} value={String(replaySpeed)} onChange={(value) => setReplaySpeed(Number(value))} options={[0.5, 1, 2].map((n) => ({ value: String(n), label: `${n}x` }))} />
              <span>{currentPlyIdx} / {totalMoves}</span>
            </div>
          </div>}
          {/* Replay Stepping Controls */}
          <div className="grid grid-cols-4 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              disabled={totalMoves === 0 || currentPlyIdx === 0}
              onClick={() => setViewPly(0)}
              className="py-2 flex items-center justify-center txt-secondary hover:bg-[var(--bg-elevated)] disabled:opacity-35"
              title="First move"
            >
              <RiSkipBackLine className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={totalMoves === 0 || currentPlyIdx === 0}
              onClick={() => setViewPly(Math.max(0, currentPlyIdx - 1))}
              className="py-2 flex items-center justify-center txt-secondary hover:bg-[var(--bg-elevated)] disabled:opacity-35 border-l border-[var(--border-hairline)]"
              title="Previous move"
            >
              <RiArrowLeftSLine className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={viewPly === null}
              onClick={() =>
                setViewPly((p) => (p === null ? null : p + 1 >= totalMoves ? null : p + 1))
              }
              className="py-2 flex items-center justify-center txt-secondary hover:bg-[var(--bg-elevated)] disabled:opacity-35 border-l border-[var(--border-hairline)]"
              title="Next move"
            >
              <RiArrowRightSLine className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={viewPly === null}
              onClick={() => setViewPly(null)}
              className="py-2 flex items-center justify-center txt-secondary hover:bg-[var(--bg-elevated)] disabled:opacity-35 border-l border-[var(--border-hairline)]"
              title="Live move"
            >
              <RiSkipForwardLine className="h-4 w-4" />
            </button>
          </div>
        </div>

        {(isOnlineRoom || isLocalPeer) && (
          <div className="rounded-xl apk-surface p-3.5 space-y-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider txt-muted">
              {t.game.chat}
            </h2>
            <div className="h-40 overflow-y-auto space-y-1.5 text-xs pr-1">
              {[...chatMsgs, ...pendingChat].map((m) => (
                <div key={m.id} className="rounded-md apk-elevated px-2.5 py-1.5">
                  <span className="font-bold text-[#81B64C]">{m.senderName}: </span>
                  <span className="txt-primary break-words">{m.text}</span>
                </div>
              ))}
            </div>
            <form onSubmit={sendChat} className="flex gap-2">
              <input
                type="text"
                maxLength={240}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={t.game.chatPlaceholder}
                className="flex-1 rounded-lg apk-input px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#81B64C]/50"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#81B64C] p-2 text-white"
                aria-label={t.game.send}
              >
                <RiSendPlane2Fill className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
