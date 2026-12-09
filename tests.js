// Run: node tests.js
const M = require('./engine.js');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('✓', name); } catch (e) { fail++; console.log('✗', name, '-', e.message); } }
function eq(a, b) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`expected ${y}, got ${x}`); }
// unlock = both players already captured once (scores start at 100), so single stones may be moved
const withPits = (pits, opts, cur = 1, unlock = true) => { const s = M.InitializeGame(opts); s.pits = pits; s.currentPlayer = cur; if (unlock) s.scores = { 1: 100, 2: 100 }; return s; };

t('14 pits with 7 stones', () => eq(M.InitializeGame().pits, Array(14).fill(7)));
t('total 98', () => eq(M.InitializeGame().pits.reduce((a, b) => a + b), 98));
t('cannot select opponent pit', () => eq(M.ValidateMove(M.InitializeGame(), 1, 9).ok, false));
t('cannot select empty pit', () => { const s = M.InitializeGame(); s.pits[2] = 0; eq(M.ValidateMove(s, 1, 2).ok, false); });
t('sowing starts from next pit (ccw)', () => { const r = M.ExecuteMove(M.InitializeGame(), 1, 0); eq(r.path[0], 1); eq(r.state.pits[0], 0); });
t('sowing starts from next pit (cw)', () => { const r = M.ExecuteMove(M.InitializeGame({ direction: 'cw' }), 1, 0); eq(r.path[0], 13); });
t('distributes across both sides', () => { const r = M.ExecuteMove(M.InitializeGame(), 1, 6); eq(r.path, [7, 8, 9, 10, 11, 12, 13]); });
t('multiple rounds + start pit receives stone', () => {
  const p = Array(14).fill(2); p[0] = 30; const r = M.ExecuteMove(withPits(p), 1, 0);
  eq(r.path.length, 30); eq(r.path.filter(i => i === 0).length, 2);
});
t('single stone is never captured (empty pit -> 1)', () => { const p = Array(14).fill(5); p[3] = 1; p[4] = 0; const r = M.ExecuteMove(withPits(p), 1, 3); eq(r.captured, []); });
t('pit with 1 stone -> 2: captured', () => { const p = Array(14).fill(5); p[3] = 1; p[4] = 1; const r = M.ExecuteMove(withPits(p), 1, 3); eq(r.captured, [{ pit: 4, count: 2 }]); eq(r.state.scores[1], 102); });
t('pit with 3 stones -> 4: captured', () => { const p = Array(14).fill(5); p[3] = 1; p[4] = 3; const r = M.ExecuteMove(withPits(p), 1, 3); eq(r.captured, [{ pit: 4, count: 4 }]); });
t('pit with 2 stones -> 3: no capture', () => { const p = Array(14).fill(5); p[3] = 1; p[4] = 2; const r = M.ExecuteMove(withPits(p), 1, 3); eq(r.captured, []); });
t('chain backward, stops at other number', () => {
  // sow pit 6 (4 stones) -> 7,8,9,10 become 3,4,2,2 ; capture 10,9,8 then stop at 7 (3)
  const p = Array(14).fill(5); p[6] = 4; p[7] = 2; p[8] = 3; p[9] = 1; p[10] = 1;
  const r = M.ExecuteMove(withPits(p), 1, 6);
  eq(r.captured.map(c => c.pit), [10, 9, 8]); eq(r.state.scores[1], 100 + 2 + 2 + 4);
});
t('chain never takes a single stone', () => {
  const p = Array(14).fill(5); p[6] = 2; p[7] = 0; p[8] = 1; // 7 -> 1 (single), 8 -> 2
  const r = M.ExecuteMove(withPits(p), 1, 6); eq(r.captured.map(c => c.pit), [8]);
});
t('chain backward cw direction', () => {
  const p = Array(14).fill(5); p[6] = 2; p[5] = 1; p[4] = 3;
  const r = M.ExecuteMove(withPits(p, { direction: 'cw' }), 1, 6);
  eq(r.captured.map(c => c.pit), [4, 5]);
});
t('capture on own side allowed', () => { const p = Array(14).fill(5); p[1] = 1; p[2] = 1; const r = M.ExecuteMove(withPits(p), 1, 1); eq(r.captured[0].pit, 2); });
t('player 2 gets the score', () => { const p = Array(14).fill(5); p[8] = 1; p[9] = 1; const r = M.ExecuteMove(withPits(p, {}, 2), 2, 8); eq(r.state.scores[2], 102); });
t('turn passes when no capture', () => eq(M.ExecuteMove(M.InitializeGame(), 1, 0).state.currentPlayer, 2));
t('extra turn option', () => { const p = Array(14).fill(5); p[1] = 1; p[2] = 1; eq(M.ExecuteMove(withPits(p, { extraTurnOnCapture: true }), 1, 1).state.currentPlayer, 1); });
t('no wrap: chain stops at seam', () => {
  const s = withPits(Array(14).fill(5), {}, 2); s.pits[12] = 2; s.pits[13] = 1; s.pits[0] = 1;
  const r = M.ExecuteMove(s, 2, 12); eq(r.captured.map(c => c.pit), [0]);
});
t('wrap option: chain crosses seam', () => {
  const s = withPits(Array(14).fill(5), { captureWrap: true }, 2); s.pits[12] = 2; s.pits[13] = 1; s.pits[0] = 1;
  const r = M.ExecuteMove(s, 2, 12); eq(r.captured.map(c => c.pit), [0, 13]);
});
t('empty side does not end game; must feed', () => {
  const p = Array(14).fill(0); p[0] = 1; p[6] = 1; const s = withPits(p);
  eq(M.GetLegalMoves(s, 1), [6]);
});
t('game ends when nobody can feed', () => {
  const p = Array(14).fill(0); p[0] = 2; p[1] = 2; p[13] = 1; const s = withPits(p, {}, 2);
  const r = M.ExecuteMove(s, 2, 13); // lands on 0 (3 stones) -> no capture, P2 empty; P1 can't reach side 2
  eq(r.state.status, 'finished'); eq(r.state.scores[1], 105);
});
t('stone conservation', () => {
  let s = M.InitializeGame();
  while (s.status === 'active') { const m = M.ChooseComputerMove(s, 'easy'); s = M.ExecuteMove(s, s.currentPlayer, m).state; }
  eq(s.scores[1] + s.scores[2] + s.pits.reduce((a, b) => a + b), 98);
});
t('hidden: P1 pit 0 with 14 stones hidden from P2, 13 visible', () => {
  const s = M.InitializeGame(); s.pits[0] = 13; eq(M.isHiddenFor(s, 0, 2), false); s.pits[0] = 14; eq(M.isHiddenFor(s, 0, 2), true);
});
t('hidden: owner always sees own pit', () => { const s = M.InitializeGame(); s.pits[3] = 40; eq(M.isHiddenFor(s, 3, 1), false); });
t('hidden: P1 pit 6 with 8 stones hidden from P2', () => { const s = M.InitializeGame(); s.pits[6] = 8; eq(M.isHiddenFor(s, 6, 2), true); });
t('hidden cw: P1 pit 6 -> P2 end is 7', () => { const s = M.InitializeGame({ direction: 'cw' }); s.pits[6] = 13; eq(M.isHiddenFor(s, 6, 2), false); s.pits[6] = 14; eq(M.isHiddenFor(s, 6, 2), true); });
t('nextPit wraps', () => { eq(M.nextPit(13, 'ccw'), 0); eq(M.nextPit(0, 'cw'), 13); });
t('single stone cannot be moved before first capture', () => {
  const s = M.InitializeGame(); s.pits[2] = 1;
  eq(M.ValidateMove(s, 1, 2).ok, false); eq(M.GetLegalMoves(s, 1).includes(2), false);
});
t('single stone can be moved after a capture', () => {
  const s = M.InitializeGame(); s.pits[2] = 1; s.scores[1] = 2;
  eq(M.ValidateMove(s, 1, 2).ok, true);
});
t('rule is per player: opponent capture does not unlock', () => {
  const s = M.InitializeGame(); s.pits[2] = 1; s.scores[2] = 4; eq(M.ValidateMove(s, 1, 2).ok, false);
});
t('only single stones and no capture yet -> turn passes to opponent', () => {
  // P2 has only single stones and has not captured; P1 moves pit 1 (2 stones) -> pits 2,3, no capture
  const p = Array(14).fill(0); p[1] = 2; p[2] = 5; p[3] = 5; p[8] = 1; p[9] = 1;
  const r = M.ExecuteMove(withPits(p, {}, 1, false), 1, 1);
  eq(r.captured, []); eq(r.state.status, 'active'); eq(r.state.currentPlayer, 1);
});
t('nobody can move -> game ends', () => {
  const p = Array(14).fill(0); p[0] = 2; p[8] = 1; p[12] = 1;
  const r = M.ExecuteMove(withPits(p, {}, 1, false), 1, 0); // -> pits 1,2 get 1 each: P1 only singles, P2 only singles
  eq(r.state.status, 'finished');
});
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
