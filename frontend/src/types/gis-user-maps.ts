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

export interface GisPersonMaps {
  user_id: number;
  name: string;
  can_receive_maps: boolean;
  sees_all: boolean;
  visible_count: number;
}

export interface GisPeopleMaps {
  map_count: number;
  items: GisPersonMaps[];
}
