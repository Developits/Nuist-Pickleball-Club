import { useState, type FormEvent, type ReactNode } from "react";
import {
  ApiError,
  loginUser,
  registerUser,
  type PublicUser,
} from "../api.ts";

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 px-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none";
const labelClass = "block text-sm font-medium text-slate-700";
const primaryButtonClass =
  "min-h-11 w-full rounded-full bg-slate-900 px-5 text-base font-semibold text-white disabled:opacity-50";

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children}
    </div>
  );
}

function FormShell({
  title,
  intro,
  error,
  notice,
  submitLabel,
  busy,
  busyLabel,
  onSubmit,
  children,
}: {
  title: string;
  intro: string;
  error: string | null;
  notice?: string | null;
  submitLabel: string;
  busy: boolean;
  busyLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto w-full max-w-md px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">
        {title}
      </h1>
      <p className="mt-2 text-base text-slate-600">{intro}</p>
      {notice ? (
        <p
          role="status"
          className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-base text-emerald-800"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-base text-red-800"
        >
          {error}
        </p>
      ) : null}
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4" noValidate>
        {children}
        <button
          type="submit"
          disabled={busy}
          className={primaryButtonClass}
        >
          {busy ? busyLabel : submitLabel}
        </button>
      </form>
    </section>
  );
}

function formErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function LoginForm({
  initialStudentId,
  notice,
  onSuccess,
}: {
  initialStudentId: string;
  notice: string | null;
  onSuccess: (user: PublicUser) => void;
}) {
  const [studentId, setStudentId] = useState(initialStudentId);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await loginUser({
        student_id: studentId.trim(),
        password,
      });
      onSuccess(user);
    } catch (caught) {
      setError(
        formErrorMessage(
          caught,
          "Could not sign in. Check your connection and try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormShell
      title="Sign in"
      intro="Use your student ID and password."
      error={error}
      notice={notice}
      submitLabel="Sign in"
      busy={busy}
      busyLabel="Signing in…"
      onSubmit={onSubmit}
    >
      <Field id="login-student-id" label="Student ID">
        <input
          id="login-student-id"
          className={inputClass}
          inputMode="numeric"
          autoComplete="username"
          placeholder="202600000099"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          required
        />
      </Field>
      <Field id="login-password" label="Password">
        <input
          id="login-password"
          type="password"
          className={inputClass}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </Field>
    </FormShell>
  );
}

export function RegisterForm({
  onRegistered,
}: {
  onRegistered: (studentId: string) => void;
}) {
  const [studentId, setStudentId] = useState("");
  const [name, setName] = useState("");
  const [gender, setGender] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await registerUser({
        student_id: studentId.trim(),
        name: name.trim(),
        gender,
        password,
      });
      onRegistered(studentId.trim());
    } catch (caught) {
      setError(
        formErrorMessage(
          caught,
          "Could not create your account. Check your connection and try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormShell
      title="Create account"
      intro="For NUIST students — instant sign-up, no approval needed."
      error={error}
      submitLabel="Create account"
      busy={busy}
      busyLabel="Creating account…"
      onSubmit={onSubmit}
    >
      <Field id="register-student-id" label="Student ID">
        <input
          id="register-student-id"
          className={inputClass}
          inputMode="numeric"
          autoComplete="username"
          placeholder="12 digits, starting with your year"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          required
        />
      </Field>
      <Field id="register-name" label="Name">
        <input
          id="register-name"
          className={inputClass}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </Field>
      <Field id="register-gender" label="Gender">
        <select
          id="register-gender"
          className={inputClass}
          value={gender}
          onChange={(e) => setGender(e.target.value)}
          required
        >
          <option value="" disabled>
            Select…
          </option>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </select>
      </Field>
      <Field id="register-password" label="Password">
        <input
          id="register-password"
          type="password"
          className={inputClass}
          autoComplete="new-password"
          placeholder="8–72 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </Field>
      <Field id="register-confirm-password" label="Confirm password">
        <input
          id="register-confirm-password"
          type="password"
          className={inputClass}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />
      </Field>
    </FormShell>
  );
}
