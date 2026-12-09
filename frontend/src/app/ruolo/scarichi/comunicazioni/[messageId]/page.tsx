import { ScarichiMessagePage } from "@/components/ruolo/scarichi/message-page";

export default async function Page({ params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params;
  return <ScarichiMessagePage messageId={messageId} />;
}
