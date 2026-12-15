import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  MapContainer,
  TileLayer,
  Polygon,
  Polyline,
  CircleMarker,
  GeoJSON as LeafletGeoJSON,
  useMapEvents,
  Marker,
  Tooltip,
  useMap,
} from "react-leaflet";
import {
  Map as MapIcon,
  Globe,
  LocateFixed,
  X,
  PenTool,
  Trash2,
  Loader2,
  AlertCircle,
  Undo2,
  Check,
  Search,
  MapPin,
  Plus,
  Minus,
  Layers,
} from "lucide-react";
import { cn } from "../lib/utils";
import L from "leaflet";
import type { LatLngTuple } from "leaflet";
import { Rooftop, RayFluxBuildingProps, RayFluxBuildingSelection } from "../types";
import { translations, Language } from "../i18n";

interface MapAreaProps {
  rooftops: Rooftop[];
  selectedRoofId: string | null;
  onSelectRoof: (id: string) => void;
  onRooftopSave: (rooftop: Rooftop) => void;
  onRooftopsClear: () => void;
  onLocationUpdate: (lat: number, lng: number) => void;
  drawTrigger: number;
  focusCoords: { lat: number; lng: number; zoom?: number; seq: number } | null;
  lang: Language;
  rayfluxGeoJson?: GeoJSON.FeatureCollection | null;
  activeAreaId?: string;
  activeAreaName?: string;
  selectedBuildingId?: number | null;
  onSelectRayfluxBuilding?: (sel: RayFluxBuildingSelection) => void;
  showRayfluxLayer?: boolean;
  onToggleRayfluxLayer?: () => void;
  rayfluxOpacity?: number;
  onChangeRayfluxOpacity?: (val: number) => void;
  loadingBuildings?: boolean;
}

interface SearchResult {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
}

const OSM_TILE = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const SATELLITE_TILE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const SATELLITE_LABELS_TILE =
  "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const SATELLITE_ATTRIBUTION = "Tiles &copy; Esri";

const userLocationIcon = new L.DivIcon({
  className: "bg-transparent border-0",
  html: `
    <div class="relative flex items-center justify-center w-5 h-5 -ml-2.5 -mt-2.5">
      <div class="absolute w-3.5 h-3.5 bg-blue-600 rounded-full shadow-[0_0_0_3px_white]"></div>
    </div>
  `,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
});

function computePolygonArea(points: LatLngTuple[]): number {
  if (points.length < 3) return 0;
  const lats = points.map((p) => p[0]);
  const meanLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const cosLat = Math.cos((meanLat * Math.PI) / 180);
  const metersPerDegree = 111320;

  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const x1 = p1[1] * cosLat * metersPerDegree;
    const y1 = p1[0] * metersPerDegree;
    const x2 = p2[1] * cosLat * metersPerDegree;
    const y2 = p2[0] * metersPerDegree;
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2);
}

// Handle map clicks, 2-fast-click stop drawing, and live cursor preview while drawing
function MapEventsHandler({
  isDrawing,
  onAddPoint,
  onFastDoubleClick,
  onHoverPoint,
}: {
  isDrawing: boolean;
  onAddPoint: (lat: number, lng: number) => void;
  onFastDoubleClick: () => void;
  onHoverPoint: (pt: LatLngTuple | null) => void;
}) {
  const map = useMap();
  const lastClickRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const handledDoubleRef = useRef(false);

  // Disable Leaflet's built-in doubleClickZoom while drawing so 2 fast clicks stops drawing cleanly
  useEffect(() => {
    if (isDrawing) {
      map.doubleClickZoom.disable();
    } else {
      map.doubleClickZoom.enable();
      lastClickRef.current = null;
      handledDoubleRef.current = false;
    }
    return () => {
      map.doubleClickZoom.enable();
    };
  }, [isDrawing, map]);

  useMapEvents({
    click(e) {
      if (!isDrawing) return;

      const now = Date.now();
      const prev = lastClickRef.current;
      const dist = prev
        ? Math.hypot(e.containerPoint.x - prev.x, e.containerPoint.y - prev.y)
        : Infinity;

      // Two fast clicks within 380ms and close together stops drawing immediately without duplicating the point
      if (prev && now - prev.time < 380 && dist < 26) {
        lastClickRef.current = null;
        handledDoubleRef.current = true;
        onFastDoubleClick();
        return;
      }

      handledDoubleRef.current = false;
      lastClickRef.current = { time: now, x: e.containerPoint.x, y: e.containerPoint.y };
      onAddPoint(e.latlng.lat, e.latlng.lng);
    },
    dblclick(e) {
      if (!isDrawing) return;
      L.DomEvent.stopPropagation(e.originalEvent);
      L.DomEvent.preventDefault(e.originalEvent);
      if (!handledDoubleRef.current) {
        lastClickRef.current = null;
        handledDoubleRef.current = true;
        onFastDoubleClick();
      }
    },
    mousemove(e) {
      if (isDrawing) {
        onHoverPoint([e.latlng.lat, e.latlng.lng]);
      }
    },
    mouseout() {
      onHoverPoint(null);
    },
  });
  return null;
}

// Smooth map viewport controller + exposes Leaflet map instance for custom zoom controls
function MapController({
  lat,
  lng,
  zoom,
  trigger,
  onMapReady,
}: {
  lat: number;
  lng: number;
  zoom?: number;
  trigger: number;
  onMapReady: (map: L.Map) => void;
}) {
  const map = useMap();

  useEffect(() => {
    onMapReady(map);
  }, [map, onMapReady]);

  useEffect(() => {
    if (trigger === 0) return;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      map.flyTo([lat, lng], zoom || map.getZoom(), { duration: 0.9 });
    }
  }, [lat, lng, zoom, trigger, map]);

  return null;
}

export function MapArea({
  rooftops,
  selectedRoofId,
  onSelectRoof,
  onRooftopSave,
  onRooftopsClear,
  onLocationUpdate,
  drawTrigger,
  focusCoords,
  lang,
  rayfluxGeoJson = null,
  activeAreaId = "",
  activeAreaName = "",
  selectedBuildingId = null,
  onSelectRayfluxBuilding,
  showRayfluxLayer = true,
  onToggleRayfluxLayer,
  rayfluxOpacity = 0.75,
  onChangeRayfluxOpacity,
  loadingBuildings = false,
}: MapAreaProps) {
  const t = translations[lang];
  const isRtl = lang === "fa";

  const mapRef = useRef<L.Map | null>(null);
  const rayfluxLayerRef = useRef<L.GeoJSON | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const calcTimerRef = useRef<number | null>(null);

  const styleRayfluxFeature = useCallback(
    (feature?: GeoJSON.Feature) => {
      const p = (feature?.properties || {}) as RayFluxBuildingProps;
      const isSelected = selectedBuildingId !== null && p.building_id === selectedBuildingId;
      const mwh = Number(p.elec_yield_mwh_yr || 0);
      const fillColor = isSelected
        ? "#0ea5e9"
        : mwh >= 2000
        ? "#fef08a"
        : mwh >= 800
        ? "#f59e0b"
        : mwh >= 300
        ? "#ea580c"
        : mwh >= 100
        ? "#db2777"
        : "#6d28d9";
      return {
        color: isSelected ? "#0284c7" : "#0f172a",
        fillColor,
        weight: isSelected ? 2.5 : 0.6,
        opacity: Math.min(1, Math.max(0.25, rayfluxOpacity)),
        fillOpacity: (isSelected ? 0.9 : 0.85) * rayfluxOpacity,
      };
    },
    [selectedBuildingId, rayfluxOpacity]
  );

  // Live style refresh when opacity or selected building changes (instant, no remount)
  useEffect(() => {
    if (rayfluxLayerRef.current) {
      rayfluxLayerRef.current.setStyle((feat) => styleRayfluxFeature(feat as GeoJSON.Feature));
    }
  }, [styleRayfluxFeature]);

  const [mapType, setMapType] = useState<"osm" | "satellite">("satellite");
  const [isDrawing, setIsDrawing] = useState(false);
  const [activePoints, setActivePoints] = useState<LatLngTuple[]>([]);
  const [hoverPoint, setHoverPoint] = useState<LatLngTuple | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [isCalculatingAsset, setIsCalculatingAsset] = useState(false);

  const [center, setCenter] = useState<LatLngTuple>([35.6892, 51.389]); // Default Tehran
  const [mapZoom, setMapZoom] = useState(16);
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [userLocation, setUserLocation] = useState<LatLngTuple | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  // Place Search State
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchCityScope, setSearchCityScope] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchNoResults, setSearchNoResults] = useState(false);

  // Ref mirroring activePoints so fast double-click always reads latest count without stale closures
  const activePointsRef = useRef<LatLngTuple[]>([]);
  useEffect(() => {
    activePointsRef.current = activePoints;
  }, [activePoints]);

  const handleMapReady = useCallback((map: L.Map) => {
    mapRef.current = map;
  }, []);

  // Respond to external "Draw First Roof" / "Add Roof" triggers from sidebar
  useEffect(() => {
    if (drawTrigger > 0) {
      setIsDrawing(true);
      setActivePoints([]);
      setHoverPoint(null);
      setShowConfirm(false);
      setShowClearConfirm(false);
    }
  }, [drawTrigger]);

  // Respond to external roof selection focus from sidebar
  useEffect(() => {
    if (focusCoords) {
      setCenter([focusCoords.lat, focusCoords.lng]);
      setMapZoom(focusCoords.zoom || 19);
      setRecenterTrigger((prev) => prev + 1);
    }
  }, [focusCoords]);

  // Cleanup calculating timeout on unmount
  useEffect(() => {
    return () => {
      if (calcTimerRef.current) {
        window.clearTimeout(calcTimerRef.current);
      }
    };
  }, []);

  // Auto-dismiss geolocation notice
  useEffect(() => {
    if (!locationNotice) return;
    const timer = window.setTimeout(() => setLocationNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [locationNotice]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Keyboard shortcuts while drawing (Escape to cancel, Backspace to undo, Enter to finish)
  useEffect(() => {
    if (!isDrawing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsDrawing(false);
        setActivePoints([]);
        setHoverPoint(null);
      } else if (e.key === "Backspace" || (e.key === "z" && (e.ctrlKey || e.metaKey))) {
        if ((e.target as HTMLElement)?.tagName === "INPUT") return;
        e.preventDefault();
        setActivePoints((prev) => prev.slice(0, -1));
      } else if (e.key === "Enter" && activePoints.length >= 3) {
        e.preventDefault();
        setIsDrawing(false);
        setHoverPoint(null);
        setShowConfirm(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDrawing, activePoints.length]);

  const liveArea = useMemo(() => computePolygonArea(activePoints), [activePoints]);
  const livePanels = useMemo(() => Math.floor((liveArea * 0.7) / 2), [liveArea]);

  const handleAddPoint = useCallback((lat: number, lng: number) => {
    const next: LatLngTuple[] = [...activePointsRef.current, [lat, lng]];
    activePointsRef.current = next;
    setActivePoints(next);
  }, []);

  const startDrawing = () => {
    if (isCalculatingAsset) return;
    activePointsRef.current = [];
    setIsDrawing(true);
    setActivePoints([]);
    setHoverPoint(null);
    setShowConfirm(false);
    setShowClearConfirm(false);
    setSearchOpen(false);
  };

  const cancelDrawing = () => {
    activePointsRef.current = [];
    setIsDrawing(false);
    setActivePoints([]);
    setHoverPoint(null);
    setShowConfirm(false);
  };

  const undoLastPoint = () => {
    const next = activePointsRef.current.slice(0, -1);
    activePointsRef.current = next;
    setActivePoints(next);
  };

  const finishDrawing = useCallback(() => {
    if (activePointsRef.current.length >= 3) {
      setIsDrawing(false);
      setHoverPoint(null);
      setShowConfirm(true);
    }
  }, []);

  const handleFastDoubleClick = useCallback(() => {
    setIsDrawing(false);
    setHoverPoint(null);
    if (activePointsRef.current.length >= 3) {
      setShowConfirm(true);
    } else {
      activePointsRef.current = [];
      setActivePoints([]);
      setShowConfirm(false);
    }
  }, []);

  const saveRooftop = () => {
    if (isCalculatingAsset || activePoints.length < 3) return;

    const pointsSnapshot = [...activePoints];
    const estimatedArea = computePolygonArea(pointsSnapshot);
    const lats = pointsSnapshot.map((p) => p[0]);
    const lngs = pointsSnapshot.map((p) => p[1]);
    const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
    const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;

    setShowConfirm(false);
    setIsCalculatingAsset(true);

    // Smoothly focus the newly drawn rooftop while showing the 1.5s calculating overlay
    setCenter([midLat, midLng]);
    setMapZoom(20);
    setRecenterTrigger((prev) => prev + 1);

    calcTimerRef.current = window.setTimeout(() => {
      const id = Math.random().toString(36).substring(2, 9);
      onRooftopSave({ id, points: pointsSnapshot, area: estimatedArea });
      onSelectRoof(id);
      onLocationUpdate(midLat, midLng);
      setActivePoints([]);
      setIsCalculatingAsset(false);
    }, 1500);
  };

  const locateUser = () => {
    if (isLocating) return;
    setLocationNotice(null);

    if (!("geolocation" in navigator)) {
      setLocationNotice(t.locationUnsupported);
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setCenter([latitude, longitude]);
        setMapZoom(19);
        setRecenterTrigger((prev) => prev + 1);
        setUserLocation([latitude, longitude]);
        onLocationUpdate(latitude, longitude);
        setIsLocating(false);
      },
      (error) => {
        setIsLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          setLocationNotice(t.locationDenied);
        } else if (error.code === error.TIMEOUT) {
          setLocationNotice(t.locationTimeout);
        } else {
          setLocationNotice(t.locationUnavailable);
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  };

  const executeSearch = async (query: string, globalSearch = false) => {
    const q = query.trim();
    if (q.length < 2) return;

    setIsSearching(true);
    setSearchOpen(true);
    setSearchNoResults(false);

    try {
      const params = new URLSearchParams({ q, lang });
      if (globalSearch) {
        params.set("global", "1");
      } else {
        const map = mapRef.current;
        const viewCenter = map ? map.getCenter() : { lat: center[0], lng: center[1] };
        const viewZoom = map ? map.getZoom() : mapZoom;
        params.set("lat", viewCenter.lat.toFixed(6));
        params.set("lng", viewCenter.lng.toFixed(6));
        params.set("zoom", Math.round(viewZoom).toString());
      }

      const res = await fetch(`/api/geocode?${params.toString()}`);
      if (!res.ok) throw new Error("Search failed");
      const data = await res.json();
      const results: SearchResult[] = Array.isArray(data.results) ? data.results : [];
      setSearchResults(results);
      setSearchCityScope(typeof data.cityScope === "string" ? data.cityScope : null);
      setSearchNoResults(results.length === 0);
    } catch {
      setSearchResults([]);
      setSearchCityScope(null);
      setSearchNoResults(true);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSearch(searchQuery, false);
  };

  const handleSelectPlace = (place: SearchResult) => {
    setCenter([place.lat, place.lng]);
    setMapZoom(18);
    setRecenterTrigger((prev) => prev + 1);
    setSearchQuery(place.name);
    setSearchOpen(false);
    onLocationUpdate(place.lat, place.lng);
  };

  const previewLinePoints: LatLngTuple[] =
    isDrawing && activePoints.length > 0 && hoverPoint
      ? [activePoints[activePoints.length - 1], hoverPoint]
      : [];

  return (
    <div className="relative w-full h-full bg-slate-200 overflow-hidden select-none">
      <MapContainer
        center={center}
        zoom={mapZoom}
        maxZoom={22}
        className="w-full h-full"
        style={{ cursor: isDrawing ? "crosshair" : "grab" }}
        zoomControl={false}
      >
        <MapController
          lat={center[0]}
          lng={center[1]}
          zoom={mapZoom}
          trigger={recenterTrigger}
          onMapReady={handleMapReady}
        />

        <TileLayer
          attribution={mapType === "osm" ? OSM_ATTRIBUTION : SATELLITE_ATTRIBUTION}
          url={mapType === "osm" ? OSM_TILE : SATELLITE_TILE}
          maxZoom={22}
          maxNativeZoom={19}
        />

        {/* Crisp street & neighborhood labels overlaid on Satellite mode for easy orientation */}
        {mapType === "satellite" && (
          <TileLayer
            url={SATELLITE_LABELS_TILE}
            maxZoom={22}
            maxNativeZoom={19}
            opacity={0.78}
          />
        )}

        <MapEventsHandler
          isDrawing={isDrawing}
          onAddPoint={handleAddPoint}
          onFastDoubleClick={handleFastDoubleClick}
          onHoverPoint={setHoverPoint}
        />

        {userLocation && (
          <Marker position={userLocation} icon={userLocationIcon} zIndexOffset={1000} />
        )}

        {/* Live RayFlux Analyzed Buildings Layer (PostGIS Read-Only) */}
        {showRayfluxLayer && rayfluxGeoJson && rayfluxGeoJson.features.length > 0 && (
          <LeafletGeoJSON
            key={`rfx-${activeAreaId}-${rayfluxGeoJson.features.length}`}
            ref={(node) => {
              rayfluxLayerRef.current = node;
            }}
            data={rayfluxGeoJson}
            style={(feat) => styleRayfluxFeature(feat as GeoJSON.Feature)}
            onEachFeature={(feature, layer) => {
              const p = (feature.properties || {}) as RayFluxBuildingProps;
              const cap = p.installed_capacity_kwp !== undefined ? `${Number(p.installed_capacity_kwp).toFixed(1)} kWp` : "";
              const mwh = p.elec_yield_mwh_yr !== undefined ? `${Number(p.elec_yield_mwh_yr).toFixed(1)} MWh/yr` : "";
              const usable = p.usable_area_m2 !== undefined ? `${Math.round(Number(p.usable_area_m2))} m²` : "";
              layer.bindTooltip(
                `<div style="font-size:12px;line-height:1.35;"><b>Building #${p.building_id}</b>${
                  usable ? `<br/>Usable Roof: ${usable}` : ""
                }${cap ? `<br/>PV Capacity: <b>${cap}</b>` : ""}${mwh ? ` · <b>${mwh}</b>` : ""}</div>`,
                { sticky: true }
              );
              layer.on("click", (e: L.LeafletMouseEvent) => {
                if (isDrawing) return;
                L.DomEvent.stopPropagation(e.originalEvent);
                const centerLatLng = (layer as L.Polygon).getBounds
                  ? (layer as L.Polygon).getBounds().getCenter()
                  : e.latlng;
                onSelectRayfluxBuilding?.({
                  areaId: activeAreaId,
                  areaName: activeAreaName,
                  lat: centerLatLng.lat,
                  lng: centerLatLng.lng,
                  props: p,
                });
              });
            }}
          />
        )}

        {/* Saved Rooftops */}
        {rooftops.map((roof, idx) => {
          const isSelected = roof.id === selectedRoofId;
          return (
            <Polygon
              key={roof.id}
              positions={roof.points}
              pathOptions={{
                color: isSelected ? "#B45309" : "#D97706",
                fillColor: isSelected ? "rgba(245, 158, 11, 0.42)" : "rgba(245, 158, 11, 0.24)",
                fillOpacity: 1,
                weight: isSelected ? 3 : 2,
              }}
              eventHandlers={{
                click: () => {
                  if (isDrawing) return;
                  const lats = roof.points.map((p) => p[0]);
                  const lngs = roof.points.map((p) => p[1]);
                  const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
                  const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
                  onSelectRoof(roof.id);
                  setCenter([midLat, midLng]);
                  setMapZoom(20);
                  setRecenterTrigger((prev) => prev + 1);
                  onLocationUpdate(midLat, midLng);
                },
              }}
            >
              <Tooltip sticky>
                {t.savedRooftop} {idx + 1} · {roof.area ? `${Math.round(roof.area)} m²` : ""} —{" "}
                {t.clickToSelect}
              </Tooltip>
            </Polygon>
          );
        })}

        {/* Active Drawing Polygon & Crisp CAD Vertex Handles */}
        {activePoints.length > 0 && (
          <>
            <Polyline
              positions={activePoints}
              pathOptions={{ color: "#F59E0B", weight: 2.5 }}
            />
            {previewLinePoints.length === 2 && (
              <Polyline
                positions={previewLinePoints}
                pathOptions={{ color: "#F59E0B", weight: 2, dashArray: "5 5", opacity: 0.85 }}
              />
            )}
            {activePoints.length >= 3 && (
              <Polygon
                positions={activePoints}
                pathOptions={{
                  color: "#F59E0B",
                  fillColor: "rgba(245, 158, 11, 0.25)",
                  fillOpacity: 1,
                  weight: 2.5,
                }}
              />
            )}
            {activePoints.map((pt, i) => {
              const isFirstClosable = isDrawing && i === 0 && activePoints.length >= 3;
              return (
                <CircleMarker
                  key={i}
                  center={pt}
                  radius={isFirstClosable ? 7 : 5}
                  pathOptions={{
                    color: isFirstClosable ? "#B45309" : "#D97706",
                    fillColor: "#FFFFFF",
                    fillOpacity: 1,
                    weight: 2.5,
                  }}
                  eventHandlers={
                    isFirstClosable
                      ? {
                          click: (e) => {
                            L.DomEvent.stopPropagation(e.originalEvent);
                            finishDrawing();
                          },
                        }
                      : undefined
                  }
                />
              );
            })}
          </>
        )}
      </MapContainer>

      {/* Top Floating Bar: Place Search + Draw Action on Start, Layer Switcher on End */}
      <div className="absolute top-4 inset-x-4 z-[420] pointer-events-none flex flex-wrap items-start justify-between gap-2.5">
        {/* Search + Primary Draw Cluster */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 max-w-full">
          {/* Place Search Bar */}
          <div ref={searchContainerRef} className="relative w-60 sm:w-72 md:w-80">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/90 shadow-md focus-within:ring-2 focus-within:ring-amber-500/40 focus-within:border-amber-500 transition-all"
            >
              <button
                type="submit"
                aria-label="Search"
                className="ps-3 pe-2 py-2.5 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                {isSearching ? (
                  <Loader2 size={16} className="animate-spin text-amber-600" />
                ) : (
                  <Search size={16} />
                )}
              </button>
              <input
                type="text"
                dir={isRtl ? "rtl" : "ltr"}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value.trim()) {
                    setSearchResults([]);
                    setSearchOpen(false);
                  }
                }}
                onFocus={() => {
                  if (searchResults.length > 0) setSearchOpen(true);
                }}
                placeholder={t.searchPlaceholder}
                className={`w-full py-2.5 pe-2 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none ${
                  isRtl ? "text-right" : "text-left"
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchResults([]);
                    setSearchOpen(false);
                  }}
                  aria-label="Clear search"
                  className="pe-2.5 ps-1 py-2 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
                >
                  <X size={15} />
                </button>
              )}
            </form>

            {/* Search Results Dropdown */}
            {searchOpen && (
              <div className="absolute top-full mt-2 inset-x-0 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden z-[500]">
                {isSearching ? (
                  <div className="px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin text-amber-600" />
                    <span>{t.searchingPlaces}</span>
                  </div>
                ) : searchNoResults ? (
                  <div className="px-4 py-3 text-xs text-slate-600 flex items-center justify-between gap-2">
                    <span>
                      {searchCityScope
                        ? t.noPlacesInCity.replace("{city}", searchCityScope)
                        : t.noPlacesFound}
                    </span>
                    {searchCityScope && (
                      <button
                        type="button"
                        onClick={() => executeSearch(searchQuery, true)}
                        className="text-amber-700 hover:text-amber-800 font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {t.searchAllCities}
                      </button>
                    )}
                  </div>
                ) : (
                  <div>
                    {searchCityScope && (
                      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 text-[11px] font-medium text-slate-500 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {t.resultsInCity.replace("{city}", searchCityScope)}
                        </span>
                      </div>
                    )}
                    <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto custom-scrollbar">
                      {searchResults.map((place, idx) => (
                        <li key={`${place.lat}-${place.lng}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => handleSelectPlace(place)}
                            className={`w-full px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5 cursor-pointer ${
                              isRtl ? "text-right" : "text-left"
                            }`}
                          >
                            <MapPin size={15} className="text-amber-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-800 truncate">
                                {place.name}
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                {place.displayName}
                              </div>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Primary Draw Roof Button */}
          <button
            type="button"
            onClick={isDrawing ? cancelDrawing : startDrawing}
            disabled={isCalculatingAsset}
            className={cn(
              "inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold shadow-md border transition-all duration-150 cursor-pointer whitespace-nowrap disabled:opacity-60",
              isDrawing
                ? "bg-amber-600 text-white border-amber-700 hover:bg-amber-700"
                : "bg-slate-900 text-white border-slate-900 hover:bg-slate-800"
            )}
          >
            <PenTool size={15} className="shrink-0" />
            <span>{isDrawing ? t.drawingActiveShort : t.drawRoof}</span>
          </button>

          {/* Clear All (only when roofs exist) */}
          {rooftops.length > 0 && !isDrawing && (
            <button
              type="button"
              onClick={() => {
                setShowConfirm(false);
                setShowClearConfirm(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium bg-white/95 backdrop-blur-md text-slate-700 hover:text-red-600 border border-slate-200/90 hover:border-red-200 shadow-md transition-colors cursor-pointer whitespace-nowrap"
              title={t.clearAllRoofs}
            >
              <Trash2 size={15} className="shrink-0" />
              <span className="hidden xl:inline">{t.clearAllRoofs}</span>
            </button>
          )}
        </div>

        {/* Right Controls: RayFlux Analyzed Roofs Toggle + Opacity + Basemap Switcher */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {rayfluxGeoJson && rayfluxGeoJson.features.length > 0 && (
            <div className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/90 shadow-md">
              <button
                type="button"
                onClick={onToggleRayfluxLayer}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap",
                  showRayfluxLayer
                    ? "bg-amber-500 text-white"
                    : "bg-slate-100 text-slate-600 hover:text-slate-900"
                )}
              >
                {loadingBuildings ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Layers size={13} />
                )}
                <span>{lang === "fa" ? "سقف‌های تحلیل‌شده" : "Analyzed Roofs"}</span>
              </button>
              {showRayfluxLayer && (
                <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-600">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(rayfluxOpacity * 100)}
                    onChange={(e) => onChangeRayfluxOpacity?.(Number(e.target.value) / 100)}
                    aria-label="Layer opacity"
                    className="w-16 accent-amber-600 cursor-pointer"
                  />
                  <span className="tabular-nums font-semibold w-7 text-end" dir="ltr">
                    {Math.round(rayfluxOpacity * 100)}%
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Segmented Layer Switcher (Satellite / Street Map) */}
          <div
            className="inline-flex items-center p-1 bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/90 shadow-md"
            role="group"
            aria-label="Map layer"
          >
          <button
            type="button"
            onClick={() => setMapType("satellite")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap",
              mapType === "satellite"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <Globe size={14} className="shrink-0" />
            <span>{t.satelliteView}</span>
          </button>
          <button
            type="button"
            onClick={() => setMapType("osm")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap",
              mapType === "osm"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <MapIcon size={14} className="shrink-0" />
            <span>{t.mapView}</span>
          </button>
          </div>
        </div>
      </div>

      {/* Geolocation Feedback Notice */}
      {locationNotice && (
        <div className="absolute top-20 inset-x-4 z-[450] pointer-events-none flex justify-center">
          <div className="pointer-events-auto max-w-md w-full bg-white/95 backdrop-blur-md border border-amber-200 shadow-lg rounded-xl px-4 py-3 flex items-start gap-3 text-sm text-slate-700">
            <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
            <p className="flex-1 leading-relaxed">{locationNotice}</p>
            <button
              type="button"
              onClick={() => setLocationNotice(null)}
              className="text-slate-400 hover:text-slate-700 transition-colors shrink-0 cursor-pointer p-0.5"
              aria-label={t.cancel}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Calculating Rooftop Asset Overlay (1.5s sleek loading state on map) */}
      {isCalculatingAsset && (
        <div className="absolute inset-0 z-[480] bg-slate-950/25 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-2xl rounded-2xl px-6 py-5 max-w-xs w-full text-center flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600">
              <Loader2 size={24} className="animate-spin" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">{t.calculatingAssetTitle}</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {t.calculatingAssetSubtitle}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Custom Minimal Zoom + Locate Dock (Bottom-End) */}
      <div className="absolute bottom-6 end-4 z-[410] flex flex-col gap-2">
        <button
          type="button"
          onClick={locateUser}
          disabled={isLocating}
          title={isLocating ? t.locating : t.findLocation}
          aria-label={t.findLocation}
          className={cn(
            "w-10 h-10 bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/90 shadow-md flex items-center justify-center transition-colors",
            isLocating
              ? "text-amber-600 cursor-wait"
              : "text-slate-700 hover:text-slate-950 hover:bg-slate-50 cursor-pointer"
          )}
        >
          {isLocating ? <Loader2 size={18} className="animate-spin" /> : <LocateFixed size={18} />}
        </button>

        <div className="bg-white/95 backdrop-blur-md rounded-xl border border-slate-200/90 shadow-md flex flex-col overflow-hidden divide-y divide-slate-200/80">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title={t.zoomIn}
            aria-label={t.zoomIn}
            className="w-10 h-10 flex items-center justify-center text-slate-700 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title={t.zoomOut}
            aria-label={t.zoomOut}
            className="w-10 h-10 flex items-center justify-center text-slate-700 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Minus size={18} />
          </button>
        </div>
      </div>

      {/* Bottom Action Bar — Centered with safe padding away from zoom dock */}
      <div className="absolute bottom-6 inset-x-16 z-[410] pointer-events-none flex justify-center">
        {isDrawing && !showConfirm && (
          <div className="pointer-events-auto bg-white/95 backdrop-blur-md px-5 py-3.5 rounded-2xl shadow-xl border border-slate-200/90 flex flex-col sm:flex-row sm:items-center gap-4 max-w-xl w-full sm:w-auto">
            <div className="flex-1 min-w-0">
              <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5">
                <h3 className="font-bold text-slate-900 text-sm">{t.drawModeActive}</h3>
                {liveArea > 0 && (
                  <span className="text-xs font-semibold text-amber-700 tabular-nums" dir="ltr">
                    {Math.round(liveArea)} m² · ~{livePanels} {t.panelsUnit}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {activePoints.length >= 3
                  ? t.clickFirstToClose
                  : t.clickMapToAddCorners.replace("{points}", activePoints.length.toString())}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activePoints.length > 0 && (
                <button
                  type="button"
                  onClick={undoLastPoint}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Undo2 size={14} />
                  <span>{t.undoPoint}</span>
                </button>
              )}
              <button
                type="button"
                onClick={cancelDrawing}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={finishDrawing}
                disabled={activePoints.length < 3}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Check size={14} />
                <span>{t.finish}</span>
              </button>
            </div>
          </div>
        )}

        {showConfirm && (
          <div className="pointer-events-auto bg-white/95 backdrop-blur-md px-5 py-4 rounded-2xl shadow-xl border border-slate-200/90 flex flex-col sm:flex-row sm:items-center gap-4 max-w-xl w-full sm:w-auto">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 text-sm">{t.confirmRooftopArea}</h3>
                <span className="text-xs font-semibold text-amber-700 tabular-nums" dir="ltr">
                  {Math.round(liveArea)} m²
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{t.saveToPortfolio}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={cancelDrawing}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.discard}
              </button>
              <button
                type="button"
                onClick={saveRooftop}
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.yesAnalyze}
              </button>
            </div>
          </div>
        )}

        {showClearConfirm && (
          <div className="pointer-events-auto bg-white/95 backdrop-blur-md px-5 py-4 rounded-2xl shadow-xl border border-red-200 flex flex-col sm:flex-row sm:items-center gap-4 max-w-lg w-full sm:w-auto">
            <div className="flex-1 min-w-0">
              <h3 className="font-bold text-slate-900 text-sm">{t.clearAllRooftops}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{t.cannotUndo}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onRooftopsClear();
                  setShowClearConfirm(false);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.clear}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
