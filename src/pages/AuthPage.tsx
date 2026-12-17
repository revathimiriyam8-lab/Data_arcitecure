import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Clock, Database, Eye, EyeOff, Lock, Mail, Building2, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { SqlDialect } from '../types/schema';

interface AuthPageProps {
  initialMode: 'login' | 'register';
  onNavigateLanding: () => void;
  onSuccess: () => void;
}

export function AuthPage({ initialMode, onNavigateLanding, onSuccess }: AuthPageProps) {
  const { login, register, loginDemo, sessionExpiredMessage, clearSessionExpiredMessage } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [organization, setOrganization] = useState('');
  const [defaultDialect, setDefaultDialect] = useState<SqlDialect>('postgresql');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        await register({ name, email, password, organization, defaultDialect });
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      await loginDemo();
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onNavigateLanding}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2.5 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-md bg-emerald-600 text-white flex items-center justify-center">
              <Database className="w-4 h-4" />
            </span>
            DataArchitect
          </button>

          <button
            type="button"
            onClick={onNavigateLanding}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Overview
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          {/* Left architectural notice column */}
          <div className="lg:col-span-5 bg-slate-900 text-slate-100 p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-emerald-400 tracking-wide mb-3">
                Local Studio Access
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-white mb-4">
                {mode === 'login' ? 'Sign in to DataArchitect' : 'Create a local architect profile'}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed mb-6">
                Enter the protected ER diagramming studio, SQL dialect synthesizer, schema comparator, and data dictionary workspace.
              </p>

              <div className="border border-amber-500/30 bg-amber-500/10 rounded-lg p-4 text-xs text-amber-200 leading-relaxed">
                <div className="flex items-center gap-2 font-semibold text-amber-300 mb-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Local Demo Authentication Notice</span>
                </div>
