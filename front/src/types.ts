import { LatLngTuple } from "leaflet";

export interface Rooftop {
  id: string;
  points: LatLngTuple[];
  area?: number;
}

export interface RayFluxArea {
  area_id: string;
  name: string;
  area_types: string[];
  bounds_wgs84?: [number, number, number, number];
  center_latlon?: [number, number];
  area_km2: number;
  buildings_count: number;
  has_usable: boolean;
  has_solar: boolean;
}

export interface RayFluxBuildingProps {
  building_id: number;
  gross_area_m2?: number;
  building_height_m?: number;
  num_floors?: number;
  usable_area_m2?: number;
  usable_area_pct?: number;
  obstacle_area_m2?: number;
  obstacle_count?: number;
  suitability_status?: string;
  mean_kwh_m2_yr?: number;
  mean_svf?: number;
  mean_shadow_pct?: number;
  installed_capacity_kwp?: number;
  elec_yield_mwh_yr?: number;
  gi_cluster_class?: string;
  [key: string]: number | string | undefined;
}

export interface RayFluxBuildingSelection {
  areaId: string;
  areaName: string;
  lat: number;
  lng: number;
  props: RayFluxBuildingProps;
}
