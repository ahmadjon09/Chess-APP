import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { Chess } from 'chess.js';

test('every lesson starts from a valid position and its exercise is legal', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { lessons } = await vite.ssrLoadModule('/src/learn/lessons.ts');
    for (const lesson of lessons) {
      const chess = lesson.fen === 'start' ? new Chess() : new Chess(lesson.fen);
      if (!lesson.goal) continue;
      const move = chess.move({ ...lesson.goal, promotion: 'q' });
      assert.ok(move, lesson.id);
      if (lesson.id === 'checkmate') assert.equal(chess.isCheckmate(), true);
      if (lesson.id === 'en-passant') assert.equal(chess.get('d5'), undefined);
      if (lesson.id === 'castle') assert.equal(chess.get('f1').type, 'r');
    }
  } finally { await vite.close(); }
});
