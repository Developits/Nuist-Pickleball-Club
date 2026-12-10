/**
 * Traditional side-out scoring state machine (PRD §6.4, ARCHITECTURE §4.2).
 *
 * Pure and immutable: applying a rally returns a new state. Only the
 * serving team scores. Doubles servers progress first → second server on
 * a lost rally; losing with the second server is a side-out. A game is
 * won at ≥11 with a 2-point lead; best-of-3 matches go to the first team
 * with 2 games. Following traditional play, the first server of a game
 * (and of each subsequent game, served by the previous game's winner) is
 * the team's SECOND server in doubles (the familiar 0-0-2 start).
 */
export type ScoringTeam = 1 | 2;
export type ScoringFormat = "singles" | "doubles";

export interface ScoringMatchConfig {
  format: ScoringFormat;
  team1UserIds: number[];
  team2UserIds: number[];
  bestOfThree: boolean;
  firstServingTeam: ScoringTeam;
}

export interface GameState {
  scores: [number, number];
  servingTeam: ScoringTeam;
  serverIndex: number;
  winner: ScoringTeam | null;
  rallyCount: number;
}

export interface MatchScoringState {
  format: ScoringFormat;
  bestOfThree: boolean;
  team1UserIds: number[];
  team2UserIds: number[];
  games: GameState[];
  currentGameIndex: number;
  gamesWon: [number, number];
  winner: ScoringTeam | null;
  complete: boolean;
}

function otherTeam(team: ScoringTeam): ScoringTeam {
  return team === 1 ? 2 : 1;
}

function validateConfig(config: ScoringMatchConfig): void {
  if (config.format !== "singles" && config.format !== "doubles") {
    throw new Error("Format must be 'singles' or 'doubles'.");
  }
  if (config.firstServingTeam !== 1 && config.firstServingTeam !== 2) {
    throw new Error("First serving team must be 1 or 2.");
  }
  const expected = config.format === "singles" ? 1 : 2;
  for (const [label, ids] of [
    ["team1", config.team1UserIds],
    ["team2", config.team2UserIds],
  ] as const) {
    if (!Array.isArray(ids) || ids.length !== expected) {
      throw new Error(`${label} requires exactly ${expected} player(s).`);
    }
    for (const id of ids) {
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Player user ids must be positive integers.");
      }
    }
  }
  const all = [...config.team1UserIds, ...config.team2UserIds];
  if (new Set(all).size !== all.length) {
    throw new Error("Players in a match must be distinct.");
  }
}

function initialGame(
  format: ScoringFormat,
  servingTeam: ScoringTeam,
): GameState {
  return {
    scores: [0, 0],
    servingTeam,
    // Traditional start: the second server serves first in doubles.
    serverIndex: format === "doubles" ? 1 : 0,
    winner: null,
    rallyCount: 0,
  };
}

export function createMatchScoringState(
  config: ScoringMatchConfig,
): MatchScoringState {
  validateConfig(config);
  return {
    format: config.format,
    bestOfThree: config.bestOfThree,
    team1UserIds: [...config.team1UserIds],
    team2UserIds: [...config.team2UserIds],
    games: [initialGame(config.format, config.firstServingTeam)],
    currentGameIndex: 0,
    gamesWon: [0, 0],
    winner: null,
    complete: false,
  };
}

export function currentGame(state: MatchScoringState): GameState {
  return state.games[state.currentGameIndex];
}

function cloneState(state: MatchScoringState): MatchScoringState {
  return {
    ...state,
    gamesWon: [...state.gamesWon] as [number, number],
    games: state.games.map((g) => ({
      ...g,
      scores: [...g.scores] as [number, number],
    })),
  };
}

export function applyRallyWinner(
  state: MatchScoringState,
  rallyWinner: ScoringTeam,
): MatchScoringState {
  if (rallyWinner !== 1 && rallyWinner !== 2) {
    throw new Error("Rally winner must be team 1 or team 2.");
  }
  if (state.winner !== null || state.complete) {
    throw new Error("Match is complete.");
  }
  const game = currentGame(state);
  if (game.winner !== null) {
    throw new Error("Current game is complete; advance to the next game.");
  }

  const next = cloneState(state);
  const nextGame = next.games[next.currentGameIndex];
  nextGame.rallyCount += 1;

  if (rallyWinner === nextGame.servingTeam) {
    nextGame.scores[nextGame.servingTeam - 1] += 1;
  } else if (state.format === "singles") {
    nextGame.servingTeam = otherTeam(nextGame.servingTeam);
  } else if (nextGame.serverIndex === 0) {
    nextGame.serverIndex = 1;
  } else {
    nextGame.servingTeam = otherTeam(nextGame.servingTeam);
    nextGame.serverIndex = 0;
  }

  const [s1, s2] = nextGame.scores;
  let gameWinner: ScoringTeam | null = null;
  if (s1 >= 11 && s1 - s2 >= 2) gameWinner = 1;
  else if (s2 >= 11 && s2 - s1 >= 2) gameWinner = 2;

  if (gameWinner !== null) {
    nextGame.winner = gameWinner;
    next.gamesWon[gameWinner - 1] += 1;
    if (!next.bestOfThree || next.gamesWon[gameWinner - 1] >= 2) {
      next.winner = gameWinner;
      next.complete = true;
    }
  }
  return next;
}

export function advanceToNextGame(
  state: MatchScoringState,
): MatchScoringState {
  if (state.winner !== null || state.complete) {
    throw new Error("Match is complete.");
  }
  const game = currentGame(state);
  if (game.winner === null) {
    throw new Error("Current game is not complete.");
  }
  const next = cloneState(state);
  next.games.push(initialGame(next.format, game.winner));
  next.currentGameIndex = next.games.length - 1;
  return next;
}

/** Apply a rally, advancing past a finished game first when needed. */
export function applyRallyWithAdvance(
  state: MatchScoringState,
  rallyWinner: ScoringTeam,
): MatchScoringState {
  const ready =
    currentGame(state).winner !== null && !state.complete
      ? advanceToNextGame(state)
      : state;
  return applyRallyWinner(ready, rallyWinner);
}

export function replayRallyWinners(
  config: ScoringMatchConfig,
  rallyWinners: readonly ScoringTeam[],
): MatchScoringState {
  let state = createMatchScoringState(config);
  for (const winner of rallyWinners) {
    state = applyRallyWithAdvance(state, winner);
  }
  return state;
}

export function serveInfo(state: MatchScoringState): {
  team: ScoringTeam;
  playerIndex: number;
  playerUserId: number;
  serverNumber: number;
} {
  const game = currentGame(state);
  const ids = game.servingTeam === 1 ? state.team1UserIds : state.team2UserIds;
  return {
    team: game.servingTeam,
    playerIndex: game.serverIndex,
    playerUserId: ids[game.serverIndex],
    serverNumber: game.serverIndex + 1,
  };
}

/** Traditional announcement from the serving team's perspective. */
export function scoreAnnouncement(
  state: MatchScoringState,
): [number, number] | [number, number, number] {
  const game = currentGame(state);
  const servingScore = game.scores[game.servingTeam - 1];
  const receivingScore = game.scores[otherTeam(game.servingTeam) - 1];
  if (state.format === "singles") {
    return [servingScore, receivingScore];
  }
  return [servingScore, receivingScore, game.serverIndex + 1];
}
