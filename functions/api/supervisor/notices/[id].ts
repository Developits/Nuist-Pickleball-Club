import {
  onRequestDeleteNoticeById,
  onRequestUpdateNotice,
} from "../../../lib/notices.ts";

export const onRequestPut = onRequestUpdateNotice;
export const onRequestDelete = onRequestDeleteNoticeById;
