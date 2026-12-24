import Pusher from "pusher";

const configured = !!(process.env.PUSHER_APP_ID && process.env.PUSHER_KEY && process.env.PUSHER_SECRET && process.env.PUSHER_CLUSTER);

const real = new Pusher({
  appId:   process.env.PUSHER_APP_ID ?? "",
  key:     process.env.PUSHER_KEY ?? "",
  secret:  process.env.PUSHER_SECRET ?? "",
  cluster: process.env.PUSHER_CLUSTER ?? "eu",
  useTLS:  true,
});

// Live updates are extra: a missing key (local development) or a Pusher outage
// must not fail the request after the message or notification is already saved.
export const pusher = {
  async trigger(...args: Parameters<Pusher["trigger"]>) {
    if (!configured) return;
    try { await real.trigger(...args); } catch (e) { console.error("[pusher]", e); }
  },
  authorizeChannel: (...args: Parameters<Pusher["authorizeChannel"]>) => real.authorizeChannel(...args),
};
