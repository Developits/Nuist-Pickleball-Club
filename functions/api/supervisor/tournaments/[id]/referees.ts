import {
  onRequestAddReferee,
  onRequestListReferees,
} from "../../../../lib/tournamentDraw.ts";

export const onRequestGet = onRequestListReferees;
export const onRequestPost = onRequestAddReferee;
