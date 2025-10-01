export function addMonths(date: Date, months: number) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}
export function parseDurationToExpiry(start: Date, duration?: string | null): Date | null {
  if (!duration) return null;
  // поддержка "6 мес.", "6M", "6мес", "3мес.", "3M"
  const m = String(duration).match(/(\d+)\s*(?:m|ме|мес)/i) || String(duration).match(/(\d+)\s*$/);
  if (!m) return null;
  const months = parseInt(m[1], 10);
  if (!Number.isFinite(months) || months <= 0) return null;
  return addMonths(start, months);
}
export function formatRemaining(until?: Date | null) {
  if (!until) return "-";
  const ms = +until - Date.now();
  if (ms <= 0) return "истекло";
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  return `${d}д ${h}ч`;
}
