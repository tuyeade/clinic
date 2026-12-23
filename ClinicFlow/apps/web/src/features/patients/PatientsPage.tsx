import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Search, UserRoundPlus, Pencil, Eye, Archive } from "lucide-react";
import { z } from "zod";
import { useAuth } from "../auth/AuthProvider";
import { apiRequest, formatDate, formatDateTime } from "../../lib/api";
import { Button, EmptyState, ErrorBanner, Field, inputClass, Modal, PageHeader } from "../../components/ui/PageParts";

type Patient = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  emergencyContact: string | null;
  medicalHistory?: string | null;
  allergies?: string | null;
  appointmentsCount?: number;
  appointments?: {
    id: string;
    startsAt: string;
    status: string;
    practitioner: { name: string };
    service: { name: string };
  }[];
};

const schema = z.object({
  firstName: z.string().trim().min(1, "First name is required."),
  lastName: z.string().trim().min(1, "Last name is required."),
  phone: z.string().trim().min(3, "Enter a phone number."),
  email: z.union([z.string().email("Enter a valid email address."), z.literal("")]),
  dateOfBirth: z.string(),
  gender: z.string(),
  address: z.string().max(500),
  emergencyContact: z.string().max(200),
  medicalHistory: z.string().max(5000),
  allergies: z.string().max(2000),
});
type PatientValues = z.infer<typeof schema>;
const blank: PatientValues = {
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
  dateOfBirth: "",
  gender: "",
  address: "",
  emergencyContact: "",
  medicalHistory: "",
  allergies: "",
};

function PatientForm({
  patient,
  saving,
  error,
  onSave,
}: {
  patient?: Patient;
  saving: boolean;
  error?: string;
  onSave: (values: PatientValues) => void;
}) {
  const { user } = useAuth();
  const canEditClinical = user?.role === "ADMIN" || user?.role === "DOCTOR" || user?.role === "NURSE";
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PatientValues>({
    resolver: zodResolver(schema),
    defaultValues: blank,
  });

  useEffect(() => {
    reset(patient
      ? {
          ...blank,
          ...patient,
          dateOfBirth: patient.dateOfBirth ? new Date(patient.dateOfBirth).toISOString().slice(0, 10) : "",
          email: patient.email ?? "",
          gender: patient.gender ?? "",
          address: patient.address ?? "",
          emergencyContact: patient.emergencyContact ?? "",
          medicalHistory: patient.medicalHistory ?? "",
          allergies: patient.allergies ?? "",
        }
      : blank);
  }, [patient, reset]);

  const field = (name: keyof PatientValues, label: string, type = "text") => (
    <Field label={label} error={errors[name]?.message}>
      <input {...register(name)} type={type} className={inputClass()} />
    </Field>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(event) =>
        void handleSubmit((values) => onSave({
          ...values,
          dateOfBirth: values.dateOfBirth ? new Date(`${values.dateOfBirth}T00:00:00`).toISOString() : "",
        }))(event)
      }
    >
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("firstName", "First name")}
        {field("lastName", "Last name")}
        {field("phone", "Phone number", "tel")}
        {field("email", "Email address", "email")}
        {field("dateOfBirth", "Date of birth", "date")}
        <Field label="Gender">
          <select {...register("gender")} className={inputClass()}>
            <option value="">Not specified</option>
            <option>Female</option>
            <option>Male</option>
            <option>Other</option>
            <option>Prefer not to say</option>
          </select>
        </Field>
        <div className="sm:col-span-2">{field("address", "Address")}</div>
        <div className="sm:col-span-2">{field("emergencyContact", "Emergency contact")}</div>
        {canEditClinical && (
          <>
            <Field label="Medical history">
              <textarea {...register("medicalHistory")} rows={3} className={inputClass()} />
            </Field>
            <Field label="Allergies">
              <textarea {...register("allergies")} rows={3} className={inputClass()} />
            </Field>
          </>
        )}
      </div>
      <div className="flex justify-end border-t border-slate-100 pt-4">
        <Button type="submit" disabled={saving}>{saving ? "Saving..." : patient ? "Save changes" : "Register patient"}</Button>
      </div>
    </form>
  );
}

function PatientDetails({ patient }: { patient: Patient }) {
  const { user } = useAuth();
  const clinical = user?.role === "ADMIN" || user?.role === "DOCTOR" || user?.role === "NURSE";
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          ["Phone", patient.phone],
          ["Email", patient.email || "—"],
          ["Date of birth", patient.dateOfBirth ? formatDate(patient.dateOfBirth) : "—"],
          ["Gender", patient.gender || "—"],
          ["Address", patient.address || "—"],
          ["Emergency contact", patient.emergencyContact || "—"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
            <p className="mt-1 text-sm text-slate-700">{value}</p>
          </div>
        ))}
      </div>
      {clinical && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-clinic-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-clinic-600">Medical history</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{patient.medicalHistory || "No history recorded."}</p></div>
          <div className="rounded-lg bg-amber-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Allergies</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{patient.allergies || "No allergies recorded."}</p></div>
        </div>
      )}
      <div>
        <h3 className="mb-2 text-sm font-semibold text-clinic-900">Appointment history</h3>
        {!patient.appointments?.length ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">No appointments recorded.</p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
            {patient.appointments.map((appointment) => (
              <div key={appointment.id} className="flex flex-wrap justify-between gap-2 px-3 py-3 text-xs">
                <span className="font-medium text-slate-700">{formatDateTime(appointment.startsAt)}</span>
                <span className="text-slate-500">{appointment.service.name} · {appointment.practitioner.name}</span>
                <span className="text-clinic-700">{appointment.status.replaceAll("_", " ")}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PatientsPage() {
  const [search, setSearch] = useState("");
  const [formTarget, setFormTarget] = useState<Patient | "new" | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canRegister = user?.role === "ADMIN" || user?.role === "RECEPTIONIST";
  const canArchive = user?.role === "ADMIN";
  const patients = useQuery({
    queryKey: ["patients", search],
    queryFn: () => apiRequest<Patient[]>(`/patients?q=${encodeURIComponent(search)}`),
  });
  const selected = useQuery({
    queryKey: ["patient", selectedId],
    queryFn: () => apiRequest<Patient>(`/patients/${selectedId}`),
    enabled: !!selectedId,
  });
  const save = useMutation({
    mutationFn: ({ values, id }: { values: PatientValues; id?: string }) =>
      apiRequest<Patient>(id ? `/patients/${id}` : "/patients", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["patients"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setFormTarget(null);
    },
  });
  const archive = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/patients/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["patients"] }),
  });

  return (
    <section className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Patients"
        description="Contact details, visit history, and clinical information."
        action={canRegister ? <Button onClick={() => { save.reset(); setFormTarget("new"); }}><UserRoundPlus className="h-4 w-4" />New patient</Button> : undefined}
      />
      {patients.isError && <ErrorBanner message={patients.error instanceof Error ? patients.error.message : "Could not load patients."} />}
      {archive.isError && <ErrorBanner message={archive.error instanceof Error ? archive.error.message : "Could not archive patient."} />}
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-[350px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, phone or email" className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none focus:border-clinic-500" />
        </label>
        <span className="text-xs text-slate-400">{patients.data?.length ?? 0} patients</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead className="border-b border-slate-100 bg-slate-50/60">
              <tr>{["Patient", "Phone", "Email", "Gender", "Visits", ""].map((heading) => <th key={heading} className="px-4 py-3 text-[10px] font-bold uppercase tracking-wide text-slate-400">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {patients.isLoading ? (
                Array.from({ length: 5 }, (_, index) => <tr key={index}><td colSpan={6} className="px-4 py-5"><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>)
              ) : patients.data?.length ? patients.data.map((patient) => (
                <tr key={patient.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 text-xs font-semibold text-clinic-900">{patient.firstName} {patient.lastName}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{patient.phone}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{patient.email || "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{patient.gender || "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{patient.appointmentsCount ?? 0}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => setSelectedId(patient.id)} className="rounded-md p-2 text-slate-400 hover:bg-clinic-50 hover:text-clinic-700" aria-label="View patient"><Eye className="h-4 w-4" /></button>
                      <button type="button" onClick={() => { save.reset(); setFormTarget(patient); }} className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Edit patient"><Pencil className="h-4 w-4" /></button>
                      {canArchive && <button type="button" onClick={() => { if (window.confirm(`Archive ${patient.firstName} ${patient.lastName}? Their linked history will remain.`)) archive.mutate(patient.id); }} className="rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Archive patient"><Archive className="h-4 w-4" /></button>}
                    </div>
                  </td>
                </tr>
              )) : <tr><td colSpan={6}><EmptyState>{search ? "No patients match that search." : "No patients yet. Register your first patient to begin."}</EmptyState></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {formTarget && (
        <Modal title={formTarget === "new" ? "Register patient" : `Edit ${formTarget.firstName} ${formTarget.lastName}`} onClose={() => setFormTarget(null)}>
          <PatientForm
            patient={formTarget === "new" ? undefined : formTarget}
            saving={save.isPending}
            error={save.error instanceof Error ? save.error.message : undefined}
            onSave={(values) => save.mutate({ values, ...(formTarget === "new" ? {} : { id: formTarget.id }) })}
          />
        </Modal>
      )}
      {selectedId && (
        <Modal title={selected.data ? `${selected.data.firstName} ${selected.data.lastName}` : "Patient details"} onClose={() => setSelectedId(null)}>
          {selected.isLoading ? <p className="py-8 text-center text-sm text-slate-400">Loading patient details...</p>
            : selected.error ? <ErrorBanner message={selected.error instanceof Error ? selected.error.message : "Could not load patient."} />
              : selected.data && <PatientDetails patient={selected.data} />}
        </Modal>
      )}
    </section>
  );
}
