import {
  onRequestCreateTournament,
  onRequestListSupervisorTournaments,
} from "../../lib/tournaments.ts";

export const onRequestGet = onRequestListSupervisorTournaments;
export const onRequestPost = onRequestCreateTournament;
