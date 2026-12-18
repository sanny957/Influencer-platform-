import { clearCache, fetchCached } from "./cache";

const TOKEN_KEY = "iop_jwt_token";

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: RazorpayResponse) => void | Promise<void>;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

let onUnauthorized: (() => void) | null = null;
let razorpayLoadPromise: Promise<boolean> | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

export const getToken = (): string | null => readStorage(TOKEN_KEY);
export const setToken = (token: string | null): void => {
  if (!token) clearCache();
  writeStorage(TOKEN_KEY, token);
};

export function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong";
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function authHeaders(
  extra?: HeadersInit,
  hasJsonBody = false,
): Record<string, string> {
  const token = getToken();
  return {
    ...(hasJsonBody ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((extra as Record<string, string>) || {}),
  };
}

function parseJsonSafe(text: string): Record<string, unknown> | null {
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const res = await fetch(path, {
    ...options,
    headers: authHeaders(options.headers, Boolean(options.body)),
  });
  const text = await res.text();
  const data = parseJsonSafe(text);

  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith("/api/auth/login")) {
      onUnauthorized?.();
    }
    const message =
      typeof data?.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  if (data === null) {
    throw new Error(`Invalid JSON response (${res.status})`);
  }
  return data as T;
}

export function apiCached<T>(path: string, ttlMs?: number): Promise<T> {
  return fetchCached(path, () => api<T>(path), ttlMs);
}

export async function downloadFile(
  path: string,
  filename: string,
): Promise<void> {
  const token = getToken();
  const res = await fetch(path, { headers: authHeaders() });
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    const data = parseJsonSafe(await res.text());
    const message =
      typeof data?.error === "string"
        ? data.error
        : `Download failed (${res.status})`;
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayLoadPromise) return razorpayLoadPromise;

  razorpayLoadPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => {
      script.remove();
      razorpayLoadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return razorpayLoadPromise;
}
