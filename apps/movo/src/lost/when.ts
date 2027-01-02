/** "18:05", "yesterday at 18:05", "on 28 December at 18:05" */
export function whenSays(at: number, now = Date.now()): string {
  const d = new Date(at), day = (n: number) => new Date(n).setHours(0, 0, 0, 0), days = Math.round((day(now) - day(at)) / 86_400_000), time = `at ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  return days <= 0 ? time : days === 1 ? `yesterday ${time}` : `on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} ${time}`;
}
