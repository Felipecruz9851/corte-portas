import React, { useEffect, useId, useState } from "react";
import {
  AlertCircle,
  Braces,
  Calendar,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FileUp,
  Info,
  Loader2,
  PanelLeftClose,
  Plus,
  RefreshCw,
  Scissors,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";

function splitFilename(filename) {
  const name = String(filename || "");
  const dotIdx = name.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === name.length - 1) {
    return { stem: name, ext: "" };
  }
  return {
    stem: name.slice(0, dotIdx),
    ext: name.slice(dotIdx),
  };
}

export default function Sidebar({
  isOpen,
  isDesktopCollapsed,
  onCloseMobile,
  onToggleCollapse,
  tabs = [],
  activeTab,
  onSelectTab,
  tabBadges = {},
  erpForm,
  onChangeErpForm,
  onSubmitErp,
  loadedHtmlFiles = [],
  onUploadHtmlFiles,
  onRemoveHtmlFile,
  onClearHtmlFiles,
  hasData = false,
  exportingKey = null,
  onExport,
  isLoading,
  status,
  meta,
}) {
  const [sourceMode, setSourceMode] = useState("html");
  const [isDataOpen, setIsDataOpen] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isAppendDragOver, setIsAppendDragOver] = useState(false);
  const replaceInputId = useId();
  const appendInputId = useId();
  const dropzoneHelpId = useId();

  useEffect(() => {
    if (!hasData) {
      setIsDataOpen(true);
    }
  }, [hasData]);

  const handleFieldChange = (field) => (e) => {
    onChangeErpForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleFileChange = (append) => (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length > 0 && onUploadHtmlFiles) {
      onUploadHtmlFiles(files, { append });
    }
  };

  const handleDrop = (append) => (e) => {
    e.preventDefault();
    if (append) {
      setIsAppendDragOver(false);
    } else {
      setIsDragOver(false);
    }
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0 && onUploadHtmlFiles) {
      onUploadHtmlFiles(files, { append });
    }
  };

  const exportItems = [
    {
      key: "xlsx",
      label: "Planilha Completa (.xlsx)",
      icon: FileSpreadsheet,
      endpoint: "/api/export/xlsx",
      body: {},
      filename: "plano_corte_portas.xlsx",
    },
    {
      key: "xlsx-opt-rot",
      label: "Passo a Passo da Serra (.xlsx)",
      icon: Scissors,
      endpoint: "/api/export/xlsx",
      body: { mode: "otimizacao_tempo_roteiro" },
      filename: "roteiro_corte_otimizado.xlsx",
    },
    {
      key: "csv-items",
      label: "Lista de Peças (.csv)",
      icon: FileText,
      endpoint: "/api/export/csv",
      body: { mode: "items" },
      filename: "itens_portas.csv",
    },
    {
      key: "csv-corte",
      label: "Lista de Perfis (.csv)",
      icon: Download,
      endpoint: "/api/export/csv",
      body: { mode: "corte" },
      filename: "corte_serra_portas.csv",
    },
    {
      key: "csv-vidro",
      label: "Lista de Vidros (.csv)",
      icon: Square,
      endpoint: "/api/export/csv",
      body: { mode: "vidro" },
      filename: "corte_vidros_portas.csv",
    },
    {
      key: "json",
      label: "Dados em JSON",
      icon: Braces,
      endpoint: "/api/export/json",
      body: {},
      filename: "extracao_portas.json",
    },
  ];

  const statusTone =
    status.kind === "ok"
      ? "text-lider-ink"
      : status.kind === "err"
      ? "text-red-800"
      : "text-lider-slate";

  const StatusIcon =
    status.kind === "ok"
      ? CheckCircle2
      : status.kind === "err"
      ? AlertCircle
      : Info;

  return (
    <>
      {/* Fundo escuro no mobile/tablet */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-lider-ink/35 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Menu lateral e controle de dados"
        className={[
          "fixed inset-y-0 left-0 z-50 h-dvh flex flex-col bg-lider-surface border-r border-lider-border transition-transform duration-200 ease-out",
          "w-[296px] xl:w-[308px]",
          isOpen ? "translate-x-0" : "-translate-x-full",
          isDesktopCollapsed
            ? "lg:-translate-x-full"
            : "lg:translate-x-0 lg:sticky lg:top-0 lg:z-30 lg:shrink-0",
        ].join(" ")}
      >
        {/* Marca fixa no topo esquerdo */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-lider-border">
          <div className="flex flex-col gap-1 min-w-0">
            <img
              src="/logo_lider.png"
              alt="Lider Design"
              className="h-6 w-auto object-contain object-left select-none"
            />
            <span className="text-[10px] font-display uppercase tracking-[0.14em] text-lider-muted">
              PCP · Corte de Portas
            </span>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden inline-flex items-center justify-center p-1.5 text-lider-slate hover:text-lider-ink rounded-[2px] border border-transparent hover:border-lider-border transition-colors"
            aria-label="Fechar menu lateral"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex items-center justify-center p-1.5 text-lider-slate hover:text-lider-ink rounded-[2px] border border-transparent hover:border-lider-border transition-colors"
            title="Recolher menu lateral"
            aria-label="Recolher menu lateral"
          >
            <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Corpo com rolagem independente do conteúdo principal */}
        <div className="flex-1 min-h-0 overflow-y-auto sidebar-scroller px-4 py-5 space-y-5">
          {/* MENU 1: Navegação principal */}
          <nav aria-label="Telas do sistema" className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-display uppercase tracking-[0.14em] text-lider-muted">
              Menu Principal
            </p>
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const badge = tabBadges[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(tab.id);
                    onCloseMobile();
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={[
                    "w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-left text-[13px] rounded-[2px] border-l-2 transition-colors",
                    isActive
                      ? "border-lider-wood bg-lider-canvas text-lider-ink font-medium"
                      : "border-transparent text-lider-slate hover:text-lider-ink hover:bg-lider-canvas/60 font-normal",
                  ].join(" ")}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-lider-wood" : "text-lider-muted"
                      }`}
                      strokeWidth={1.5}
                    />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {badge != null && badge !== "" && (
                    <span
                      className={[
                        "font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-[2px] shrink-0",
                        isActive
                          ? "bg-lider-surface text-lider-ink border border-lider-border"
                          : "text-lider-muted",
                      ].join(" ")}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* MENU 2: Carregar Dados (HTML ou ERP) */}
          <details
            open={isDataOpen}
            onToggle={(e) => setIsDataOpen(e.currentTarget.open)}
            className="clean-disclosure border-t border-lider-border pt-4"
          >
            <summary className="px-2 py-1.5 rounded-[2px] hover:bg-lider-canvas/70 select-none transition-colors">
              <FileUp className="w-3.5 h-3.5 text-lider-wood shrink-0" strokeWidth={1.5} />
              <span className="font-display text-[11px] uppercase tracking-[0.12em] font-medium text-lider-ink flex-1">
                Carregar Ordens
              </span>
              {loadedHtmlFiles.length > 0 && (
                <span className="font-mono text-[10px] text-lider-wood">
                  {loadedHtmlFiles.length} arq.
                </span>
              )}
            </summary>

            <div className="pt-3 px-1 space-y-4">
              {/* Alternador HTML / ERP */}
              <div
                role="group"
                aria-label="Origem dos dados"
                className="grid grid-cols-2 border border-lider-border rounded-[2px] bg-lider-canvas p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setSourceMode("html")}
                  aria-pressed={sourceMode === "html"}
                  className={[
                    "py-1.5 px-2 text-xs rounded-[2px] transition-colors inline-flex items-center justify-center gap-1.5",
                    sourceMode === "html"
                      ? "bg-lider-surface text-lider-ink font-medium shadow-sm"
                      : "text-lider-slate hover:text-lider-ink",
                  ].join(" ")}
                >
                  <FileUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Arquivos HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode("erp")}
                  aria-pressed={sourceMode === "erp"}
                  className={[
                    "py-1.5 px-2 text-xs rounded-[2px] transition-colors inline-flex items-center justify-center gap-1.5",
                    sourceMode === "erp"
                      ? "bg-lider-surface text-lider-ink font-medium shadow-sm"
                      : "text-lider-slate hover:text-lider-ink",
                  ].join(" ")}
                >
                  <Database className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Consulta ERP</span>
                </button>
              </div>

              {sourceMode === "html" ? (
                <div className="space-y-3">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) {
                        setIsDragOver(false);
                      }
                    }}
                    onDrop={handleDrop(false)}
                    className={[
                      "border border-dashed rounded-[2px] p-3.5 text-center transition-colors",
                      isDragOver
                        ? "border-lider-wood bg-lider-wood/5"
                        : "border-lider-border bg-lider-canvas/60",
                    ].join(" ")}
                  >
                    <p id={dropzoneHelpId} className="text-xs text-lider-slate mb-2.5 leading-snug">
                      Arraste arquivos HTML de OP ou selecione no computador.
                    </p>
                    <div className="relative">
                      <input
                        id={replaceInputId}
                        name="html_files"
                        type="file"
                        accept=".html,.htm,text/html"
                        multiple
                        disabled={isLoading}
                        aria-describedby={dropzoneHelpId}
                        onChange={handleFileChange(false)}
                        className="visually-hidden peer"
                      />
                      <label
                        htmlFor={replaceInputId}
                        className="w-full h-9 px-3 bg-lider-charcoal hover:bg-lider-ink text-white text-xs font-medium rounded-[2px] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-lider-wood peer-focus-visible:outline-offset-2 peer-disabled:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:pointer-events-none"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                        <span>Selecionar HTML(s)</span>
                      </label>
                    </div>
                  </div>

                  {loadedHtmlFiles.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] uppercase tracking-[0.06em] text-lider-slate">
                          Carregados ({loadedHtmlFiles.length})
                        </span>
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={onClearHtmlFiles}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] text-lider-slate hover:text-red-800 rounded-[2px] transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" strokeWidth={1.5} />
                          <span>Limpar</span>
                        </button>
                      </div>

                      <ul
                        aria-label="Arquivos HTML carregados"
                        className="max-h-36 overflow-y-auto divide-y divide-lider-border border border-lider-border rounded-[2px] bg-lider-surface"
                      >
                        {loadedHtmlFiles.map((file, idx) => {
                          const { stem, ext } = splitFilename(file.name);
                          const consultaMeta =
                            meta?.consultas?.[idx]?.origem === file.name
                              ? meta.consultas[idx]
                              : null;
                          return (
                            <li
                              key={file.key}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                            >
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                <FileText
                                  className="w-3.5 h-3.5 text-lider-wood shrink-0"
                                  strokeWidth={1.5}
                                />
                                <span
                                  className="file-name-truncate font-mono text-[11px] text-lider-ink"
                                  title={file.name}
                                >
                                  <span>{stem}</span>
                                  {ext}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {consultaMeta && (
                                  <span className="text-[10px] font-mono text-lider-muted tabular-nums">
                                    {consultaMeta.total_linhas}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  disabled={isLoading}
                                  onClick={() => onRemoveHtmlFile(file.key)}
                                  aria-label={`Remover ${file.name}`}
                                  title={`Remover ${file.name}`}
                                  className="inline-flex items-center justify-center p-1 text-lider-muted hover:text-red-800 rounded-[2px] transition-colors disabled:opacity-50"
                                >
                                  <X className="w-3 h-3" strokeWidth={1.5} />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsAppendDragOver(true);
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget)) {
                            setIsAppendDragOver(false);
                          }
                        }}
                        onDrop={handleDrop(true)}
                        className={isAppendDragOver ? "bg-lider-wood/10 rounded-[2px]" : ""}
                      >
                        <input
                          id={appendInputId}
                          name="html_files_append"
                          type="file"
                          accept=".html,.htm,text/html"
                          multiple
                          disabled={isLoading}
                          onChange={handleFileChange(true)}
                          className="visually-hidden peer"
                        />
                        <label
                          htmlFor={appendInputId}
                          className="w-full h-8 px-2.5 border border-dashed border-lider-border hover:border-lider-charcoal/50 rounded-[2px] text-[11px] text-lider-slate hover:text-lider-ink bg-lider-canvas/40 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                          <span>Adicionar mais arquivos</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={onSubmitErp} className="space-y-3">
                  <div>
                    <label
                      htmlFor="erp-data"
                      className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate mb-1"
                    >
                      Data de Abertura *
                    </label>
                    <input
                      type="date"
                      id="erp-data"
                      name="data"
                      required
                      value={erpForm.data}
                      onChange={handleFieldChange("data")}
                      className="w-full h-9 px-2.5 bg-lider-surface border border-lider-border rounded-[2px] text-sm text-lider-ink focus:border-lider-charcoal focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="erp-datas-extra"
                      className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate mb-1"
                    >
                      Outras Datas (opcional)
                    </label>
                    <input
                      type="text"
                      id="erp-datas-extra"
                      name="datas_extra"
                      value={erpForm.datasExtra}
                      onChange={handleFieldChange("datasExtra")}
                      placeholder="2026-11-06, 2026-11-13"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="w-full h-9 px-2.5 bg-lider-surface border border-lider-border rounded-[2px] text-xs text-lider-ink placeholder:text-lider-muted/70 focus:border-lider-charcoal focus:outline-none transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="erp-empresa"
                        className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate mb-1"
                      >
                        Empresa
                      </label>
                      <input
                        type="text"
                        id="erp-empresa"
                        name="cod_empresa"
                        inputMode="numeric"
                        required
                        value={erpForm.codEmpresa}
                        onChange={handleFieldChange("codEmpresa")}
                        autoCorrect="off"
                        spellCheck={false}
                        className="w-full h-9 px-2.5 bg-lider-surface border border-lider-border rounded-[2px] text-sm text-lider-ink focus:border-lider-charcoal focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="erp-local"
                        className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate mb-1"
                      >
                        Setor / Local
                      </label>
                      <input
                        type="text"
                        id="erp-local"
                        name="local"
                        required
                        value={erpForm.local}
                        onChange={handleFieldChange("local")}
                        autoCorrect="off"
                        spellCheck={false}
                        className="w-full h-9 px-2.5 bg-lider-surface border border-lider-border rounded-[2px] text-sm text-lider-ink focus:border-lider-charcoal focus:outline-none transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="erp-usuario"
                      className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate mb-1"
                    >
                      Usuário ERP *
                    </label>
                    <input
                      type="text"
                      id="erp-usuario"
                      name="usuario"
                      required
                      value={erpForm.usuario}
                      onChange={handleFieldChange("usuario")}
                      autoComplete="username"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="w-full h-9 px-2.5 bg-lider-surface border border-lider-border rounded-[2px] text-sm text-lider-ink focus:border-lider-charcoal focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="erp-senha"
                      className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate mb-1"
                    >
                      Senha ERP *
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        id="erp-senha"
                        name="senha"
                        required
                        value={erpForm.senha}
                        onChange={handleFieldChange("senha")}
                        autoComplete="current-password"
                        className="w-full h-9 pl-2.5 pr-9 bg-lider-surface border border-lider-border rounded-[2px] text-sm text-lider-ink focus:border-lider-charcoal focus:outline-none transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Ocultar senha" : "Exibir senha"}
                        className="absolute right-1 top-1/2 -translate-y-1/2 p-1 text-lider-muted hover:text-lider-ink"
                      >
                        {showPassword ? (
                          <EyeOff className="w-3.5 h-3.5" strokeWidth={1.5} />
                        ) : (
                          <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full h-10 px-4 bg-lider-charcoal hover:bg-lider-ink disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-display uppercase tracking-[0.08em] font-medium rounded-[2px] inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {isLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    <span>Consultar ERP</span>
                  </button>
                </form>
              )}
            </div>
          </details>

          {/* MENU 3: Exportar Arquivos */}
          <details className="clean-disclosure border-t border-lider-border pt-4">
            <summary className="px-2 py-1.5 rounded-[2px] hover:bg-lider-canvas/70 select-none transition-colors">
              <Download className="w-3.5 h-3.5 text-lider-wood shrink-0" strokeWidth={1.5} />
              <span className="font-display text-[11px] uppercase tracking-[0.12em] font-medium text-lider-ink flex-1">
                Exportar Arquivos
              </span>
            </summary>

            <div className="pt-2.5 px-1 space-y-1">
              {exportItems.map((btn) => {
                const Icon = btn.icon;
                const isBusy = exportingKey === btn.key;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    disabled={!hasData || Boolean(exportingKey)}
                    onClick={() =>
                      onExport && onExport(btn.key, btn.endpoint, btn.body, btn.filename)
                    }
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-xs text-lider-charcoal hover:text-lider-ink hover:bg-lider-canvas rounded-[2px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isBusy ? (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin text-lider-wood shrink-0"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <Icon
                        className="w-3.5 h-3.5 text-lider-muted shrink-0"
                        strokeWidth={1.5}
                      />
                    )}
                    <span className="truncate">{btn.label}</span>
                  </button>
                );
              })}
            </div>
          </details>

          {/* MENU 4: Resumo do Lote Atual */}
          {meta && (
            <details open className="clean-disclosure border-t border-lider-border pt-4">
              <summary className="px-2 py-1.5 rounded-[2px] hover:bg-lider-canvas/70 select-none transition-colors">
                <Calendar className="w-3.5 h-3.5 text-lider-wood shrink-0" strokeWidth={1.5} />
                <span className="font-display text-[11px] uppercase tracking-[0.12em] font-medium text-lider-ink flex-1">
                  Resumo do Lote
                </span>
              </summary>

              <dl className="pt-2.5 px-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs text-lider-slate">
                <dt className="text-lider-muted">Setor:</dt>
                <dd className="text-lider-ink text-right truncate">
                  {(meta.locais || []).join(", ") || "-"}
                </dd>
                <dt className="text-lider-muted">Abertura:</dt>
                <dd className="text-lider-ink text-right truncate">
                  {(meta.datas_abertura || []).join(", ") || "-"}
                </dd>
                {(meta.consultas || []).length > 1 && (
                  <>
                    <dt className="text-lider-muted">Origens:</dt>
                    <dd className="text-lider-ink text-right font-mono">
                      {loadedHtmlFiles.length > 0
                        ? `${meta.consultas.length} arquivos`
                        : `${meta.consultas.length} consultas`}
                    </dd>
                  </>
                )}
                <dt className="text-lider-muted">Ordens:</dt>
                <dd className="text-lider-ink text-right font-mono">
                  {meta.total_linhas ?? 0}
                </dd>
              </dl>
            </details>
          )}
        </div>

        {/* Rodapé fixo com status operacional discreto */}
        <div
          className="shrink-0 px-4 py-3 border-t border-lider-border bg-lider-canvas/70"
          role="status"
          aria-live="polite"
        >
          <div className={`flex items-start gap-2 text-[11px] leading-snug ${statusTone}`}>
            {isLoading ? (
              <Loader2
                className="w-3.5 h-3.5 shrink-0 mt-0.5 animate-spin text-lider-wood"
                strokeWidth={1.5}
              />
            ) : (
              <StatusIcon
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  status.kind === "ok"
                    ? "text-lider-wood"
                    : status.kind === "err"
                    ? "text-red-700"
                    : "text-lider-muted"
                }`}
                strokeWidth={1.5}
              />
            )}
            <span className="min-w-0 break-words line-clamp-2" title={status.message}>
              {status.message}
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}
