import { requestBlob } from "@/lib/api/core";

export async function createGisReadyQgisProject(token: string): Promise<Blob> {
  return requestBlob("/gis/qgis/ready-project", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}
