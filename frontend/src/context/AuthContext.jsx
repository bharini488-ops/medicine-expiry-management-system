import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authService } from "../services/authService";
import {
  clearAuthSession,
  getStoredOwner,
  getStoredTokens,
  saveAuthSession,
  updateStoredOwner,
} from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [owner, setOwner] = useState(() => getStoredOwner());
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getStoredTokens().access));
  const [initializing, setInitializing] = useState(true);

  const syncProfile = useCallback(async () => {
    const { access } = getStoredTokens();
    if (!access) {
      setIsAuthenticated(false);
      setOwner(null);
      setInitializing(false);
      return;
    }
    try {
      const profile = await authService.getProfile();
      setOwner(profile);
      updateStoredOwner(profile);
      setIsAuthenticated(true);
    } catch {
      clearAuthSession();
      setOwner(null);
      setIsAuthenticated(false);
    } finally {
      setInitializing(false);
    }
  }, []);

  useEffect(() => {
    syncProfile();
    const handleExpired = () => {
      setOwner(null);
      setIsAuthenticated(false);
    };
    window.addEventListener("medvault:session-expired", handleExpired);
    return () => window.removeEventListener("medvault:session-expired", handleExpired);
  }, [syncProfile]);

  const login = async ({ identifier, password, remember_me }) => {
    const data = await authService.login({ identifier, password, remember_me });
    saveAuthSession(data);
    setOwner(data.owner);
    setIsAuthenticated(true);
    return data;
  };

  const logout = async () => {
    const { refresh } = getStoredTokens();
    try {
      if (refresh) {
        await authService.logout(refresh);
      }
    } catch {
      // Ignore network/token errors during client logout
    } finally {
      clearAuthSession();
      setOwner(null);
      setIsAuthenticated(false);
    }
  };

  const refreshOwnerProfile = async () => {
    const profile = await authService.getProfile();
    setOwner(profile);
    updateStoredOwner(profile);
    return profile;
  };

  return (
    <AuthContext.Provider
      value={{
        owner,
        isAuthenticated,
        initializing,
        login,
        logout,
        refreshOwnerProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
