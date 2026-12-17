import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { apiFetch } from './api';
import type { TeamSummary, User } from './types';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { InvitePage } from './pages/InvitePage';
import { MentorDashboardPage } from './pages/MentorDashboardPage';
import { WorkspacesHomePage } from './pages/WorkspacesHomePage';
import { TeamWorkspacePage } from './pages/TeamWorkspacePage';
import LandingPage from '@/components/ui/landing-page';

function AppRoutes() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [booting, setBooting] = useState(true);

  const refreshTeams = useCallback(async () => {
    try {
      const res = await apiFetch<{ teams: TeamSummary[] }>('/api/teams');
      setTeams(res.teams);
    } catch {
      setTeams([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ user: User }>('/api/auth/me')
      .then(async (res) => {
        if (cancelled) return;
        setUser(res.user);
        await refreshTeams();
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTeams]);

  const handleAuthenticated = async (authedUser: User) => {
    setUser(authedUser);
    await refreshTeams();
    const pendingInvite = sessionStorage.getItem('pending_invite_path');
    if (pendingInvite) {
      navigate(pendingInvite, { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setTeams([]);
    navigate('/auth', { replace: true });
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F5F2EB] flex flex-col items-center justify-center gap-3 text-sm text-[#5F6670]">
        <img src="/logo-mark.png" alt="ScholarTrack" className="w-12 h-12 object-contain" />
        <span>Loading ScholarTrack workspace...</span>
      </div>
    );
  }

  const isGuideOnAnyTeam = teams.some((t) => t.my_role === 'guide');

  return (
    <Routes>
      <Route
        path="/invite/:roleType/:token"
        element={<InvitePage user={user} onJoined={refreshTeams} />}
      />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password/:token" element={<ResetPasswordPage />} />

      <Route
        path="/auth"
        element={
          user ? (
            <Navigate to="/" replace />
          ) : (
            <AuthPage onAuthenticated={handleAuthenticated} />
          )
        }
      />

      {!user ? (
        <>
          <Route path="/" element={<LandingPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      ) : (
        <Route
          path="*"
          element={
            <Layout
              user={user}
              teams={teams}
              onRefreshTeams={refreshTeams}
              onLogout={handleLogout}
            >
              <Routes>
                <Route
                  path="/"
                  element={
                    isGuideOnAnyTeam ? (
                      <MentorDashboardPage
                        mode="overview"
                        allTeams={teams}
                        onRefreshTeams={refreshTeams}
                      />
                    ) : (
                      <WorkspacesHomePage teams={teams} onRefreshTeams={refreshTeams} />
                    )
                  }
                />
                <Route
                  path="/mentor"
                  element={
                    <MentorDashboardPage
                      mode="overview"
                      allTeams={teams}
                      onRefreshTeams={refreshTeams}
                    />
                  }
                />
                <Route
                  path="/mentor/health"
                  element={
                    <MentorDashboardPage
                      mode="health"
                      allTeams={teams}
                      onRefreshTeams={refreshTeams}
                    />
                  }
                />
                <Route
                  path="/workspaces"
                  element={<WorkspacesHomePage teams={teams} onRefreshTeams={refreshTeams} />}
                />
                <Route
                  path="/teams/:teamId"
                  element={<TeamWorkspacePage user={user} onRefreshTeams={refreshTeams} />}
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          }
        />
      )}
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
