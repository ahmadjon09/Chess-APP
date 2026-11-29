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
import type { ChatMessage, GamePlayerMeta, LiveGameState } from '../types';
import { apiFetch } from '../utils/api';
import { activeBluetoothP2P } from '../utils/bluetoothP2p';
import { saveOfflineGame } from '../utils/offlineDb';
import { activeLocalP2P } from '../utils/p2pWebRtc';
import { soundEngine, triggerHaptic } from '../utils/sound';
import { ChessBoard } from '../components/chess/ChessBoard';
import { PlayerBar } from '../components/chess/PlayerBar';
import { GameOverModal } from '../components/modals/GameOverModal';

function parseTc(tc: string): { baseMs: number; incMs: number; untimed: boolean } {
  if (!tc || tc === 'untimed') return { baseMs: 0, incMs: 0, untimed: true };
  const [m, i] = tc.split('+').map(Number);
  return { baseMs: (m || 5) * 60_000, incMs: (i || 0) * 1000, untimed: false };
}

export const GameScreen: React.FC = () => {
  const { roomId = '' } = useParams<{ roomId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const { user, refreshProfile } = useAuth();
  const { t, pieceTheme, boardTheme, showCoords, allowPremove, soundEnabled, hapticsEnabled } =
    useSettings();
  const { socket, connected } = useSocket();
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
  const [displayClocks, setDisplayClocks] = useState<{ w: number; b: number }>({
    w: 300_000,
    b: 300_000,
  });
  const [chatMsgs, setChatMsgs] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [ratingDelta, setRatingDelta] = useState<{ white: number; black: number } | null>(null);
  const [coinRewards, setCoinRewards] = useState<{ white: number; black: number } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [autoFlipPassPlay, setAutoFlipPassPlay] = useState(false);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const shownOnlineResultRef = useRef<string | null>(null);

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

  // Play start sound when opening a fresh match
  useEffect(() => {
    if (soundEnabled) soundEngine.play('game-start');
    lowTimePlayedRef.current = false;
    setViewPly(null);
    setResultModalOpen(false);
    shownOnlineResultRef.current = null;
  }, [roomId, soundEnabled]);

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
        setResultModalOpen(true);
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
    [botLevel, hapticsEnabled, isBle, isBot, isLocalPeer, isP2P, isPassPlay, paramSide, peerName, soundEnabled, user?.displayName, user?.id]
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

  // Local P2P & Web Bluetooth Receiver
  useEffect(() => {
    if (!isLocalPeer) return;
    localChessRef.current = new Chess();
    setLocalFen(localChessRef.current.fen());
    setLocalHistory([]);
    setLocalStatus('active');
    setLocalResult('*');
    setLocalReason('');
    setViewPly(null);

    const handlePeerMsg = (msg: { type: string; payload?: Record<string, unknown> }) => {
      if (msg.type === 'move' && msg.payload) {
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
  }, [isLocalPeer, isP2P, isBle, paramSide, peerName, fireMoveFeedback, checkLocalTermination, pushToast]);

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
    return null;
  }, [isOnlineRoom, onlineState, user]);

  // Online Socket Room Subscription
  useEffect(() => {
    if (!isOnlineRoom || !socket) return;

    socket.emit('game:join', { gameId: roomId });

    const onState = ({ game }: { game: LiveGameState }) => {
      if (!game || game.id !== roomId) return;
      setOnlineState((prev) => {
        if (prev && game.moves.length > prev.moves.length) {
          const last = game.moves[game.moves.length - 1];
          const ch = new Chess(game.fen);
          const isSelf = myOnlineSide ? last.color === myOnlineSide : true;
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
      if (game.status === 'completed' && shownOnlineResultRef.current !== game.id) {
        shownOnlineResultRef.current = game.id;
        setResultModalOpen(true);
      }
    };

    const onChatMsg = (msg: ChatMessage) => {
      setChatMsgs((prev) => [...prev.slice(-49), msg]);
    };

    const onGameOver = (payload: {
      game: LiveGameState;
      ratingDelta?: { white: number; black: number };
      coinRewards?: { white: number; black: number };
    }) => {
      if (payload.game?.id !== roomId) return;
      setOnlineState(payload.game);
      if (payload.ratingDelta) setRatingDelta(payload.ratingDelta);
      if (payload.coinRewards) setCoinRewards(payload.coinRewards);
      shownOnlineResultRef.current = payload.game.id;
      setResultModalOpen(true);
      if (soundEnabled) soundEngine.play('game-end');
      triggerHaptic(hapticsEnabled, [25, 40, 25]);
      refreshProfile();
    };

    const onRematchStarted = ({ gameId }: { gameId: string }) => {
      navigate(`/game/${gameId}`, { replace: true });
    };

    socket.on('game:state', onState);
    socket.on('game:chat_message', onChatMsg);
    socket.on('game:over', onGameOver);
    socket.on('game:rematch_started', onRematchStarted);

    return () => {
      socket.off('game:state', onState);
      socket.off('game:chat_message', onChatMsg);
      socket.off('game:over', onGameOver);
      socket.off('game:rematch_started', onRematchStarted);
    };
  }, [isOnlineRoom, roomId, socket, fireMoveFeedback, hapticsEnabled, soundEnabled, refreshProfile, navigate, myOnlineSide]);

  // Smooth local clock countdown for Online Room
  useEffect(() => {
    if (!isOnlineRoom || !onlineState || onlineState.status !== 'active') return;
    if (onlineState.moves.length < 2) return;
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
  }, [isOnlineRoom, onlineState, myOnlineSide, soundEnabled]);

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
    return isOnlineRoom ? onlineState?.fen || new Chess().fen() : localFen;
  }, [viewPly, totalMoves, isOnlineRoom, onlineState, localHistory, localFen]);

  const displayedLastMove = useMemo(() => {
    if (viewPly !== null) {
      if (viewPly === 0) return null;
      const idx = Math.min(viewPly, totalMoves) - 1;
      if (idx < 0) return null;
      const mv = isOnlineRoom ? onlineState?.moves[idx] : localHistory[idx];
      return mv ? { from: mv.from, to: mv.to } : null;
    }
    if (isOnlineRoom) {
      const m = onlineState?.moves[onlineState.moves.length - 1];
      return m ? { from: m.from, to: m.to } : null;
    }
    const m = localHistory[localHistory.length - 1];
    return m ? { from: m.from, to: m.to } : null;
  }, [viewPly, totalMoves, isOnlineRoom, onlineState, localHistory]);

  const isGameActive = isOnlineRoom ? onlineState?.status === 'active' : localStatus === 'active';

  const interactiveSide: 'w' | 'b' | 'both' | null =
    !isGameActive || isViewingHistory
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
        socket?.emit('game:move', { gameId: roomId, ...move });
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
    [isOnlineRoom, socket, roomId, tcCfg.untimed, tcCfg.incMs, fireMoveFeedback, isPassPlay, isP2P, isBle, checkLocalTermination, isBot, requestBotMove]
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

  const handleResign = () => {
    if (!confirmResign) {
      setConfirmResign(true);
      window.setTimeout(() => setConfirmResign(false), 3000);
      return;
    }
    setConfirmResign(false);
    if (isOnlineRoom) {
      socket?.emit('game:resign', { gameId: roomId });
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
      socket?.emit('game:chat', { gameId: roomId, text });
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

  const whiteMeta: GamePlayerMeta =
    isOnlineRoom && onlineState
      ? onlineState.white
      : {
          userId: null,
          username: 'white',
          displayName:
            isBot && paramSide === 'b'
              ? t.botModal.levels[botLevel as 1 | 2 | 3 | 4 | 5]
              : isLocalPeer && paramSide === 'b'
              ? peerName
              : user?.displayName || t.playModal.sideWhite,
          rating: isBot && paramSide === 'b' ? 700 + botLevel * 250 : user?.rating || 1200,
          avatarUrl: isBot && paramSide === 'b' ? null : user?.avatarUrl || null,
          equippedFrame: isBot && paramSide === 'b' ? null : user?.equippedFrame || null,
          equippedEffect: isBot && paramSide === 'b' ? null : user?.equippedEffect || null,
        };

  const blackMeta: GamePlayerMeta =
    isOnlineRoom && onlineState
      ? onlineState.black
      : {
          userId: null,
          username: 'black',
          displayName:
            isBot && paramSide === 'w'
              ? t.botModal.levels[botLevel as 1 | 2 | 3 | 4 | 5]
              : isLocalPeer && paramSide === 'w'
              ? peerName
              : isPassPlay
              ? t.playModal.sideBlack
              : user?.displayName || t.playModal.sideBlack,
          rating: isBot && paramSide === 'w' ? 700 + botLevel * 250 : 1200,
          avatarUrl: isBot && paramSide === 'w' ? null : isPassPlay ? null : user?.avatarUrl || null,
          equippedFrame:
            isBot && paramSide === 'w' ? null : isPassPlay ? null : user?.equippedFrame || null,
          equippedEffect:
            isBot && paramSide === 'w' ? null : isPassPlay ? null : user?.equippedEffect || null,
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

  const incomingDrawOffer =
    isOnlineRoom &&
    onlineState?.drawOfferBy &&
    myOnlineSide &&
    onlineState.drawOfferBy !== myOnlineSide;

  const currentPlyIdx = viewPly ?? totalMoves;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Board Column */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-2 max-w-[580px] w-full mx-auto">
        {isOnlineRoom && !connected && (
          <div className="rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-2 text-xs font-bold text-amber-500 flex items-center gap-2">
            <RiWifiOffLine className="h-4 w-4 shrink-0" />
            {t.status.reconnecting}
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
          fen={displayedFen}
          pieceTheme={pieceTheme}
        />

        <div className="relative">
          <ChessBoard
            fen={displayedFen}
            orientation={orientation}
            interactiveSide={interactiveSide}
            pieceTheme={pieceTheme}
            boardTheme={boardTheme}
            showCoords={showCoords}
            allowPremove={allowPremove}
            lastMove={displayedLastMove}
            promoteTitle={t.game.promoteTitle}
            onMove={handleMove}
          />

          {incomingDrawOffer && isGameActive && (
            <div className="mt-2 rounded-lg bg-amber-500/15 border border-amber-500/40 p-3 flex items-center justify-between gap-2 text-xs">
              <span className="font-bold txt-primary">{t.game.drawOffered}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => socket?.emit('game:draw_respond', { gameId: roomId, accept: true })}
                  className="rounded-md bg-[#81B64C] px-3 py-1 font-bold text-white"
                >
                  {t.game.acceptDraw}
                </button>
                <button
                  type="button"
                  onClick={() => socket?.emit('game:draw_respond', { gameId: roomId, accept: false })}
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
                  onClick={() => setResultModalOpen(true)}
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
          coinRewards={coinRewards}
          isOnlineRoom={isOnlineRoom}
          rematchOfferBy={onlineState?.rematchOfferBy}
          onClose={() => setResultModalOpen(false)}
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
              onClick={() => {
                socket?.emit('game:draw_offer', { gameId: roomId });
                pushToast(t.game.draw, 'info');
              }}
              className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RiHandHeartLine className="h-4 w-4" />
              {t.game.draw}
            </button>
          )}

          {isGameActive && (myOnlineSide || !isOnlineRoom) && (
            <button
              type="button"
              onClick={handleResign}
              className={`rounded-lg px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition ${
                confirmResign
                  ? 'bg-rose-600 text-white'
                  : 'apk-surface text-rose-500 hover:bg-rose-500/15'
              }`}
            >
              <RiFlagLine className="h-4 w-4" />
              {confirmResign ? t.game.confirmResign : t.game.resign}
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
                    {moveHistorySan[idx * 2]}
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
                      {moveHistorySan[idx * 2 + 1]}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              );
            })}
          </div>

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
              {chatMsgs.map((m) => (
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
