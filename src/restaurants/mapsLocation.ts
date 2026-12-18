const geoNumber = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;
export function coordinatesFromMapsLink(raw: unknown): [number, number] | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !['google.com', 'www.google.com', 'maps.google.com'].includes(url.hostname) ||
        (url.hostname !== 'maps.google.com' && !/^\/maps(?:\/|$)/u.test(url.pathname))) return null;
    const marked = url.pathname.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/u);
    const query = url.searchParams.get('query') || url.searchParams.get('q') || url.searchParams.get('destination');
    const path = url.pathname.match(/^\/maps\/place\/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\/|$)/u);
    const center = url.pathname.match(/\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/u);
    const queryPair = query?.trim().split(/\s*,\s*/u);
    const pair = marked ? marked.slice(1) : queryPair?.length===2&&queryPair.every(n=>geoNumber.test(n)) ? queryPair : path?.slice(1) ?? center?.slice(1);
    if (!pair || pair.length !== 2 || pair.some(n => !geoNumber.test(n))) return null;
    const [lat, lng] = pair.map(Number);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
  } catch { return null; }
}

