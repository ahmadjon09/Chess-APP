import { CustomSelect } from '../components/common/CustomSelect';
import { CoinAmount } from '../components/common/CoinAmount';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { Chess } from 'chess.js';
import {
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
import type { ChatMessage, LiveGameState } from '../types';
import { apiFetch } from '../utils/api';
import { getActiveOnlineGameId, setActiveOnlineGameId } from '../utils/onlineGameSession';
import { soundEngine, triggerHaptic } from '../utils/sound';
import { ChessBoard } from '../components/chess/ChessBoard';
import { GameAnalysisBadge, useGameAnalysis } from '../components/review/GameAnalysis';
import { PlayerBar } from '../components/chess/PlayerBar';
import { LoadingState } from '../components/common/LoadingState';
import { GameOverModal } from '../components/modals/GameOverModal';
import { createResultTimer } from '../utils/gameResult';
import { capturedPieces } from '../utils/capturedPieces';
import { PlaybackBar } from '../components/chess/PlaybackBar';
import { useGameFocus } from '../context/GameFocusContext';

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
  const navigate = useNavigate();

  const { user, refreshProfile } = useAuth();
  const { t, lang, pieceTheme, boardTheme, showCoords, allowPremove, soundEnabled, hapticsEnabled } =
    useSettings();
  const { socket, connected, getCachedMatch, cacheMatchState } = useSocket();
  const { pushToast } = useToast();

  // Move replay cursor: null = live head position; number = viewing ply index (0..N)
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const lowTimePlayedRef = useRef(false);

  // Online State
  const [onlineState, setOnlineState] = useState<LiveGameState | null>(null);
  const [gameNotFound, setGameNotFound] = useState(false);
  const analysis = useGameAnalysis(onlineState?.status === 'completed' ? roomId : null);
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
  const [ratingDelta, setRatingDelta] = useState<{ white: number; black: number } | null>(null);
  const [coinRewards, setCoinRewards] = useState<{ white: number; black: number } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [showResignation, setShowResignation] = useState(false);
  const [leaving, setLeaving] = useState(false);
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
    const cached = getCachedMatch(roomId);
    setGameNotFound(false);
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
    setRatingDelta(null);
    setCoinRewards(null);
    setConfirmResign(false);
    setResultModalOpen(false);
  }, [roomId, getCachedMatch]);

  const myOnlineSide: 'w' | 'b' | null = useMemo(() => {
    if (!onlineState) return null;
    if (user) {
      if (onlineState.white.userId === user.id) return 'w';
      if (onlineState.black.userId === user.id) return 'b';
    }
    return onlineSide;
  }, [onlineState, onlineSide, user]);

  const guardGame = Boolean(myOnlineSide && onlineState?.status === 'active');
  const blocker = useBlocker(({ currentLocation, nextLocation }) => guardGame && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!guardGame) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [guardGame]);
  useEffect(() => { setShowResignation(false); }, [roomId]);
  useEffect(() => { if (resultModalOpen) setShowResignation(false); }, [resultModalOpen]);

  // Online Socket Room Subscription: join on first mount and on every transport reconnect.
  useEffect(() => {
    if (!socket) return;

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
      if (game.archived) { navigate(`/game/${encodeURIComponent(roomId)}/review`, { replace: true }); return; }
      setGameNotFound(false);
      hasOnlineState = true;
      if (pendingMoveRef.current && (game.moves.length >= pendingMoveRef.current.expectedPly || game.status !== 'active')) clearPendingMove();
      if (playerSide !== undefined) {
        onlineSideRef.current = playerSide;
        setOnlineSide(playerSide);
        if (playerSide) setActiveOnlineGameId(game.id);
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
        if (payload.game.termination === 'resignation') setShowResignation(true);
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

    const onGameError = ({ code }: { code: string }) => {
      if (code === 'GAME_NOT_FOUND' && !hasOnlineState) setGameNotFound(true);
    };
    socket.on('error:toast', onGameError);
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
      socket.off('error:toast', onGameError);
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
    if (!connected || !onlineState || onlineState.status !== 'active') return;
    if (onlineState.moves.length < 1) return;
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
  }, [connected, onlineState, myOnlineSide, soundEnabled]);

  const baseOrientation: 'w' | 'b' = myOnlineSide || 'w';
  const orientation: 'w' | 'b' = !myOnlineSide && flipped ? (baseOrientation === 'w' ? 'b' : 'w') : baseOrientation;
  const totalMoves = onlineState?.moves.length || 0;
  const isViewingHistory = viewPly !== null && viewPly < totalMoves;
  const displayedFen = useMemo(() => {
    if (viewPly !== null && viewPly < totalMoves) {
      if (viewPly === 0) return new Chess().fen();
      return onlineState?.moves[viewPly - 1]?.fenAfter || onlineState?.fen || new Chess().fen();
    }
    return pendingMove?.fen || onlineState?.fen || new Chess().fen();
  }, [viewPly, totalMoves, onlineState, pendingMove]);
  const displayedLastMove = useMemo(() => {
    if (viewPly !== null) {
      if (viewPly === 0) return null;
      const mv = onlineState?.moves[Math.min(viewPly, totalMoves) - 1];
      return mv ? { from: mv.from, to: mv.to } : null;
    }
    if (pendingMove) return { from: pendingMove.from, to: pendingMove.to };
    const mv = onlineState?.moves[onlineState.moves.length - 1];
    return mv ? { from: mv.from, to: mv.to } : null;
  }, [viewPly, totalMoves, onlineState, pendingMove]);
  const captures = useMemo(() => capturedPieces(onlineState?.moves || [], viewPly ?? onlineState?.moves.length ?? 0), [onlineState?.moves, viewPly]);
  const isGameActive = onlineState?.status === 'active';
  useGameFocus(isGameActive);
  const [showGameDetails, setShowGameDetails] = useState(false);
  useEffect(() => { if (!isGameActive) setShowGameDetails(false); }, [isGameActive]);
  useEffect(() => { if (!showGameDetails) return; const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setShowGameDetails(false); } }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, [showGameDetails]);
  useEffect(() => {
    if (!replayPlaying || isGameActive) return;
    const current = viewPly ?? totalMoves;
    if (current >= totalMoves) { setReplayPlaying(false); return; }
    const timer = window.setTimeout(() => setViewPly(current + 1 >= totalMoves ? null : current + 1), 1000 / replaySpeed);
    return () => window.clearTimeout(timer);
  }, [replayPlaying, replaySpeed, viewPly, totalMoves, isGameActive]);
  useEffect(() => { setReplayPlaying(false); }, [roomId]);

  const interactiveSide: 'w' | 'b' | null = !isGameActive || isViewingHistory || pendingMove ? null : myOnlineSide;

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

  const handleMove = useCallback((move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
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
  }, [socket, connected, onlineState, roomId, clearPendingMove, pushToast, t.status.reconnecting, t.game.opponentTurn, t.common.error]);

  const handleModalRematch = () => {
    socket?.emit('game:rematch', { gameId: roomId });
    pushToast(t.game.rematchSent, 'info');
  };
  const viewerSide = myOnlineSide;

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
    sendGameAction('game:resign');
  };

  const handleReportCheating = async () => {
    if (!onlineState || !user) return;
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
    setChatInput('');
  };

  const downloadPgn = () => {
    const pgn = onlineState?.pgn || '';
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `farzin-${roomId}.pgn`;
    a.click();
  };

  // Never display placeholder opponents while the authoritative state is loading.
  if (!onlineState) return gameNotFound && connected ? <div role="alert" className="rounded-xl apk-surface p-6 text-center space-y-3"><p className="txt-primary font-bold">{lang === 'uz' ? 'O‘yin topilmadi yoki yakunlangan.' : lang === 'ru' ? 'Игра не найдена или завершена.' : 'Game not found or no longer available.'}</p><button type="button" onClick={() => navigate('/play/new')} className="btn-chess-primary rounded-lg px-4 py-2">{t.game.newGame}</button></div> : <LoadingState label={connected ? t.common.loading : t.status.reconnecting} className="min-h-32 rounded-lg apk-surface py-3" />;
  const whiteMeta = onlineState.white;
  const blackMeta = onlineState.black;

  const topColor: 'w' | 'b' = orientation === 'w' ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = orientation;
  const topPlayer = topColor === 'w' ? whiteMeta : blackMeta;
  const bottomPlayer = bottomColor === 'w' ? whiteMeta : blackMeta;

  const activeTurn = onlineState.turn;

  const moveHistorySan = onlineState.moves.map((m) => m.san);
  const finalResult = onlineState.result;
  const finalReason = onlineState.termination;

  const topDisconnected =
    (topColor === 'w' ? onlineState?.whiteDisconnected : onlineState?.blackDisconnected);
  const bottomDisconnected =
    (bottomColor === 'w' ? onlineState?.whiteDisconnected : onlineState?.blackDisconnected);
  const opponentDisconnected = Boolean(
      onlineState &&
      myOnlineSide &&
      (myOnlineSide === 'w' ? onlineState.blackDisconnected : onlineState.whiteDisconnected)
  );

  const incomingDrawOffer =
    onlineState?.drawOfferBy &&
    myOnlineSide &&
    onlineState.drawOfferBy !== myOnlineSide;

  const currentPlyIdx = viewPly ?? totalMoves;
  const currentAnnotation = !isGameActive ? analysis?.analysis?.annotations.find((item) => item.ply === currentPlyIdx) : undefined;

  return (
    <div className={`chess-workbench grid grid-cols-1 ${isGameActive ? 'focus-workbench' : 'lg:grid-cols-12'} gap-4 items-start ${!isGameActive && totalMoves > 0 ? 'pb-20 md:pb-0' : ''}`}>
      <Dialog.Root open={blocker.state === 'blocked'} onOpenChange={(open) => { if (!open && !leaving && blocker.state === 'blocked') blocker.reset(); }}>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[200] bg-black/70" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[201] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl apk-surface p-5 shadow-2xl focus:outline-none">
          <Dialog.Title className="text-lg font-black">{t.game.confirmResign}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm txt-muted">{lang === 'uz' ? 'Sahifadan chiqish uchun avval taslim bo‘ling. Ilovani yopsangiz, qaytganingizda faol o‘yinga ulanasiz.' : lang === 'ru' ? 'Чтобы перейти на другую страницу, сначала сдайте партию. Вернувшись в приложение, вы снова подключитесь к активной игре.' : 'To leave this page, resign first. If you close the app, you can reconnect to the active game.'}</Dialog.Description>
          <div className="mt-5 flex gap-2"><button type="button" disabled={leaving} className="btn-chess-secondary flex-1 rounded-lg py-2" onClick={() => blocker.state === 'blocked' && blocker.reset()}>{t.common.cancel}</button><button type="button" disabled={leaving} className="btn-chess-primary flex-1 rounded-lg py-2" onClick={() => {
            if (blocker.state !== 'blocked') return;
            if (onlineState.status !== 'active') { blocker.proceed(); return; }
            if (!socket || !connected) { pushToast(t.status.reconnecting, 'error'); return; }
            setLeaving(true);
            socket.timeout(8000).emit('game:resign', { gameId: roomId }, (err: Error | null, response?: { ok: boolean }) => { setLeaving(false); if (!err && response?.ok) blocker.proceed?.(); else { pushToast(err ? t.status.reconnecting : t.common.error, 'error'); if (socket.connected) socket.emit('game:join', { gameId: roomId }); } });
          }}>{leaving ? t.common.loading : t.game.resign}</button></div>
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
      {!isGameActive && totalMoves > 0 && <PlaybackBar ply={currentPlyIdx} total={totalMoves} playing={replayPlaying} onSeek={ply => { setReplayPlaying(false); setViewPly(ply >= totalMoves ? null : Math.max(0, ply)); }} onPlay={() => { if (currentPlyIdx === totalMoves) setViewPly(0); setReplayPlaying(value => !value); }} />}
      {/* Board Column */}
      <div className={`${isGameActive ? 'focus-board-column' : 'lg:col-span-7 xl:col-span-8'} space-y-2 max-w-[580px] w-full mx-auto`}>
        {!connected && (
          <div role="status" className="rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-2 text-xs font-bold text-amber-500 flex items-center gap-2">
            <RiWifiOffLine className="h-4 w-4 shrink-0 animate-pulse" />
            {t.status.reconnecting}
          </div>
        )}
        {onlineState?.status === 'active' && onlineState.moves.length === 0 && onlineState.firstMoveRemainingMs != null && <FirstMoveNotice remainingMs={onlineState.firstMoveRemainingMs} lang={lang} />}
        {onlineState?.status === 'aborted' && onlineState.termination === 'no_first_move' && (
          <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/15 p-3 text-sm font-bold text-amber-500">{lang === 'uz' ? 'Oq 60 soniyada yurmagani uchun o‘yin bekor qilindi.' : lang === 'ru' ? 'Игра отменена: белые не сделали первый ход за 60 секунд.' : 'Game aborted: White did not move within 60 seconds.'}</div>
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
          isSelf={myOnlineSide === topColor}
          captured={captures[topColor]}
          clockMs={displayClocks[topColor]}
          isTurn={activeTurn === topColor}
          isGameActive={isGameActive}
          disconnected={Boolean(topDisconnected)}
          disconnectLabel={t.status.offline}
          fen={displayedFen}
          pieceTheme={pieceTheme}
        />

        <div className={`board-stage relative ${moveRejected ? 'ring-4 ring-red-500 rounded-lg' : ''}`}>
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

          {showResignation && !resultModalOpen && finalReason === 'resignation' && <div role="status" className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-lg bg-black/55 text-center text-white"><span className="resignation-flag text-6xl" aria-hidden="true">🏳️</span><strong className="text-lg sm:text-xl">{(finalResult === '1-0' ? onlineState.black : onlineState.white).displayName} {lang === 'uz' ? 'taslim bo‘ldi' : lang === 'ru' ? 'сдался' : 'resigned'}</strong><span className="text-sm">{(finalResult === '1-0' ? onlineState.white : onlineState.black).displayName} · {lang === 'uz' ? 'g‘alaba' : lang === 'ru' ? 'победа' : 'wins'}</span></div>}
          {!isGameActive && <GameAnalysisBadge data={analysis} ply={currentPlyIdx} />}
          {incomingDrawOffer && isGameActive && (
            <div className="absolute bottom-2 left-2 right-2 z-30 rounded-lg apk-surface border border-amber-500/40 p-3 flex items-center justify-between gap-2 text-xs shadow-lg">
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
          isSelf={myOnlineSide === bottomColor}
          captured={captures[bottomColor]}
          clockMs={displayClocks[bottomColor]}
          isTurn={activeTurn === bottomColor}
          isGameActive={isGameActive}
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
                    +<CoinAmount value={myOnlineSide === 'w' ? coinRewards.white : coinRewards.black} /> {t.status.coins}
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
              {myOnlineSide && (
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
                onClick={() => navigate('/play/new')}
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
          isOnlineRoom={true}
          rematchOfferBy={onlineState?.rematchOfferBy}
          onClose={() => setResultModalOpen(false)}
          onReview={() => { setResultModalOpen(false); setViewPly(0); setReplayPlaying(true); navigate(`/game/${encodeURIComponent(roomId)}/review`); }}
          onRematch={handleModalRematch}
          onNewGame={() => {
            setResultModalOpen(false);
            navigate('/play/new');
          }}
          onDownloadPgn={downloadPgn}
        />

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {isGameActive && <><button type="button" onClick={() => navigate('/')} className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold">{t.game.backHome}</button><button type="button" onClick={() => setShowGameDetails(true)} className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold">{t.game.moves} · {t.game.chat}</button></>}
          {!myOnlineSide && <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="btn-chess-secondary rounded-lg px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RiExchangeLine className="h-4 w-4" />
            {t.game.flip}
          </button>}

          {myOnlineSide && isGameActive && (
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

          {isGameActive && myOnlineSide && (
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

          {myOnlineSide && user && (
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
      <div role={isGameActive && showGameDetails ? 'dialog' : undefined} aria-label={isGameActive && showGameDetails ? `${t.game.moves} · ${t.game.chat}` : undefined} className={isGameActive ? (showGameDetails ? 'focus-details' : 'hidden') : 'lg:col-span-5 xl:col-span-4 space-y-3 lg:sticky lg:top-4'}>
        {isGameActive && <button type="button" onClick={() => setShowGameDetails(false)} className="btn-chess-secondary w-full rounded-lg py-2 text-sm font-bold">{t.common.cancel}</button>}
        <div className="rounded-xl apk-surface overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--border-hairline)]">
            <h2 className="text-xs font-extrabold uppercase tracking-wider txt-muted">
              {t.game.moves} ({moveHistorySan.length})
            </h2>
            {onlineState && (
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

        {(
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
