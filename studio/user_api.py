"""
studio/user_api.py
Read-only Public User Portal API Router for the RayFlux User Frontend (`front/`).
Strictly exposes read-only geospatial solar analytics from PostGIS + geocoding & climate proxies.
Zero administrative, mutation, deletion, PostGIS control, or pipeline execution endpoints.
"""
from datetime import datetime, timedelta, timezone
import json
import re
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlencode

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
import geopandas as gpd
import requests

from studio.area_registry import area_registry
from studio.gis_service import get_area_vector_geojson

router = APIRouter(tags=["user-portal"])

MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

_STREET_PREFIX_RE = re.compile(
    r"^(?:خیابان|خ|بلوار|کوچه|بزرگراه|اتوبان|میدان|چهارراه|شهرک|محله|جاده|پاساژ|"
    r"street|st\.?|avenue|ave\.?|boulevard|blvd\.?|road|rd\.?)\s+",
    re.IGNORECASE,
)

# Simple in-memory TTL cache for reverse-geocoded city bounding boxes
_CITY_BOX_CACHE: Dict[str, Tuple[str, str, float]] = {}


class SolarReportRequest(BaseModel):
    lat: float
    lng: float
    area: Optional[float] = None
    city: Optional[str] = ""
    building_id: Optional[int] = None
    area_id: Optional[str] = None
    usable_area_m2: Optional[float] = None
    installed_capacity_kwp: Optional[float] = None
    elec_yield_mwh_yr: Optional[float] = None
    mean_kwh_m2_yr: Optional[float] = None


# ---------------- Read-Only RayFlux PostGIS User Endpoints ----------------

@router.get("/api/user/areas")
def user_list_areas():
    """Returns sanitized read-only list of analyzed study areas for the User Portal."""
    out: List[Dict[str, Any]] = []
    for a in area_registry.list_areas():
        st = a.get("section_status", {})
        # Only expose areas that have at least Section 1 footprints ready
        if not st.get("section1"):
            continue
        out.append({
            "area_id": a["area_id"],
            "name": a["name"],
            "area_types": a.get("area_types", []),
            "bounds_wgs84": a.get("bounds_wgs84"),
            "center_latlon": a.get("center_latlon"),
            "area_km2": a.get("area_km2", 0.0),
            "buildings_count": st.get("buildings_count", 0),
            "has_usable": bool(st.get("section2")),
            "has_solar": bool(st.get("section3")),
        })
    return {"areas": out}


@router.get("/api/user/areas/{area_id}/summary")
def user_area_summary(area_id: str):
    """Returns read-only solar energy KPIs and 12-month yield profile for a study area."""
    try:
        stats = area_registry.get_area_statistics(area_id, top_n=10)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    return {
        "area_id": area_id,
        "name": stats["area"]["name"],
        "bounds_wgs84": stats["area"].get("bounds_wgs84"),
        "center_latlon": stats["area"].get("center_latlon"),
        "kpis": stats.get("kpis", {}),
        "monthly_gwh": stats.get("monthly_gwh", []),
        "gi_breakdown": stats.get("gi_breakdown", {}),
    }


@router.get("/api/user/areas/{area_id}/buildings")
def user_area_buildings(
    area_id: str,
    max_features: int = Query(5000, ge=100, le=10000),
    simplify_m: float = Query(0.5, ge=0.0, le=5.0),
):
    """Returns WGS84 GeoJSON of analyzed buildings with exact RayFlux PostGIS solar & rooftop metrics."""
    try:
        area = area_registry.get_area(area_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    st = area.get("section_status", {})
    # Prefer richest completed layer: S3 Hotspots -> S2 Usable -> S1 Footprints
    layer_key = "hotspots" if st.get("section3") else ("usable_rooftops" if st.get("section2") else "footprints")

    cfg = area_registry.build_ecosystem_config(area_id)
    layer_map = {
        "hotspots": ("s03_solar_hotspots_final", cfg.db.s03_hotspots_final_shp),
        "usable_rooftops": ("s02_usable_rooftops", cfg.db.s02_usable_rooftops_shp),
        "footprints": ("s01_building_footprints", cfg.db.s01_footprints_shp),
    }
    gpkg_layer, shp_path = layer_map[layer_key]

    gdf = None
    if cfg.db.master_gpkg.exists():
        try:
            gdf = gpd.read_file(cfg.db.master_gpkg, layer=gpkg_layer)
        except Exception:
            gdf = None
    if gdf is None and shp_path.exists():
        gdf = gpd.read_file(shp_path)

    if gdf is None or gdf.empty:
        return {"type": "FeatureCollection", "features": [], "layer": layer_key, "count": 0}

    # Include monthly electricity columns for exact 12-month chart on click
    monthly_cols = [f"elec_mwh_m{m:02d}" for m in range(1, 13) if f"elec_mwh_m{m:02d}" in gdf.columns]
    base_cols = [
        c for c in [
            "building_id", "gross_area_m2", "building_height_m", "num_floors",
            "usable_area_m2", "usable_area_pct", "obstacle_area_m2", "obstacle_count",
            "suitability_status", "mean_kwh_m2_yr", "mean_svf", "mean_shadow_pct",
            "installed_capacity_kwp", "elec_yield_mwh_yr", "gi_cluster_class",
        ]
        if c in gdf.columns
    ]
    keep_cols = base_cols + monthly_cols

    if len(gdf) > max_features:
        sort_col = "elec_yield_mwh_yr" if "elec_yield_mwh_yr" in gdf.columns else (
            "usable_area_m2" if "usable_area_m2" in gdf.columns else "gross_area_m2"
        )
        if sort_col in gdf.columns:
            gdf = gdf.sort_values(sort_col, ascending=False).head(max_features)
        else:
            gdf = gdf.head(max_features)

    work = gdf[keep_cols + ["geometry"]].copy()
    if simplify_m > 0 and work.crs is not None and not work.crs.is_geographic:
        work["geometry"] = work.geometry.simplify(simplify_m, preserve_topology=True)
    work_wgs = work.to_crs("EPSG:4326")
    fc = json.loads(work_wgs.to_json())
    fc["layer"] = layer_key
    fc["count"] = len(work_wgs)
    return fc


# ---------------- Geocode, Climate & Solar Report Proxies (for User Frontend) ----------------

def _resolve_city_context(lat: float, lng: float, lang: str) -> Tuple[str, str]:
    cache_key = f"{lat:.2f},{lng:.2f},{lang}"
    cached = _CITY_BOX_CACHE.get(cache_key)
    if cached and cached[2] > time.time():
        return cached[0], cached[1]

    delta = 0.22
    city_name = ""
    viewbox = f"{lng - delta:.6f},{lat + delta:.6f},{lng + delta:.6f},{lat - delta:.6f}"
    try:
        res = requests.get(
            "https://nominatim.openstreetmap.org/reverse",
            params={"format": "jsonv2", "lat": f"{lat:.6f}", "lon": f"{lng:.6f}", "zoom": "10"},
            headers={"User-Agent": "RayFlux-UserPortal/1.0", "Accept-Language": "fa,en" if lang == "fa" else "en,fa"},
            timeout=6,
        )
        if res.ok:
            data = res.json()
            addr = data.get("address") or {}
            city_name = (
                addr.get("city") or addr.get("town") or addr.get("municipality")
                or addr.get("county") or data.get("name") or ""
            )
            bb = data.get("boundingbox")
            if isinstance(bb, list) and len(bb) == 4:
                south, north, west, east = [float(x) for x in bb]
                pad = 0.02
                viewbox = f"{west - pad:.6f},{north + pad:.6f},{east + pad:.6f},{south - pad:.6f}"
    except Exception:
        pass

    if len(_CITY_BOX_CACHE) > 200:
        _CITY_BOX_CACHE.clear()
    _CITY_BOX_CACHE[cache_key] = (city_name, viewbox, time.time() + 1800)
    return city_name, viewbox


def _query_nominatim(query: str, lang: str, viewbox: Optional[str] = None, bounded: bool = False) -> List[Dict[str, Any]]:
    params: Dict[str, str] = {"q": query, "format": "jsonv2", "limit": "6", "addressdetails": "1"}
    if viewbox:
        params["viewbox"] = viewbox
        if bounded:
            params["bounded"] = "1"
    res = requests.get(
        "https://nominatim.openstreetmap.org/search",
        params=params,
        headers={"User-Agent": "RayFlux-UserPortal/1.0", "Accept-Language": "fa,en" if lang == "fa" else "en,fa"},
        timeout=8,
    )
    if not res.ok:
        raise HTTPException(status_code=502, detail="Location search service unavailable.")
    items = res.json()
    if not isinstance(items, list):
        return []
    out = []
    for it in items:
        try:
            lat = float(it["lat"])
            lng = float(it["lon"])
            dn = str(it.get("display_name") or "")
            name = str(it.get("name") or dn.split(",")[0])
            if dn and -90 <= lat <= 90 and -180 <= lng <= 180:
                out.append({"name": name, "displayName": dn, "lat": lat, "lng": lng})
        except Exception:
            continue
    return out


@router.get("/api/geocode")
def user_geocode(
    q: str = Query(..., min_length=2, max_length=120),
    lang: str = Query("en"),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    zoom: float = Query(0.0),
    global_search: str = Query("0", alias="global"),
):
    lang_clean = "fa" if lang == "fa" else "en"
    raw_q = q.strip()
    has_center = lat is not None and lng is not None and -90 <= lat <= 90 and -180 <= lng <= 180

    if global_search != "1" and has_center and zoom >= 11:
        city_name, viewbox = _resolve_city_context(lat, lng, lang_clean)
        results = _query_nominatim(raw_q, lang_clean, viewbox=viewbox, bounded=True)
        if not results:
            stripped = _STREET_PREFIX_RE.sub("", raw_q).strip()
            if len(stripped) >= 2 and stripped != raw_q:
                results = _query_nominatim(stripped, lang_clean, viewbox=viewbox, bounded=True)
        seen = set()
        unique = []
        for r in results:
            k = f"{r['displayName']}|{r['lat']:.4f}|{r['lng']:.4f}"
            if k not in seen:
                seen.add(k)
                unique.append(r)
        return {"results": unique, "cityScope": city_name or None}

    results = _query_nominatim(raw_q, lang_clean)
    return {"results": results, "cityScope": None}


@router.get("/api/climate")
def user_climate(lat: float = Query(...), lng: float = Query(...)):
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise HTTPException(status_code=400, detail="Invalid latitude or longitude coordinates.")
    try:
        fc_res = requests.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": f"{lat:.6f}",
                "longitude": f"{lng:.6f}",
                "current": "relative_humidity_2m,temperature_2m",
                "timezone": "auto",
            },
            timeout=10,
        )
        if not fc_res.ok:
            raise HTTPException(status_code=502, detail="Failed to retrieve live weather from Open-Meteo.")
        fc_data = fc_res.json()

        cur_time = (fc_data.get("current") or {}).get("time")
        ref_date = (
            datetime.strptime(cur_time[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            if isinstance(cur_time, str) and len(cur_time) >= 10
            else datetime.now(timezone.utc)
        )
        end_dt = ref_date - timedelta(days=7)
        start_dt = end_dt - timedelta(days=364)
        start_str, end_str = start_dt.strftime("%Y-%m-%d"), end_dt.strftime("%Y-%m-%d")

        arch_res = requests.get(
            "https://archive-api.open-meteo.com/v1/archive",
            params={
                "latitude": f"{lat:.6f}",
                "longitude": f"{lng:.6f}",
                "start_date": start_str,
                "end_date": end_str,
                "daily": "temperature_2m_max,shortwave_radiation_sum,sunshine_duration",
                "timezone": "auto",
            },
            timeout=12,
        )
        if not arch_res.ok:
            raise HTTPException(status_code=502, detail="Failed to retrieve climate archive from Open-Meteo.")
        daily = arch_res.json().get("daily") or {}

        temps = [v for v in (daily.get("temperature_2m_max") or []) if isinstance(v, (int, float))]
        suns = [v for v in (daily.get("sunshine_duration") or []) if isinstance(v, (int, float))]
        rads = [v for v in (daily.get("shortwave_radiation_sum") or []) if isinstance(v, (int, float))]
        times = daily.get("time") or []

        avg_temp = sum(temps) / len(temps) if temps else 20.0
        avg_sun = (sum(suns) / len(suns)) / 3600.0 if suns else 7.5
        avg_rad = (sum(rads) / len(rads)) * 0.277778 if rads else 5.2

        buckets = [{"rad_sum": 0.0, "rad_cnt": 0, "tmp_sum": 0.0, "tmp_cnt": 0} for _ in range(12)]
        raw_rads = daily.get("shortwave_radiation_sum") or []
        raw_tmps = daily.get("temperature_2m_max") or []
        for i, ds in enumerate(times):
            if not isinstance(ds, str) or len(ds) < 7:
                continue
            m_idx = int(ds[5:7]) - 1
            if 0 <= m_idx < 12:
                if i < len(raw_rads) and isinstance(raw_rads[i], (int, float)):
                    buckets[m_idx]["rad_sum"] += raw_rads[i] * 0.277778
                    buckets[m_idx]["rad_cnt"] += 1
                if i < len(raw_tmps) and isinstance(raw_tmps[i], (int, float)):
                    buckets[m_idx]["tmp_sum"] += raw_tmps[i]
                    buckets[m_idx]["tmp_cnt"] += 1

        monthly = [
            {
                "month": MONTH_LABELS[idx],
                "avgRadiation": b["rad_sum"] / b["rad_cnt"] if b["rad_cnt"] else avg_rad,
                "avgMaxTemp": b["tmp_sum"] / b["tmp_cnt"] if b["tmp_cnt"] else avg_temp,
                "daysInMonth": DAYS_IN_MONTH[idx],
            }
            for idx, b in enumerate(buckets)
        ]

        city_name = f"Lat {lat:.4f}, Lng {lng:.4f}"
        try:
            rev = requests.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={"format": "json", "lat": f"{lat:.6f}", "lon": f"{lng:.6f}"},
                headers={"User-Agent": "RayFlux-UserPortal/1.0"},
                timeout=5,
            )
            if rev.ok:
                addr = rev.json().get("address") or {}
                city_name = (
                    addr.get("city") or addr.get("town") or addr.get("village")
                    or addr.get("municipality") or addr.get("county") or addr.get("state") or city_name
                )
        except Exception:
            pass

        cur = fc_data.get("current") or {}
        return {
            "cityName": city_name,
            "lat": lat,
            "lng": lng,
            "avgMaxTemp": avg_temp,
            "currentTemp": cur.get("temperature_2m"),
            "currentHumidity": cur.get("relative_humidity_2m") or 0,
            "avgSunshineHrs": avg_sun,
            "avgRadiation": avg_rad,
            "monthlyRadiation": monthly,
            "period": {"startDate": start_str, "endDate": end_str},
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Climate lookup failed: {exc}")


@router.post("/api/solar-report")
def user_solar_report(req: SolarReportRequest):
    """Generates a solar advisory summary using verified RayFlux 3D PostGIS metrics when available."""
    loc = f"{req.city} ({req.lat:.4f}, {req.lng:.4f})" if req.city else f"Lat {req.lat:.4f}, Lng {req.lng:.4f}"
    if req.building_id is not None and req.installed_capacity_kwp is not None and req.elec_yield_mwh_yr is not None:
        text = (
            f"### RayFlux 3D Verified Solar Assessment — Building #{req.building_id}\n\n"
            f"- **Location:** {loc}\n"
            f"- **Obstacle-Free Usable Roof Area:** `{req.usable_area_m2 or 0:,.1f} m²`\n"
            f"- **Mean Annual Irradiance (3D Horizon Model):** `{req.mean_kwh_m2_yr or 0:,.1f} kWh/m²/yr`\n"
            f"- **Installable PV Capacity (20% STC):** **`{req.installed_capacity_kwp:,.2f} kWp`**\n"
            f"- **Expected Annual Electricity Yield (PR 86%):** **`{req.elec_yield_mwh_yr:,.1f} MWh/year`**\n\n"
            "This rooftop has been analyzed with RayFlux's 3D horizon shading model and V3 computer-vision obstacle subtraction. "
            "Next steps: confirm structural roof load rating and grid interconnection transformer capacity."
        )
        return {"text": text}

    area_m2 = float(req.area or 0.0)
    usable = area_m2 * 0.70
    cap_kw = usable * 0.20
    est_kwh = cap_kw * 1650.0
    text = (
        f"### Preliminary Solar Potential Report\n\n"
        f"- **Location:** {loc}\n"
        f"- **Mapped Roof Area:** `{area_m2:,.1f} m²` (Est. usable: `{usable:,.1f} m²`)\n"
        f"- **Estimated PV Capacity:** **`{cap_kw:,.1f} kWp`**\n"
        f"- **Estimated Annual Generation:** **`{est_kwh:,.0f} kWh/year`**\n\n"
        "For obstacle-subtracted 3D shading accuracy, select any pre-analyzed building on the map."
    )
    return {"text": text}
