import { request } from "@/lib/api";
import type { ParticellaPopupTitolare } from "@/types/gis";

/** Titolare della particella: se manca in GAIA il backend lo cerca in Capacitas. */
export async function catastoGisGetPopupTitolare(token: string, id: string): Promise<ParticellaPopupTitolare | null> {
  return request<ParticellaPopupTitolare | null>(`/catasto/gis/particella/${id}/titolare`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}
