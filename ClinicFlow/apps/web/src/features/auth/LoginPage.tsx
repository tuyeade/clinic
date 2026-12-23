import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useAuth } from "./AuthProvider";

const schema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});
type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  const { login, loginPending } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (values) => {
    setServerError("");
    try {
      await login(values.email, values.password);
      navigate("/", { replace: true });
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Sign-in failed.");
    }
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7faf9] px-4 py-10">
      <div className="w-full max-w-[410px] rounded-2xl border border-slate-200 bg-white p-7 shadow-card sm:p-9">
        <div className="mb-8 flex items-center gap-3">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-clinic-50 text-clinic-600">
            <span className="h-5 w-5 rounded-full border-[3px] border-current" />
            <span className="absolute right-0 top-1 h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <span>
            <strong className="block text-lg tracking-tight text-clinic-900">ClinicFlow</strong>
            <span className="text-[9px] font-bold uppercase tracking-[0.3em] text-slate-400">
              Clinic operations
            </span>
          </span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-clinic-900">Welcome back</h1>
        <p className="mt-1 text-sm text-slate-500">Sign in to your clinic workspace.</p>
        <form className="mt-7 space-y-4" onSubmit={(event) => void onSubmit(event)}>
          <label className="block text-sm font-medium text-slate-700">
            Email address
            <input
              {...register("email")}
              type="email"
              autoComplete="username"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-clinic-500 focus:ring-2 focus:ring-clinic-100"
            />
            {errors.email && <span className="mt-1 block text-xs text-rose-600">{errors.email.message}</span>}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Password
            <input
              {...register("password")}
              type="password"
              autoComplete="current-password"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-clinic-500 focus:ring-2 focus:ring-clinic-100"
            />
            {errors.password && <span className="mt-1 block text-xs text-rose-600">{errors.password.message}</span>}
          </label>
          {serverError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              {serverError}
            </p>
          )}
          <button
            type="submit"
            disabled={loginPending}
            className="w-full rounded-lg bg-clinic-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-clinic-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loginPending ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <p className="mt-6 text-center text-xs leading-5 text-slate-400">
          No default credentials are provided. Create the first administrator from your local environment.
        </p>
      </div>
    </main>
  );
}
