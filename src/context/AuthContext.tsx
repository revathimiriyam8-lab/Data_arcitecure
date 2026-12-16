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
        setSession(null);
        setSessionExpiredMessage(
          inspected.expired
            ? 'Your local studio session expired. Please sign in again to continue.'
            : 'Your local session ended. Please sign in again.'
        );
      }
    };

    const intervalId = window.setInterval(verifySessionStillValid, 15000);
    window.addEventListener('focus', verifySessionStillValid);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') verifySessionStillValid();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', verifySessionStillValid);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user]);

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Enter a valid email address.');
    }
    if (!password || password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const found = await getUserByEmail(cleanEmail);
    if (!found) {
      throw new Error('No local account matches that email. Register first or use the Demo Workspace.');
    }

    const hash = await hashPassword(password);
    if (found.passwordHash !== hash) {
      throw new Error('Incorrect password for this local account.');
    }

    const nextSession = localSessionStorage.setSession(found.id);
    await seedStarterWorkspaceForUser(found.id, found.defaultDialect);
    setSessionExpiredMessage(null);
    setSession(nextSession);
    setUser(found);
  };

  const loginDemo = async () => {
    let demoUser = await getUserByEmail(DEMO_EMAIL);
    if (!demoUser) {
      const now = new Date().toISOString();
      demoUser = {
        id: 'user-demo-architect',
        name: 'Elena Vance',
        email: DEMO_EMAIL,
        passwordHash: await hashPassword(DEMO_PASS),
        role: 'Principal Data Architect',
        organization: 'DataArchitect Studio Demo',
        defaultDialect: 'postgresql',
        createdAt: now,
        updatedAt: now,
      };
      await saveUser(demoUser);
    }
    const nextSession = localSessionStorage.setSession(demoUser.id);
    await seedStarterWorkspaceForUser(demoUser.id, demoUser.defaultDialect);
    setSessionExpiredMessage(null);
    setSession(nextSession);
    setUser(demoUser);
  };

  const register = async (input: RegisterInput) => {
    const cleanName = input.name.trim();
    const cleanEmail = input.email.trim().toLowerCase();

    if (cleanName.length < 2) {
      throw new Error('Full name must be at least 2 characters.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Enter a valid email address.');
    }
    if (input.password.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }

    const existing = await getUserByEmail(cleanEmail);
    if (existing) {
      throw new Error('A local account with this email already exists in this browser.');
    }

    const now = new Date().toISOString();
    const newUser: LocalUser = {
      id: generateId('usr'),
      name: cleanName,
      email: cleanEmail,
      passwordHash: await hashPassword(input.password),
      role: 'Data Architect',
      organization: input.organization.trim() || 'Independent Studio',
      defaultDialect: input.defaultDialect || 'postgresql',
      createdAt: now,
      updatedAt: now,
    };

    await saveUser(newUser);
    const nextSession = localSessionStorage.setSession(newUser.id);
    await seedStarterWorkspaceForUser(newUser.id, newUser.defaultDialect);
    setSessionExpiredMessage(null);
    setSession(nextSession);
    setUser(newUser);
  };

  const logout = () => {
    localSessionStorage.clearSession();
    setSessionExpiredMessage(null);
    setSession(null);
    setUser(null);
  };

  const renewSession = () => {
    if (!user) return;
    const nextSession = localSessionStorage.setSession(user.id);
    setSession(nextSession);
  };

  const updateProfile = async (input: UpdateProfileInput) => {
    if (!user) return;
    if (input.name.trim().length < 2) {
      throw new Error('Name must be at least 2 characters.');
    }
    let nextHash = user.passwordHash;
    if (input.newPassword && input.newPassword.length > 0) {
      if (input.newPassword.length < 8) {
        throw new Error('New password must be at least 8 characters.');
      }
      nextHash = await hashPassword(input.newPassword);
    }

    const updated: LocalUser = {
      ...user,
      name: input.name.trim(),
      organization: input.organization.trim() || user.organization,
      role: input.role.trim() || user.role,
      defaultDialect: input.defaultDialect,
      passwordHash: nextHash,
      updatedAt: new Date().toISOString(),
    };
    await saveUser(updated);
    setUser(updated);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        sessionExpiredMessage,
        clearSessionExpiredMessage,
        login,
        loginDemo,
        register,
        logout,
        renewSession,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
