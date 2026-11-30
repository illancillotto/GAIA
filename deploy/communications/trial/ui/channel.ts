export function trialChannel() {
  return process.env.NEXT_PUBLIC_API_BASE_URL === "/api/prove-email"
    ? { channel: "email", label: "Email" } as const
    : { channel: "pec", label: "PEC" } as const;
}
