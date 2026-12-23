import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react";
import { apiRequest, formatDate, formatEtb } from "../../lib/api";
import { useAuth } from "../auth/AuthProvider";
import { Button, EmptyState, ErrorBanner, PageHeader } from "../../components/ui/PageParts";

type Report = {
  from: string;
  to: string;
  revenue?: number;
  expenses?: number;
  profit?: number;
  outstanding?: number;
  newPatients: number | null;
  appointments: { status: string; count: number }[];
  practitionerActivity: { practitionerId: string; name: string; total: number; completed: number }[];
  payments?: { amount: number; method: string; createdAt: string; invoice: { number: string } }[];
  expenseItems?: { category: string; description: string; amount: number; method: string; spentAt: string }[];
  outstandingInvoices?: { number: string; total: number; paid: number; patient: { firstName: string; lastName: string } }[];
};
const today = new Date();
const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
const toInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const escapeCsv = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;

export function ReportsPage() {
  const [from, setFrom] = useState(toInput(monthStart));
  const [to, setTo] = useState(toInput(today));
  const { user } = useAuth();
  const financial = user?.role === "ADMIN" || user?.role === "ACCOUNTANT";
  const query = useQuery({
    queryKey: ["reports", from, to],
    queryFn: () => {
      const start = new Date(`${from}T00:00:00`).toISOString();
      const end = new Date(`${to}T23:59:59.999`).toISOString();
      return apiRequest<Report>(`/reports?from=${encodeURIComponent(start)}&to=${encodeURIComponent(end)}`);
    },
    enabled: !!from && !!to && from <= to,
  });
  const report = query.data;
  const exportCsv = () => {
    if (!report) return;
    const lines: string[][] = [["ClinicFlow report", "Value"], ["From", from], ["To", to]];
    if (financial) {
      lines.push(["Revenue (ETB)", ((report.revenue ?? 0) / 100).toFixed(2)]);
      lines.push(["Expenses (ETB)", ((report.expenses ?? 0) / 100).toFixed(2)]);
      lines.push(["Profit (ETB)", ((report.profit ?? 0) / 100).toFixed(2)]);
      lines.push(["Outstanding (ETB)", ((report.outstanding ?? 0) / 100).toFixed(2)]);
    }
    lines.push(["New patients", String(report.newPatients ?? "Restricted")], [], ["Appointments by status", "Count"]);
    for (const appointment of report.appointments) lines.push([appointment.status, String(appointment.count)]);
    lines.push([], ["Practitioner activity"], ["Practitioner", "Appointments", "Completed"]);
    for (const practitioner of report.practitionerActivity) lines.push([practitioner.name, String(practitioner.total), String(practitioner.completed)]);
    if (financial) {
      lines.push([], ["Payments"], ["Invoice", "Method", "Date", "Amount (ETB)"]);
      for (const item of report.payments ?? []) lines.push([item.invoice.number, item.method, item.createdAt, (item.amount / 100).toFixed(2)]);
      lines.push([], ["Expenses"], ["Category", "Description", "Method", "Date", "Amount (ETB)"]);
      for (const item of report.expenseItems ?? []) lines.push([item.category, item.description, item.method, item.spentAt, (item.amount / 100).toFixed(2)]);
    }
    const csv = lines.map((row) => row.map(escapeCsv).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `clinicflow-report-${from}-to-${to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Reports" description="Review activity over a selected period and export records." action={<Button variant="secondary" disabled={!report} onClick={exportCsv}><Download className="h-4 w-4" />Export CSV</Button>} />
      {from && to && from > to && <ErrorBanner message="The start date must be on or before the end date." />}
      {query.isError && <ErrorBanner message={query.error instanceof Error ? query.error.message : "Could not load reports."} />}
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-xs font-medium text-slate-600">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-xs" /></label>
        <label className="text-xs font-medium text-slate-600">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-xs" /></label>
        {query.isFetching && <span className="pb-2 text-xs text-slate-400">Updating report…</span>}
      </div>
      {query.isLoading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-xl bg-white" />)}</div>
        : report && <>
          {financial && <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[["Revenue", report.revenue ?? 0], ["Expenses", report.expenses ?? 0], ["Profit / loss", report.profit ?? 0], ["Outstanding", report.outstanding ?? 0]].map(([label, amount]) => <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-2 text-xl font-semibold text-clinic-900">{formatEtb(Number(amount))}</p></div>)}
          </div>}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-clinic-900">Appointments</h2><p className="mt-1 text-[11px] text-slate-400">{formatDate(report.from)} – {formatDate(report.to)}</p></div>
              {report.appointments.length ? <div className="divide-y divide-slate-100">{report.appointments.map((item) => <div key={item.status} className="flex justify-between px-5 py-3 text-xs"><span className="text-slate-600">{item.status.replaceAll("_", " ")}</span><strong className="text-clinic-900">{item.count}</strong></div>)}</div> : <EmptyState>No appointments in this period.</EmptyState>}
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-clinic-900">Patient registrations</h2><p className="mt-1 text-[11px] text-slate-400">New records during selected dates</p></div>
              <div className="px-5 py-7"><p className="text-3xl font-semibold text-clinic-900">{report.newPatients ?? "—"}</p><p className="mt-1 text-xs text-slate-400">{report.newPatients === null ? "Not available for this role." : "new patients"}</p></div>
            </div>
          </div>
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-clinic-900">Practitioner activity</h2><p className="mt-1 text-[11px] text-slate-400">Appointments in selected dates</p></div>
            {report.practitionerActivity.length ? <div className="overflow-x-auto"><table className="w-full min-w-[400px] text-left"><thead className="bg-slate-50/60"><tr>{["Practitioner", "Appointments", "Completed"].map((item) => <th key={item} className="px-5 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{item}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{report.practitionerActivity.map((item) => <tr key={item.practitionerId}><td className="px-5 py-3 text-xs font-medium text-slate-700">{item.name}</td><td className="px-5 py-3 text-xs text-slate-600">{item.total}</td><td className="px-5 py-3 text-xs text-emerald-700">{item.completed}</td></tr>)}</tbody></table></div> : <EmptyState>No practitioner appointments in this period.</EmptyState>}
          </div>
          {financial && <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><FileSpreadsheet className="h-4 w-4 text-clinic-600" /><h2 className="text-sm font-semibold text-clinic-900">Outstanding invoices</h2></div>
              {report.outstandingInvoices?.length ? <div className="divide-y divide-slate-100">{report.outstandingInvoices.map((invoice) => <div key={invoice.number} className="flex justify-between gap-3 px-5 py-3 text-xs"><span className="text-slate-600">{invoice.number} · {invoice.patient.firstName} {invoice.patient.lastName}</span><strong>{formatEtb(invoice.total - invoice.paid)}</strong></div>)}</div> : <EmptyState>All invoices in the system are settled.</EmptyState>}
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-clinic-900">Expenses in period</h2></div>
              {report.expenseItems?.length ? <div className="divide-y divide-slate-100">{report.expenseItems.map((item, index) => <div key={`${item.spentAt}-${index}`} className="flex justify-between gap-3 px-5 py-3 text-xs"><span className="text-slate-600">{item.category} · {item.description}</span><strong>{formatEtb(item.amount)}</strong></div>)}</div> : <EmptyState>No expenses were recorded for these dates.</EmptyState>}
            </div>
          </div>}
        </>}
    </section>
  );
}
