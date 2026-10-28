"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  ActivationAlreadyActivated,
  ActivationDone,
  ActivationFormCard,
  ActivationInvalidLink,
} from "@/components/auth/account-activation-panels";
import { getApiBaseUrl } from "@/lib/api";

type ActivationInfo = {
  user_id: number;
  username: string;
  email: string;
  full_name: string | null;
  already_activated: boolean;
};

function inviteError(payload: { detail?: unknown } | null, res: Response): Error {
  return new Error(String(payload?.detail ?? res.statusText ?? "Errore"));
}

async function fetchActivationInfo(token: string): Promise<ActivationInfo> {
  const res = await fetch(`${getApiBaseUrl()}/auth/user-invite/${token}`, { cache: "no-store" });
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    throw inviteError(payload, res);
  }
  return res.json() as Promise<ActivationInfo>;
}

async function submitActivation(token: string, password: string) {
  const res = await fetch(`${getApiBaseUrl()}/auth/user-invite/${token}/activate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
    cache: "no-store",
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw inviteError(payload, res);
  }
  return payload as { user_id: number; username: string; message: string };
}

export default function AccountActivationPage() {
  const params = useParams();
  const router = useRouter();
  const token = typeof params.token === "string" ? params.token : Array.isArray(params.token) ? params.token[0] : "";

  const [info, setInfo] = useState<ActivationInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetchActivationInfo(token)
      .then(setInfo)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Errore"));
  }, [token]);

  async function handleSubmit(event: React.FormEvent) {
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
      await submitActivation(token, password);
      setDone(true);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Errore durante l'attivazione");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return <ActivationDone onGoToLogin={() => router.push("/login")} />;
  }

  if (loadError) {
    return <ActivationInvalidLink message={loadError} />;
  }

  if (info?.already_activated) {
    return <ActivationAlreadyActivated onGoToLogin={() => router.push("/login")} />;
  }

  if (!info) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f7f4]">
        <p className="text-sm text-gray-500">Caricamento in corso...</p>
      </div>
    );
  }

  return (
    <ActivationFormCard
      username={info.username}
      email={info.email}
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
