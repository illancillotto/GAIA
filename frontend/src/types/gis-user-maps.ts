export interface GisUserMap {
  layer_id: string;
  title: string;
  group: "consorzio" | "regione";
  visible: boolean;
  locked: boolean;
  personal_data: boolean;
}

export interface GisUserMaps {
  user_id: number;
  can_receive_maps: boolean;
  items: GisUserMap[];
}

export interface GisUserMapsChange {
  grant?: string[];
  revoke?: string[];
}
