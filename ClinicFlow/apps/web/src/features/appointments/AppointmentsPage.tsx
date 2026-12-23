import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, Eye, Pencil, Plus, Search, XCircle } from "lucide-react";
import { z } from "zod";
import { apiRequest, formatDateTime, formatEtb } from "../../lib/api";
import { useAuth } from "../auth/AuthProvider";
import { Button, EmptyState, ErrorBanner, Field, inputClass, Modal, PageHeader } from "../../components/ui/PageParts";

type PatientOption = { id: string; firstName: string; lastName: string; phone: string };
type PractitionerOption = { id: string; name: string; specialty: string; active: boolean };
type ServiceOption = { id: string; name: string; price: number; active: boolean };
type Appointment = {
  id: string;
  startsAt: string;
  durationMin: number;
  status: string;
  notes: string | null;
  patient: PatientOption;
  practitioner: PractitionerOption;
  service: ServiceOption;
};
const statuses = ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"] as const;
const schema = z.object({
  patientId: z.string().min(1, "Choose a patient."),
  practitionerId: z.string().min(1, "Choose a practitioner."),
  serviceId: z.string().min(1, "Choose a service."),
  startsAt: z.string().min(1, "Choose a date and time."),
  durationMin: z.coerce.number().int().min(10).max(480),
  status: z.enum(statuses),
  notes: z.string().max(2000),
});
type FormInput = z.input<typeof schema>;
type Values = z.output<typeof schema>;
function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
const defaultStart = () => {
  const date = new Date();
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  return localDateTime(date.toISOString());
};

function AppointmentForm({ appointment, patients, practitioners, services, saving, error, onSave }: {
  appointment?: Appointment;
  patients: PatientOption[];
  practitioners: PractitionerOption[];
  services: ServiceOption[];
  saving: boolean;
  error?: string;
  onSave: (value: Values) => void;
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<FormInput, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: appointment
      ? {
          patientId: appointment.patient.id,
          practitionerId: appointment.practitioner.id,
          serviceId: appointment.service.id,
          startsAt: localDateTime(appointment.startsAt),
          durationMin: appointment.durationMin,
          status: appointment.status as Values["status"],
          notes: appointment.notes ?? "",
        }
      : { patientId: "", practitionerId: "", serviceId: "", startsAt: defaultStart(), durationMin: 30, status: "SCHEDULED", notes: "" },
  });
  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit((values) => onSave({
      ...values,
      startsAt: new Date(values.startsAt).toISOString(),
    }))(event)}>
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Patient" error={errors.patientId?.message}><select {...register("patientId")} className={inputClass()}><option value="">Select patient</option>{patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.firstName} {patient.lastName} · {patient.phone}</option>)}</select></Field>
        <Field label="Practitioner" error={errors.practitionerId?.message}><select {...register("practitionerId")} className={inputClass()}><option value="">Select practitioner</option>{practitioners.filter((item) => item.active).map((person) => <option key={person.id} value={person.id}>{person.name} · {person.specialty}</option>)}</select></Field>
        <Field label="Service" error={errors.serviceId?.message}><select {...register("serviceId")} className={inputClass()}><option value="">Select service</option>{services.filter((item) => item.active).map((service) => <option key={service.id} value={service.id}>{service.name} · {formatEtb(service.price)}</option>)}</select></Field>
        <Field label="Date and time" error={errors.startsAt?.message}><input type="datetime-local" {...register("startsAt")} className={inputClass()} /></Field>
        <Field label="Duration (minutes)" error={errors.durationMin?.message}><input type="number" min="10" max="480" step="5" {...register("durationMin")} className={inputClass()} /></Field>
        <Field label="Status"><select {...register("status")} className={inputClass()}>{statuses.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label="Appointment notes"><textarea rows={3} {...register("notes")} className={inputClass()} /></Field></div>
      </div>
      <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit" disabled={saving}>{saving ? "Saving..." : appointment ? "Save appointment" : "Book appointment"}</Button></div>
    </form>
  );
}

function StatusBadge({ status }: { status: string }) {
  const style = status === "COMPLETED" ? "bg-emerald-50 text-emerald-700" : status === "CANCELLED" || status === "NO_SHOW" ? "bg-rose-50 text-rose-700" : status === "CHECKED_IN" || status === "IN_PROGRESS" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${style}`}>{status.replaceAll("_", " ")}</span>;
}

export function AppointmentsPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [day, setDay] = useState("");
  const [target, setTarget] = useState<Appointment | "new" | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (status) params.set("status", status);
  if (day) { params.set("from", new Date(`${day}T00:00:00`).toISOString()); params.set("to", new Date(`${day}T23:59:59.999`).toISOString()); }
  const query = useQuery({ queryKey: ["appointments", search, status, day], queryFn: () => apiRequest<Appointment[]>(`/appointments?${params}`) });
  const patients = useQuery({ queryKey: ["patients", "appointment-options"], queryFn: () => apiRequest<PatientOption[]>("/patients") });
  const practitioners = useQuery({ queryKey: ["practitioners"], queryFn: () => apiRequest<PractitionerOption[]>("/practitioners") });
  const services = useQuery({ queryKey: ["services"], queryFn: () => apiRequest<ServiceOption[]>("/services") });
  const save = useMutation({
    mutationFn: ({ value, id }: { value: Values; id?: string }) => apiRequest<Appointment>(id ? `/appointments/${id}` : "/appointments", { method: id ? "PUT" : "POST", body: JSON.stringify(value) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["appointments"] }); await queryClient.invalidateQueries({ queryKey: ["dashboard"] }); setTarget(null); },
  });
  const updateStatus = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: string }) => apiRequest<Appointment>(`/appointments/${id}`, { method: "PUT", body: JSON.stringify({ status: nextStatus }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["appointments"] }); await queryClient.invalidateQueries({ queryKey: ["dashboard"] }); },
  });
  const canManage = user?.role === "ADMIN" || user?.role === "RECEPTIONIST";
  const viewAppointment = query.data?.find((item) => item.id === detailsId);

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Appointments" description="Book, reschedule, and track clinic visits." action={canManage ? <Button onClick={() => { save.reset(); setTarget("new"); }}><Plus className="h-4 w-4" />New appointment</Button> : undefined} />
      {query.isError && <ErrorBanner message={query.error instanceof Error ? query.error.message : "Could not load appointments."} />}
      {updateStatus.isError && <ErrorBanner message={updateStatus.error instanceof Error ? updateStatus.error.message : "Could not update appointment status."} />}
      <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(180px,1fr)_190px_170px]">
        <label className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search patient, doctor or service" className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none focus:border-clinic-500" /></label>
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-600"><option value="">All statuses</option>{statuses.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select>
        <label className="relative"><CalendarDays className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input type="date" value={day} onChange={(event) => setDay(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs text-slate-600" /></label>
      </div>
      <div className="mb-3 text-xs text-slate-400">{query.data?.length ?? 0} appointments {day ? `on ${day}` : "in schedule"}</div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left">
          <thead className="border-b border-slate-100 bg-slate-50/60"><tr>{["Date & time", "Patient", "Practitioner", "Service", "Fee", "Status", ""].map((item) => <th key={item} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{item}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {query.isLoading ? Array.from({ length: 5 }, (_, i) => <tr key={i}><td colSpan={7} className="px-4 py-5"><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>)
              : query.data?.length ? query.data.map((appointment) => <tr key={appointment.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3 text-xs font-medium text-slate-600">{formatDateTime(appointment.startsAt)}</td>
                <td className="px-4 py-3"><p className="text-xs font-semibold text-clinic-900">{appointment.patient.firstName} {appointment.patient.lastName}</p><p className="text-[10px] text-slate-400">{appointment.patient.phone}</p></td>
                <td className="px-4 py-3 text-xs text-slate-600">{appointment.practitioner.name}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{appointment.service.name}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{formatEtb(appointment.service.price)}</td>
                <td className="px-4 py-3"><StatusBadge status={appointment.status} /></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1">
                  <button type="button" onClick={() => setDetailsId(appointment.id)} className="rounded-md p-2 text-slate-400 hover:bg-clinic-50 hover:text-clinic-700" aria-label="View appointment"><Eye className="h-4 w-4" /></button>
                  {canManage && <button type="button" onClick={() => { save.reset(); setTarget(appointment); }} className="rounded-md p-2 text-slate-400 hover:bg-slate-100" aria-label="Edit appointment"><Pencil className="h-4 w-4" /></button>}
                  {canManage && !["CANCELLED", "COMPLETED"].includes(appointment.status) && <button type="button" onClick={() => { if (window.confirm("Cancel this appointment?")) updateStatus.mutate({ id: appointment.id, nextStatus: "CANCELLED" }); }} className="rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Cancel appointment"><XCircle className="h-4 w-4" /></button>}
                  {!canManage && (user?.role === "DOCTOR" || user?.role === "NURSE") && <select aria-label="Update appointment status" className="max-w-[130px] rounded-md border border-slate-200 px-2 text-[10px]" value={appointment.status} onChange={(event) => updateStatus.mutate({ id: appointment.id, nextStatus: event.target.value })}>{statuses.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select>}
                </div></td>
              </tr>) : <tr><td colSpan={7}><EmptyState>{search || status || day ? "No appointments match these filters." : "No appointments yet. Create an appointment to start the schedule."}</EmptyState></td></tr>}
          </tbody>
        </table></div>
      </div>

      {target && <Modal title={target === "new" ? "New appointment" : "Edit appointment"} onClose={() => setTarget(null)}>
        {patients.isError || practitioners.isError || services.isError ? <ErrorBanner message="Appointment form options could not be loaded. Try refreshing." /> : patients.isLoading || practitioners.isLoading || services.isLoading ? <p className="py-8 text-center text-sm text-slate-400">Loading appointment options...</p> : <AppointmentForm appointment={target === "new" ? undefined : target} patients={patients.data ?? []} practitioners={practitioners.data ?? []} services={services.data ?? []} saving={save.isPending} error={save.error instanceof Error ? save.error.message : undefined} onSave={(value) => save.mutate({ value, ...(target === "new" ? {} : { id: target.id }) })} />}
      </Modal>}
      {viewAppointment && <Modal title="Appointment details" onClose={() => setDetailsId(null)}>
        <div className="space-y-4">
          <div className="flex items-start justify-between"><div><p className="text-lg font-semibold text-clinic-900">{viewAppointment.patient.firstName} {viewAppointment.patient.lastName}</p><p className="mt-1 text-xs text-slate-500">{viewAppointment.patient.phone}</p></div><StatusBadge status={viewAppointment.status} /></div>
          <div className="grid gap-3 sm:grid-cols-2">{[["Date & time", formatDateTime(viewAppointment.startsAt)], ["Practitioner", viewAppointment.practitioner.name], ["Service", viewAppointment.service.name], ["Duration", `${viewAppointment.durationMin} minutes`], ["Service fee", formatEtb(viewAppointment.service.price)], ["Notes", viewAppointment.notes || "—"]].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 text-sm text-slate-700">{value}</p></div>)}</div>
          {canManage && <div className="flex justify-end"><Button variant="secondary" onClick={() => { setDetailsId(null); setTarget(viewAppointment); }}><Pencil className="h-4 w-4" />Edit booking</Button></div>}
        </div>
      </Modal>}
    </section>
  );
}
