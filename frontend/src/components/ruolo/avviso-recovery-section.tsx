import { AvvisoNotificationsSection } from "@/components/ruolo/avviso-notifications-section";
import { AvvisoRegisterLink } from "@/components/ruolo/notice-register/avviso-register-link";
import { StepAvvisoCard } from "@/components/ruolo/step-avviso-card";

export function AvvisoRecoverySection({ token, avvisoId, embedded }: { token: string | null; avvisoId: string; embedded: boolean }) {
  return (
    <div className="space-y-4">
      <AvvisoNotificationsSection token={token} avvisoId={avvisoId} />
      <AvvisoRegisterLink avvisoId={avvisoId} newTab={embedded} />
      <StepAvvisoCard token={token} avvisoId={avvisoId} />
    </div>
  );
}
