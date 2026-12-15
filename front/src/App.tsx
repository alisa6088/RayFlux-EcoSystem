import { useEffect, useState } from "react";
import { MapArea } from "./components/MapArea";
import { AIAssistant } from "./components/AIAssistant";
import { LandingPage } from "./components/LandingPage";
import { Rooftop, RayFluxArea, RayFluxBuildingSelection } from "./types";
import {
  SunMedium,
  Globe,
  ArrowLeft,
  ArrowRight,
  Map as MapIcon,
  BarChart3,
  Layers,
} from "lucide-react";
import { translations, Language } from "./i18n";

export default function App() {
  const [view, setView] = useState<"landing" | "studio">("landing");
  const [rooftops, setRooftops] = useState<Rooftop[]>([]);
  const [selectedRoofId, setSelectedRoofId] = useState<string | null>(null);
  const [activeLocation, setActiveLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [drawTrigger, setDrawTrigger] = useState(0);
  const [focusCoords, setFocusCoords] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const [lang, setLang] = useState<Language>("en");
  const [mobilePane, setMobilePane] = useState<"map" | "assistant">("map");

  // Live RayFlux PostGIS state (read-only user data)
  const [rayfluxAreas, setRayfluxAreas] = useState<RayFluxArea[]>([]);
  const [activeAreaId, setActiveAreaId] = useState<string>("");
  const [buildingsGeoJson, setBuildingsGeoJson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [loadingBuildings, setLoadingBuildings] = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState<RayFluxBuildingSelection | null>(null);
  const [showRayfluxLayer, setShowRayfluxLayer] = useState(true);
  const [rayfluxOpacity, setRayfluxOpacity] = useState(0.75);

  const t = translations[lang];
  const isRtl = lang === "fa";

  useEffect(() => {
    document.documentElement.dir = isRtl ? "rtl" : "ltr";
    document.documentElement.lang = isRtl ? "fa" : "en";
  }, [isRtl]);

  // Fetch analyzed RayFlux areas from read-only User API
  useEffect(() => {
    let cancelled = false;
    fetch("/api/user/areas")
      .then((r) => (r.ok ? r.json() : { areas: [] }))
      .then((data) => {
        if (cancelled) return;
        const list: RayFluxArea[] = Array.isArray(data?.areas) ? data.areas : [];
        setRayfluxAreas(list);
        if (list.length > 0) {
          setActiveAreaId((prev) => prev || list[0].area_id);
        }
      })
      .catch(() => {
        // Offline / standalone fallback
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load real PostGIS analyzed buildings when Studio opens or active area changes
  useEffect(() => {
    if (view !== "studio" || !activeAreaId) return;
    let cancelled = false;
    setLoadingBuildings(true);
    setSelectedBuilding(null);

    const areaObj = rayfluxAreas.find((a) => a.area_id === activeAreaId);
    if (areaObj?.center_latlon) {
      const [lat, lng] = areaObj.center_latlon;
      setFocusCoords((prev) => ({
        lat,
        lng,
        zoom: 15,
        seq: (prev?.seq || 0) + 1,
      }));
      setActiveLocation({ lat, lng });
    }

    fetch(`/api/user/areas/${encodeURIComponent(activeAreaId)}/buildings?max_features=5000&simplify_m=0.5`)
      .then((r) => (r.ok ? r.json() : null))
      .then((fc) => {
        if (cancelled) return;
        if (fc && fc.type === "FeatureCollection") {
          setBuildingsGeoJson(fc);
        } else {
          setBuildingsGeoJson(null);
        }
      })
      .catch(() => {
        if (!cancelled) setBuildingsGeoJson(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingBuildings(false);
      });

    return () => {
      cancelled = true;
    };
  }, [view, activeAreaId, rayfluxAreas]);

  const toggleLang = () => setLang((prev) => (prev === "en" ? "fa" : "en"));

  const activeArea = rayfluxAreas.find((a) => a.area_id === activeAreaId) || null;
  const totalArea = selectedBuilding
    ? selectedBuilding.props.usable_area_m2 || selectedBuilding.props.gross_area_m2 || 0
    : rooftops.reduce((sum, r) => sum + (r.area || 0), 0);

  const handleRooftopSave = (roof: Rooftop) => {
    setSelectedBuilding(null);
    setRooftops((prev) => [...prev, roof]);
    setSelectedRoofId(roof.id);
  };

  const handleRooftopsClear = () => {
    setRooftops([]);
    setSelectedRoofId(null);
  };

  const handleRemoveRoof = (id: string) => {
    setRooftops((prev) => prev.filter((r) => r.id !== id));
    setSelectedRoofId((prev) => (prev === id ? null : prev));
  };

  const handleSelectRoofFromList = (roof: Rooftop) => {
    setSelectedBuilding(null);
    setSelectedRoofId(roof.id);
    if (roof.points.length > 0) {
      const lats = roof.points.map((p) => p[0]);
      const lngs = roof.points.map((p) => p[1]);
      const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
      const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
      setFocusCoords((prev) => ({
        lat: midLat,
        lng: midLng,
        zoom: 20,
        seq: (prev?.seq || 0) + 1,
      }));
      setActiveLocation({ lat: midLat, lng: midLng });
      setMobilePane("map");
    }
  };

  const handleSelectRayfluxBuilding = (sel: RayFluxBuildingSelection) => {
    setSelectedBuilding(sel);
    setSelectedRoofId(null);
    setActiveLocation({ lat: sel.lat, lng: sel.lng });
    setMobilePane("assistant");
  };

  const handleLocationUpdate = (lat: number, lng: number) => {
    setActiveLocation({ lat, lng });
  };

  const handleStartDraw = () => {
    setSelectedBuilding(null);
    setMobilePane("map");
    setDrawTrigger((prev) => prev + 1);
  };

  if (view === "landing") {
    return (
      <LandingPage
        lang={lang}
        onToggleLang={toggleLang}
        onEnterApp={() => {
          setView("studio");
          window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
        }}
      />
    );
  }

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className={`flex flex-col h-screen w-full overflow-hidden bg-[#FAFAFA] text-slate-900 ${
        isRtl ? "font-persian" : ""
      }`}
    >
      {/* Clean Studio Top Bar */}
      <header className="flex items-center justify-between gap-3 px-4 sm:px-6 bg-white border-b border-slate-200/80 h-14 sm:h-16 shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setView("landing")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BackIcon size={16} />
            <span className="hidden sm:inline">{t.backToHome}</span>
          </button>

          <div className="h-5 w-[1px] bg-slate-200 hidden sm:block" aria-hidden="true" />

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 bg-amber-500 rounded-lg flex items-center justify-center shrink-0 text-white">
              <SunMedium size={17} strokeWidth={2.2} />
            </div>
            <span className="font-bold text-sm sm:text-base tracking-tight truncate">
              {t.appTitle}
            </span>
          </div>

          {rayfluxAreas.length > 0 && (
            <div className="hidden md:flex items-center gap-2 ms-2 ps-3 border-s border-slate-200">
              <Layers size={14} className="text-amber-600 shrink-0" />
              <select
                value={activeAreaId}
                onChange={(e) => setActiveAreaId(e.target.value)}
                aria-label="Analyzed Study Area"
                className="text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/70 border border-slate-200/80 rounded-lg px-2.5 py-1.5 outline-none cursor-pointer max-w-[260px] truncate"
              >
                {rayfluxAreas.map((a) => (
                  <option key={a.area_id} value={a.area_id}>
                    {a.name} ({a.buildings_count.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 sm:gap-5 shrink-0">
          <div className="hidden sm:flex items-center gap-2 text-xs sm:text-sm text-slate-600 whitespace-nowrap">
            <span>{t.totalMapped}:</span>
            <span className="font-semibold text-slate-950 tabular-nums" dir="ltr">
              {Math.round(totalArea).toLocaleString()} m²
            </span>
          </div>

          <button
            type="button"
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Globe size={15} className="shrink-0" />
            <span>{lang === "en" ? "فارسی" : "English"}</span>
          </button>
        </div>
      </header>

      {/* Mobile View Switcher (< lg) */}
      <div className="lg:hidden px-4 py-2 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex flex-1 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setMobilePane("map")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mobilePane === "map" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            <MapIcon size={14} />
            <span>{t.mapView}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("assistant")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mobilePane === "assistant" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            <BarChart3 size={14} />
            <span>{t.overviewTab}</span>
          </button>
        </div>
        <div className="text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap" dir="ltr">
          {Math.round(totalArea)} m²
        </div>
      </div>

      {/* Main Split Workspace */}
      <main className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Interactive Map Canvas */}
        <section
          className={`relative flex-1 min-w-0 bg-slate-200 ${
            mobilePane === "map" ? "block" : "hidden lg:block"
          }`}
        >
          <MapArea
            rooftops={rooftops}
            selectedRoofId={selectedRoofId}
            onSelectRoof={(id) => {
              setSelectedBuilding(null);
              setSelectedRoofId(id);
            }}
            onRooftopSave={handleRooftopSave}
            onRooftopsClear={handleRooftopsClear}
            onLocationUpdate={handleLocationUpdate}
            drawTrigger={drawTrigger}
            focusCoords={focusCoords}
            lang={lang}
            rayfluxGeoJson={buildingsGeoJson}
            activeAreaId={activeAreaId}
            activeAreaName={activeArea?.name || ""}
            selectedBuildingId={selectedBuilding?.props.building_id ?? null}
            onSelectRayfluxBuilding={handleSelectRayfluxBuilding}
            showRayfluxLayer={showRayfluxLayer}
            onToggleRayfluxLayer={() => setShowRayfluxLayer((v) => !v)}
            rayfluxOpacity={rayfluxOpacity}
            onChangeRayfluxOpacity={setRayfluxOpacity}
            loadingBuildings={loadingBuildings}
          />
        </section>

        {/* Overview-First Solar Studio Sidebar */}
        <aside
          className={`w-full lg:w-[390px] xl:w-[420px] shrink-0 bg-white border-s border-slate-200/80 flex-col z-20 ${
            mobilePane === "assistant" ? "flex" : "hidden lg:flex"
          }`}
        >
          <AIAssistant
            location={activeLocation}
            rooftops={rooftops}
            selectedRoofId={selectedRoofId}
            onSelectRoof={handleSelectRoofFromList}
            onRemoveRoof={handleRemoveRoof}
            onStartDraw={handleStartDraw}
            lang={lang}
            selectedBuilding={selectedBuilding}
            onClearSelectedBuilding={() => setSelectedBuilding(null)}
          />
        </aside>
      </main>
    </div>
  );
}
