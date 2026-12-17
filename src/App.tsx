import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { StudioPage } from './pages/StudioPage';

type RouteState =
  | { view: 'landing' }
  | { view: 'auth'; mode: 'login' | 'register' }
  | { view: 'dashboard' }
  | { view: 'studio'; projectId: string };

function parseHashRoute(): RouteState {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  if (hash === '/login') return { view: 'auth', mode: 'login' };
  if (hash === '/register') return { view: 'auth', mode: 'register' };
  if (hash === '/dashboard') return { view: 'dashboard' };
  if (hash.startsWith('/studio/')) {
    const projectId = hash.slice('/studio/'.length).trim();
    if (projectId) return { view: 'studio', projectId };
  }
  return { view: 'landing' };
}

function AppRouter() {
  const { user, isLoading } = useAuth();
  const [route, setRoute] = useState<RouteState>(() => parseHashRoute());
  const [redirectAfterLogin, setRedirectAfterLogin] = useState<string | null>(null);

  const navigate = useCallback((hashPath: string) => {
    const normalized = hashPath.startsWith('/') ? hashPath : `/${hashPath}`;
    if (window.location.hash !== `#${normalized}`) {
      window.location.hash = normalized;
    }
    setRoute(parseHashRoute());
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Enforce route redirects for protected and auth routes
  useEffect(() => {
    if (isLoading) return;

    if (!user && (route.view === 'dashboard' || route.view === 'studio')) {
      const target = route.view === 'studio' ? `/studio/${route.projectId}` : '/dashboard';
      setRedirectAfterLogin(target);
      navigate('/login');
      return;
    }

    if (user && route.view === 'auth') {
      const dest = redirectAfterLogin || '/dashboard';
      setRedirectAfterLogin(null);
      navigate(dest);
    }
  }, [isLoading, user, route, redirectAfterLogin, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-600 dark:text-slate-400">
        Initializing DataArchitect Studio...
      </div>
    );
  }

  // Protected routes never render workspace content without an authenticated user
  if ((route.view === 'dashboard' || route.view === 'studio') && !user) {
    return (
      <AuthPage
        initialMode="login"
        onNavigateLanding={() => {
          setRedirectAfterLogin(null);
          navigate('/');
        }}
        onSuccess={() => {
          const dest = redirectAfterLogin || '/dashboard';
          setRedirectAfterLogin(null);
          navigate(dest);
        }}
      />
    );
  }

  if (route.view === 'auth') {
    if (user) {
      return <DashboardPage onOpenProject={(id) => navigate(`/studio/${id}`)} />;
    }
    return (
      <AuthPage
        initialMode={route.mode}
        onNavigateLanding={() => navigate('/')}
        onSuccess={() => {
          const dest = redirectAfterLogin || '/dashboard';
          setRedirectAfterLogin(null);
          navigate(dest);
        }}
      />
    );
  }

  if (route.view === 'dashboard' && user) {
    return <DashboardPage onOpenProject={(id) => navigate(`/studio/${id}`)} />;
  }

  if (route.view === 'studio' && user) {
    return (
      <StudioPage
        projectId={route.projectId}
        onBackDashboard={() => navigate('/dashboard')}
      />
    );
  }

  return (
    <LandingPage
      isAuthenticated={Boolean(user)}
      onOpenAuth={(mode) => navigate(mode === 'login' ? '/login' : '/register')}
      onOpenWorkspace={() => navigate('/dashboard')}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ThemeProvider>
  );
}
