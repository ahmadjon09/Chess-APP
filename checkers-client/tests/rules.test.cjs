"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const r = require("../src/rules/checkersRules.cjs");
const position = (pieces, turn = "w") => {
  const s = r.initialState();
  s.board.fill(null);
  s.turn = turn;
  s.positions = {};
  Object.entries(pieces).forEach(([i, p]) => (s.board[Number(i)] = p));
  return s;
};
test("Russian starting board has 12 pieces each and seven legal first moves", () => {
  const s = r.initialState();
  assert.equal(s.board.filter((p) => p === "w").length, 12);
  assert.equal(s.board.filter((p) => p === "b").length, 12);
  assert.equal(r.legalMoves(s).length, 7);
  assert.throws(() => r.applyMove(s, [42, 44]), /ILLEGAL/);
});
test("capture is mandatory and men may capture backwards", () => {
  const s = position({ 28: "w", 35: "b", 56: "w" });
  const moves = r.legalMoves(s);
  assert.ok(moves.every((m) => m.captures.length));
  assert.deepEqual(moves[0].path, [28, 42]);
  const next = r.applyMove(s, [28, 42]);
  assert.equal(next.board[35], null);
  assert.equal(next.board[42], "w");
  assert.equal(next.turn, "b");
});
test("men cannot move backwards without capture", () => {
  const s = position({ 28: "w", 1: "b" });
  assert.ok(r.legalMoves(s).every((m) => m.path[1] < 28));
});
test("flying king may land on any free square beyond captured piece", () => {
  const s = position({ 42: "W", 35: "b" });
  const moves = r.legalMoves(s);
  assert.ok(moves.some((m) => m.path[1] === 28));
  assert.ok(moves.some((m) => m.path[1] === 7));
});
test("capture chain cannot stop early and crowns immediately mid-sequence", () => {
  const s = position({ 17: "w", 10: "b", 21: "b" });
  const moves = r.legalMoves(s);
  assert.ok(moves.some((m) => m.path.join(",") === "17,3,30"));
  assert.ok(moves.every((m) => m.captures.length === 2));
  assert.throws(() => r.applyMove(s, [17, 3]), /ILLEGAL/);
  const next = r.applyMove(s, [17, 3, 30]);
  assert.equal(next.board[30], "W");
  assert.equal(next.board[10], null);
  assert.equal(next.board[21], null);
});
test("captured pieces block reversal until chain ends (Turkish strike)", () => {
  const s = position({ 42: "W", 35: "b", 49: "b" });
  assert.ok(r.legalMoves(s).every((m) => m.captures.length === 1));
});
test("Russian rules do not require the longest capture", () => {
  const s = position({ 42: "W", 35: "b", 19: "b" });
  const moves = r.legalMoves(s);
  assert.ok(moves.some((m) => m.captures.length === 1));
  assert.ok(moves.some((m) => m.captures.length === 2));
});
test("blocked or empty side loses, threefold and king non-progress draw", () => {
  assert.equal(r.outcome(position({ 1: "b" })).result, "0-1");
  const s = position({ 42: "W", 7: "B" });
  s.positions.x = 3;
  assert.equal(r.outcome(s).reason, "repetition");
  s.positions = {};
  s.quiet = 30;
  assert.equal(r.outcome(s).reason, "no_progress");
});
test("move input is bounded and source state immutable", () => {
  const s = r.initialState();
  const original = JSON.stringify(s);
  r.applyMove(s, r.legalMoves(s)[0].path);
  assert.equal(JSON.stringify(s), original);
  for (const path of [null, [], [42, "35"], [42, NaN], Array(34).fill(1)])
    assert.throws(() => r.applyMove(s, path), /INVALID/);
});
