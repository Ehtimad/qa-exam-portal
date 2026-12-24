"use client";

import { useState } from "react";

/** Shown in a student view opened by an admin: back to the admin account. */
export default function ReturnToAdmin() {
  const [busy, setBusy] = useState(false);
  async function back() {
    setBusy(true);
    const res = await fetch("/api/user/return-admin", { method: "POST" });
    if (res.ok) {
      const { token } = await res.json();
      window.location.href = `/auth/impersonate?token=${token}`;
    } else setBusy(false);
  }
  return (
    <button onClick={back} disabled={busy}
      className="text-xs bg-purple-600 text-white px-2.5 py-1 rounded-lg font-medium hover:bg-purple-700 self-start md:self-auto">
      {busy ? "..." : "← Admin-ə qayıt"}
    </button>
  );
}
