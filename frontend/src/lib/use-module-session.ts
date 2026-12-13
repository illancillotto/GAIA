"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { clearStoredAccessToken, getStoredAccessToken } from "@/lib/auth";
import { getCurrentUser, getMyPermissions, isAuthError, SESSION_BOOTSTRAP_TIMEOUT_MS } from "@/lib/api";
import type { CurrentUser } from "@/types/api";

/**
 * Session bootstrap shared by the module pages (Rete, Operazioni, Utenze):
 * reads the stored token, loads user and permissions, redirects to /login when
 * the token is missing or rejected.
 */
export function useModuleSession() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [grantedSectionKeys, setGrantedSectionKeys] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    async function loadSession() {
      const accessToken = getStoredAccessToken();

      if (!accessToken) {
        setToken(null);
        setCurrentUser(null);
        setGrantedSectionKeys([]);
        setLoadError(null);
        setIsCheckingSession(false);
        router.replace("/login");
        return;
      }

      try {
        const [user, permissionSummary] = await Promise.all([
          getCurrentUser(accessToken, { timeoutMs: SESSION_BOOTSTRAP_TIMEOUT_MS }),
          getMyPermissions(accessToken, { timeoutMs: SESSION_BOOTSTRAP_TIMEOUT_MS }),
        ]);
        setToken(accessToken);
        setCurrentUser(user);
        setGrantedSectionKeys(permissionSummary.granted_keys);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Errore imprevisto");
        if (isAuthError(error)) {
          clearStoredAccessToken();
          setCurrentUser(null);
          setGrantedSectionKeys([]);
          router.replace("/login");
        }
      } finally {
        setIsCheckingSession(false);
      }
    }

    void loadSession();
  }, [router]);

  function logout(): void {
    clearStoredAccessToken();
    setToken(null);
    setCurrentUser(null);
    setGrantedSectionKeys([]);
    router.replace("/login");
  }

  return { token, currentUser, grantedSectionKeys, loadError, isCheckingSession, logout };
}
