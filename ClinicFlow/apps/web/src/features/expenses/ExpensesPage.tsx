import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, Pencil, Plus, Search, WalletCards } from "lucide-react";
import { z } from "zod";
import { apiRequest, formatDate, formatEtb } from "../../lib/api";
import { useAuth } from "../auth/AuthProvider";
import { Button, EmptyState, ErrorBanner, Field, inputClass, Modal, PageHeader } from "../../components/ui/PageParts";

type Expense = { id: string; category: string; description: string; amount: number; method: string; spentAt: string };
const schema = z.object({
  category: z.string().trim().min(2, "Select a category."),
  description: z.string().trim().min(2, "Enter a description."),
  amount: z.coerce.number().positive("Amount must be greater than zero."),
  method: z.string().trim().min(2, "Select a payment method."),
  spentAt: z.string().min(1, "Select an expense date."),
});
type FormInput = z.input<typeof schema>;
type Values = z.output<typeof schema>;
const toLocalInput = (date: string) => {
  const parsed = new Date(date);
  return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function ExpenseForm({ expense, saving, error, onSave }: {
  expense?: Expense;
  saving: boolean;
  error?: string;
  onSave: (value: Values) => void;
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<FormInput, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: expense
      ? { category: expense.category, description: expense.description, amount: expense.amount / 100, method: expense.method, spentAt: toLocalInput(expense.spentAt) }
      : { category: "", description: "", amount: 0, method: "", spentAt: toLocalInput(new Date().toISOString()) },
  });
  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit((values) => onSave({
      ...values,
      amount: Math.round(values.amount * 100),
      spentAt: new Date(values.spentAt).toISOString(),
    }))(event)}>
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" error={errors.category?.message}><select {...register("category")} className={inputClass()}><option value="">Select category</option>{["Supplies", "Utilities", "Salaries", "Maintenance", "Rent", "Other"].map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Amount (ETB)" error={errors.amount?.message}><input type="number" step="0.01" min="0.01" {...register("amount")} className={inputClass()} /></Field>
        <Field label="Payment method" error={errors.method?.message}><select {...register("method")} className={inputClass()}><option value="">Select method</option>{["Cash", "Bank transfer", "Mobile money", "Card", "Other"].map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Expense date" error={errors.spentAt?.message}><input type="datetime-local" {...register("spentAt")} className={inputClass()} /></Field>
        <div className="sm:col-span-2"><Field label="Description" error={errors.description?.message}><textarea rows={3} {...register("description")} className={inputClass()} /></Field></div>
      </div>
      <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit" disabled={saving}>{saving ? "Saving..." : expense ? "Save changes" : "Record expense"}</Button></div>
    </form>
  );
}

export function ExpensesPage() {
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<Expense | "new" | null>(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["expenses", search],
    queryFn: () => apiRequest<Expense[]>(`/expenses?q=${encodeURIComponent(search)}`),
  });
  const save = useMutation({
    mutationFn: ({ value, id }: { value: Values; id?: string }) => apiRequest<Expense>(id ? `/expenses/${id}` : "/expenses", { method: id ? "PUT" : "POST", body: JSON.stringify(value) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["expenses"] }); await queryClient.invalidateQueries({ queryKey: ["dashboard"] }); setTarget(null); },
  });
  const archive = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/expenses/${id}`, { method: "DELETE" }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["expenses"] }); await queryClient.invalidateQueries({ queryKey: ["dashboard"] }); },
  });
  const total = useMemo(() => query.data?.reduce((sum, expense) => sum + expense.amount, 0) ?? 0, [query.data]);
  const admin = user?.role === "ADMIN";

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Expenses" description="Record and review clinic operating expenses." action={<Button onClick={() => { save.reset(); setTarget("new"); }}><Plus className="h-4 w-4" />Record expense</Button>} />
      {query.isError && <ErrorBanner message={query.error instanceof Error ? query.error.message : "Could not load expenses."} />}
      {archive.isError && <ErrorBanner message={archive.error instanceof Error ? archive.error.message : "Could not archive expense."} />}
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="relative block"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search category, description or method" className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none focus:border-clinic-500" /></label>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2"><span className="mr-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">Visible total</span><strong className="text-sm text-clinic-900">{query.isLoading ? "…" : formatEtb(total)}</strong></div>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left">
          <thead className="border-b border-slate-100 bg-slate-50/60"><tr>{["Expense", "Category", "Method", "Date", "Amount", ""].map((x) => <th key={x} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{x}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {query.isLoading ? Array.from({ length: 4 }, (_, i) => <tr key={i}><td colSpan={6} className="px-4 py-5"><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>)
              : query.data?.length ? query.data.map((expense) => <tr key={expense.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3"><span className="flex items-center gap-2 text-xs font-medium text-slate-700"><WalletCards className="h-4 w-4 text-slate-400" />{expense.description}</span></td>
                <td className="px-4 py-3 text-xs text-slate-600">{expense.category}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{expense.method}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{formatDate(expense.spentAt)}</td>
                <td className="px-4 py-3 text-xs font-semibold text-slate-700">{formatEtb(expense.amount)}</td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1">
                  <button type="button" onClick={() => { save.reset(); setTarget(expense); }} className="rounded-md p-2 text-slate-400 hover:bg-slate-100" aria-label="Edit expense"><Pencil className="h-4 w-4" /></button>
                  {admin && <button type="button" onClick={() => { if (window.confirm("Archive this expense? Its financial history will remain in reports.")) archive.mutate(expense.id); }} className="rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Archive expense"><Archive className="h-4 w-4" /></button>}
                </div></td>
              </tr>) : <tr><td colSpan={6}><EmptyState>{search ? "No expenses match that search." : "No expenses recorded yet."}</EmptyState></td></tr>}
          </tbody>
        </table></div>
      </div>
      {target && <Modal title={target === "new" ? "Record expense" : "Edit expense"} onClose={() => setTarget(null)}><ExpenseForm expense={target === "new" ? undefined : target} saving={save.isPending} error={save.error instanceof Error ? save.error.message : undefined} onSave={(value) => save.mutate({ value, ...(target === "new" ? {} : { id: target.id }) })} /></Modal>}
    </section>
  );
}
