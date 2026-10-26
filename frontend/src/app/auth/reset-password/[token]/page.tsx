"use client";

import { useParams, useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import { ResetPasswordDone, ResetPasswordFormCard, ResetPasswordInvalidLink } from "@/components/auth/reset-password-panels";
import { confirmPasswordReset, getPasswordResetInfo } from "@/lib/password-reset-api";
import type { PasswordResetInfo } from "@/types/api";

export default function ResetPasswordPage() {
  const params = useParams();
  const router = useRouter();
  const token = typeof params.token === "string" ? params.token : Array.isArray(params.token) ? params.token[0] : "";

  const [info, setInfo] = useState<PasswordResetInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    getPasswordResetInfo(token)
      .then(setInfo)
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : "Link non valido"));
  }, [token]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    if (password !== confirmPassword) {
      setSubmitError("Le password non coincidono");
      return;
    }
    if (password.length < 8) {
      setSubmitError("La password deve essere di almeno 8 caratteri");
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset(token, password);
      setDone(true);
    } catch (error: unknown) {
      setSubmitError(error instanceof Error ? error.message : "Ripristino non riuscito");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return <ResetPasswordDone onGoToLogin={() => router.push("/login")} />;
  }

  if (loadError) {
    return <ResetPasswordInvalidLink message={loadError} />;
  }

  if (!info) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f5f7f4]">
        <p className="text-sm text-gray-500">Verifica link in corso...</p>
      </main>
    );
  }

  return (
    <ResetPasswordFormCard
      info={info}
      password={password}
      confirmPassword={confirmPassword}
      submitError={submitError}
      submitting={submitting}
      onPasswordChange={setPassword}
      onConfirmPasswordChange={setConfirmPassword}
      onSubmit={handleSubmit}
    />
  );
}
