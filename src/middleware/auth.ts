import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import { verifyLocalJwtToken } from '../server/securityService.ts';
import { hasMinimumRole, type SecurityRole } from '../utils/securityCore.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken & { role?: SecurityRole; authProvider?: 'firebase' | 'local-jwt' };
}

async function resolveBearerUser(token: string): Promise<AuthRequest['user'] | null> {
  // 1. Fast local HS256 JWT check (works 100% offline without external auth calls)
  const localClaims = verifyLocalJwtToken(token);
  if (localClaims) {
    return {
      uid: localClaims.sub,
      email: localClaims.email,
      name: localClaims.displayName,
      role: localClaims.role,
      authProvider: 'local-jwt',
      aud: 'bharat-ai-local',
      auth_time: localClaims.iat,
      exp: localClaims.exp,
      iat: localClaims.iat,
      iss: localClaims.iss,
      sub: localClaims.sub,
      firebase: { identities: {}, sign_in_provider: 'custom' },
    } as AuthRequest['user'];
  }

  // 2. Firebase ID token verification
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@users.bharat.ai`,
      typeof decoded.name === 'string' ? decoded.name : ''
    );
    return {
      ...decoded,
      role: ((dbUser?.role as SecurityRole) || 'member'),
      authProvider: 'firebase',
    };
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Sign in to access this resource.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  const resolved = await resolveBearerUser(token);
  if (!resolved) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return;
  }

  req.user = resolved;
  next();
};

export const optionalAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }

  const resolved = await resolveBearerUser(token);
  if (!resolved) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return;
  }

  req.user = resolved;
  next();
};

export function requireRole(minRole: SecurityRole) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role: SecurityRole = req.user?.role || 'member';
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasMinimumRole(role, minRole)) {
      res.status(403).json({ error: `Requires ${minRole} role or higher.` });
      return;
    }
    next();
  };
}
