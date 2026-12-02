import { BoardResultAnimation } from "../components/common/BoardResultAnimation";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import useSWR from "swr";
import * as rules from "../../../server/checkersRules.cjs";
import type { State, Side } from "../../../server/checkersRules.cjs";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import { UserIdentity } from "../components/common/UserIdentity";
import { DraughtsBoard } from "./Board";
import type { DraughtsGame } from "./types";
import { chooseBotMove } from "./ai";

export function CheckersPage() {
  const { id, mode } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, connected } = useSocket();
  const { lang } = useSettings();
  const { pushToast } = useToast();
  const tr = (uz: string, ru: string, en: string) =>
    lang === "uz" ? uz : lang === "ru" ? ru : en;
  const [game, setGame] = useState<DraughtsGame | null>(null);
  const [local, setLocal] = useState<State>(() => rules.initialState());
  const [localMoves, setLocalMoves] = useState<DraughtsGame["moves"]>([]);
  const [path, setPath] = useState<number[]>([]);
  const [view, setView] = useState<number | null>(null);
  const [code, setCode] = useState("");
  const [input, setInput] = useState("");
  const [queued, setQueued] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const [receivedAt, setReceivedAt] = useState(Date.now());
  const online = Boolean(id),
    playingLocal = mode === "local" || mode === "bot",
    isBot = mode === "bot";
  const { data: history, mutate } = useSWR<{ games: DraughtsGame[] }>(
    user ? ["/api/checkers/games", user.id] : null,
  );
  const { data: archived, error: archiveError } = useSWR<{
    game: DraughtsGame;
  }>(id && user ? `/api/checkers/games/${encodeURIComponent(id)}` : null);
  const request = useCallback(
    (event: string, data: Record<string, unknown> = {}) =>
      new Promise<any>((resolve, reject) => {
        if (!socket?.connected) {
          reject(new Error("OFFLINE"));
          return;
        }
        socket
          .timeout(5000)
          .emit(`checkers:${event}`, data, (err: Error | null, res: any) => {
            if (err || !res?.ok)
              reject(new Error(res?.error || "CONNECTION_ERROR"));
            else resolve(res);
          });
      }),
    [socket],
  );
  const showError = (err: unknown) =>
    pushToast(err instanceof Error ? err.message : "ERROR", "error");
  useEffect(() => {
    setGame(null);
    setLocal(rules.initialState());
    setLocalMoves([]);
    setPath([]);
    setView(null);
  }, [id, mode]);
  useEffect(() => {
    if (archived && archived.game.id === id) {
      setGame(archived.game);
      setReceivedAt(Date.now());
    }
  }, [archived, id]);
  useEffect(() => {
    if (!socket) return;
    const update = (g: DraughtsGame) => {
      if (id && g.id !== id) return;
      if (!id) {
        setQueued(false);
        setCode("");
        navigate(`/game/${g.id}`);
        return;
      }
      setGame(g);
      setReceivedAt(Date.now());
      setPath([]);
      if (g.status !== "active") void mutate();
    };
    socket.on("checkers:state", update);
    if (connected && user)
      void request("sync", id ? { id } : {}).catch(() => {});
    return () => {
      socket.off("checkers:state", update);
    };
  }, [socket, connected, id, user?.id, request, navigate, mutate]);
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => setCode(""), 120000);
    return () => clearTimeout(timer);
  }, [code]);
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  useEffect(
    () => () => {
      if (socket?.connected) socket.emit("checkers:cancel", {});
    },
    [socket],
  );
  const state = online ? game?.state || rules.initialState() : local;
  const moves = online ? game?.moves || [] : localMoves;
  const localOutcome = useMemo(() => rules.outcome(local), [local]);
  const result = online ? game?.result : localOutcome?.result;
  const active = online
    ? game?.status === "active"
    : playingLocal && !localOutcome;
  const side: Side | null = online
    ? game?.white.id === user?.id
      ? "w"
      : game?.black.id === user?.id
        ? "b"
        : null
    : isBot
      ? "w"
      : state.turn;
  const legal = useMemo(
    () =>
      active && view === null && (!online || connected) && state.turn === side
        ? rules.legalMoves(state)
        : [],
    [state, active, view, online, connected, side],
  );
  const displayed =
    view === null
      ? state
      : view === 0
        ? rules.initialState()
        : moves[view - 1]?.state || state;
  const commitLocal = useCallback((s: State, nextPath: number[]) => {
    const next = rules.applyMove(s, nextPath);
    setLocal(next);
    setLocalMoves((prev) => [
      ...prev,
      {
        path: nextPath,
        label: rules.notation(
          nextPath,
          rules.legalMoves(s)[0]?.captures.length > 0,
        ),
        state: next,
      },
    ]);
  }, []);
  useEffect(() => {
    if (!isBot || local.turn !== "b" || localOutcome) return;
    const timer = setTimeout(() => {
      const move = chooseBotMove(local);
      if (move) commitLocal(local, move.path);
    }, 250);
    return () => clearTimeout(timer);
  }, [isBot, local, localOutcome, commitLocal]);
  const click = (at: number) => {
    if (!legal.length || busy) return;
    const prefix = [...path, at],
      candidates = legal.filter((m) => prefix.every((p, i) => m.path[i] === p));
    if (!candidates.length) {
      setPath(legal.some((m) => m.path[0] === at) ? [at] : []);
      return;
    }
    const complete = candidates.find((m) => m.path.length === prefix.length);
    if (!complete) {
      setPath(prefix);
      return;
    }
    setPath([]);
    if (online) {
      setBusy(true);
      void request("move", { id, path: complete.path })
        .catch(showError)
        .finally(() => setBusy(false));
    } else commitLocal(local, complete.path);
  };
  const action = async (event: string, data: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      const res = await request(event, data);
      if (res.game) navigate(`/game/${res.game.id}`);
      if (res.code) setCode(res.code);
      if (res.queued) setQueued(true);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };
  const clocks = { ...game?.clocks };
  if (
    game?.status === "active" &&
    game.moves.length &&
    clocks[game.state.turn] != null
  )
    clocks[game.state.turn] = Math.max(
      0,
      clocks[game.state.turn]! - Math.max(0, tick - receivedAt),
    );
  const clock = (ms: number | undefined) =>
    `${Math.floor((ms || 0) / 60000)}:${String(Math.floor(((ms || 0) % 60000) / 1000)).padStart(2, "0")}`;
  const last =
    view === null ? moves.at(-1)?.path : moves[(view || 0) - 1]?.path;
  const heading = tr("Rus shashkasi", "Русские шашки", "Russian draughts");
  const top: Side = online && side === "b" ? "w" : "b";
  const playerPanel = (color: Side) => {
    const p = online ? (color === "w" ? game!.white : game!.black) : null;
    const mine = p?.id === user?.id || (!online && color === "w");
    const name =
      p?.displayName ||
      (isBot && color === "b"
        ? "FARZIN Bot"
        : color === "w"
          ? user?.displayName || tr("Oq", "Белые", "White")
          : tr("Qora", "Чёрные", "Black"));
    return (
      <div className="flex items-center justify-between rounded-lg apk-surface p-3">
        <UserIdentity
          displayName={name}
          username={p?.username || (mine ? user?.username : undefined)}
          avatarUrl={p?.avatarUrl || (mine ? user?.avatarUrl : null)}
          frame={mine ? user?.equippedFrame : p?.equippedFrame}
          effect={mine ? user?.equippedEffect : p?.equippedEffect}
          avatarItem={mine ? user?.equippedAvatar : p?.equippedAvatar}
          showRating={false}
        />
        {online && (
          <strong className="font-mono text-xl">{clock(clocks[color])}</strong>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-[#81B64C]">
            FARZIN · {tr("Shashka", "Шашки", "Draughts")}
          </p>
          <h1 className="text-2xl font-black txt-primary">{heading}</h1>
        </div>
        <span className="rounded-lg apk-surface px-3 py-2 text-xs txt-muted">
          {tr(
            "Bitta account · Umumiy shop",
            "Один аккаунт · Общий магазин",
            "One account · Shared shop",
          )}
        </span>
      </div>
      {!online && !playingLocal ? (
        <>
          <section className="grid gap-5 rounded-xl apk-surface p-5 md:grid-cols-2">
            <div className="space-y-4">
              <h2 className="text-3xl font-black">
                {tr(
                  "Har yurishda yangi imkoniyat.",
                  "Новый ход — новая возможность.",
                  "A new possibility with every move.",
                )}
              </h2>
              <p className="txt-muted text-sm">
                {tr(
                  "8×8 doska. Majburiy urish, orqaga urish va uzoqqa yuruvchi damka. Shaxmatdagi hisobingiz va xaridlaringiz shu yerda ham ishlaydi.",
                  "Доска 8×8. Обязательное взятие, бой назад и летающая дамка. Ваш аккаунт и покупки из шахмат доступны здесь.",
                  "8×8 board. Mandatory captures, backward jumps and flying kings. Your chess account and purchases work here too.",
                )}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={busy || !user || !connected || queued || !!code}
                  onClick={() => void action("queue")}
                  className="btn-chess-primary rounded-lg px-4 py-3 font-bold disabled:opacity-50"
                >
                  {tr("Onlayn o‘ynash", "Играть онлайн", "Play online")}
                </button>
                <button
                  onClick={() => navigate("/play/bot")}
                  className="btn-chess-secondary rounded-lg px-4 py-3 font-bold"
                >
                  {tr("Bot bilan", "С ботом", "Play bot")}
                </button>
                <button
                  onClick={() => navigate("/play/local")}
                  className="btn-chess-secondary rounded-lg px-4 py-3 font-bold"
                >
                  {tr("Bir doskada", "На одной доске", "Pass & play")}
                </button>
                <button
                  disabled={busy || !user || !connected || queued}
                  onClick={() => void action("create")}
                  className="btn-chess-secondary rounded-lg px-4 py-3 font-bold disabled:opacity-50"
                >
                  {tr("Xona yaratish", "Создать комнату", "Create room")}
                </button>
              </div>
              {!user && (
                <button
                  onClick={() => navigate("/auth/login")}
                  className="text-sm font-bold text-[#81B64C]"
                >
                  {tr(
                    "Onlayn o‘yin uchun hisobingizga kiring →",
                    "Войдите для онлайн-игры →",
                    "Sign in to play online →",
                  )}
                </button>
              )}
              {(queued || code) && (
                <div
                  role="status"
                  className="rounded-lg apk-elevated p-3 text-sm"
                >
                  {queued ? (
                    tr(
                      "Raqib qidirilmoqda…",
                      "Поиск соперника…",
                      "Finding opponent…",
                    )
                  ) : (
                    <>
                      {tr(
                        "Xona kodi (2 daqiqa):",
                        "Код комнаты (2 минуты):",
                        "Room code (2 minutes):",
                      )}{" "}
                      <strong className="select-all font-mono">{code}</strong>
                    </>
                  )}
                  <button
                    className="ml-3 text-rose-400"
                    onClick={() => {
                      void action("cancel");
                      setQueued(false);
                      setCode("");
                    }}
                  >
                    {tr("Bekor qilish", "Отмена", "Cancel")}
                  </button>
                </div>
              )}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void action("join", { code: input });
                }}
              >
                <input
                  aria-label="Room code"
                  value={input}
                  maxLength={8}
                  onChange={(e) => setInput(e.target.value.toUpperCase())}
                  placeholder={tr("Xona kodi", "Код комнаты", "Room code")}
                  className="apk-input min-w-0 flex-1 rounded-lg px-3 py-2"
                />
                <button
                  disabled={busy || !user || !connected || input.length !== 8}
                  className="btn-chess-primary rounded-lg px-3 py-2 disabled:opacity-50"
                >
                  {tr("Ulanish", "Войти", "Join")}
                </button>
              </form>
              <p className="text-xs txt-muted">
                {tr(
                  "Onlayn: 5+0, hozircha reytingsiz va coin mukofotisiz.",
                  "Онлайн: 5+0, пока без рейтинга и наград монетами.",
                  "Online: 5+0, currently unrated with no coin rewards.",
                )}
              </p>
            </div>
            <div className="mx-auto w-full max-w-sm">
              <DraughtsBoard
                state={rules.initialState()}
                moves={[]}
                path={[]}
                onSquare={() => navigate("/play/local")}
              />
            </div>
          </section>
          <section className="rounded-xl apk-surface p-5 space-y-3">
            <h2 className="font-black">
              {tr(
                "Shashka o‘yinlarim",
                "Мои партии в шашки",
                "My draughts games",
              )}
            </h2>
            {!history?.games.length && (
              <p className="text-sm txt-muted">
                {tr(
                  "Hozircha yakunlangan onlayn o‘yin yo‘q.",
                  "Завершённых онлайн-партий пока нет.",
                  "No completed online games yet.",
                )}
              </p>
            )}
            {history?.games.map((g) => (
              <button
                key={g.id}
                onClick={() => navigate(`/game/${g.id}`)}
                className="flex w-full items-center justify-between gap-2 rounded-lg apk-elevated p-3 text-sm"
              >
                <span>
                  {g.white.displayName} — {g.black.displayName}
                </span>
                <strong>{g.result}</strong>
              </button>
            ))}
          </section>
        </>
      ) : online && !game ? (
        <p role="status">
          {archiveError
            ? tr(
                "O‘yin topilmadi yoki kirish talab qilinadi.",
                "Партия не найдена или требуется вход.",
                "Game not found or sign-in required.",
              )
            : tr("Ulanmoqda…", "Подключение…", "Connecting…")}
        </p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,620px)_1fr]">
          <div className="space-y-2">
            {playerPanel(top)}
            <div className="relative">
            <DraughtsBoard
              state={displayed}
              moves={legal}
              path={path}
              onSquare={click}
              orientation={online ? side || "w" : "w"}
              last={last}
            />
              <BoardResultAnimation key={online ? game?.id : 'local'} result={result} termination={online ? game?.reason || undefined : undefined}
                whiteName={game?.white.displayName || tr("Oq", "Белые", "White")} blackName={game?.black.displayName || tr("Qora", "Чёрные", "Black")}
                lang={lang} hidden={view !== null} />
            </div>
            {playerPanel(top === "w" ? "b" : "w")}
          </div>
          <div className="space-y-4 rounded-xl apk-surface p-4">
            <h2 role="status" className="text-xl font-black">
              {result ||
                (state.turn === "w"
                  ? tr("Oq yuradi", "Ход белых", "White to move")
                  : tr("Qora yuradi", "Ход чёрных", "Black to move"))}
            </h2>
            {result && (
              <p className="text-sm txt-muted">
                {online ? game?.reason : localOutcome?.reason}
              </p>
            )}
            {online && !connected && active && (
              <p role="alert" className="text-amber-500 text-sm">
                {tr(
                  "Aloqa uzildi. Qayta ulanmoqda; server vaqti davom etadi.",
                  "Связь потеряна. Переподключение; часы продолжают идти.",
                  "Disconnected. Reconnecting; server clocks continue.",
                )}
              </p>
            )}
            {online && game?.firstMoveRemainingMs != null && (
              <p className="text-sm text-amber-500">
                {tr("Birinchi yurish", "Первый ход", "First move")}:{" "}
                {Math.max(
                  0,
                  Math.ceil(
                    (game.firstMoveRemainingMs -
                      Math.max(0, tick - receivedAt)) /
                      1000,
                  ),
                )}
                s
              </p>
            )}
            {legal[0]?.captures.length > 0 && (
              <p className="text-sm text-[#81B64C]">
                {tr(
                  "Urish majburiy. Butun urish yo‘lini tanlang.",
                  "Взятие обязательно. Выберите всю цепочку боя.",
                  "Capture required. Select the complete jump sequence.",
                )}
              </p>
            )}
            {path.length > 1 && (
              <p className="font-mono text-sm">{rules.notation(path, true)}</p>
            )}
            <div className="grid max-h-72 grid-cols-2 gap-1 overflow-auto">
              {moves.map((m, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setView(i + 1);
                    setPath([]);
                  }}
                  className={`rounded px-2 py-1 text-left text-sm ${view === i + 1 ? "bg-[#81B64C] text-white" : "apk-elevated"}`}
                >
                  {i + 1}. {m.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-chess-secondary rounded px-3 py-2 text-xs"
                onClick={() => {
                  setView(0);
                  setPath([]);
                }}
              >
                ⏮
              </button>
              <button
                className="btn-chess-secondary rounded px-3 py-2 text-xs"
                onClick={() => {
                  setView(Math.max(0, (view ?? moves.length) - 1));
                  setPath([]);
                }}
              >
                ◀
              </button>
              <button
                className="btn-chess-secondary rounded px-3 py-2 text-xs"
                onClick={() => {
                  setView(Math.min(moves.length, (view ?? moves.length) + 1));
                  setPath([]);
                }}
              >
                ▶
              </button>
              <button
                className="btn-chess-secondary rounded px-3 py-2 text-xs"
                onClick={() => setView(null)}
              >
                {tr("Joriy doska", "Текущая доска", "Current board")}
              </button>
            </div>
            {online && active && side && (
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={busy || !connected}
                  className="btn-chess-secondary rounded px-3 py-2 text-xs"
                  onClick={() => {
                    if (
                      window.confirm(
                        tr("Taslim bo‘lasizmi?", "Сдаться?", "Resign?"),
                      )
                    )
                      void action("resign", { id });
                  }}
                >
                  {tr("Taslim bo‘lish", "Сдаться", "Resign")}
                </button>
                <button
                  disabled={busy || !connected || game?.drawBy === side}
                  className="btn-chess-secondary rounded px-3 py-2 text-xs"
                  onClick={() =>
                    void action("draw", {
                      id,
                      accept: Boolean(game?.drawBy && game.drawBy !== side),
                    })
                  }
                >
                  {game?.drawBy && game.drawBy !== side
                    ? tr(
                        "Durangni qabul qilish",
                        "Принять ничью",
                        "Accept draw",
                      )
                    : tr(
                        "Durang taklif qilish",
                        "Предложить ничью",
                        "Offer draw",
                      )}
                </button>
              </div>
            )}
            {!online && (
              <button
                className="btn-chess-primary rounded-lg px-4 py-2 text-sm"
                onClick={() => {
                  if (
                    !result &&
                    !window.confirm(
                      tr(
                        "Yangi o‘yin boshlansinmi?",
                        "Начать заново?",
                        "Start over?",
                      ),
                    )
                  )
                    return;
                  setLocal(rules.initialState());
                  setLocalMoves([]);
                  setView(null);
                  setPath([]);
                }}
              >
                {tr("Yangi o‘yin", "Новая игра", "New game")}
              </button>
            )}
            <button
              className="block text-sm txt-muted"
              onClick={() => navigate("/")}
            >
              ← {tr("Bosh sahifa", "Главная", "Home")}
            </button>
          </div>
        </div>
      )}
      <details className="rounded-xl apk-surface p-4 text-sm txt-muted">
        <summary className="cursor-pointer font-bold txt-primary">
          {tr(
            "Rus shashkasi qoidalari",
            "Правила русских шашек",
            "Russian draughts rules",
          )}
        </summary>
        <p className="mt-3 leading-relaxed">
          {tr(
            "Har tomonda 12 dona. Oddiy dona oldinga yuradi, ikki tomonga ham uradi. Urish majburiy, lekin eng uzun yo‘l majburiy emas. Damka diagonal bo‘ylab uzoqqa yuradi va uradi. Urish davomida oxirgi qatorga yetgan dona darhol damka bo‘ladi. Urilgan donalar zanjir oxirida olinadi. Yurishi qolmagan tomon yutqazadi. Uch marta takrorlanish, 15 ta yurishdan (30 ply) iborat faqat damka yurishlari yoki kelishuv — durang.",
            "По 12 шашек. Простая ходит вперёд и бьёт в обе стороны. Бой обязателен, но не обязательно максимальный. Дамка летает по диагонали. Превращение в дамку происходит сразу во время боя. Побитые шашки снимаются в конце цепочки. Нет ходов — поражение. Троекратное повторение, 15 ходов только дамками без взятия или соглашение — ничья.",
            "12 pieces per side. Men move forward and capture both ways. Captures are mandatory, but maximum capture is not required. Kings fly diagonally. A man crowns immediately during a jump sequence. Captured pieces are removed at the end of the sequence. No legal moves loses. Threefold repetition, 15 moves each of king-only non-capture play, or agreement draws.",
          )}
        </p>
      </details>
    </div>
  );
}
