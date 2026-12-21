import type { Auth } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || "",
};

/** True when Firebase client config env vars are provided. */
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId,
);

let authPromise: Promise<Auth> | null = null;

async function getFirebaseAuth(): Promise<Auth> {
  if (!isFirebaseConfigured) {
    throw new Error(
      "Firebase is not configured yet. Copy .env.example to .env, add FIREBASE_PROJECT_ID and VITE_FIREBASE_* keys from Firebase Console, and restart npm run dev.",
    );
  }
  if (!authPromise) {
    authPromise = (async () => {
      const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
      ]);
      const app =
        getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
      return getAuth(app);
    })().catch((err) => {
      authPromise = null;
      throw err;
    });
  }
  return authPromise;
}

const HYBRID_FALLBACK_CODES = new Set([
  "auth/user-not-found",
  "auth/invalid-credential",
  "auth/wrong-password",
]);

/** Returns true when a Firebase email/password error should fall back to local/demo login. */
export function isFirebaseCredentialMiss(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    HYBRID_FALLBACK_CODES.has(String((err as { code?: unknown }).code))
  );
}

export async function firebaseSignInWithEmail(
  email: string,
  password: string,
): Promise<string> {
  const [auth, { signInWithEmailAndPassword }] = await Promise.all([
    getFirebaseAuth(),
    import("firebase/auth"),
  ]);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user.getIdToken();
}

export async function firebaseRegisterWithEmail(
  email: string,
  password: string,
  fullName: string,
): Promise<{ idToken: string; rollback: () => Promise<void> }> {
  const [auth, { createUserWithEmailAndPassword, updateProfile }] =
    await Promise.all([getFirebaseAuth(), import("firebase/auth")]);
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (fullName.trim()) {
    await updateProfile(cred.user, { displayName: fullName.trim() }).catch(
      () => {},
    );
  }
  const idToken = await cred.user.getIdToken(true);
  return {
    idToken,
    rollback: async () => {
      await cred.user.delete().catch(() => {});
    },
  };
}

export async function firebaseSignInWithGoogle(): Promise<string> {
  const [auth, { GoogleAuthProvider, signInWithPopup }] = await Promise.all([
    getFirebaseAuth(),
    import("firebase/auth"),
  ]);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  return cred.user.getIdToken();
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  const [auth, { sendPasswordResetEmail }] = await Promise.all([
    getFirebaseAuth(),
    import("firebase/auth"),
  ]);
  await sendPasswordResetEmail(auth, email);
}

export async function firebaseSignOut(): Promise<void> {
  if (!isFirebaseConfigured || !authPromise) return;
  const [auth, { signOut }] = await Promise.all([
    getFirebaseAuth(),
    import("firebase/auth"),
  ]);
  await signOut(auth);
}
