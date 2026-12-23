import { useQuery } from "@tanstack/react-query";
import {
  CalendarCheck,
  CalendarClock,
  CircleDollarSign,
  ClipboardCheck,
  ReceiptText,
  TrendingUp,
  Users,
} from "lucide-react";
import { apiRequest, formatDateTime, formatEtb } from "../../lib/api";

type DashboardData = {
  patientCount: number | null;
  todaysAppointments: number;
  completedAppointments: number;
  pendingAppointments: number;
  cancelledAppointments: number;
  revenue: number | null;
  outstanding: number | null;
  expenses: number | null;
  recentAppointments: {
    id: string;
    startsAt: string;
    status: string;
    patient: { firstName: string; lastName: string };
    practitioner: { name: string };
    service: { name: string };
  }[];
  recentPayments: {
    id: string;
    amount: number;
    createdAt: string;
    invoice: { patient: { firstName: string; lastName: string } };
  }[];
  activity: { status: string; count: number }[];
};

type MetricProps = {
  label: string;
  value: string;
  detail: string;
  icon: typeof Users;
  accent?: "teal" | "blue" | "orange";
};

function MetricCard({ label, value, detail, icon: Icon, accent = "teal" }: MetricProps) {
  const accentClasses = {
    teal: "bg-clinic-50 text-clinic-600",
    blue: "bg-sky-50 text-sky-600",
    orange: "bg-amber-50 text-amber-600",
  };
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
          <p className="mt-3 text-[23px] font-semibold tracking-tight text-clinic-900">{value}</p>
          <p className="mt-1 text-[11px] text-slate-400">{detail}</p>
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${accentClasses[accent]}`}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </span>
      </div>
    </div>
  );
}

function LoadingCard() {
  return <div className="h-[122px] animate-pulse rounded-xl border border-slate-200 bg-white" />;
}

export function DashboardPage() {
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiRequest<DashboardData>("/dashboard"),
  });
  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "2-digit",
  }).format(new Date());
  const data = dashboard.data;
  const profit = data?.revenue !== null && data?.revenue !== undefined && data.expenses !== null
    ? data.revenue - data.expenses
    : null;
  const maxActivity = Math.max(1, ...(data?.activity.map((item) => item.count) ?? []));

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-clinic-500">{today}</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-clinic-900">Clinic overview</h1>
          <p className="mt-1 text-sm text-slate-400">Today&apos;s appointments, patient activity, and clinic performance</p>
        </div>
        <span className="flex items-center gap-2 text-xs text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" /> Live clinic data
        </span>
      </div>

      {dashboard.isError && (
        <div role="alert" className="mb-4 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{dashboard.error instanceof Error ? dashboard.error.message : "Could not load dashboard."}</span>
          <button type="button" onClick={() => void dashboard.refetch()} className="font-semibold">Retry</button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {dashboard.isLoading ? (
          Array.from({ length: 4 }, (_, index) => <LoadingCard key={index} />)
        ) : (
          <>
            <MetricCard label="Today's appointments" value={data ? String(data.todaysAppointments) : "—"} detail={data ? `${data.pendingAppointments} pending` : "Unavailable"} icon={CalendarCheck} />
            <MetricCard label="Completed today" value={data ? String(data.completedAppointments) : "—"} detail={data ? `${data.cancelledAppointments} cancelled` : "Unavailable"} icon={ClipboardCheck} accent="blue" />
            {data && data.patientCount !== null && <MetricCard label="Active patients" value={String(data.patientCount)} detail="On clinic records" icon={Users} />}
            {data && data.revenue !== null && <MetricCard label="Collected revenue" value={formatEtb(data.revenue)} detail="All recorded payments" icon={CircleDollarSign} />}
            {data && data.outstanding !== null && <MetricCard label="Outstanding" value={formatEtb(data.outstanding)} detail="Unpaid invoice balance" icon={ReceiptText} accent="orange" />}
          </>
        )}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.75fr)]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-clinic-900">Today&apos;s schedule</h2>
              <p className="mt-0.5 text-[11px] text-slate-400">{data?.todaysAppointments ?? 0} appointments today</p>
            </div>
            <CalendarClock className="h-5 w-5 text-clinic-500" />
          </div>
          {dashboard.isLoading ? (
            <div className="space-y-4 p-5">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-8 animate-pulse rounded bg-slate-50" />)}</div>
          ) : dashboard.isError ? (
            <div className="flex min-h-[220px] items-center justify-center px-5 text-center text-xs text-slate-400">Schedule could not be loaded.</div>
          ) : !data?.recentAppointments.length ? (
            <div className="flex min-h-[220px] items-center justify-center px-5 text-center">
              <div>
                <p className="text-sm font-medium text-slate-700">No appointments scheduled today</p>
                <p className="mt-1 text-xs text-slate-400">Appointments created for today will appear here.</p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentAppointments.map((appointment) => (
                <div key={appointment.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
                  <span className="w-[110px] shrink-0 text-[11px] font-medium text-slate-500">{formatDateTime(appointment.startsAt)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-clinic-900">{appointment.patient.firstName} {appointment.patient.lastName}</p>
                    <p className="truncate text-[11px] text-slate-400">{appointment.service.name} · {appointment.practitioner.name}</p>
                  </div>
                  <span className="rounded-full bg-clinic-50 px-2.5 py-1 text-[10px] font-medium text-clinic-700">{appointment.status.replaceAll("_", " ")}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-clinic-900">Appointment activity</h2>
            <p className="mt-0.5 text-[11px] text-slate-400">Last 30 days by status</p>
          </div>
          {!data?.activity.length ? (
            <div className="flex min-h-[220px] items-center justify-center px-5 text-center text-xs text-slate-400">No appointment activity recorded.</div>
          ) : (
            <div className="space-y-4 p-5">
              {data.activity.map((item) => (
                <div key={item.status}>
                  <div className="mb-1.5 flex justify-between text-[11px]">
                    <span className="text-slate-600">{item.status.replaceAll("_", " ")}</span>
                    <span className="font-semibold text-clinic-900">{item.count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-clinic-500" style={{ width: `${(item.count / maxActivity) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {data && data.revenue !== null && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div><h2 className="text-sm font-semibold text-clinic-900">Financial pulse</h2><p className="mt-0.5 text-[11px] text-slate-400">Actual recorded totals</p></div>
              <TrendingUp className="h-5 w-5 text-clinic-500" />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-clinic-50 p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-clinic-600">Revenue</p><p className="mt-2 text-lg font-semibold text-clinic-900">{formatEtb(data.revenue)}</p></div>
              <div className="rounded-lg bg-slate-50 p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Expenses</p><p className="mt-2 text-lg font-semibold text-slate-700">{formatEtb(data.expenses ?? 0)}</p></div>
              <div className="col-span-2 border-t border-slate-100 pt-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Net</p><p className="mt-1 text-lg font-semibold text-clinic-900">{formatEtb(profit ?? 0)}</p></div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-clinic-900">Recent payments</h2>
            <p className="mt-0.5 text-[11px] text-slate-400">Latest recorded transactions</p>
            {!data.recentPayments.length ? (
              <p className="py-12 text-center text-xs text-slate-400">No payments have been recorded.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {data.recentPayments.map((payment) => (
                  <div key={payment.id} className="flex items-center justify-between gap-3 py-3">
                    <div><p className="text-xs font-medium text-slate-700">{payment.invoice.patient.firstName} {payment.invoice.patient.lastName}</p><p className="mt-0.5 text-[10px] text-slate-400">{formatDateTime(payment.createdAt)}</p></div>
                    <span className="text-xs font-semibold text-clinic-700">{formatEtb(payment.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
