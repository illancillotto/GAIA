import { request } from "@/lib/api";
import type { GisPeopleMaps, GisUserMaps, GisUserMapsChange } from "@/types/gis-user-maps";

export async function getGisUserMaps(token: string, userId: number): Promise<GisUserMaps> {
  return request<GisUserMaps>(`/gis/users/${userId}/maps`, { headers: { Authorization: `Bearer ${token}` } });
}

export async function updateGisUserMaps(token: string, userId: number, change: GisUserMapsChange): Promise<GisUserMaps> {
  return request<GisUserMaps>(`/gis/users/${userId}/maps`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(change),
  });
}

export async function listGisPeopleMaps(token: string): Promise<GisPeopleMaps> {
  return request<GisPeopleMaps>("/gis/users/maps", { headers: { Authorization: `Bearer ${token}` } });
}
