import type {Request, RequestHandler, Response} from 'express';

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const browserHeader = 'X-Master-Boy-Browser';
const cookieName = () => process.env.NODE_ENV === 'production' ? '__Host-mb_session' : 'mb_dev_session';
const browserRequest = (req: Request) => req.get(browserHeader) === 'session-v1';
const cookieOptions = () => ({
  httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/',
});

function sameOrigin(req: Request): boolean {
  const site = req.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin') return false;
  const origin = req.get('Origin');
  if (origin) {
    const protocol = process.env.NODE_ENV === 'production' ? 'https' : req.protocol;
    if (origin !== protocol + '://' + req.get('Host')) return false;
  }
  // Same-origin browser fetch supplies Fetch Metadata or Origin for writes.
  // Treat neither a Cookie nor a form navigational request as authorization.
  return ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !!(site || origin);
}

export const validateBrowserSessionRequest: RequestHandler = (req, res, next) => {
  if (browserRequest(req) && !sameOrigin(req)) {
    res.locals.runtimeSnapshotHandled = true;
    res.set('Cache-Control', 'no-store').status(403).json({code: 'INVALID_BROWSER_ORIGIN'});
    return;
  }
  next();
};

export function sessionCredential(req: Request): string | undefined {
  const auth = req.get('Authorization');
  if (auth !== undefined) return auth.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
  if (!browserRequest(req) || !sameOrigin(req)) return undefined;
  const prefix = cookieName() + '=';
  const entries = (req.get('Cookie') || '').split(';').map(entry => entry.trim()).filter(entry => entry.startsWith(prefix));
  if (entries.length !== 1) return undefined;
  const token = entries[0].slice(prefix.length);
  return /^mb_sess_[a-f0-9]{48}$/.test(token) ? token : undefined;
}

export function issueSession(req: Request, res: Response, sessionToken: string) {
  res.set('Cache-Control', 'no-store');
  if (!browserRequest(req)) return {sessionToken, token: sessionToken};
  res.cookie(cookieName(), sessionToken, {...cookieOptions(), maxAge: SESSION_TTL_MS});
  return {sessionEstablished: true};
}

export function clearBrowserSession(req: Request, res: Response): void {
  if (browserRequest(req) && sameOrigin(req)) res.clearCookie(cookieName(), cookieOptions());
  res.set('Cache-Control', 'no-store');
}
