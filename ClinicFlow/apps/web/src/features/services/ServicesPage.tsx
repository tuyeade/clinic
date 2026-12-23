import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, Pencil, Plus, ReceiptText } from "lucide-react";
import { z } from "zod";
import { apiRequest, formatEtb } from "../../lib/api";
import { useAuth } from "../auth/AuthProvider";
import { Button, EmptyState, ErrorBanner, Field, inputClass, Modal, PageHeader } from "../../components/ui/PageParts";

type Service = { id: string; name: string; category: string; description: string | null; price: number; active: boolean };
const schema = z.object({
  name: z.string().trim().min(2, "Enter a service name."),
  category: z.string().trim().min(2, "Enter a category."),
  description: z.string().max(1000),
  price: z.coerce.number().min(0, "Price cannot be negative."),
  active: z.boolean(),
});
type FormInput = z.input<typeof schema>;
type Values = z.output<typeof schema>;
const defaults: Values = { name: "", category: "", description: "", price: 0, active: true };

function ServiceForm({ service, saving, error, onSave }: { service?: Service; saving: boolean; error?: string; onSave: (value: Values) => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<FormInput, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: service ? { ...service, price: service.price / 100, description: service.description ?? "" } : defaults,
  });
  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit((values) => onSave({ ...values, price: Math.round(values.price * 100) }))(event)}>
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Service name" error={errors.name?.message}><input {...register("name")} className={inputClass()} /></Field>
        <Field label="Category" error={errors.category?.message}><input {...register("category")} className={inputClass()} /></Field>
        <Field label="Price (ETB)" error={errors.price?.message}><input type="number" step="0.01" min="0" {...register("price")} className={inputClass()} /></Field>
        <label className="mt-7 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" {...register("active")} /> Available for booking</label>
        <div className="sm:col-span-2"><Field label="Description"><textarea {...register("description")} rows={3} className={inputClass()} /></Field></div>
      </div>
      <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit" disabled={saving}>{saving ? "Saving..." : service ? "Save changes" : "Add service"}</Button></div>
    </form>
  );
}

export function ServicesPage() {
  const [target, setTarget] = useState<Service | "new" | null>(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const query = useQuery({ queryKey: ["services"], queryFn: () => apiRequest<Service[]>("/services") });
  const save = useMutation({
    mutationFn: ({ value, id }: { value: Values; id?: string }) => apiRequest<Service>(id ? `/services/${id}` : "/services", { method: id ? "PUT" : "POST", body: JSON.stringify(value) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["services"] }); setTarget(null); },
  });
  const archive = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/services/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["services"] }),
  });
  const admin = user?.role === "ADMIN";
  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Services" description="Clinic services, categories, and current fees." action={admin ? <Button onClick={() => { save.reset(); setTarget("new"); }}><Plus className="h-4 w-4" />Add service</Button> : undefined} />
      {query.isError && <ErrorBanner message={query.error instanceof Error ? query.error.message : "Could not load services."} />}
      {archive.isError && <ErrorBanner message={archive.error instanceof Error ? archive.error.message : "Could not archive service."} />}
      {save.isError && !target && <ErrorBanner message={save.error instanceof Error ? save.error.message : "Could not save service."} />}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left">
          <thead className="border-b border-slate-100 bg-slate-50/60"><tr>{["Service", "Category", "Description", "Price", "Status", ""].map((x) => <th key={x} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{x}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {query.isLoading ? Array.from({ length: 4 }, (_, i) => <tr key={i}><td colSpan={6} className="px-4 py-5"><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>)
              : query.data?.length ? query.data.map((service) => (
                <tr key={service.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 text-xs font-semibold text-clinic-900"><span className="flex items-center gap-2"><ReceiptText className="h-4 w-4 text-clinic-500" />{service.name}</span></td>
                  <td className="px-4 py-3 text-xs text-slate-600">{service.category}</td>
                  <td className="max-w-[260px] truncate px-4 py-3 text-xs text-slate-500">{service.description || "—"}</td>
                  <td className="px-4 py-3 text-xs font-semibold text-slate-700">{formatEtb(service.price)}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${service.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{service.active ? "Active" : "Archived"}</span></td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-1">
                    {admin && <button type="button" onClick={() => { save.reset(); setTarget(service); }} className="rounded-md p-2 text-slate-400 hover:bg-slate-100" aria-label="Edit service"><Pencil className="h-4 w-4" /></button>}
                    {admin && service.active && <button type="button" onClick={() => { if (window.confirm(`Archive ${service.name}? Existing appointment and invoice history is preserved.`)) archive.mutate(service.id); }} className="rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Archive service"><Archive className="h-4 w-4" /></button>}
                  </div></td>
                </tr>
              )) : <tr><td colSpan={6}><EmptyState>No services have been configured.</EmptyState></td></tr>}
          </tbody>
        </table></div>
      </div>
      {target && <Modal title={target === "new" ? "Add service" : `Edit ${target.name}`} onClose={() => setTarget(null)}><ServiceForm service={target === "new" ? undefined : target} saving={save.isPending} error={save.error instanceof Error ? save.error.message : undefined} onSave={(value) => save.mutate({ value, ...(target === "new" ? {} : { id: target.id }) })} /></Modal>}
    </section>
  );
}
