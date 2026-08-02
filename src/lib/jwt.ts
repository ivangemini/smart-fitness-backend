import {
  createHmac,
  createHash,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { Buffer } from 'node:buffer';

export type JwtType = 'access' | 'refresh';

export type JwtClaims = {
  typ: JwtType;
  sub: string;
  sid: string;
  did: string;
  jti: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
};

export type JwtCreateInput = {
  secret: string;
  type: JwtType;
  subject: string;
  sessionId: string;
  deviceId: string;
  issuer: string;
  audience: string;
  ttlSeconds: number;
  issuedAt?: number;
  tokenId?: string;
};

const base64UrlEncode = (value: string | Buffer): string =>
  Buffer.from(value).toString('base64url');
const base64UrlDecode = (value: string): Buffer =>
  Buffer.from(value, 'base64url');

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export const createJwt = ({
  secret,
  type,
  subject,
  sessionId,
  deviceId,
  issuer,
  audience,
  ttlSeconds,
  issuedAt = Math.floor(Date.now() / 1000),
  tokenId = randomUUID(),
}: JwtCreateInput): string => {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload: JwtClaims = {
    typ: type,
    sub: subject,
    sid: sessionId,
    did: deviceId,
    jti: tokenId,
    iat: issuedAt,
    exp: issuedAt + ttlSeconds,
    iss: issuer,
    aud: audience,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');

  return `${encodedHeader}.${encodedPayload}.${signature}`;
};

export const verifyJwt = (
  token: string,
  secret: string,
  expectedType?: JwtType,
): JwtClaims => {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT format');
  }

  const encodedHeader = parts[0]!;
  const encodedPayload = parts[1]!;
  const encodedSignature = parts[2]!;
  const expectedSignature = createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  const providedSignature = base64UrlDecode(encodedSignature);

  if (
    expectedSignature.length !== providedSignature.length ||
    !timingSafeEqual(expectedSignature, providedSignature)
  ) {
    throw new Error('Invalid JWT signature');
  }

  const header = JSON.parse(
    base64UrlDecode(encodedHeader).toString('utf8'),
  ) as { alg?: string; typ?: string };
  if (header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new Error('Invalid JWT header');
  }

  const payload = JSON.parse(
    base64UrlDecode(encodedPayload).toString('utf8'),
  ) as JwtClaims;
  if (expectedType && payload.typ !== expectedType) {
    throw new Error('Invalid JWT type');
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    throw new Error('JWT expired');
  }

  return payload;
};
