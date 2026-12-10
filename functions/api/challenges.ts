import {
  onRequestCreateChallenge,
  onRequestListChallenges,
} from "../lib/challenges.ts";

export const onRequestGet = onRequestListChallenges;
export const onRequestPost = onRequestCreateChallenge;
