import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceToNextGame,
  applyRallyWinner,
  applyRallyWithAdvance,
  createMatchScoringState,
  currentGame,
  replayRallyWinners,
  scoreAnnouncement,
  serveInfo,
  type ScoringMatchConfig,
  type ScoringTeam,
} from "./scoring.ts";

const singles = (overrides: Partial<ScoringMatchConfig> = {}): ScoringMatchConfig => ({
  format: "singles",
  team1UserIds: [101],
  team2UserIds: [102],
  bestOfThree: false,
  firstServingTeam: 1,
  ...overrides,
});

const doubles = (overrides: Partial<ScoringMatchConfig> = {}): ScoringMatchConfig => ({
  format: "doubles",
  team1UserIds: [101, 102],
  team2UserIds: [201, 202],
  bestOfThree: false,
  firstServingTeam: 1,
  ...overrides,
});

function play(
  config: ScoringMatchConfig,
  winners: ScoringTeam[],
) {
  let state = createMatchScoringState(config);
  for (const w of winners) state = applyRallyWithAdvance(state, w);
  return state;
}

test("singles: only the serving team scores; side-out switches server", () => {
  let state = createMatchScoringState(singles());
  assert.deepEqual(serveInfo(state), {
    team: 1,
    playerIndex: 0,
    playerUserId: 101,
    serverNumber: 1,
  });

  state = applyRallyWinner(state, 1);
  assert.deepEqual(currentGame(state).scores, [1, 0]);
  assert.equal(serveInfo(state).team, 1);

  // Receiving team wins the rally: no point, serve switches (side-out).
  state = applyRallyWinner(state, 2);
  assert.deepEqual(currentGame(state).scores, [1, 0]);
  assert.equal(serveInfo(state).team, 2);

  state = applyRallyWinner(state, 2);
  assert.deepEqual(currentGame(state).scores, [1, 1]);
  assert.deepEqual(scoreAnnouncement(state), [1, 1]);
});

test("singles: first serving team is honored", () => {
  const state = createMatchScoringState(singles({ firstServingTeam: 2 }));
  assert.equal(serveInfo(state).playerUserId, 102);
  assert.deepEqual(scoreAnnouncement(state), [0, 0]);
});

test("singles: game ends at 11 with a 2-point lead, including deuce", () => {
  // Reach 10-10: win a point for a team (side-out first if they are receiving).
  let state = createMatchScoringState(singles());
  const winPointFor = (team: ScoringTeam) => {
    if (serveInfo(state).team !== team) {
      state = applyRallyWinner(state, team); // side-out, no point
    }
    state = applyRallyWinner(state, team); // serving team scores
  };
  for (let i = 0; i < 5; i++) {
    winPointFor(1);
    winPointFor(1);
    winPointFor(2);
    winPointFor(2);
  }
  assert.deepEqual(currentGame(state).scores, [10, 10]);
  assert.equal(currentGame(state).winner, null);

  const serving = serveInfo(state).team;
  state = applyRallyWinner(state, serving);
  assert.deepEqual(
    currentGame(state).scores,
    serving === 1 ? [11, 10] : [10, 11],
  );
  assert.equal(currentGame(state).winner, null); // deuce: one-point lead is not enough

  state = applyRallyWinner(state, serving);
  assert.deepEqual(
    currentGame(state).scores,
    serving === 1 ? [12, 10] : [10, 12],
  );
  assert.equal(currentGame(state).winner, serving);
  assert.equal(state.winner, serving);
  assert.equal(state.complete, true);
  assert.throws(() => applyRallyWinner(state, 1), /complete/);
});

test("doubles: starts on the second server (0-0-2) and progresses first→second→side-out", () => {
  let state = createMatchScoringState(doubles());
  // Team 1's second server is their second-listed player.
  assert.deepEqual(serveInfo(state), {
    team: 1,
    playerIndex: 1,
    playerUserId: 102,
    serverNumber: 2,
  });
  assert.deepEqual(scoreAnnouncement(state), [0, 0, 2]);

  // Serve won: point, same server.
  state = applyRallyWinner(state, 1);
  assert.deepEqual(currentGame(state).scores, [1, 0]);
  assert.equal(serveInfo(state).playerUserId, 102);

  // Serve lost with second server: side-out to team 2's FIRST server.
  state = applyRallyWinner(state, 2);
  assert.deepEqual(serveInfo(state), {
    team: 2,
    playerIndex: 0,
    playerUserId: 201,
    serverNumber: 1,
  });
  assert.deepEqual(scoreAnnouncement(state), [0, 1, 1]);

  // First server loses: partner (second server) takes over, same team.
  state = applyRallyWinner(state, 1);
  assert.equal(serveInfo(state).playerUserId, 202);
  assert.equal(serveInfo(state).team, 2);
  assert.deepEqual(currentGame(state).scores, [1, 0]);

  // Second server loses (receiving team wins the rally): side-out to
  // team 1's FIRST server, scores unchanged.
  state = applyRallyWinner(state, 1);
  assert.deepEqual(serveInfo(state), {
    team: 1,
    playerIndex: 0,
    playerUserId: 101,
    serverNumber: 1,
  });
  assert.deepEqual(currentGame(state).scores, [1, 0]);
});

test("best-of-3: game locks, advance starts the winner serving, match ends at 2 games", () => {
  const config = singles({ bestOfThree: true });
  let state = play(config, Array<ScoringTeam>(11).fill(1));
  assert.equal(currentGame(state).winner, 1);
  assert.deepEqual(state.gamesWon, [1, 0]);
  assert.equal(state.complete, false);

  // Cannot play into a locked game without advancing.
  assert.throws(() => applyRallyWinner(state, 1), /advance/);

  state = advanceToNextGame(state);
  assert.equal(state.currentGameIndex, 1);
  assert.deepEqual(currentGame(state).scores, [0, 0]);
  assert.equal(serveInfo(state).team, 1); // previous game winner serves first

  // Team 2 takes game 2, then game 3 (and the match).
  let live = createMatchScoringState(config);
  for (const w of Array<ScoringTeam>(11).fill(1)) live = applyRallyWithAdvance(live, w);
  live = advanceToNextGame(live);
  // 12 rally wins: the first is the side-out (no point), then 11 serving points.
  for (const w of Array<ScoringTeam>(12).fill(2)) live = applyRallyWinner(live, w);
  assert.deepEqual(live.gamesWon, [1, 1]);
  assert.equal(currentGame(live).winner, 2);

  live = advanceToNextGame(live);
  assert.equal(serveInfo(live).team, 2);
  for (const w of Array<ScoringTeam>(11).fill(2)) live = applyRallyWinner(live, w);
  assert.equal(live.winner, 2);
  assert.equal(live.complete, true);
  assert.throws(() => advanceToNextGame(live), /complete/);
  assert.throws(() => applyRallyWithAdvance(live, 1), /complete/);
});

test("replay equals step-by-step play and inputs are never mutated", () => {
  const config = doubles({ bestOfThree: true });
  const rallies: ScoringTeam[] = [
    1, 1, 2, 1, 2, 2, 1, 2, 1, 1, 2, 2, 2, 1, 1, 1, 1,
  ];
  const initial = createMatchScoringState(config);
  const snapshot = JSON.stringify(initial);

  let stepped = initial;
  for (const w of rallies) stepped = applyRallyWithAdvance(stepped, w);
  const replayed = replayRallyWinners(config, rallies);

  assert.deepEqual(replayed, stepped);
  assert.equal(JSON.stringify(initial), snapshot);
});

test("applyRallyWinner does not mutate the input state", () => {
  const state = createMatchScoringState(doubles());
  const next = applyRallyWinner(state, 2);
  assert.deepEqual(currentGame(state).scores, [0, 0]);
  assert.equal(serveInfo(state).playerUserId, 102);
  assert.notEqual(next, state);
});

test("invalid configs and rallies throw", () => {
  assert.throws(
    () => createMatchScoringState(singles({ team1UserIds: [101, 102] })),
    /exactly 1/,
  );
  assert.throws(
    () => createMatchScoringState(doubles({ team2UserIds: [201] })),
    /exactly 2/,
  );
  assert.throws(
    () =>
      createMatchScoringState(
        doubles({ team2UserIds: [102, 202] }),
      ),
    /distinct/,
  );
  assert.throws(
    () => createMatchScoringState(singles({ firstServingTeam: 3 as never })),
    /First serving team/,
  );
  const state = createMatchScoringState(singles());
  assert.throws(() => applyRallyWinner(state, 3 as never), /team 1 or team 2/);
  assert.throws(() => advanceToNextGame(state), /not complete/);
});
