import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FilePlus2, Plus, Printer, ReceiptText, Search, Trash2, WalletCards } from "lucide-react";
import { z } from "zod";
import { apiRequest, formatDateTime, formatEtb } from "../../lib/api";
import { Button, EmptyState, ErrorBanner, Field, inputClass, Modal, PageHeader } from "../../components/ui/PageParts";

type PatientOption = { id: string; firstName: string; lastName: string; phone: string };
type ServiceOption = { id: string; name: string; price: number; active: boolean };
type InvoiceItem = { id: string; description: string; quantity: number; unitPrice: number };
type Payment = { id: string; amount: number; method: string; reference: string | null; createdAt: string };
type Invoice = {
  id: string;
  number: string;
  status: string;
  total: number;
  paid: number;
  outstanding: number;
  createdAt: string;
  patient: PatientOption;
  items: InvoiceItem[];
  payments: Payment[];
};
const invoiceSchema = z.object({
  patientId: z.string().min(1, "Choose a patient."),
  items: z.array(z.object({
    serviceId: z.string(),
    description: z.string().trim().min(1, "Enter an item description."),
    quantity: z.coerce.number().int().min(1).max(1000),
    unitPrice: z.coerce.number().min(0),
  })).min(1).max(50),
});
type InvoiceInput = z.input<typeof invoiceSchema>;
type InvoiceValues = z.output<typeof invoiceSchema>;
const paymentSchema = z.object({
  amount: z.coerce.number().positive("Enter an amount greater than zero."),
  method: z.string().trim().min(2, "Choose a payment method."),
  reference: z.string().max(100),
});
type PaymentInput = z.input<typeof paymentSchema>;
type PaymentValues = z.output<typeof paymentSchema>;

function InvoiceForm({ patients, services, saving, error, onSave }: {
  patients: PatientOption[];
  services: ServiceOption[];
  saving: boolean;
  error?: string;
  onSave: (value: InvoiceValues) => void;
}) {
  const { register, handleSubmit, watch, setValue, control, formState: { errors } } = useForm<InvoiceInput, unknown, InvoiceValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: { patientId: "", items: [{ serviceId: "", description: "", quantity: 1, unitPrice: 0 }] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const itemValues = watch("items");
  const total = (itemValues ?? []).reduce(
    (sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0),
    0
  );

  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit(onSave)(event)}>
      {error && <ErrorBanner message={error} />}
      <Field label="Patient" error={errors.patientId?.message}><select {...register("patientId")} className={inputClass()}><option value="">Select patient</option>{patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.firstName} {patient.lastName} · {patient.phone}</option>)}</select></Field>
      <div className="flex items-center justify-between"><h3 className="text-xs font-semibold text-clinic-900">Invoice items</h3><Button type="button" variant="secondary" onClick={() => append({ serviceId: "", description: "", quantity: 1, unitPrice: 0 })}><Plus className="h-3.5 w-3.5" />Add item</Button></div>
      {fields.map((item, index) => (
        <div key={item.id} className="rounded-lg border border-slate-100 p-3">
          <div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Item {index + 1}</span>{fields.length > 1 && <button type="button" onClick={() => remove(index)} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove invoice item ${index + 1}`}><Trash2 className="h-4 w-4" /></button>}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Service (optional)"><select {...register(`items.${index}.serviceId`)} onChange={(event) => {
              const service = services.find((candidate) => candidate.id === event.target.value);
              setValue(`items.${index}.serviceId`, event.target.value);
              if (service) {
                setValue(`items.${index}.description`, service.name);
                setValue(`items.${index}.unitPrice`, service.price / 100);
              }
            }} className={inputClass()}><option value="">Custom item</option>{services.filter((service) => service.active).map((service) => <option key={service.id} value={service.id}>{service.name} ({formatEtb(service.price)})</option>)}</select></Field>
            <Field label="Description" error={errors.items?.[index]?.description?.message}><input {...register(`items.${index}.description`)} className={inputClass()} /></Field>
            <Field label="Quantity" error={errors.items?.[index]?.quantity?.message}><input type="number" min="1" step="1" {...register(`items.${index}.quantity`)} className={inputClass()} /></Field>
            <Field label="Unit price (ETB)" error={errors.items?.[index]?.unitPrice?.message}><input type="number" min="0" step="0.01" {...register(`items.${index}.unitPrice`)} className={inputClass()} /></Field>
          </div>
        </div>
      ))}
      <div className="rounded-lg bg-clinic-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-clinic-600">Invoice total</p><p className="mt-1 text-lg font-semibold text-clinic-900">{formatEtb(Math.round(total * 100))}</p></div>
      <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create invoice"}</Button></div>
    </form>
  );
}

function PaymentForm({ outstanding, saving, error, onSave }: {
  outstanding: number;
  saving: boolean;
  error?: string;
  onSave: (value: PaymentValues) => void;
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<PaymentInput, unknown, PaymentValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { amount: outstanding / 100, method: "", reference: "" },
  });
  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit((values) => onSave({ ...values, amount: Math.round(values.amount * 100) }))(event)}>
      <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Outstanding balance: <strong>{formatEtb(outstanding)}</strong></p>
      {error && <ErrorBanner message={error} />}
      <Field label="Payment amount (ETB)" error={errors.amount?.message}><input type="number" min="0.01" max={outstanding / 100} step="0.01" {...register("amount")} className={inputClass()} /></Field>
      <Field label="Payment method" error={errors.method?.message}><select {...register("method")} className={inputClass()}><option value="">Select method</option>{["Cash", "Bank transfer", "Mobile money", "Card", "Other"].map((item) => <option key={item}>{item}</option>)}</select></Field>
      <Field label="Reference (optional)"><input {...register("reference")} className={inputClass()} /></Field>
      <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit" disabled={saving}>{saving ? "Recording..." : "Record payment"}</Button></div>
    </form>
  );
}

export function BillingPage() {
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [detail, setDetail] = useState<Invoice | null>(null);
  const queryClient = useQueryClient();
  const invoices = useQuery({ queryKey: ["invoices", search], queryFn: () => apiRequest<Invoice[]>(`/billing?q=${encodeURIComponent(search)}`) });
  const patients = useQuery({ queryKey: ["billing-patient-options"], queryFn: () => apiRequest<PatientOption[]>("/billing/patient-options") });
  const services = useQuery({ queryKey: ["services"], queryFn: () => apiRequest<ServiceOption[]>("/services") });
  const create = useMutation({
    mutationFn: (value: InvoiceValues) => apiRequest<Invoice>("/billing", {
      method: "POST",
      body: JSON.stringify({
        patientId: value.patientId,
        items: value.items.map((item) => ({
          ...(item.serviceId ? { serviceId: item.serviceId } : {}),
          description: item.description,
          quantity: item.quantity,
          unitPrice: Math.round(item.unitPrice * 100),
        })),
      }),
    }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["invoices"] }); await queryClient.invalidateQueries({ queryKey: ["dashboard"] }); setCreating(false); },
  });
  const payment = useMutation({
    mutationFn: ({ invoiceId, value }: { invoiceId: string; value: PaymentValues }) => apiRequest<Payment>(`/billing/${invoiceId}/payments`, { method: "POST", body: JSON.stringify(value) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["invoices"] }); await queryClient.invalidateQueries({ queryKey: ["dashboard"] }); setPaymentInvoice(null); },
  });
  const visibleInvoices = invoices.data ?? [];
  const collected = useMemo(() => visibleInvoices.reduce((sum, invoice) => sum + invoice.paid, 0), [visibleInvoices]);
  const balance = useMemo(() => visibleInvoices.reduce((sum, invoice) => sum + invoice.outstanding, 0), [visibleInvoices]);

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Billing" description="Invoices, partial payments, and receipts in Ethiopian Birr." action={<Button onClick={() => { create.reset(); setCreating(true); }}><FilePlus2 className="h-4 w-4" />New invoice</Button>} />
      {invoices.isError && <ErrorBanner message={invoices.error instanceof Error ? invoices.error.message : "Could not load invoices."} />}
      {payment.isError && !paymentInvoice && <ErrorBanner message={payment.error instanceof Error ? payment.error.message : "Could not record payment."} />}
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Collected (visible invoices)</p><p className="mt-2 text-xl font-semibold text-clinic-900">{formatEtb(collected)}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Outstanding balance</p><p className="mt-2 text-xl font-semibold text-amber-700">{formatEtb(balance)}</p></div>
      </div>
      <label className="relative mb-3 block max-w-[360px]"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search invoice or patient" className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none focus:border-clinic-500" /></label>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[790px] text-left">
        <thead className="border-b border-slate-100 bg-slate-50/60"><tr>{["Invoice", "Patient", "Date", "Total", "Paid", "Balance", "Status", ""].map((item) => <th key={item} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{item}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {invoices.isLoading ? Array.from({ length: 5 }, (_, i) => <tr key={i}><td colSpan={8} className="px-4 py-5"><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>)
            : visibleInvoices.length ? visibleInvoices.map((invoice) => <tr key={invoice.id} className="hover:bg-slate-50/60">
              <td className="px-4 py-3 text-xs font-semibold text-clinic-700">{invoice.number}</td>
              <td className="px-4 py-3 text-xs text-slate-700">{invoice.patient.firstName} {invoice.patient.lastName}</td>
              <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(invoice.createdAt)}</td>
              <td className="px-4 py-3 text-xs text-slate-600">{formatEtb(invoice.total)}</td>
              <td className="px-4 py-3 text-xs text-emerald-700">{formatEtb(invoice.paid)}</td>
              <td className="px-4 py-3 text-xs font-semibold text-slate-700">{formatEtb(invoice.outstanding)}</td>
              <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${invoice.status === "PAID" ? "bg-emerald-50 text-emerald-700" : invoice.status === "PARTIAL" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{invoice.status}</span></td>
              <td className="px-4 py-3"><div className="flex justify-end gap-1">
                <button type="button" onClick={() => setDetail(invoice)} className="rounded-md p-2 text-slate-400 hover:bg-clinic-50 hover:text-clinic-700" aria-label="View invoice"><ReceiptText className="h-4 w-4" /></button>
                {invoice.outstanding > 0 && <button type="button" onClick={() => { payment.reset(); setPaymentInvoice(invoice); }} className="rounded-md p-2 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700" aria-label="Record payment"><WalletCards className="h-4 w-4" /></button>}
              </div></td>
            </tr>) : <tr><td colSpan={8}><EmptyState>{search ? "No invoices match that search." : "No invoices recorded yet."}</EmptyState></td></tr>}
        </tbody>
      </table></div></div>

      {creating && <Modal title="Create invoice" onClose={() => setCreating(false)}>{patients.isLoading || services.isLoading ? <p className="py-8 text-center text-sm text-slate-400">Loading patient and service lists...</p> : patients.isError || services.isError ? <ErrorBanner message="Could not load invoice options." /> : <InvoiceForm patients={patients.data ?? []} services={services.data ?? []} saving={create.isPending} error={create.error instanceof Error ? create.error.message : undefined} onSave={(value) => create.mutate(value)} />}</Modal>}
      {paymentInvoice && <Modal title={`Payment for ${paymentInvoice.number}`} onClose={() => setPaymentInvoice(null)}><PaymentForm outstanding={paymentInvoice.outstanding} saving={payment.isPending} error={payment.error instanceof Error ? payment.error.message : undefined} onSave={(value) => payment.mutate({ invoiceId: paymentInvoice.id, value })} /></Modal>}
      {detail && <Modal title={`Invoice ${detail.number}`} onClose={() => setDetail(null)}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-base font-semibold text-clinic-900">{detail.patient.firstName} {detail.patient.lastName}</p><p className="mt-1 text-xs text-slate-500">Created {formatDateTime(detail.createdAt)}</p></div><Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print receipt</Button></div>
          <div className="overflow-hidden rounded-lg border border-slate-100"><div className="grid grid-cols-[1fr_auto_auto] gap-3 bg-slate-50 px-3 py-2 text-[10px] font-bold uppercase text-slate-400"><span>Item</span><span>Qty</span><span>Price</span></div>{detail.items.map((item) => <div key={item.id} className="grid grid-cols-[1fr_auto_auto] gap-3 border-t border-slate-100 px-3 py-3 text-xs"><span>{item.description}</span><span>{item.quantity}</span><span>{formatEtb(item.quantity * item.unitPrice)}</span></div>)}</div>
          <div className="space-y-2 border-t border-slate-100 pt-3 text-right text-xs"><p>Total: <strong>{formatEtb(detail.total)}</strong></p><p>Paid: <strong className="text-emerald-700">{formatEtb(detail.paid)}</strong></p><p>Outstanding: <strong>{formatEtb(detail.outstanding)}</strong></p></div>
          <div><h3 className="mb-2 text-sm font-semibold text-clinic-900">Payment history</h3>{detail.payments.length ? detail.payments.map((item) => <p key={item.id} className="flex justify-between border-t border-slate-100 py-2 text-xs"><span>{item.method} · {formatDateTime(item.createdAt)} {item.reference ? `· ${item.reference}` : ""}</span><strong>{formatEtb(item.amount)}</strong></p>) : <p className="text-xs text-slate-400">No payments have been made.</p>}</div>
        </div>
      </Modal>}
    </section>
  );
}
