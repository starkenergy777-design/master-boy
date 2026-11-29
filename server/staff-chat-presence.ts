interface Session { userId: string; createdAt: number }
export const STAFF_CABINET_PRESENCE_TTL_MS = 45_000;

// Presence is transient and tied to the existing authenticated session. No
// session tokens or presence history are persisted or returned to a client.
export class StaffCabinetPresence {
  private views = new Map<string, Map<string, number>>();
  update(token: string, viewId: string, visible: boolean, now = Date.now()) {
    for (const [sessionToken, views] of this.views) {
      for (const [id, seen] of views) if (now - seen >= STAFF_CABINET_PRESENCE_TTL_MS) views.delete(id);
      if (!views.size) this.views.delete(sessionToken);
    }
    const views = this.views.get(token) || new Map<string, number>();
    if (visible) {
      if (!views.has(viewId) && views.size >= 16) views.delete(views.keys().next().value!);
      views.set(viewId, now);
    } else views.delete(viewId);
    if (views.size) this.views.set(token, views); else this.views.delete(token);
  }
  onlineUsers(sessions: ReadonlyMap<string, Session>, sessionTtl: number, now = Date.now()): Set<string> {
    const online = new Set<string>();
    for (const [token, views] of this.views) {
      const session = sessions.get(token);
      if (!session || now - session.createdAt > sessionTtl) { this.views.delete(token); continue; }
      for (const [id, seen] of views) if (now - seen >= STAFF_CABINET_PRESENCE_TTL_MS) views.delete(id);
      if (views.size) online.add(session.userId); else this.views.delete(token);
    }
    return online;
  }
}
