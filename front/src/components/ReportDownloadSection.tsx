import { useState } from "react";
import { FileText, FileDown, Loader2, CheckSquare, Square } from "lucide-react";
import { Language, translations } from "../i18n";

interface ReportDownloadSectionProps {
  lang: Language;
  hasRoofData: boolean;
  systemCost: number;
  annualSavings: number;
  paybackYears: number;
  isExporting: boolean;
  onDownloadPdf: () => void;
}

export function ReportDownloadSection({
  lang,
  hasRoofData,
  systemCost,
  annualSavings,
  paybackYears,
  isExporting,
  onDownloadPdf,
}: ReportDownloadSectionProps) {
  const t = translations[lang];

  const [includeClimate, setIncludeClimate] = useState(true);
  const [includeMonthlyChart, setIncludeMonthlyChart] = useState(true);
  const [includeFinancials, setIncludeFinancials] = useState(true);

  const toggleItems = [
    {
      id: "climate",
      label: t.reportIncludeClimate,
      checked: includeClimate,
      onToggle: () => setIncludeClimate((v) => !v),
    },
    {
      id: "chart",
      label: t.reportIncludeChart,
      checked: includeMonthlyChart,
      onToggle: () => setIncludeMonthlyChart((v) => !v),
    },
    {
      id: "financials",
      label: t.reportIncludeFinancials,
      checked: includeFinancials,
      onToggle: () => setIncludeFinancials((v) => !v),
    },
  ];

  return (
    <section className="bg-white p-4 border-t border-slate-200/80 space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
            <FileText size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900">{t.reportSectionTitle}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
              {t.reportSectionSubtitle}
            </p>
          </div>
        </div>
      </div>

      {/* Report Included Sections Checklist */}
      <div className="space-y-1.5 pt-1">
        {toggleItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onToggle}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            {item.checked ? (
              <CheckSquare size={15} className="text-amber-600 shrink-0" />
            ) : (
              <Square size={15} className="text-slate-300 shrink-0" />
            )}
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>

      {/* Quick Financial Preview Row (when roof is mapped) */}
      {hasRoofData && (
        <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500 truncate">{t.estSystemCost}</div>
            <div className="font-bold text-slate-900 tabular-nums mt-0.5" dir="ltr">
              ${Math.round(systemCost).toLocaleString()}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500 truncate">{t.annualSavings}</div>
            <div className="font-bold text-emerald-700 tabular-nums mt-0.5" dir="ltr">
              ${Math.round(annualSavings).toLocaleString()}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500 truncate">{t.estPaybackPeriod}</div>
            <div className="font-bold text-slate-900 tabular-nums mt-0.5">
              {paybackYears.toFixed(1)} {t.years}
            </div>
          </div>
        </div>
      )}

      {/* Primary Download Action */}
      <button
        type="button"
        onClick={onDownloadPdf}
        disabled={isExporting || !hasRoofData}
        className="w-full py-2.5 px-4 bg-slate-900 text-white rounded-xl font-semibold text-xs sm:text-sm hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 transition-colors flex justify-center items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
      >
        {isExporting ? (
          <Loader2 size={15} className="animate-spin shrink-0" />
        ) : (
          <FileDown size={15} className="shrink-0" />
        )}
        <span>{isExporting ? t.generatingPdf : t.downloadPdf}</span>
      </button>

      {!hasRoofData && (
        <p className="text-[11px] text-slate-400 text-center">{t.reportDrawFirstHint}</p>
      )}
    </section>
  );
}
