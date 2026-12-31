"use strict";

/* ============================================================================
   SNOOKER FINITE STATE MACHINE (PURE & DETERMINISTIC)
   Backed by an immutable Action Stack so Undo is 100% bug-free across fouls,
   free balls, multi-red pots, clearance transitions, and re-spotted blacks.
   ============================================================================ */

const SNOOKER_BALLS = [
  { id: "RED",    name: "Red",    value: 1, css: "ball-red" },
  { id: "YELLOW", name: "Yellow", value: 2, css: "ball-yellow" },
  { id: "GREEN",  name: "Green",  value: 3, css: "ball-green" },
  { id: "BROWN",  name: "Brown",  value: 4, css: "ball-brown" },
  { id: "BLUE",   name: "Blue",   value: 5, css: "ball-blue" },
  { id: "PINK",   name: "Pink",   value: 6, css: "ball-pink" },
  { id: "BLACK",  name: "Black",  value: 7, css: "ball-black" }
];

const CLEARANCE_ORDER = ["YELLOW", "GREEN", "BROWN", "BLUE", "PINK", "BLACK"];
const BALL_VALUE_MAP = {
  RED: 1, YELLOW: 2, GREEN: 3, BROWN: 4, BLUE: 5, PINK: 6, BLACK: 7
};

function computeSnookerFrameState(startingReds = 15, startingPlayerIdx = 0, actions = []) {
  const state = {
    startingReds,
    startingPlayerIdx,
    scores: [0, 0],
    activePlayer: startingPlayerIdx,
    redsRemaining: startingReds,
    phase: startingReds > 0 ? "ON_RED" : "CLEARANCE", // ON_RED | ON_COLOR | CLEARANCE | RESPOTTED_BLACK | FRAME_OVER
    clearanceIndex: 0, // 0=Yellow .. 5=Black
    freeBallActive: false,
    currentBreak: 0,
    currentBreakBalls: [],
    breaks: [[], []],
    highBreaks: [0, 0],
    foulsConceded: [0, 0],
    neededSnookersEver: [false, false],
    winnerIdx: null,
    endedBy: null // "cleared" | "conceded" | "respotted_black"
  };

  function flushBreak(pIdx) {
    if (state.currentBreak > 0) {
      state.breaks[pIdx].push(state.currentBreak);
      if (state.currentBreak > state.highBreaks[pIdx]) {
        state.highBreaks[pIdx] = state.currentBreak;
      }
    }
    state.currentBreak = 0;
    state.currentBreakBalls = [];
  }

  function calcRemaining() {
    if (state.phase === "FRAME_OVER") return 0;
    if (state.phase === "RESPOTTED_BLACK") return 7;
    if (state.redsRemaining > 0) {
      const bonusColor = state.phase === "ON_COLOR" ? 7 : 0;
      const freeBonus = state.freeBallActive ? 8 : 0;
      return state.redsRemaining * 8 + 27 + bonusColor + freeBonus;
    }
    if (state.phase === "ON_COLOR") {
      // Just potted the final red, still on a nominated color before clearance
      return 27 + 7;
    }
    let sum = 0;
    for (let i = state.clearanceIndex; i < CLEARANCE_ORDER.length; i++) {
      sum += BALL_VALUE_MAP[CLEARANCE_ORDER[i]];
    }
    if (state.freeBallActive && state.clearanceIndex < CLEARANCE_ORDER.length) {
      sum += BALL_VALUE_MAP[CLEARANCE_ORDER[state.clearanceIndex]];
    }
    return sum;
  }

  function checkSnookersFlag() {
    const rem = calcRemaining();
    const diff = state.scores[0] - state.scores[1];
    if (diff > rem) state.neededSnookersEver[1] = true;
    if (-diff > rem) state.neededSnookersEver[0] = true;
  }

  for (const act of (actions || [])) {
    if (state.phase === "FRAME_OVER") break;
    const p = state.activePlayer;
    const opp = p === 0 ? 1 : 0;

    if (act.type === "POT") {
      const ball = act.ball;
      const val = BALL_VALUE_MAP[ball] || 0;
      if (!val) continue;

      if (state.phase === "RESPOTTED_BLACK") {
        if (ball !== "BLACK") continue;
        state.scores[p] += 7;
        state.currentBreak += 7;
        state.currentBreakBalls.push("BLACK");
        flushBreak(p);
        state.phase = "FRAME_OVER";
        state.winnerIdx = state.scores[0] >= state.scores[1] ? 0 : 1;
        state.endedBy = "respotted_black";
      } else if (state.freeBallActive) {
        // Free ball potted: counts as ball-on without removing it from table
        if (state.redsRemaining > 0) {
          state.scores[p] += 1;
          state.currentBreak += 1;
          state.currentBreakBalls.push(ball);
          state.freeBallActive = false;
          state.phase = "ON_COLOR";
        } else {
          const targetBall = CLEARANCE_ORDER[state.clearanceIndex] || "BLACK";
          const targetVal = BALL_VALUE_MAP[targetBall];
          state.scores[p] += targetVal;
          state.currentBreak += targetVal;
          state.currentBreakBalls.push(ball);
          state.freeBallActive = false;
          // Stay at same clearanceIndex because the real color is still on the table
        }
      } else if (state.phase === "ON_RED") {
        if (ball !== "RED" || state.redsRemaining <= 0) continue;
        state.scores[p] += 1;
        state.redsRemaining -= 1;
        state.currentBreak += 1;
        state.currentBreakBalls.push("RED");
        state.phase = "ON_COLOR";
      } else if (state.phase === "ON_COLOR") {
        if (ball === "RED") continue; // Strict ON_COLOR lock
        state.scores[p] += val;
        state.currentBreak += val;
        state.currentBreakBalls.push(ball);
        if (state.redsRemaining > 0) {
          state.phase = "ON_RED";
        } else {
          state.phase = "CLEARANCE";
          state.clearanceIndex = 0;
        }
      } else if (state.phase === "CLEARANCE") {
        const expected = CLEARANCE_ORDER[state.clearanceIndex];
        if (ball !== expected) continue;
        state.scores[p] += val;
        state.currentBreak += val;
        state.currentBreakBalls.push(ball);
        state.clearanceIndex += 1;
        if (state.clearanceIndex >= CLEARANCE_ORDER.length) {
          flushBreak(p);
          if (state.scores[0] === state.scores[1]) {
            state.phase = "RESPOTTED_BLACK";
          } else {
            state.phase = "FRAME_OVER";
            state.winnerIdx = state.scores[0] > state.scores[1] ? 0 : 1;
            state.endedBy = "cleared";
          }
        }
      }
      checkSnookersFlag();
    } else if (act.type === "MULTI_RED") {
      if (state.phase !== "ON_RED" || state.redsRemaining < 2) continue;
      const count = Math.min(Math.max(2, act.count || 2), state.redsRemaining);
      state.scores[p] += count;
      state.redsRemaining -= count;
      state.currentBreak += count;
      for (let i = 0; i < count; i++) state.currentBreakBalls.push("RED");
      state.freeBallActive = false;
      state.phase = "ON_COLOR";
      checkSnookersFlag();
    } else if (act.type === "END_TURN") {
      flushBreak(p);
      state.freeBallActive = false;
      if (state.phase === "ON_COLOR") {
        state.phase = state.redsRemaining > 0 ? "ON_RED" : "CLEARANCE";
      }
      state.activePlayer = opp;
      checkSnookersFlag();
    } else if (act.type === "FOUL") {
      const foulPts = Math.max(4, Math.min(7, act.points || 4));
      const redsLost = Math.min(state.redsRemaining, Math.max(0, act.redsPotted || 0));
      flushBreak(p);
      state.scores[opp] += foulPts;
      state.foulsConceded[p] += foulPts;
      state.redsRemaining -= redsLost;

      if (state.phase === "RESPOTTED_BLACK") {
        state.phase = "FRAME_OVER";
        state.winnerIdx = opp;
        state.endedBy = "respotted_black";
      } else {
        if (state.phase === "ON_COLOR") {
          state.phase = state.redsRemaining > 0 ? "ON_RED" : "CLEARANCE";
        } else if (state.phase === "ON_RED" && state.redsRemaining === 0) {
          state.phase = "CLEARANCE";
        }
        if (act.forceReplay) {
          state.activePlayer = p;
          state.freeBallActive = false;
        } else {
          state.activePlayer = opp;
          state.freeBallActive = !!act.freeBall;
        }
      }
      checkSnookersFlag();
    } else if (act.type === "CONCEDE") {
      flushBreak(p);
      const concededBy = typeof act.concededBy === "number" ? act.concededBy : p;
      state.phase = "FRAME_OVER";
      state.winnerIdx = concededBy === 0 ? 1 : 0;
      state.endedBy = "conceded";
    }
  }

  // Final derived table math
  const pointsRemaining = calcRemaining();
  const leadDiff = Math.abs(state.scores[0] - state.scores[1]);
  const leaderIdx = state.scores[0] === state.scores[1] ? -1 : (state.scores[0] > state.scores[1] ? 0 : 1);
  const snookersRequired = state.phase !== "FRAME_OVER" && leadDiff > pointsRemaining;
  const snookerPointsNeeded = snookersRequired ? (leadDiff - pointsRemaining) : 0;
  const snookersCount = snookersRequired ? Math.ceil(snookerPointsNeeded / 4) : 0;

  // Determine which balls are legally pottable right now
  const legalBalls = {};
  for (const b of SNOOKER_BALLS) legalBalls[b.id] = false;

  if (state.phase === "RESPOTTED_BLACK") {
    legalBalls.BLACK = true;
  } else if (state.freeBallActive && state.phase !== "FRAME_OVER") {
    for (const b of SNOOKER_BALLS) {
      if (b.id !== "RED") legalBalls[b.id] = true;
    }
  } else if (state.phase === "ON_RED") {
    if (state.redsRemaining > 0) legalBalls.RED = true;
  } else if (state.phase === "ON_COLOR") {
    for (const c of CLEARANCE_ORDER) legalBalls[c] = true;
  } else if (state.phase === "CLEARANCE") {
    const nextColor = CLEARANCE_ORDER[state.clearanceIndex];
    if (nextColor) legalBalls[nextColor] = true;
  }

  return {
    ...state,
    pointsRemaining,
    leadDiff,
    leaderIdx,
    snookersRequired,
    snookerPointsNeeded,
    snookersCount,
    legalBalls,
    actionCount: (actions || []).length
  };
}
