/** When a shift ends, as a time today or a weekday and time beyond it. */
export function untilOf(iso: string): string {
  const end = new Date(iso);
  const time = end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (end.toDateString() === new Date().toDateString()) return `until ${time}`;
  return `until ${end.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
}
