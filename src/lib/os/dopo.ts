import "server-only";
import { after } from "next/server";
import { pushToGitHub } from "@/lib/os/github";
import { sendWaiting } from "@/lib/os/mail";
import { pushNotices, pushWaiting } from "@/lib/os/push";

/** Work that starts once the person already has the answer. One part that fails does not stop the others. */
const later = (...work: readonly (() => Promise<unknown>)[]) => after(async () => {
  for (const { status } of await Promise.allSettled(work.map((run) => run()))) {
    if (status === "rejected") console.error("[dvns-os] lavoro in secondo piano non riuscito");
  }
});

/** After every text or decision: the copy on GitHub and the notices on the phones. */
export const sendOut = () => later(pushToGitHub, pushNotices);
export const tellWaiting = (what: "approvazioni" | "segnalazioni") => later(() => sendWaiting(what), () => pushWaiting(what));
