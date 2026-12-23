import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { useAuth, type UserRole } from "./features/auth/AuthProvider";
const DashboardPage = lazy(() => import("./features/dashboard/DashboardPage").then((page) => ({ default: page.DashboardPage })));
const LoginPage = lazy(() => import("./features/auth/LoginPage").then((page) => ({ default: page.LoginPage })));
const PatientsPage = lazy(() => import("./features/patients/PatientsPage").then((page) => ({ default: page.PatientsPage })));
const AppointmentsPage = lazy(() => import("./features/appointments/AppointmentsPage").then((page) => ({ default: page.AppointmentsPage })));
const PractitionersPage = lazy(() => import("./features/practitioners/PractitionersPage").then((page) => ({ default: page.PractitionersPage })));
const ServicesPage = lazy(() => import("./features/services/ServicesPage").then((page) => ({ default: page.ServicesPage })));
const BillingPage = lazy(() => import("./features/billing/BillingPage").then((page) => ({ default: page.BillingPage })));
const ExpensesPage = lazy(() => import("./features/expenses/ExpensesPage").then((page) => ({ default: page.ExpensesPage })));
const ReportsPage = lazy(() => import("./features/reports/ReportsPage").then((page) => ({ default: page.ReportsPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((page) => ({ default: page.SettingsPage })));

function RequireSession() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Checking secure session...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <AppShell />;
}

function RoleGate({ allow, children }: { allow: UserRole[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !allow.includes(user.role)) {
    return (
      <section className="mx-auto max-w-[700px] px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-clinic-900">Access restricted</h1>
        <p className="mt-2 text-sm text-slate-500">Your account does not have permission to open this module.</p>
      </section>
    );
  }
  return children;
}

export default function App() {
  const allRoles: UserRole[] = ["ADMIN", "RECEPTIONIST", "DOCTOR", "NURSE", "ACCOUNTANT"];
  const clinicRoles: UserRole[] = ["ADMIN", "RECEPTIONIST", "DOCTOR", "NURSE"];
  const billingRoles: UserRole[] = ["ADMIN", "RECEPTIONIST", "ACCOUNTANT"];
  const accountantRoles: UserRole[] = ["ADMIN", "ACCOUNTANT"];
  return (
    <Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-400">Loading ClinicFlow…</div>}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireSession />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/appointments" element={<RoleGate allow={clinicRoles}><AppointmentsPage /></RoleGate>} />
          <Route path="/patients" element={<RoleGate allow={clinicRoles}><PatientsPage /></RoleGate>} />
          <Route path="/practitioners" element={<RoleGate allow={clinicRoles}><PractitionersPage /></RoleGate>} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/billing" element={<RoleGate allow={billingRoles}><BillingPage /></RoleGate>} />
          <Route path="/expenses" element={<RoleGate allow={accountantRoles}><ExpensesPage /></RoleGate>} />
          <Route path="/reports" element={<RoleGate allow={allRoles}><ReportsPage /></RoleGate>} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
