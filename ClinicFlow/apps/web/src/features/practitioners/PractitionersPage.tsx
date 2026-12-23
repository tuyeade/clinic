import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus, Stethoscope, UserRoundCheck, UserRoundX } from "lucide-react";
import { z } from "zod";
import { apiRequest } from "../../lib/api";
import { useAuth } from "../auth/AuthProvider";
import { Button, EmptyState, ErrorBanner, Field, inputClass, Modal, PageHeader } from "../../components/ui/PageParts";

type Practitioner = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  specialty: string;
  role: "DOCTOR" | "NURSE";
  availability: string | null;
  active: boolean;
};
const schema = z.object({
  name: z.string().trim().min(2, "Enter a full name."),
  email: z.union([z.string().email("Enter a valid email."), z.literal("")]),
  phone: z.string().max(40),
  specialty: z.string().trim().min(2, "Enter a specialty."),
  role: z.enum(["DOCTOR", "NURSE"]),
  availability: z.string().max(1000),
  active: z.boolean(),
});
type Values = z.infer<typeof schema>;
const defaults: Values = { name: "", email: "", phone: "", specialty: "", role: "DOCTOR", availability: "", active: true };

function PractitionerForm({ value, saving, error, onSave }: {
  value?: Practitioner;
  saving: boolean;
  error?: string;
  onSave: (values: Values) => void;
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: value ? { ...defaults, ...value, email: value.email ?? "", phone: value.phone ?? "", availability: value.availability ?? "" } : defaults,
  });
  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit(onSave)(event)}>
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" error={errors.name?.message}><input {...register("name")} className={inputClass()} /></Field>
        <Field label="Specialty" error={errors.specialty?.message}><input {...register("specialty")} className={inputClass()} /></Field>
        <Field label="Email" error={errors.email?.message}><input type="email" {...register("email")} className={inputClass()} /></Field>
        <Field label="Phone"><input {...register("phone")} className={inputClass()} /></Field>
        <Field label="Role"><select {...register("role")} className={inputClass()}><option value="DOCTOR">Doctor</option><option value="NURSE">Nurse</option></select></Field>
        <Field label="Availability"><input {...register("availability")} placeholder="e.g. Mon–Fri, 09:00–17:00" className={inputClass()} /></Field>
        {value && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" {...register("active")} /> Active practitioner</label>}
      </div>
      <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit" disabled={saving}>{saving ? "Saving..." : value ? "Save changes" : "Add practitioner"}</Button></div>
    </form>
  );
}

export function PractitionersPage() {
  const [target, setTarget] = useState<Practitioner | "new" | null>(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const query = useQuery({ queryKey: ["practitioners"], queryFn: () => apiRequest<Practitioner[]>("/practitioners") });
  const save = useMutation({
    mutationFn: ({ value, id }: { value: Values; id?: string }) => apiRequest<Practitioner>(id ? `/practitioners/${id}` : "/practitioners", { method: id ? "PUT" : "POST", body: JSON.stringify(value) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["practitioners"] }); setTarget(null); },
  });
  const isAdmin = user?.role === "ADMIN";

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Practitioners" description="Manage clinician profiles, specialties, and availability." action={isAdmin ? <Button onClick={() => { save.reset(); setTarget("new"); }}><Plus className="h-4 w-4" />Add practitioner</Button> : undefined} />
      {query.isError && <ErrorBanner message={query.error instanceof Error ? query.error.message : "Could not load practitioners."} />}
      {save.isError && !target && <ErrorBanner message={save.error instanceof Error ? save.error.message : "Could not update practitioner."} />}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead className="border-b border-slate-100 bg-slate-50/60"><tr>{["Practitioner", "Role", "Specialty", "Contact", "Availability", "Status", ""].map((x) => <th key={x} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{x}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {query.isLoading ? Array.from({ length: 4 }, (_, i) => <tr key={i}><td colSpan={7} className="px-4 py-5"><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>)
                : query.data?.length ? query.data.map((person) => (
                  <tr key={person.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3"><span className="flex items-center gap-2 text-xs font-semibold text-clinic-900"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-clinic-50 text-clinic-600"><Stethoscope className="h-4 w-4" /></span>{person.name}</span></td>
                    <td className="px-4 py-3 text-xs text-slate-600">{person.role}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{person.specialty}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{person.phone || person.email || "—"}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{person.availability || "Not set"}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${person.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{person.active ? "Active" : "Inactive"}</span></td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-1">
                      {isAdmin && <button type="button" onClick={() => { save.reset(); setTarget(person); }} className="rounded-md p-2 text-slate-400 hover:bg-slate-100" aria-label="Edit practitioner"><Pencil className="h-4 w-4" /></button>}
                      {isAdmin && <button type="button" onClick={() => save.mutate({ id: person.id, value: { ...person, email: person.email ?? "", phone: person.phone ?? "", availability: person.availability ?? "", active: !person.active } })} className="rounded-md p-2 text-slate-400 hover:bg-slate-100" aria-label={person.active ? "Deactivate practitioner" : "Activate practitioner"}>{person.active ? <UserRoundX className="h-4 w-4" /> : <UserRoundCheck className="h-4 w-4" />}</button>}
                    </div></td>
                  </tr>
                )) : <tr><td colSpan={7}><EmptyState>No practitioners have been added.</EmptyState></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {target && <Modal title={target === "new" ? "Add practitioner" : `Edit ${target.name}`} onClose={() => setTarget(null)}><PractitionerForm value={target === "new" ? undefined : target} saving={save.isPending} error={save.error instanceof Error ? save.error.message : undefined} onSave={(value) => save.mutate({ value, ...(target === "new" ? {} : { id: target.id }) })} /></Modal>}
    </section>
  );
}
