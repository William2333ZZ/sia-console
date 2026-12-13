// The one file in src/ that may hold Chinese (test/english.test.js lets nothing else through).
// These are the markers of the Kernel's older Chinese output, which the parsers still read. Interface text never goes here.

/** `sia inbox` as the Kernel printed it before 2026-12-13. Regex fragments are marked as such. */
export const ZH_INBOX = {
  itemHeadPattern: "【第 (\\d{1,9}) 项】",
  decidedHead: "分诊 Agent 直接决定了的",
  nothing: "没有等你处理的事。",
  run: "尝试",
  answer: "回答：sia answer",
  approve: "批准：sia accept",
  question: "问题",
  amendment: "请批准：修改已锁定的任务单",
  approval: "请批准：",
};
