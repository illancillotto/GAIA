import { ResendPage } from "@/components/communications/resend";

export default async function Page({ params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params;
  return <ResendPage messageId={messageId} />;
}
