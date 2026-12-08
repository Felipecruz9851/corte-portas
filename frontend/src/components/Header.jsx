import React from "react";
import {
  FileSpreadsheet,
  Loader2,
  Menu,
  PanelLeftOpen,
  Scissors,
} from "lucide-react";

export default function Header({
  activeTabMeta,
  activeTabId,
  isDesktopCollapsed,
  onOpenMobileSidebar,
  onToggleDesktopSidebar,
  hasData,
  meta,
  exportingKey,
  onExport,
}) {
  const datas = (meta?.datas_abertura || []).join(", ");
  const consultasCount = meta?.consultas?.length || 0;
  const metaParts = [];
  if (datas) metaParts.push(`Abertura ${datas}`);
  if (consultasCount > 1) metaParts.push(`${consultasCount} arquivos`);
  if (hasData) metaParts.push(`${meta?.total_linhas ?? 0} ordem(ns)`);

  const isOptTab = activeTabId === "tab-otimizacao";
  const isRulesTab = activeTabId === "tab-regras";

  const primaryAction = isOptTab
    ? {
        key: "xlsx-opt-rot",
        label: "Excel Passo a Passo",
        icon: Scissors,
        endpoint: "/api/export/xlsx",
        body: { mode: "otimizacao_tempo_roteiro" },
        filename: "roteiro_corte_otimizado.xlsx",
      }
    : {
        key: "xlsx",
        label: "Exportar Excel",
        icon: FileSpreadsheet,
        endpoint: "/api/export/xlsx",
        body: {},
        filename: "plano_corte_portas.xlsx",
      };

  const ActionIcon = primaryAction.icon;
  const isBusy = exportingKey === primaryAction.key;

  return (
    <header className="sticky top-0 z-20 bg-lider-surface/95 backdrop-blur-sm border-b border-lider-border">
      <div className="px-4 sm:px-6 lg:px-10 py-3 flex items-center justify-between gap-4">
        {/* Esquerda: Botão Sidebar + Logo (quando recolhida) + Título da tela */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden inline-flex items-center justify-center p-2 border border-lider-border rounded-[2px] text-lider-charcoal hover:bg-lider-canvas transition-colors shrink-0"
            aria-label="Abrir menu lateral"
          >
            <Menu className="w-4 h-4" strokeWidth={1.5} />
          </button>

          {isDesktopCollapsed && (
            <button
              type="button"
              onClick={onToggleDesktopSidebar}
              className="hidden lg:inline-flex items-center justify-center p-2 border border-lider-border rounded-[2px] text-lider-charcoal hover:bg-lider-canvas transition-colors shrink-0"
              title="Exibir menu lateral"
              aria-label="Exibir menu lateral"
            >
              <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
            </button>
          )}

          <div
            className={[
              "items-center shrink-0 pr-3 border-r border-lider-border",
              isDesktopCollapsed ? "flex" : "flex lg:hidden",
            ].join(" ")}
          >
            <img
              src="/logo_lider.png"
              alt="Lider Design"
              className="h-5 sm:h-6 w-auto object-contain"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display font-normal text-base sm:text-lg tracking-tight text-lider-ink truncate">
                {activeTabMeta?.label || "Plano de Corte de Portas"}
              </h1>
              <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-display uppercase tracking-[0.1em] border border-lider-wood/40 text-lider-wood bg-lider-wood/5 rounded-[2px] shrink-0">
                PORTAS
              </span>
            </div>
            <p className="text-xs text-lider-slate truncate">
              {hasData
                ? metaParts.join(" · ")
                : activeTabMeta?.subtitle || "Carregue arquivos HTML ou consulte o ERP pelo menu lateral"}
            </p>
          </div>
        </div>

        {/* Direita: Única ação principal contextual */}
        {!isRulesTab && (
          <div className="shrink-0">
            <button
              type="button"
              disabled={!hasData || Boolean(exportingKey)}
              onClick={() =>
                onExport(
                  primaryAction.key,
                  primaryAction.endpoint,
                  primaryAction.body,
                  primaryAction.filename
                )
              }
              className="h-9 px-3.5 bg-lider-charcoal hover:bg-lider-ink text-white text-xs font-medium rounded-[2px] whitespace-nowrap inline-flex items-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <ActionIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
              <span>{primaryAction.label}</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
