import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  BarChart3,
  Bell,
  Bus,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Fuel,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Menu,
  MessageSquare,
  Route,
  Satellite,
  Search,
  Settings,
  Sparkles,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './lib/api.ts';
import { AuthUser, ModuleKey, ModulePermission, ROLE_LABELS } from './shared/types.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { AiAssistantDrawer } from './components/AiAssistantDrawer.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { VehiclesPage } from './pages/VehiclesPage.tsx';
import { RoutesPage } from './pages/RoutesPage.tsx';
import { DriversPage } from './pages/DriversPage.tsx';
import { StudentAllocationPage } from './pages/StudentAllocationPage.tsx';
import { FacultyAllocationPage } from './pages/FacultyAllocationPage.tsx';
import { AttendancePage } from './pages/AttendancePage.tsx';
import { GpsTrackingPage } from './pages/GpsTrackingPage.tsx';
import { FuelPage } from './pages/FuelPage.tsx';
import { MaintenancePage } from './pages/MaintenancePage.tsx';
import { FeesPage } from './pages/FeesPage.tsx';
import { TripsPage } from './pages/TripsPage.tsx';
import { IncidentsPage } from './pages/IncidentsPage.tsx';
import { ComplaintsPage } from './pages/ComplaintsPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'vehicles', label: 'Vehicle Management', icon: Bus },
  { key: 'routes', label: 'Route Management', icon: Route },
  { key: 'drivers', label: 'Driver & Staff', icon: UserCheck },
  { key: 'student_allocations', label: 'Student Transport', icon: GraduationCap },
  { key: 'faculty_allocations', label: 'Faculty Transport', icon: Users },
  { key: 'attendance', label: 'Transport Attendance', icon: ClipboardCheck },
  { key: 'gps', label: 'Live GPS Tracking', icon: Satellite },
  { key: 'fuel', label: 'Fuel Management', icon: Fuel },
  { key: 'maintenance', label: 'Maintenance', icon: Wrench },
  { key: 'fees', label: 'Transport Fees', icon: CreditCard },
  { key: 'trips', label: 'Trip Management', icon: MapPinned },
  { key: 'incidents', label: 'Incidents & Emergency', icon: AlertOctagon },
  { key: 'complaints', label: 'Complaints & Requests', icon: MessageSquare },
  { key: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<Record<ModuleKey, ModulePermission> | null>(null);
  const [activePage, setActivePage] = useState<ModuleKey>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [aiOpen, setAiOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  const [globalQuery, setGlobalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const rows = await apiFetch<any[]>('/api/notifications');
      setNotifications(rows);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (user) loadNotifications();
  }, [user, loadNotifications]);

  useEffect(() => {
    const q = globalQuery.trim();
    if (!user || q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ results: any[] }>(`/api/search?q=${encodeURIComponent(q)}`);
        setSearchResults(res.results || []);
        setSearchOpen(true);
      } catch {
        setSearchResults([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [globalQuery, user]);

  const authorizedNavItems = useMemo(() => {
    if (!permissions) return [];
    return NAV_ITEMS.filter((item) => permissions[item.key]?.view);
  }, [permissions]);

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setPermissions(null);
    setActivePage('dashboard');
    setProfileOpen(false);
  };

  const markNotifRead = async (id: string) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.notification_id === id ? { ...n, is_read: 1 } : n)));
    } catch {
      // ignore
    }
  };

  if (!user || !permissions) {
    return (
      <LoginScreen
        onLoginSuccess={(u, p) => {
          setUser(u);
          setPermissions(p);
          setActivePage('dashboard');
        }}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.key === activePage) || NAV_ITEMS[0];
  const currentPermission = permissions[activePage] || { view: false, create: false, edit: false, delete: false };
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const renderPage = () => {
    if (!currentPermission.view) {
      return (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <h2 className="text-base font-semibold text-slate-900">Access Restricted</h2>
          <p className="mt-1 text-xs text-slate-600">
            Your current role ({ROLE_LABELS[user.role]}) is not authorized to view {activeNav.label}.
          </p>
        </div>
      );
    }

    switch (activePage) {
      case 'dashboard':
        return <DashboardPage user={user} onNavigate={(m) => setActivePage(m)} />;
      case 'vehicles':
        return <VehiclesPage permission={currentPermission} />;
      case 'routes':
        return <RoutesPage permission={currentPermission} />;
      case 'drivers':
        return <DriversPage permission={currentPermission} />;
      case 'student_allocations':
        return <StudentAllocationPage user={user} permission={currentPermission} />;
      case 'faculty_allocations':
        return <FacultyAllocationPage user={user} permission={currentPermission} />;
      case 'attendance':
        return <AttendancePage permission={currentPermission} />;
      case 'gps':
        return <GpsTrackingPage />;
      case 'fuel':
        return <FuelPage permission={currentPermission} />;
      case 'maintenance':
        return <MaintenancePage permission={currentPermission} />;
      case 'fees':
        return <FeesPage permission={currentPermission} />;
      case 'trips':
        return <TripsPage permission={currentPermission} />;
      case 'incidents':
        return <IncidentsPage permission={currentPermission} />;
      case 'complaints':
        return <ComplaintsPage permission={currentPermission} />;
      case 'reports':
        return <ReportsPage />;
      case 'settings':
        return <SettingsPage permission={currentPermission} />;
      default:
        return <DashboardPage user={user} onNavigate={(m) => setActivePage(m)} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Collapsible University Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col bg-[#0F2140] text-slate-100 transition-transform duration-200 lg:static ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${sidebarCollapsed ? 'w-[72px]' : 'w-[260px]'} shrink-0`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-blue-600 text-white">
                <Bus className="h-4 w-4" />
              </div>
              <div className="truncate">
                <div className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">University ERP</div>
                <div className="text-[11px] text-slate-300 whitespace-nowrap">Transport Operations</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="hidden lg:flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-white/10 hover:text-white"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden rounded p-1 text-slate-300 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
          {authorizedNavItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.key;
            return (
              <button
                key={item.key}
                type="button"
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => {
                  setActivePage(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                  active ? 'bg-blue-700 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="border-t border-white/10 p-4 text-[11px] text-slate-300">
            <div className="font-medium text-white truncate">{user.fullName}</div>
            <div className="truncate text-slate-400">{ROLE_LABELS[user.role]}</div>
          </div>
        )}
      </aside>

      {/* Main Content Shell */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
              <button type="button" onClick={() => setActivePage('dashboard')} className="hover:text-slate-900">
                University ERP
              </button>
              <span aria-hidden="true">/</span>
              <span>Transport</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900">{activeNav.label}</span>
            </nav>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
              placeholder="Search vehicles, routes, drivers, students..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            {searchOpen && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 rounded-md border border-slate-200 bg-white shadow-lg z-40 divide-y divide-slate-100">
                {searchResults.map((res) => (
                  <button
                    key={`${res.type}-${res.id}`}
                    type="button"
                    onClick={() => {
                      setActivePage(res.module as ModuleKey);
                      setSearchOpen(false);
                      setGlobalQuery('');
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                  >
                    <div>
                      <div className="font-medium text-slate-900">{res.title}</div>
                      <div className="text-[11px] text-slate-500">{res.subtitle}</div>
                    </div>
                    <span className="font-mono text-[10px] text-blue-700">{res.type}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Toolbar: AI Assistant, Notifications, Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden md:inline">AI Analyst</span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded bg-rose-700 px-1 font-mono text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-slate-200 bg-white shadow-xl z-40">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-900">
                    <span>Notifications & Alerts</span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-700">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">No notifications.</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.notification_id}
                          type="button"
                          onClick={() => markNotifRead(n.notification_id)}
                          className={`w-full px-4 py-3 text-left text-xs hover:bg-slate-50 ${n.is_read ? 'opacity-65' : 'bg-blue-50/20'}`}
                        >
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <div className="mt-0.5 text-slate-600">{n.message}</div>
                          <div className="mt-1 font-mono text-[10px] text-slate-400">{n.category} · {n.severity}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs hover:bg-slate-50"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded bg-[#0F2140] font-semibold text-white">
                  {user.fullName.charAt(0)}
                </span>
                <span className="hidden md:inline font-medium text-slate-800 whitespace-nowrap">{user.fullName}</span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-lg border border-slate-200 bg-white p-3 shadow-xl z-40 text-xs">
                  <div className="border-b border-slate-100 pb-2.5">
                    <div className="font-semibold text-slate-900">{user.fullName}</div>
                    <div className="text-slate-500">{ROLE_LABELS[user.role]}</div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      {user.email} {user.isDemo ? '· DEMO DATA' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="mt-2 flex w-full items-center gap-2 rounded-md px-2.5 py-2 font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out / Switch Role
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {user.isDemo && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600 no-print">
              <span>
                <strong className="font-semibold text-slate-800">DEMO DATA ACTIVE:</strong> Seeded sample records are labeled separately from newly entered university operations.
              </span>
              <span className="font-mono text-[11px] text-slate-500">Role: {ROLE_LABELS[user.role]}</span>
            </div>
          )}
          {renderPage()}
        </main>
      </div>

      <AiAssistantDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
}
