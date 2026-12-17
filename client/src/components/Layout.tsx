import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ChevronRight,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  X,
} from 'lucide-react';
import type { TeamSummary, User } from '../types';
import { CreateRoomModal } from './CreateRoomModal';
import { CustomSelect } from './CustomSelect';
import {
  Sidebar,
  SidebarBody,
  SidebarLink,
  useSidebar,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';

interface LayoutProps {
  user: User;
  teams: TeamSummary[];
  onRefreshTeams: () => Promise<void>;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}

function ScholarLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/"
      className="flex items-center gap-3 py-1 relative z-20 min-w-0 group"
    >
      <div className="w-10 h-10 rounded-md border border-[#E4DFD5] bg-[#FFFFFF] flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(31,41,55,0.05)] group-hover:border-[#4A7BA7]/50 transition-colors">
        <img
          src="/logo-mark.png"
          alt="ScholarTrack"
          className="w-7 h-7 object-contain"
        />
      </div>
      {!compact && (
        <motion.div
          initial={{ opacity: 0, x: -4 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.18 }}
          className="min-w-0 leading-tight"
        >
          <span className="block font-bold text-[15px] tracking-tight whitespace-nowrap">
            <span className="text-[#1F2937]">Scholar</span>
            <span className="text-[#4A7BA7]">Track</span>
          </span>
          <span className="block text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#5F6670] whitespace-nowrap">
            Project & Research
          </span>
        </motion.div>
      )}
    </Link>
  );
}

interface WorkspaceShellProps extends LayoutProps {
  onOpenCreate: () => void;
  onRequestLogout: () => void;
}

function WorkspaceShell({
  user,
  teams,
  children,
  onOpenCreate,
  onRequestLogout,
}: WorkspaceShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const { open, setOpen, pinned, setPinned } = useSidebar();

  const hasGuideTeams = teams.some((t) => t.my_role === 'guide');
  const activeTeamId = params.teamId ? Number(params.teamId) : null;
  const activeTeam = useMemo(
    () => teams.find((t) => t.id === activeTeamId) ?? null,
    [teams, activeTeamId]
  );

  const handleQuickSwitch = (nextTeamIdStr: string) => {
    if (!nextTeamIdStr) return;
    const currentTab = new URLSearchParams(location.search).get('tab');
    const suffix = currentTab ? `?tab=${encodeURIComponent(currentTab)}` : '';
    navigate(`/teams/${nextTeamIdStr}${suffix}`);
  };

  const teamOptions = useMemo(
    () =>
      teams.map((t) => ({
        value: String(t.id),
        label: t.name,
        sublabel: `${t.progress_pct}% · ${
          t.my_role === 'guide' ? 'Guide' : 'Member'
        }`,
      })),
    [teams]
  );

  const userInitial = (user.name?.trim()[0] || user.email?.trim()[0] || 'U').toUpperCase();

  const currentPageMeta = useMemo(() => {
    if (activeTeam) {
      return {
        section: 'Workspace',
        title: activeTeam.name,
        badge: `${activeTeam.progress_pct}% complete`,
      };
    }
    if (location.pathname === '/mentor/health') {
      return {
        section: 'Mentor Console',
        title: 'Cross-Team Health View',
        badge: `${teams.filter((t) => t.my_role === 'guide').length} mentored`,
      };
    }
    if (location.pathname === '/mentor' || (location.pathname === '/' && hasGuideTeams)) {
      return {
        section: 'Mentor Console',
        title: 'Multi-Team Overview',
        badge: `${teams.filter((t) => t.my_role === 'guide').length} mentored`,
      };
    }
    return {
      section: 'Workspaces',
      title: 'All My Project Rooms',
      badge: `${teams.length} ${teams.length === 1 ? 'room' : 'rooms'}`,
    };
  }, [activeTeam, hasGuideTeams, location.pathname, teams]);

  return (
    <div className="min-h-screen w-full bg-[#F5F2EB] text-[#1F2937] flex flex-col md:flex-row">
      <SidebarBody
        className="justify-between gap-4 border-r border-[#E4DFD5] bg-[#FCFBF8]/95 backdrop-blur-md no-print"
        mobileHeader={<ScholarLogo />}
      >
        <div className="flex flex-col flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
          {/* Top Brand */}
          <div className="flex items-center justify-between min-h-[40px]">
            <ScholarLogo compact={!open} />
          </div>

          {/* Quick Team Switcher inside expanded sidebar */}
          {teams.length > 0 && open && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="mt-5 pb-4 border-b border-[#E4DFD5]"
            >
              <label className="block text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[#5F6670] mb-2 px-0.5">
                Quick Team Switcher
              </label>
              <CustomSelect
                size="sm"
                ariaLabel="Quick Team Switcher"
                value={activeTeamId ? String(activeTeamId) : ''}
                placeholder="Jump to a project room..."
                options={teamOptions}
                onChange={handleQuickSwitch}
                onOpenChange={(isDropdownOpen) => setPinned(isDropdownOpen)}
              />
            </motion.div>
          )}

          {/* Navigation Sections */}
          <div className={cn('flex flex-col gap-5', open ? 'mt-5' : 'mt-7')}>
            {hasGuideTeams && (
              <div>
                {open && (
                  <p className="px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[#5F6670] mb-1.5 whitespace-nowrap">
                    Mentor Console
                  </p>
                )}
                <div className="space-y-1">
                  <SidebarLink
                    link={{
                      label: 'Multi-Team Overview',
                      href: '/mentor',
                      active:
                        location.pathname === '/mentor' ||
                        (location.pathname === '/' && hasGuideTeams),
                      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
                    }}
                  />
                  <SidebarLink
                    link={{
                      label: 'Cross-Team Health',
                      href: '/mentor/health',
                      active: location.pathname === '/mentor/health',
                      icon: <Activity className="w-4 h-4 shrink-0" />,
                    }}
                  />
                </div>
              </div>
            )}

            <div>
              {open && (
                <p className="px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[#5F6670] mb-1.5 whitespace-nowrap">
                  Workspaces
                </p>
              )}
              <div className="space-y-1">
                <SidebarLink
                  link={{
                    label: 'All Project Rooms',
                    href: '/workspaces',
                    active:
                      location.pathname === '/workspaces' ||
                      (location.pathname === '/' && !hasGuideTeams),
                    badge: String(teams.length),
                    icon: <FolderKanban className="w-4 h-4 shrink-0" />,
                  }}
                />

                {teams.map((t) => {
                  const isCurrent =
                    activeTeamId === t.id && location.pathname.startsWith('/teams/');
                  return (
                    <SidebarLink
                      key={t.id}
                      link={{
                        label: t.name,
                        href: `/teams/${t.id}`,
                        active: isCurrent,
                        badge: `${t.progress_pct}%`,
                        icon: (
                          <span
                            className={cn(
                              'w-4 h-4 shrink-0 rounded-[4px] flex items-center justify-center text-[10px] font-bold border',
                              isCurrent
                                ? 'bg-[#4A7BA7] text-white border-[#4A7BA7]'
                                : 'bg-[#F5F2EB] text-[#5F6670] border-[#E4DFD5]'
                            )}
                          >
                            {t.name.trim()[0]?.toUpperCase() || 'T'}
                          </span>
                        ),
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* New Room Button */}
            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenCreate}
                title="Create Project Room"
                className={cn(
                  'w-full flex items-center rounded-md border border-[#4A7BA7] bg-[#4A7BA7] text-white hover:bg-[#3A658C] transition-all duration-150 font-medium text-[13px] shadow-xs cursor-pointer',
                  open ? 'justify-center gap-2 px-3 py-2' : 'justify-center p-2.5'
                )}
              >
                <Plus className="w-4 h-4 shrink-0" />
                {open && <span className="whitespace-nowrap">Create Project Room</span>}
              </button>
            </div>
          </div>
        </div>

        {/* User Footer */}
        <div className="pt-3 border-t border-[#E4DFD5] space-y-2">
          <div
            className={cn(
              'flex items-center gap-2.5 px-1.5 py-1.5 rounded-md',
              !open && 'justify-center px-0'
            )}
          >
            <div
              title={`${user.name} (${user.email})`}
              className="w-8 h-8 rounded-md bg-[#DCE8F5] border border-[#BFD5EB] text-[#2E5478] font-bold text-xs flex items-center justify-center shrink-0"
            >
              {userInitial}
            </div>
            {open && (
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[#1F2937] truncate">
                  {user.name}
                </p>
                <p className="text-[11px] text-[#5F6670] truncate">{user.email}</p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onRequestLogout}
            title="Sign Out"
            className={cn(
              'w-full flex items-center rounded-md text-[13px] font-medium text-[#5F6670] hover:text-[#B45343] hover:bg-[#F9EDEB] transition-colors cursor-pointer',
              open ? 'gap-2.5 px-2.5 py-2 justify-start' : 'justify-center p-2'
            )}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {open && <span className="whitespace-nowrap">Sign Out</span>}
          </button>
        </div>
      </SidebarBody>

      {/* Main Column with Sleek Top Workspace Navbar */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="hidden md:flex sticky top-0 z-20 h-16 px-6 lg:px-8 items-center justify-between gap-4 border-b border-[#E4DFD5] bg-[#FCFBF8]/90 backdrop-blur-md no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                const next = !pinned;
                setPinned(next);
                setOpen(next);
              }}
              title={pinned ? 'Unpin sidebar' : 'Pin sidebar open'}
              aria-label={pinned ? 'Unpin sidebar' : 'Pin sidebar open'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E4DFD5] bg-[#FFFFFF] text-xs font-medium text-[#5F6670] hover:text-[#1F2937] hover:border-[#C9C1B2] transition-colors cursor-pointer shrink-0"
            >
              {pinned ? (
                <>
                  <PanelLeftClose className="w-4 h-4" />
                  <span className="hidden lg:inline">Unpin</span>
                </>
              ) : (
                <>
                  <PanelLeftOpen className="w-4 h-4" />
                  <span className="hidden lg:inline">Menu</span>
                </>
              )}
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <Link
                to={currentPageMeta.section === 'Mentor Console' ? '/mentor' : '/workspaces'}
                className="text-[#5F6670] hover:text-[#1F2937] transition-colors font-medium whitespace-nowrap"
              >
                {currentPageMeta.section}
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-[#9AA0A8] shrink-0" />
              <span className="font-semibold text-[#1F2937] truncate max-w-[260px] lg:max-w-[380px]">
                {currentPageMeta.title}
              </span>
              <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-medium bg-[#DCE8F5]/70 text-[#3A658C] border border-[#BFD5EB] whitespace-nowrap">
                {currentPageMeta.badge}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {teams.length > 0 && (
              <div className="w-52 lg:w-60">
                <CustomSelect
                  size="sm"
                  ariaLabel="Navbar Quick Team Switcher"
                  value={activeTeamId ? String(activeTeamId) : ''}
                  placeholder="Switch workspace..."
                  options={teamOptions}
                  onChange={handleQuickSwitch}
                />
              </div>
            )}

            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#4A7BA7] text-white hover:bg-[#3A658C] transition-colors shadow-xs whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Room</span>
            </button>

            <div className="h-5 w-px bg-[#E4DFD5] mx-0.5" />

            <div className="flex items-center gap-2.5 pl-0.5">
              <div
                title={`${user.name} (${user.email})`}
                className="w-8 h-8 rounded-md bg-[#DCE8F5] border border-[#BFD5EB] text-[#2E5478] font-bold text-xs flex items-center justify-center shrink-0"
              >
                {userInitial}
              </div>
              <span className="hidden xl:inline text-xs font-semibold text-[#1F2937] max-w-[130px] truncate">
                {user.name}
              </span>
              <button
                type="button"
                onClick={onRequestLogout}
                title="Sign Out"
                aria-label="Sign Out"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E4DFD5] bg-[#FFFFFF] text-xs font-medium text-[#5F6670] hover:text-[#B45343] hover:border-[#E4C7C2] hover:bg-[#F9EDEB] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden lg:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-6 sm:p-8 lg:p-10">
          <div className="max-w-[1560px] mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}

export function Layout({ user, teams, onRefreshTeams, onLogout, children }: LayoutProps) {
  const navigate = useNavigate();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
      setShowLogoutConfirm(false);
    }
  };

  return (
    <Sidebar>
      <WorkspaceShell
        user={user}
        teams={teams}
        onRefreshTeams={onRefreshTeams}
        onLogout={onLogout}
        onOpenCreate={() => setShowCreateModal(true)}
        onRequestLogout={() => setShowLogoutConfirm(true)}
      >
        {children}
      </WorkspaceShell>

      {showCreateModal && (
        <CreateRoomModal
          onClose={() => setShowCreateModal(false)}
          onCreated={async (teamId) => {
            setShowCreateModal(false);
            await onRefreshTeams();
            navigate(`/teams/${teamId}`);
          }}
        />
      )}

      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4"
          onClick={() => !loggingOut && setShowLogoutConfirm(false)}
        >
          <div
            className="w-full max-w-md bg-[#FCFBF8]/95 backdrop-blur-md border border-[#E4DFD5] rounded-xl shadow-[0_20px_50px_rgba(31,41,55,0.16)] p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#F9EDEB] text-[#B45343] border border-[#E8C5BF] flex items-center justify-center shrink-0">
                  <LogOut className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#1F2937]">Sign Out?</h2>
                  <p className="text-sm text-[#5F6670] mt-0.5">
                    You will need to sign back in to access your project rooms.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setShowLogoutConfirm(false)}
                className="p-1.5 rounded-md text-[#5F6670] hover:text-[#1F2937] hover:bg-[#F5F2EB] transition-colors cursor-pointer"
                aria-label="Close confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E4DFD5]">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setShowLogoutConfirm(false)}
                className="px-4 py-2 rounded-md border border-[#E4DFD5] bg-[#FFFFFF] text-sm font-medium text-[#1F2937] hover:bg-[#F5F2EB] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={confirmLogout}
                className="px-4 py-2 rounded-md bg-[#B45343] text-white text-sm font-medium hover:bg-[#994234] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loggingOut ? 'Signing Out...' : 'Yes, Sign Out'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Sidebar>
  );
}
