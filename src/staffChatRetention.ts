export interface StaffChatWindow { cycle: string; resetAt: string; serverNow: string }
export interface StaffChatDeadline { cycle: string; deadline: number }

// Use the server's remaining duration and a monotonic client clock. Delayed or
// out-of-order responses must never restore an expired conversation.
export function acceptStaffChatWindow(current: StaffChatDeadline | null, incoming: StaffChatWindow, now: number): StaffChatDeadline | null {
  if (!/^[1-9][0-9]*$/.test(incoming.cycle)) return null;
  if (current && BigInt(incoming.cycle) < BigInt(current.cycle)) return null;
  const remaining = Date.parse(incoming.resetAt) - Date.parse(incoming.serverNow);
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  const deadline = current?.cycle === incoming.cycle ? Math.min(current.deadline, now + remaining) : now + remaining;
  return deadline > now ? { cycle: incoming.cycle, deadline } : null;
}
