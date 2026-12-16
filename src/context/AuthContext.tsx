import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthSession, LocalUser, SqlDialect } from '../types/schema';
import {
  generateId,
  getUserByEmail,
  getUserById,
  hashPassword,
  localSessionStorage,
  saveUser,
  seedStarterWorkspaceForUser,
} from '../lib/storage';

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  organization: string;
  defaultDialect: SqlDialect;
}

interface UpdateProfileInput {
  name: string;
  organization: string;
  role: string;
  defaultDialect: SqlDialect;
  newPassword?: string;
}

interface AuthContextValue {
  user: LocalUser | null;
  session: AuthSession | null;
  isLoading: boolean;
  sessionExpiredMessage: string | null;
  clearSessionExpiredMessage: () => void;
  login: (email: string, password: string) => Promise<void>;
  loginDemo: () => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
  renewSession: () => void;
  updateProfile: (input: UpdateProfileInput) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_EMAIL = 'architect@dataarchitect.local';
const DEMO_PASS = 'Architect2026!';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LocalUser | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  const clearSessionExpiredMessage = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const inspected = localSessionStorage.inspectSession();
      if (inspected.expired && active) {
        setSessionExpiredMessage('Your local studio session expired. Please sign in again to continue.');
      }
      if (inspected.session) {
        const found = await getUserById(inspected.session.userId);
        if (active && found) {
          setUser(found);
          setSession(inspected.session);
        } else if (active) {
          localSessionStorage.clearSession();
        }
      }
      if (active) setIsLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Active session expiry enforcement (timer + window focus/visibility)
  useEffect(() => {
    if (!user) return;

    const verifySessionStillValid = () => {
      const inspected = localSessionStorage.inspectSession();
      if (!inspected.session) {
        setUser(null);
