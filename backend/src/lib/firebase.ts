import crypto from "node:crypto";
import { HttpError, unauthorized } from "../common/errors.ts";

const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

export interface FirebaseTokenClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export type FirebaseTokenVerifier = (
  idToken: string,
) => Promise<FirebaseTokenClaims>;

type CertsLoader = () => Promise<Record<string, string>>;

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;

function parseMaxAgeMs(cacheControl: string | null): number {
  const match = cacheControl?.match(/max-age=(\d+)/i);
  const seconds = match ? Number(match[1]) : 300;
  return Math.max(seconds, 60) * 1000;
}

async function fetchGoogleCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) {
    throw new HttpError(502, "Failed to fetch Firebase signing certificates");
  }
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = certs;
  cachedCertsExpiresAt = now + parseMaxAgeMs(resp.headers.get("cache-control"));
  return certs;
}

function decodeJwtPart<T>(segment: string): T {
  const parsed: unknown = JSON.parse(
    Buffer.from(segment, "base64url").toString("utf8"),
  );
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid JWT segment");
  }
  return parsed as T;
}

/**
 * Verifies a Firebase Auth ID token using RS256 and Google's public x509 certificates.
 * Supports an injectable `certsLoader` for deterministic offline unit/integration tests.
 */
export function createFirebaseTokenVerifier(
  projectId: string | null,
  certsLoader?: CertsLoader,
): FirebaseTokenVerifier {
  return async function verifyFirebaseIdToken(
    idToken: string,
  ): Promise<FirebaseTokenClaims> {
    if (!projectId) {
      throw new HttpError(
        503,
        "Firebase Authentication is not configured on the server",
      );
    }

    const parts = idToken.split(".");
    if (parts.length !== 3) {
      throw unauthorized("Invalid Firebase ID token");
    }
    const [headerB64, payloadB64, signatureB64] = parts;

    let header: { alg?: unknown; kid?: unknown };
    let payload: Record<string, unknown>;
    try {
      header = decodeJwtPart(headerB64);
      payload = decodeJwtPart(payloadB64);
    } catch {
      throw unauthorized("Invalid Firebase ID token");
    }

    if (
      header.alg !== "RS256" ||
      typeof header.kid !== "string" ||
      !header.kid
    ) {
      throw unauthorized("Invalid Firebase token header");
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIssuer = `https://securetoken.google.com/${projectId}`;
    if (
      payload.aud !== projectId ||
      payload.iss !== expectedIssuer ||
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      payload.sub.length > 128 ||
      typeof payload.exp !== "number" ||
      payload.exp <= nowSec ||
      typeof payload.iat !== "number" ||
      payload.iat > nowSec + 300 ||
      typeof payload.auth_time !== "number" ||
      payload.auth_time > nowSec + 300
    ) {
      throw unauthorized("Invalid or expired Firebase ID token");
    }

    let certs = await (certsLoader ? certsLoader() : fetchGoogleCerts(false));
    let certPem = certs[header.kid];
    if (!certPem && !certsLoader) {
      certs = await fetchGoogleCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      throw unauthorized("Unknown Firebase signing key");
    }

    const sigValid = crypto.verify(
      "RSA-SHA256",
      Buffer.from(`${headerB64}.${payloadB64}`),
      certPem,
      Buffer.from(signatureB64, "base64url"),
    );
    if (!sigValid) {
      throw unauthorized("Invalid Firebase ID token signature");
    }

    const email =
      typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!email) {
      throw unauthorized("Firebase account must include an email address");
    }

    return {
      uid: payload.sub,
      email,
      emailVerified: Boolean(payload.email_verified),
      name: typeof payload.name === "string" ? payload.name.trim() : "",
    };
  };
}
