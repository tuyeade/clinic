import { useState, type ComponentType } from "react";
import {
  Bell,
  CalendarDays,
  ChevronDown,
  CircleDollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  Stethoscope,
  Users,
  WalletCards,
  X,
  ChartNoAxesCombined,
  type LucideProps,
} from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../features/auth/AuthProvider";
import { apiRequest, formatEtb } from "../../lib/api";

type NavigationItem = {
  label: string;
  to: string;
  icon: ComponentType<LucideProps>;
};

const navigation: NavigationItem[] = [
  { label: "Today", to: "/", icon: LayoutDashboard },
  { label: "Appointments", to: "/appointments", icon: CalendarDays },
  { label: "Patients", to: "/patients", icon: Users },
];

const clinicNavigation: NavigationItem[] = [
  { label: "Practitioners", to: "/practitioners", icon: Stethoscope },
  { label: "Services", to: "/services", icon: ReceiptText },
];

const financeNavigation: NavigationItem[] = [
  { label: "Billing", to: "/billing", icon: CircleDollarSign },
  { label: "Expenses", to: "/expenses", icon: WalletCards },
];
const reportsNavigation: NavigationItem[] = [
  { label: "Reports", to: "/reports", icon: ChartNoAxesCombined },
];

function NavigationGroup({
  title,
  items,
  onNavigate,
}: {
  title: string;
  items: NavigationItem[];
  onNavigate?: () => void;
}) {
  const location = useLocation();

  return (
    <div className="mb-6">
      <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
        {title}
      </p>
      <nav className="space-y-1" aria-label={`${title} navigation`}>
        {items.map((item) => {
          const Icon = item.icon;
          const active =
            item.to === "/"
              ? location.pathname === "/"
              : location.pathname.startsWith(item.to);

          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={`flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                active
                  ? "bg-clinic-50 text-clinic-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-clinic-700"
              }`}
            >
              <Icon className="h-[17px] w-[17px]" strokeWidth={1.8} />
              {item.label}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const [logoutError, setLogoutError] = useState("");
  const role = user?.role;
  const frontDesk = role === "ADMIN"
    ? navigation
    : role === "ACCOUNTANT"
      ? navigation.filter((item) => item.to === "/")
      : navigation;
  const clinic = role === "ADMIN" || role === "RECEPTIONIST" ? clinicNavigation : [];
  const finance = role === "ADMIN"
    ? financeNavigation
    : role === "ACCOUNTANT"
      ? financeNavigation
      : role === "RECEPTIONIST"
        ? financeNavigation.filter((item) => item.to === "/billing")
        : [];

  return (
    <aside className="flex h-full w-[248px] flex-col border-r border-slate-100 bg-white">
      <div className="flex h-[82px] items-center px-5">
        <NavLink
          to="/"
          onClick={onNavigate}
          className="flex items-center gap-2"
          aria-label="ClinicFlow dashboard"
        >
          <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-clinic-50 text-clinic-600">
            <span className="h-5 w-5 rounded-full border-[3px] border-current" />
            <span className="absolute right-0 top-1 h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <span>
            <span className="block text-[16px] font-bold tracking-tight text-clinic-900">
              ClinicFlow
            </span>
            <span className="block text-[8px] font-bold uppercase tracking-[0.32em] text-slate-400">
              Operations
            </span>
          </span>
        </NavLink>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        {frontDesk.length > 0 && <NavigationGroup title="Front desk" items={frontDesk} onNavigate={onNavigate} />}
        {clinic.length > 0 && <NavigationGroup title="Clinic" items={clinic} onNavigate={onNavigate} />}
        {finance.length > 0 && <NavigationGroup title="Finance" items={finance} onNavigate={onNavigate} />}
        <NavigationGroup title="Insights" items={reportsNavigation} onNavigate={onNavigate} />
      </div>

      <div className="border-t border-slate-100 p-3">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-clinic-700">
            CF
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-slate-700">
              {user?.name ?? "Clinic workspace"}
            </span>
            <span className="block text-[11px] text-slate-400">{role?.toLowerCase() ?? ""}</span>
          </span>
          <ChevronDown className="h-4 w-4 text-slate-400" />
        </NavLink>
        <button
          type="button"
          onClick={() => {
            setLogoutError("");
            void logout().catch((error: unknown) =>
              setLogoutError(error instanceof Error ? error.message : "Could not sign out.")
            );
          }}
          className="mt-1 flex w-full items-center gap-3 rounded-lg px-2 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-rose-600"
        >
          <LogOut className="ml-2 h-4 w-4" />
          Sign out
        </button>
        {logoutError && <p role="alert" className="px-2 pt-1 text-[11px] text-rose-600">{logoutError}</p>}
      </div>
    </aside>
  );
}

type NoticeStats = {
  pendingAppointments: number;
  outstanding: number | null;
};

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { user } = useAuth();
  const notices = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiRequest<NoticeStats>("/dashboard"),
    enabled: notificationsOpen,
  });
  const financeRole = user?.role === "ADMIN" || user?.role === "ACCOUNTANT" || user?.role === "RECEPTIONIST";

  return (
    <div className="min-h-screen bg-[#f7faf9]">
      <div className="fixed inset-y-0 left-0 z-40 hidden lg:block">
        <Sidebar />
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-900/25"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative h-full w-[248px] shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-5 z-10 rounded-md p-2 text-slate-500 hover:bg-slate-50"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <header className="fixed left-0 right-0 top-0 z-30 flex h-[62px] items-center justify-between border-b border-slate-100 bg-white/95 px-4 lg:left-[248px] lg:px-8">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="hidden text-sm font-semibold text-clinic-900 lg:block">
          ClinicFlow
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setNotificationsOpen((open) => !open)}
            className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-50"
            aria-label="Notifications"
            title="Notifications"
            aria-expanded={notificationsOpen}
          >
            <Bell className="h-[19px] w-[19px]" strokeWidth={1.8} />
          </button>
          {notificationsOpen && (
            <div className="absolute right-4 top-[54px] z-50 w-[min(340px,calc(100vw-32px))] rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-semibold text-clinic-900">Clinic updates</h2>
                <button type="button" onClick={() => setNotificationsOpen(false)} className="text-xs text-slate-400 hover:text-slate-700">Close</button>
              </div>
              {notices.isLoading ? <p className="py-5 text-xs text-slate-400">Checking clinic updates…</p>
                : notices.isError ? <p role="alert" className="py-4 text-xs text-rose-600">{notices.error instanceof Error ? notices.error.message : "Could not load updates."}</p>
                  : <div className="divide-y divide-slate-100">
                    {user?.role !== "ACCOUNTANT" && (notices.data?.pendingAppointments ?? 0) > 0 && <NavLink to="/appointments" onClick={() => setNotificationsOpen(false)} className="block py-3"><p className="text-xs font-medium text-slate-700">Appointments awaiting confirmation</p><p className="mt-1 text-[11px] text-slate-400">{notices.data?.pendingAppointments} pending today</p></NavLink>}
                    {financeRole && (notices.data?.outstanding ?? 0) > 0 && <NavLink to="/billing" onClick={() => setNotificationsOpen(false)} className="block py-3"><p className="text-xs font-medium text-slate-700">Outstanding invoices</p><p className="mt-1 text-[11px] text-slate-400">{formatEtb(notices.data?.outstanding ?? 0)} outstanding</p></NavLink>}
                    {(user?.role === "ACCOUNTANT" || (notices.data?.pendingAppointments ?? 0) === 0) && (!financeRole || (notices.data?.outstanding ?? 0) === 0) && <p className="py-5 text-center text-xs text-slate-400">No outstanding clinic updates.</p>}
                  </div>}
            </div>
          )}
          <NavLink
            to="/settings"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-50"
            aria-label="Account settings"
            title="Account settings"
          >
            <Settings className="h-[19px] w-[19px]" strokeWidth={1.8} />
          </NavLink>
        </div>
      </header>

      <main className="min-h-screen pt-[62px] lg:ml-[248px]">
        <Outlet />
      </main>
    </div>
  );
}
