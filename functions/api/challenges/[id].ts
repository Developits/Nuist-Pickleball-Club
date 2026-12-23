import {
  onRequestDeleteChallenge,
  onRequestGetChallenge,
  onRequestUpdateChallenge,
} from "../../lib/challenges.ts";

export const onRequestGet = onRequestGetChallenge;
export const onRequestPut = onRequestUpdateChallenge;
export const onRequestDelete = onRequestDeleteChallenge;
