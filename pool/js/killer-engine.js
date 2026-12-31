"use strict";

/* ============================================================================
   KILLER / CUTTHROAT ENGINE (3-8 PLAYERS, IMMUTABLE ACTION STACK)
   ============================================================================ */

function computeKillerState(players, startingLives = 3, actions = []) {
  const list = (players || []).map(p => ({
    id: p.id,
    name: p.name,
    lives: startingLives,
    streak: 0,
    bestStreak: 0,
    pots: 0,
    misses: 0,
    eliminated: false
  }));

  let turnIdx = 0;
  const eliminationOrder = [];

  function findNextAlive(fromIdx) {
    const n = list.length;
    if (n === 0) return 0;
    for (let step = 1; step <= n; step++) {
      const idx = (fromIdx + step) % n;
      if (!list[idx].eliminated) return idx;
    }
    return fromIdx;
  }

  for (const act of (actions || [])) {
    const aliveCount = list.filter(p => !p.eliminated).length;
    if (aliveCount <= 1) break;

    const cur = list[turnIdx];
    if (!cur || cur.eliminated) {
      turnIdx = findNextAlive(turnIdx);
      continue;
    }

    if (act.type === "POT") {
      cur.pots += 1;
      cur.streak += 1;
      if (cur.streak > cur.bestStreak) cur.bestStreak = cur.streak;
      turnIdx = findNextAlive(turnIdx);
    } else if (act.type === "BONUS_POT") {
      cur.pots += 1;
      cur.streak += 1;
      if (cur.streak > cur.bestStreak) cur.bestStreak = cur.streak;
      cur.lives = Math.min(startingLives + 2, cur.lives + 1);
      turnIdx = findNextAlive(turnIdx);
    } else if (act.type === "MISS") {
      cur.misses += 1;
      cur.streak = 0;
      cur.lives = Math.max(0, cur.lives - 1);
      if (cur.lives === 0) {
        cur.eliminated = true;
        eliminationOrder.push(cur.id);
      }
      turnIdx = findNextAlive(turnIdx);
    }
  }

  const alive = list.filter(p => !p.eliminated);
  const finished = list.length >= 2 && alive.length === 1;
  return {
    players: list,
    activeIdx: turnIdx,
    eliminationOrder,
    aliveCount: alive.length,
    finished,
    winner: finished ? alive[0] : null,
    actionCount: (actions || []).length
  };
}
