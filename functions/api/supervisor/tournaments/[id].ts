import {
  onRequestDeleteTournament,
  onRequestGetSupervisorTournament,
  onRequestUpdateTournament,
} from "../../../lib/tournaments.ts";

export const onRequestGet = onRequestGetSupervisorTournament;
export const onRequestPut = onRequestUpdateTournament;
export const onRequestDelete = onRequestDeleteTournament;
