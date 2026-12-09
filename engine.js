// المنقلة السورية - Rules engine (UI-independent)
// Board indexes: 0..6 = Player 1 (bottom row, left->right), 7..13 = Player 2 (top row, right->left).
// "ccw" sowing = index + 1 ; "cw" sowing = index - 1. Capture traverses the opposite way.
(function (root) {
  const PITS = 14, PER_SIDE = 7, START = 7;

  const DEFAULT_OPTIONS = {
    direction: 'ccw',        // Open Q1: 'ccw' | 'cw'
    captureWrap: false,      // Open Q2: may capture chain cross the 13<->0 seam
    remainingToOwner: true,  // Open Q3: leftover stones go to the pits' owner
    extraTurnOnCapture: false // Open Q4
  };

  function InitializeGame(options) {
    return {
      pits: Array(PITS).fill(START),
      scores: { 1: 0, 2: 0 },
      currentPlayer: 1,
      status: 'active',
      winner: null,
      moveHistory: [],
      options: Object.assign({}, DEFAULT_OPTIONS, options || {})
    };
  }

  const clone = s => JSON.parse(JSON.stringify(s));
  const owner = i => (i < PER_SIDE ? 1 : 2);
  const sideOf = p => (p === 1 ? [0, 1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12, 13]);
  const other = p => (p === 1 ? 2 : 1);
  const step = dir => (dir === 'ccw' ? 1 : -1);
  const sideEmpty = (s, p) => sideOf(p).every(i => s.pits[i] === 0);

  // Returns the sequence of pits receiving stones (start pit included when lapped, per confirmed rule).
  function DistributeStones(pits, startingPit, stoneCount, dir) {
    const path = [];
    let i = startingPit;
    for (let n = 0; n < stoneCount; n++) {
      i = (i + step(dir) + PITS) % PITS;
      pits[i]++;
      path.push(i);
    }
    return path;
  }

  function feedsSide(s, pit, target) {
    const pits = s.pits.slice();
    const n = pits[pit]; pits[pit] = 0;
    return DistributeStones(pits, pit, n, s.options.direction).some(i => owner(i) === target);
  }

  // During play the score only grows through captures, so score > 0 means "has captured".
  const hasCaptured = (s, player) => s.scores[player] > 0;

  function GetLegalMoves(s, player) {
    if (s.status !== 'active') return [];
    let moves = sideOf(player).filter(i => s.pits[i] > 0);
    // A single stone may be moved only after the player has captured at least once.
    if (!hasCaptured(s, player)) moves = moves.filter(i => s.pits[i] > 1);
    const opp = other(player);
    if (sideEmpty(s, opp)) moves = moves.filter(i => feedsSide(s, i, opp));
    return moves;
  }

  function ValidateMove(s, player, pit) {
    if (s.status !== 'active') return { ok: false, reason: 'انتهت اللعبة' };
    if (player !== s.currentPlayer) return { ok: false, reason: 'ليس دورك' };
    if (owner(pit) !== player) return { ok: false, reason: 'لا يمكنك اختيار حفرة الخصم' };
    if (s.pits[pit] === 0) return { ok: false, reason: 'الحفرة فارغة' };
    if (s.pits[pit] === 1 && !hasCaptured(s, player)) return { ok: false, reason: 'لا يجوز تحريك حصاة واحدة قبل أن تأكل مرة واحدة على الأقل' };
    if (!GetLegalMoves(s, player).includes(pit)) return { ok: false, reason: 'يجب أن تُطعم جانب الخصم الفارغ' };
    return { ok: true };
  }

  // A pit is captured when it held 1 or 3 stones before the dropped stone, i.e. it now holds 2 or 4.
  // A single stone (landing in an empty pit) is never captured.
  const isCaptureCount = n => n === 2 || n === 4;
  function CheckCapture(s, landingPit) { return isCaptureCount(s.pits[landingPit]); }

  // Capture chain backward (opposite to sowing) from landing pit.
  function ExecuteCapture(s, landingPit, player) {
    const back = -step(s.options.direction);
    const captured = [];
    let i = landingPit;
    for (let k = 0; k < PITS; k++) {
      if (!isCaptureCount(s.pits[i])) break;
      captured.push({ pit: i, count: s.pits[i] });
      s.scores[player] += s.pits[i];
      s.pits[i] = 0;
      const next = i + back;
      if (!s.options.captureWrap && (next < 0 || next >= PITS)) break;
      i = (next + PITS) % PITS;
    }
    return captured;
  }

  function CheckGameEnd(s) {
    const total = s.pits.reduce((a, b) => a + b, 0);
    if (total === 0) return true;
    // If the current player has no allowed move, the turn passes to the opponent.
    // Exception: the opponent's side is empty and no move can feed it -> the game ends.
    for (let tries = 0; tries < 2; tries++) {
      const cur = s.currentPlayer, opp = other(cur);
      if (GetLegalMoves(s, cur).length > 0) return false;
      if (!sideEmpty(s, cur) && sideEmpty(s, opp)) return true; // cannot feed the empty side
      s.currentPlayer = opp; // own side empty, or only single stones before a first capture
    }
    return true; // neither player can move
  }

  function CalculateFinalScores(s) {
    if (s.options.remainingToOwner) {
      for (let i = 0; i < PITS; i++) { s.scores[owner(i)] += s.pits[i]; s.pits[i] = 0; }
    }
  }

  function DetermineWinner(s) {
    if (s.scores[1] > s.scores[2]) return 1;
    if (s.scores[2] > s.scores[1]) return 2;
    return 0; // draw
  }

  // Pure: returns { state, path, captured, landing }
  function ExecuteMove(state, player, pit) {
    const v = ValidateMove(state, player, pit);
    if (!v.ok) throw new Error(v.reason);
    const s = clone(state);
    const n = s.pits[pit]; s.pits[pit] = 0;
    const path = DistributeStones(s.pits, pit, n, s.options.direction);
    const landing = path[path.length - 1];
    const captured = CheckCapture(s, landing) ? ExecuteCapture(s, landing, player) : [];
    s.moveHistory.push({ player, pit, captured: captured.reduce((a, c) => a + c.count, 0) });
    if (!(captured.length && s.options.extraTurnOnCapture)) s.currentPlayer = other(player);
    if (CheckGameEnd(s)) {
      CalculateFinalScores(s);
      s.status = 'finished';
      s.winner = DetermineWinner(s);
    }
    return { state: s, path, captured, landing };
  }

  function nextPit(i, dir) { return (i + step(dir) + PITS) % PITS; }

  // A pit's count is hidden from the non-owner when its stones would pass beyond
  // the end of the viewer's (opponent's) side within one lap.
  function isHiddenFor(s, i, viewer) {
    if (owner(i) === viewer) return false;
    const ccw = s.options.direction === 'ccw';
    const last = ccw ? (viewer === 1 ? 6 : 13) : (viewer === 1 ? 0 : 7);
    const steps = ccw ? (last - i + PITS) % PITS : (i - last + PITS) % PITS;
    return s.pits[i] > steps;
  }

  // ---- Computer opponent ----
  function evaluate(s, me) { return s.scores[me] - s.scores[other(me)]; }
  function minimax(s, depth, me, alpha, beta) {
    if (depth === 0 || s.status !== 'active') {
      return evaluate(s, me) + (s.status === 'finished' ? (s.winner === me ? 1000 : s.winner === 0 ? 0 : -1000) : 0);
    }
    const moves = GetLegalMoves(s, s.currentPlayer);
    const maxing = s.currentPlayer === me;
    let best = maxing ? -Infinity : Infinity;
    for (const m of moves) {
      const r = ExecuteMove(s, s.currentPlayer, m).state;
      const val = minimax(r, depth - 1, me, alpha, beta);
      if (maxing) { best = Math.max(best, val); alpha = Math.max(alpha, val); }
      else { best = Math.min(best, val); beta = Math.min(beta, val); }
      if (beta <= alpha) break;
    }
    return best;
  }
  function ChooseComputerMove(s, level) {
    const me = s.currentPlayer;
    const moves = GetLegalMoves(s, me);
    if (!moves.length) return null;
    if (level === 'easy') return moves[Math.floor(Math.random() * moves.length)];
    const depth = level === 'hard' ? 5 : 1;
    let best = -Infinity, choices = [];
    for (const m of moves) {
      const val = minimax(ExecuteMove(s, me, m).state, depth - 1, me, -Infinity, Infinity);
      if (val > best) { best = val; choices = [m]; } else if (val === best) choices.push(m);
    }
    return choices[Math.floor(Math.random() * choices.length)];
  }

  const API = { PITS, PER_SIDE, DEFAULT_OPTIONS, InitializeGame, GetLegalMoves, ValidateMove, ExecuteMove,
    DistributeStones, CheckCapture, ExecuteCapture, CheckGameEnd, CalculateFinalScores, DetermineWinner,
    ChooseComputerMove, hasCaptured, nextPit, isHiddenFor, owner, other, sideOf, sideEmpty };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Mancala = API;
})(this);
