import { EditNoticePage } from "@/components/ruolo/solleciti/edit-notice";

export default async function Page({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params;
  return <EditNoticePage itemId={itemId} />;
}
