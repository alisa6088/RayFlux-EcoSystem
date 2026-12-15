import { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import {
  Loader2,
  SunMedium,
  SlidersHorizontal,
  Send,
  Zap,
  Thermometer,
  BarChart3,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  PenTool,
  MapPin,
  Droplets,
  Trash2,
  Plus,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from "recharts";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { Rooftop, RayFluxBuildingSelection } from "../types";
import { translations, Language } from "../i18n";
import { ReportDownloadSection } from "./ReportDownloadSection";

interface Message {
  role: "user" | "assistant";
  content: string;
}

function MessageBubble({
  msg,
  isRtl,
  consultantLabel,
}: {
  msg: Message;
  isRtl: boolean;
  consultantLabel: string;
}) {
  const isAI = msg.role === "assistant";
  const [isCollapsed, setIsCollapsed] = useState(false);

  if (!isAI) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl px-4 py-2.5 text-sm bg-slate-900 text-white leading-relaxed">
          <div className="prose prose-sm max-w-none prose-invert">
            <ReactMarkdown>{msg.content}</ReactMarkdown>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[95%] rounded-2xl text-sm bg-white text-slate-700 border border-slate-200/90 overflow-hidden">
        <button
          type="button"
          className="w-full flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer"
          onClick={() => setIsCollapsed(!isCollapsed)}
        >
          <div className="flex items-center gap-2">
            <SunMedium size={15} className="text-amber-600 shrink-0" />
            <span className="font-semibold text-xs text-slate-800">{consultantLabel}</span>
          </div>
          <span className="text-slate-400">
            {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </span>
        </button>

        {!isCollapsed && (
          <div
            className={`px-4 py-3 prose prose-sm max-w-none prose-slate prose-p:my-2 prose-ul:my-2 prose-li:my-0.5 ${
              isRtl ? "leading-7 text-right" : "leading-relaxed text-left"
            }`}
          >
            <ReactMarkdown>{msg.content}</ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
}

interface AIAssistantProps {
  location: { lat: number; lng: number } | null;
  rooftops: Rooftop[];
  selectedRoofId: string | null;
  onSelectRoof: (roof: Rooftop) => void;
  onRemoveRoof: (id: string) => void;
  onStartDraw: () => void;
  lang: Language;
  selectedBuilding?: RayFluxBuildingSelection | null;
  onClearSelectedBuilding?: () => void;
}

interface MonthlyClimatePoint {
  month: string;
  avgRadiation: number;
  avgMaxTemp: number;
  daysInMonth: number;
}

interface WeatherData {
  cityName: string;
  lat: number;
  lng: number;
  avgSunshineHrs: number;
  avgTemp: number;
  avgRadiation: number; // kWh/m²/day
  currentHumidity: number;
  monthlyRadiation: MonthlyClimatePoint[];
}

interface PVConfig {
  wattage: number;
  efficiency: number;
  tiltAngle: number;
}

export function AIAssistant({
  location,
  rooftops,
  selectedRoofId,
  onSelectRoof,
  onRemoveRoof,
  onStartDraw,
  lang,
  selectedBuilding = null,
  onClearSelectedBuilding,
}: AIAssistantProps) {
  const t = translations[lang];
  const isRtl = lang === "fa";

  const bp = selectedBuilding?.props || null;
  const roofArea = bp
    ? Number(bp.gross_area_m2 || bp.usable_area_m2 || 0)
    : rooftops.reduce((sum, r) => sum + (r.area || 0), 0);

  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "chat">("overview");
  const [pvConfig, setPvConfig] = useState<PVConfig>({
    wattage: 400,
    efficiency: 20,
    tiltAngle: 30,
  });

  const dashboardRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const prevRoofCountRef = useRef(0);

  // Initialize greeting on mount or language change
  useEffect(() => {
    setMessages([{ role: "assistant", content: t.aiGreeting }]);
  }, [lang, t.aiGreeting]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === "chat" && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, activeTab]);

  useEffect(() => {
    if (!location) return;

    const controller = new AbortController();

    const fetchWeather = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          lat: location.lat.toString(),
          lng: location.lng.toString(),
        });
        const res = await fetch(`/api/climate?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to fetch climate data");
        const data = await res.json();

        const avgTemp: number = data.avgMaxTemp;
        const avgSunshineHrs: number = data.avgSunshineHrs;
        const avgRadiation: number = data.avgRadiation;
        const humidity: number = data.currentHumidity;
        const cityName: string =
          data.cityName || `Lat ${location.lat.toFixed(4)}, Lng ${location.lng.toFixed(4)}`;
        const monthlyRadiation: MonthlyClimatePoint[] = Array.isArray(data.monthlyRadiation)
          ? data.monthlyRadiation
          : [];

        setWeatherData({
          cityName,
          lat: location.lat,
          lng: location.lng,
          avgSunshineHrs,
          avgTemp,
          avgRadiation,
          currentHumidity: humidity,
          monthlyRadiation,
        });

        const analysisText = t.aiAnalysis
          .replace("{cityName}", cityName)
          .replace("{lat}", location.lat.toFixed(5))
          .replace("{lng}", location.lng.toFixed(5))
          .replace("{temp}", avgTemp.toFixed(1))
          .replace("{humidity}", Math.round(humidity).toString())
          .replace("{sunshine}", avgSunshineHrs.toFixed(1))
          .replace("{radiation}", avgRadiation.toFixed(2))
          .replace("{suitability}", avgSunshineHrs > 5 ? t.suitabilityHigh : t.suitabilityNormal);

        setMessages((prev) => [...prev, { role: "assistant", content: analysisText }]);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        setError(t.retryError);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    fetchWeather();
    return () => controller.abort();
  }, [location]);

  // Append assistant note when a new roof is added
  useEffect(() => {
    if (rooftops.length > prevRoofCountRef.current && roofArea > 0) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: t.aiDrawnRooftop
            .replace("{area}", Math.round(roofArea).toString())
            .replace("{panels}", Math.floor((roofArea * 0.7) / 2).toString()),
        },
      ]);
    }
    prevRoofCountRef.current = rooftops.length;
  }, [rooftops.length, roofArea, t.aiDrawnRooftop]);

  // Calculations — use exact RayFlux PostGIS 3D metrics when an analyzed building is selected
  const usableArea = bp?.usable_area_m2 !== undefined ? Number(bp.usable_area_m2) : roofArea * 0.7;
  const panelArea = 2; // 1 panel ≈ 2 m²
  const numPanels = Math.floor(usableArea / panelArea);
  const systemCapacityKw =
    bp?.installed_capacity_kwp !== undefined
      ? Number(bp.installed_capacity_kwp)
      : (numPanels * pvConfig.wattage) / 1000;

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hasRayfluxMonthly = bp && bp.elec_mwh_m01 !== undefined;
  const monthlyData = hasRayfluxMonthly
    ? months.map((month, idx) => {
        const key = `elec_mwh_m${String(idx + 1).padStart(2, "0")}`;
        const mwh = Number(bp?.[key] || 0);
        return { month, energy: Math.round(mwh * 1000) };
      })
    : weatherData?.monthlyRadiation?.length === 12
    ? weatherData.monthlyRadiation.map((m) => ({
        month: m.month,
        energy: Math.round(
          usableArea * m.avgRadiation * (pvConfig.efficiency / 100) * m.daysInMonth * 0.75
        ),
      }))
    : months.map((month, index) => {
        const seasonalFactor = 1 - Math.abs(index - 6) * 0.08;
        const fallbackAnnual =
          usableArea * (weatherData?.avgRadiation || 4) * (pvConfig.efficiency / 100) * 365 * 0.75;
        return {
          month,
          energy: Math.round((fallbackAnnual / 12) * seasonalFactor),
        };
      });

  const annualEnergy =
    bp?.elec_yield_mwh_yr !== undefined
      ? Number(bp.elec_yield_mwh_yr) * 1000
      : weatherData?.monthlyRadiation?.length === 12
      ? monthlyData.reduce((sum, m) => sum + m.energy, 0)
      : usableArea * (weatherData?.avgRadiation || 4) * (pvConfig.efficiency / 100) * 365 * 0.75;
  const annualSavings = annualEnergy * 0.15;

  const systemCost = systemCapacityKw * 1000;
  const paybackYears = systemCost > 0 && annualSavings > 0 ? systemCost / annualSavings : 0;

  const exportPDF = async () => {
    if (!dashboardRef.current) return;
    setIsExporting(true);
    try {
      const canvas = await html2canvas(dashboardRef.current, { scale: 2 });
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
      pdf.save("solarroof-report.pdf");
    } catch {
      // Quietly finish exporting state
    } finally {
      setIsExporting(false);
    }
  };

  const handleSendMessage = (text: string, promptKey?: string) => {
    if (!text.trim()) return;

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setInputValue("");

    const lower = text.toLowerCase();
    const resolvedKey =
      promptKey ||
      (lower.includes("tax") || lower.includes("loan") || lower.includes("satba") || text.includes("وام") || text.includes("ساتبا") || text.includes("مشوق")
        ? "promptTax"
        : lower.includes("panel") || lower.includes("mono") || text.includes("پنل")
        ? "promptPanel"
        : lower.includes("year") || lower.includes("gen") || lower.includes("kwh") || lower.includes("energy") || text.includes("تولید") || text.includes("انرژی")
        ? "promptGen"
        : undefined);

    setTimeout(() => {
      let response = "";
      if (resolvedKey === "promptGen") {
        if (roofArea <= 0) {
          response = t.aiNeedRoof;
        } else {
          response = t.aiGenEstimate
            .replace("{area}", Math.round(roofArea).toString())
            .replace("{panels}", numPanels.toString())
            .replace("{wattage}", pvConfig.wattage.toString())
            .replace("{efficiency}", pvConfig.efficiency.toString())
            .replace("{capacity}", systemCapacityKw.toFixed(2))
            .replace("{energy}", Math.round(annualEnergy).toLocaleString());
        }
      } else if (resolvedKey === "promptTax") {
        response = t.aiTaxIncentives;
      } else if (resolvedKey === "promptPanel") {
        response = t.aiPanelTypes;
      } else {
        response = t.aiDefaultResponse;
      }

      setMessages((prev) => [...prev, { role: "assistant", content: response }]);
    }, 300);
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Clean Studio Header */}
      <div className="px-4 py-3.5 border-b border-slate-200/80 bg-white flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900 truncate">{t.heliosConsultant}</h2>
          <p className="text-xs text-slate-500 truncate">
            {weatherData ? weatherData.cityName : t.mvpDemoAgent}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowSettings(!showSettings)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            showSettings
              ? "bg-slate-900 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
          title={t.pvSettings}
        >
          <SlidersHorizontal size={14} />
          <span>{t.pvSettings}</span>
        </button>
      </div>

      {/* Collapsible Panel Configuration Drawer */}
      {showSettings && (
        <div className="p-4 bg-slate-50 border-b border-slate-200/80 text-sm shrink-0">
          <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2 text-xs">
            <Zap size={14} className="text-amber-600" />
            <span>{t.systemConfig}</span>
          </h3>
          <div className="space-y-3">
            <div>
              <label className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{t.panelWattage}</span>
                <span className="font-semibold text-slate-900 tabular-nums" dir="ltr">
                  {pvConfig.wattage} W
                </span>
              </label>
              <input
                type="range"
                min="250"
                max="600"
                step="10"
                value={pvConfig.wattage}
                onChange={(e) => setPvConfig({ ...pvConfig, wattage: Number(e.target.value) })}
                className="w-full accent-amber-600 cursor-pointer"
              />
            </div>
            <div>
              <label className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{t.efficiency}</span>
                <span className="font-semibold text-slate-900 tabular-nums" dir="ltr">
                  {pvConfig.efficiency}%
                </span>
              </label>
              <input
                type="range"
                min="15"
                max="25"
                step="0.5"
                value={pvConfig.efficiency}
                onChange={(e) => setPvConfig({ ...pvConfig, efficiency: Number(e.target.value) })}
                className="w-full accent-amber-600 cursor-pointer"
              />
            </div>
            <div>
              <label className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{t.tiltAngle}</span>
                <span className="font-semibold text-slate-900 tabular-nums" dir="ltr">
                  {pvConfig.tiltAngle}°
                </span>
              </label>
              <input
                type="range"
                min="0"
                max="60"
                step="1"
                value={pvConfig.tiltAngle}
                onChange={(e) => setPvConfig({ ...pvConfig, tiltAngle: Number(e.target.value) })}
                className="w-full accent-amber-600 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {/* Segmented View Switch: Overview (Default) | Consultant */}
      <div className="px-4 py-2.5 border-b border-slate-200/70 bg-white shrink-0">
        <div className="flex bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "overview"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BarChart3 size={14} />
            <span>{t.overviewTab}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("chat")}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "chat"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <MessageCircle size={14} />
            <span>{t.chat}</span>
          </button>
        </div>
      </div>

      {/* Error Notice */}
      {error && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2 shrink-0">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Content */}
      {activeTab === "overview" ? (
        <div
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-[#FAFAFA]"
          ref={dashboardRef}
        >
          {/* Empty Onboarding State when no roof & no location yet */}
          {rooftops.length === 0 && !selectedBuilding && !weatherData && !isLoading ? (
            <div className="p-6 flex flex-col items-center text-center mt-8">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center mb-4">
                <PenTool size={22} />
              </div>
              <h3 className="text-base font-bold text-slate-900 mb-2">{t.emptyStudioTitle}</h3>
              <p className="text-sm text-slate-600 leading-relaxed max-w-xs mb-6">
                {t.emptyStudioDesc}
              </p>
              <button
                type="button"
                onClick={onStartDraw}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <PenTool size={15} />
                <span>{t.drawFirstRoof}</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {/* 0. RayFlux 3D Verified Building Banner (when clicked on map) */}
              {selectedBuilding && bp && (
                <div className="bg-emerald-50/70 border-b border-emerald-200/80 px-4 py-3">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300/70 px-2 py-0.5 rounded-full">
                      <Zap size={11} />
                      <span>{lang === "fa" ? "تایید شده توسط موتور سه‌بعدی RayFlux" : "RayFlux 3D Verified (PostGIS)"}</span>
                    </span>
                    <button
                      type="button"
                      onClick={onClearSelectedBuilding}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {lang === "fa" ? "بستن" : "Clear"}
                    </button>
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {lang === "fa" ? `ساختمان شماره #${bp.building_id}` : `Building #${bp.building_id}`}
                    {bp.gi_cluster_class && (
                      <span className="ms-2 text-[11px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                        {bp.gi_cluster_class}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 mt-2 text-[11px] text-slate-700" dir="ltr">
                    <div className="bg-white/90 rounded-lg px-2 py-1 border border-emerald-200/60">
                      <div className="text-slate-400">Height</div>
                      <div className="font-bold">{Number(bp.building_height_m || 0).toFixed(1)} m</div>
                    </div>
                    <div className="bg-white/90 rounded-lg px-2 py-1 border border-emerald-200/60">
                      <div className="text-slate-400">Irradiance</div>
                      <div className="font-bold">{Math.round(Number(bp.mean_kwh_m2_yr || 0))} kWh/m²</div>
                    </div>
                    <div className="bg-white/90 rounded-lg px-2 py-1 border border-emerald-200/60">
                      <div className="text-slate-400">Obstacles</div>
                      <div className="font-bold">{bp.obstacle_count ?? 0} ({Number(bp.usable_area_pct || 0).toFixed(0)}%)</div>
                    </div>
                  </div>
                </div>
              )}

              {/* 1. Primary Solar KPIs (when roofs exist) */}
              {roofArea > 0 ? (
                <div className="bg-white p-4">
                  <div className="grid grid-cols-2 border border-slate-200/80 rounded-xl overflow-hidden bg-slate-200/70 gap-[1px]">
                    <div className="bg-white p-3.5">
                      <div className="text-xs text-slate-500 mb-1">{t.systemCapacity}</div>
                      <div className="text-lg font-bold text-slate-950 tabular-nums" dir="ltr">
                        {systemCapacityKw.toFixed(1)} kW
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums" dir="ltr">
                        {pvConfig.wattage}W · {pvConfig.efficiency}%
                      </div>
                    </div>

                    <div className="bg-white p-3.5">
                      <div className="text-xs text-slate-500 mb-1">{t.panelCount}</div>
                      <div className="text-lg font-bold text-slate-950 tabular-nums">
                        {numPanels} <span className="text-xs font-medium text-slate-500">{t.panelsUnit}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {t.usableAreaLabel}: <span dir="ltr">{Math.round(usableArea)} m²</span>
                      </div>
                    </div>

                    <div className="bg-white p-3.5">
                      <div className="text-xs text-slate-500 mb-1">{t.annualProduction}</div>
                      <div className="text-lg font-bold text-amber-700 tabular-nums" dir="ltr">
                        {Math.round(annualEnergy).toLocaleString()} kWh
                      </div>
                      <div className="text-[11px] text-emerald-700 mt-0.5 tabular-nums" dir="ltr">
                        +${Math.round(annualSavings).toLocaleString()} / yr
                      </div>
                    </div>

                    <div className="bg-white p-3.5">
                      <div className="text-xs text-slate-500 mb-1">{t.estPaybackPeriod}</div>
                      <div className="text-lg font-bold text-slate-950 tabular-nums">
                        {paybackYears.toFixed(1)}{" "}
                        <span className="text-xs font-medium text-slate-500">{t.years}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums" dir="ltr">
                        ~${Math.round(systemCost).toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white p-4 flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-600 leading-relaxed">{t.noRoofHint}</p>
                  <button
                    type="button"
                    onClick={onStartDraw}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <PenTool size={13} />
                    <span>{t.drawRoof}</span>
                  </button>
                </div>
              )}

              {/* 2. 12-Month Open-Meteo Climate Profile */}
              <div className="bg-white p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <MapPin size={14} className="text-amber-600 shrink-0" />
                    <span className="truncate">{t.climateProfile}</span>
                  </h3>
                  {weatherData && (
                    <span className="text-[11px] text-slate-400 font-mono-num shrink-0" dir="ltr">
                      {weatherData.lat.toFixed(3)}, {weatherData.lng.toFixed(3)}
                    </span>
                  )}
                </div>

                {isLoading ? (
                  <div className="grid grid-cols-2 gap-2.5 animate-pulse">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="h-14 rounded-lg bg-slate-100" />
                    ))}
                  </div>
                ) : weatherData ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mb-0.5">
                        <Thermometer size={12} className="text-rose-500" />
                        <span>{t.avgMaxTempLabel}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums" dir="ltr">
                        {weatherData.avgTemp.toFixed(1)}°C
                      </div>
                    </div>

                    <div className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mb-0.5">
                        <SunMedium size={12} className="text-amber-600" />
                        <span>{t.avgSunshineLabel}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums" dir="ltr">
                        {weatherData.avgSunshineHrs.toFixed(1)} hrs
                      </div>
                    </div>

                    <div className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mb-0.5">
                        <Zap size={12} className="text-blue-600" />
                        <span>{t.avgRadiationLabel}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums" dir="ltr">
                        {weatherData.avgRadiation.toFixed(2)} kWh/m²
                      </div>
                    </div>

                    <div className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mb-0.5">
                        <Droplets size={12} className="text-sky-600" />
                        <span>{t.currentHumidityLabel}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums" dir="ltr">
                        {Math.round(weatherData.currentHumidity)}%
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* 3. Monthly Energy Forecast Chart */}
              {roofArea > 0 && (
                <div className="bg-white p-4">
                  <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 mb-3">
                    <BarChart3 size={14} className="text-amber-600" />
                    <span>{t.monthlyEnergyForecast}</span>
                  </h3>
                  <div className="h-44 w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis
                          dataKey="month"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "#64748b" }}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "#64748b" }}
                        />
                        <RechartsTooltip
                          cursor={{ fill: "#f8fafc" }}
                          contentStyle={{
                            borderRadius: "10px",
                            border: "1px solid #e2e8f0",
                            boxShadow: "0 4px 12px rgb(15 23 42 / 0.08)",
                            fontSize: "12px",
                          }}
                        />
                        <Bar
                          dataKey="energy"
                          fill="#D97706"
                          radius={[4, 4, 0, 0]}
                          name={t.energyKwh}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* 4. Mapped Rooftops Management List */}
              {rooftops.length > 0 && (
                <div className="bg-white p-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-xs font-semibold text-slate-900">
                      {t.mappedRooftops} ({rooftops.length})
                    </h3>
                    <button
                      type="button"
                      onClick={onStartDraw}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 transition-colors cursor-pointer"
                    >
                      <Plus size={13} />
                      <span>{t.addAnotherRoof}</span>
                    </button>
                  </div>
                  <ul className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                    {rooftops.map((roof, idx) => {
                      const isSelected = roof.id === selectedRoofId;
                      const roofPanels = Math.floor(((roof.area || 0) * 0.7) / 2);
                      return (
                        <li
                          key={roof.id}
                          className={`flex items-center justify-between px-3 py-2.5 text-xs transition-colors ${
                            isSelected ? "bg-amber-50/70" : "bg-white hover:bg-slate-50"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectRoof(roof)}
                            className="flex-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer"
                          >
                            <span className="font-semibold text-slate-800 truncate">
                              {t.roofLabel} {idx + 1}
                            </span>
                            <span className="text-slate-500 tabular-nums shrink-0" dir="ltr">
                              {Math.round(roof.area || 0)} m² · ~{roofPanels}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveRoof(roof.id)}
                            title={t.removeRoof}
                            aria-label={t.removeRoof}
                            className="ms-2 p-1 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 size={14} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

            </div>
          )}

          {/* Dedicated Report Download Section — Always Visible UI Component */}
          <ReportDownloadSection
            lang={lang}
            hasRoofData={roofArea > 0}
            systemCost={systemCost}
            annualSavings={annualSavings}
            paybackYears={paybackYears}
            isExporting={isExporting}
            onDownloadPdf={exportPDF}
          />
        </div>
      ) : (
        <>
          <div className="flex-1 min-h-0 overflow-y-auto p-4 custom-scrollbar bg-[#FAFAFA] flex flex-col gap-3.5">
            {messages.map((msg, i) => (
              <MessageBubble
                key={i}
                msg={msg}
                isRtl={isRtl}
                consultantLabel={t.heliosConsultant}
              />
            ))}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 flex gap-2 items-center text-slate-600 text-xs font-medium">
                  <Loader2 size={15} className="animate-spin text-amber-600 shrink-0" />
                  <span>{t.fetchingClimate}</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="p-3.5 bg-white border-t border-slate-200/80 shrink-0 space-y-3">
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2">{t.suggestedPrompts}</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "promptGen", label: t.promptGen },
                  { key: "promptTax", label: t.promptTax },
                  { key: "promptPanel", label: t.promptPanel },
                ].map((prompt) => (
                  <button
                    key={prompt.key}
                    type="button"
                    onClick={() => handleSendMessage(prompt.label, prompt.key)}
                    className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200/90 rounded-lg text-xs font-medium text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {prompt.label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage(inputValue);
              }}
              className="flex gap-2 items-center"
            >
              <input
                type="text"
                dir={isRtl ? "rtl" : "ltr"}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={t.typeMessage}
                className={`flex-1 min-w-0 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 transition-all ${
                  isRtl ? "text-right" : "text-left"
                }`}
              />
              <button
                type="submit"
                disabled={!inputValue.trim()}
                aria-label="Send message"
                className="p-2.5 bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 transition-colors shrink-0 cursor-pointer"
              >
                <Send size={17} className={isRtl ? "rotate-180" : ""} />
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
