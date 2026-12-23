import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiRequest, formatDateTime } from "../lib/api";
import { useAuth, type UserRole } from "../features/auth/AuthProvider";
import { Button, EmptyState, ErrorBanner, Field, inputClass, Modal, PageHeader } from "../components/ui/PageParts";

type UserRecord = { id: string; name: string; email: string; role: UserRole; active: boolean; createdAt?: string };
type AuditEntry = { id: string; action: string; entity: string; createdAt: string; user: { name: string } | null };
const roles: UserRole[] = ["ADMIN", "RECEPTIONIST", "DOCTOR", "NURSE", "ACCOUNTANT"];
const newUserSchema = z.object({
  name: z.string().trim().min(2, "Enter a name."),
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(12, "Use at least 12 characters."),
  role: z.enum(roles),
});
type NewUser = z.infer<typeof newUserSchema>;
const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  newPassword: z.string().min(12, "Use at least 12 characters."),
});
type PasswordValues = z.infer<typeof passwordSchema>;

function NewUserForm({ saving, error, onSave }: { saving: boolean; error?: string; onSave: (value: NewUser) => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<NewUser>({ resolver: zodResolver(newUserSchema), defaultValues: { name: "", email: "", password: "", role: "RECEPTIONIST" } });
  return <form className="space-y-4" onSubmit={(event) => void handleSubmit(onSave)(event)}>
    {error && <ErrorBanner message={error} />}
    <Field label="Full name" error={errors.name?.message}><input {...register("name")} className={inputClass()} /></Field>
    <Field label="Email address" error={errors.email?.message}><input type="email" autoComplete="email" {...register("email")} className={inputClass()} /></Field>
    <Field label="Temporary password (12+ characters)" error={errors.password?.message}><input type="password" autoComplete="new-password" {...register("password")} className={inputClass()} /></Field>
    <Field label="Role"><select {...register("role")} className={inputClass()}>{roles.map((role) => <option key={role} value={role}>{role}</option>)}</select></Field>
    <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create account"}</Button></div>
  </form>;
}

function PasswordForm({ saving, error, success, onSave }: { saving: boolean; error?: string; success: boolean; onSave: (value: PasswordValues) => void }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema) });
  useEffect(() => {
    if (success) reset({ currentPassword: "", newPassword: "" });
  }, [success, reset]);
  return <form className="max-w-[520px] space-y-4" onSubmit={(event) => void handleSubmit((values) => onSave(values))(event)}>
    {error && <ErrorBanner message={error} />}
    {success && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700">Password updated. Other active sessions were signed out.</p>}
    <Field label="Current password" error={errors.currentPassword?.message}><input type="password" autoComplete="current-password" {...register("currentPassword")} className={inputClass()} /></Field>
    <Field label="New password (at least 12 characters)" error={errors.newPassword?.message}><input type="password" autoComplete="new-password" {...register("newPassword")} className={inputClass()} /></Field>
    <Button type="submit" disabled={saving}>{saving ? "Updating..." : "Update password"}</Button>
  </form>;
}

export function SettingsPage() {
  const { user } = useAuth();
  const [adding, setAdding] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const client = useQueryClient();
  const admin = user?.role === "ADMIN";
  const users = useQuery({ queryKey: ["users"], queryFn: () => apiRequest<UserRecord[]>("/auth/users"), enabled: admin });
  const audit = useQuery({ queryKey: ["audit"], queryFn: () => apiRequest<AuditEntry[]>("/reports/audit"), enabled: admin });
  const create = useMutation({
    mutationFn: (value: NewUser) => apiRequest<UserRecord>("/auth/users", { method: "POST", body: JSON.stringify(value) }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["users"] }); setAdding(false); },
  });
  const update = useMutation({
    mutationFn: ({ id, role, active }: { id: string; role: UserRole; active: boolean }) => apiRequest<UserRecord>(`/auth/users/${id}`, { method: "PUT", body: JSON.stringify({ role, active }) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
  const changePassword = useMutation({
    mutationFn: (value: PasswordValues) => apiRequest<{ status: string }>("/auth/password", { method: "POST", body: JSON.stringify(value) }),
    onSuccess: () => setPasswordChanged(true),
  });

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Account settings" description="Manage your ClinicFlow account and secure access." />
      <div className="mb-5 rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Signed in as</p>
        <p className="mt-1 text-lg font-semibold text-clinic-900">{user?.name}</p>
        <p className="mt-1 text-sm text-slate-500">{user?.email} · {user?.role}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-sm font-semibold text-clinic-900">Change password</h2>
        <PasswordForm saving={changePassword.isPending} error={changePassword.error instanceof Error ? changePassword.error.message : undefined} success={passwordChanged} onSave={(value) => { setPasswordChanged(false); changePassword.mutate(value); }} />
      </div>
      {admin && <>
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div><h2 className="text-sm font-semibold text-clinic-900">User accounts</h2><p className="mt-1 text-[11px] text-slate-400">Manage role access and account status.</p></div>
            <Button onClick={() => { create.reset(); setAdding(true); }}>Add user</Button>
          </div>
          {users.isError && <div className="p-4"><ErrorBanner message={users.error instanceof Error ? users.error.message : "Could not load users."} /></div>}
          {update.isError && <div className="p-4"><ErrorBanner message={update.error instanceof Error ? update.error.message : "Could not update user."} /></div>}
          <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left">
            <thead className="bg-slate-50/60"><tr>{["User", "Role", "Status", "Access control"].map((item) => <th key={item} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{item}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{users.isLoading ? <tr><td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-400">Loading user accounts…</td></tr>
              : users.data?.length ? users.data.map((record) => <tr key={record.id}>
                <td className="px-4 py-3"><p className="text-xs font-semibold text-slate-700">{record.name}</p><p className="mt-0.5 text-[11px] text-slate-400">{record.email}</p></td>
                <td className="px-4 py-3"><select disabled={record.id === user?.id || update.isPending} value={record.role} onChange={(event) => update.mutate({ id: record.id, role: event.target.value as UserRole, active: record.active })} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs disabled:bg-slate-50" aria-label={`Role for ${record.name}`}>{roles.map((role) => <option key={role}>{role}</option>)}</select></td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${record.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{record.active ? "Active" : "Inactive"}</span></td>
                <td className="px-4 py-3"><Button variant="secondary" disabled={record.id === user?.id || update.isPending} onClick={() => {
                  if (record.active && !window.confirm(`Deactivate ${record.name}? Their sessions will end immediately.`)) return;
                  update.mutate({ id: record.id, role: record.role, active: !record.active });
                }}>{record.id === user?.id ? "Current account" : record.active ? "Deactivate" : "Activate"}</Button></td>
              </tr>) : <tr><td colSpan={4}><EmptyState>No user accounts found.</EmptyState></td></tr>}</tbody>
          </table></div>
        </div>
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-clinic-900">Recent audit activity</h2></div>
          {audit.isError && <div className="p-4"><ErrorBanner message={audit.error instanceof Error ? audit.error.message : "Could not load audit records."} /></div>}
          {audit.data?.length ? <div className="divide-y divide-slate-100">{audit.data.slice(0, 20).map((entry) => <div key={entry.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-xs"><span className="text-slate-600">{entry.user?.name ?? "System"} · {entry.action} {entry.entity}</span><span className="text-slate-400">{formatDateTime(entry.createdAt)}</span></div>)}</div> : !audit.isLoading && <EmptyState>No audit events recorded.</EmptyState>}
        </div>
      </>}
      {adding && <Modal title="Create user account" onClose={() => setAdding(false)}><NewUserForm saving={create.isPending} error={create.error instanceof Error ? create.error.message : undefined} onSave={(value) => create.mutate(value)} /></Modal>}
    </section>
  );
}
