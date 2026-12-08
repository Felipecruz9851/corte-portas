import React, { useEffect, useMemo, useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";

export default function RulesTab({
  rules = {},
  isSaving = false,
  onSaveRules,
  onResetRules,
}) {
  const [draftRules, setDraftRules] = useState({});
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    setDraftRules(structuredClone(rules));
    setIsDirty(false);
  }, [rules]);

  const sortedKeys = useMemo(() => Object.keys(draftRules).sort(), [draftRules]);

  const handleFieldChange = (key, field, rawValue) => {
    setIsDirty(true);
    setDraftRules((prev) => {
      const current = { ...prev[key] };
      if (
        field === "perfil_simetrico_lateral" ||
        field === "perfil_simetrico_puxador" ||
        field === "puxador_adicional_quadro_fechado"
      ) {
        current[field] = Boolean(rawValue);
      } else if (
        field === "tipo_corte" ||
        field === "codigo_perfil_lateral" ||
        field === "codigo_perfil_puxador" ||
        field === "observacao"
      ) {
        current[field] = rawValue;
      } else {
        current[field] = rawValue === "" ? "" : Number(rawValue);
      }

      if (field === "tipo_corte") {
        if (rawValue === "45°") {
          current.angulo_corte_quadro = 45;
          current.angulo_corte_puxador = 45;
        } else if (rawValue === "45° / 90° (Misto)") {
          current.angulo_corte_quadro = 45;
          current.angulo_corte_puxador = 90;
        } else if (rawValue === "90° (Topo)" || rawValue === "90° (Explícito)") {
          current.angulo_corte_quadro = 90;
          current.angulo_corte_puxador = 90;
        }
      } else if (
        field === "angulo_corte_quadro" ||
        field === "angulo_corte_puxador"
      ) {
        const aq = Number(current.angulo_corte_quadro) === 90 ? 90 : 45;
        const ap = Number(current.angulo_corte_puxador) === 90 ? 90 : 45;
        if (aq === 45 && ap === 45) {
          current.tipo_corte = "45°";
        } else if (aq !== ap) {
          current.tipo_corte = "45° / 90° (Misto)";
        } else {
          current.tipo_corte =
            current.tipo_corte === "90° (Explícito)"
              ? "90° (Explícito)"
              : "90° (Topo)";
        }
      }

      if (
        field === "largura_perfil_quadro_mm" ||
        field === "largura_perfil_puxador_mm"
      ) {
        const quadro = Number(current.largura_perfil_quadro_mm) || 0;
        const pux = Number(current.largura_perfil_puxador_mm) || 0;
        if (quadro > 0 || pux > 0) {
          current.desconto_adjacente_puxador_mm = Math.max(0, pux - quadro);
        }
      }

      if (field === "comprimento_fixo_puxador_mm") {
        const fixedLen = Number(rawValue) || 0;
        if (fixedLen > 0) {
          current.puxador_adicional_quadro_fechado = true;
          current.angulo_corte_puxador = 90;
          const aq = Number(current.angulo_corte_quadro) === 90 ? 90 : 45;
          current.tipo_corte =
            aq === 45 ? "45° / 90° (Misto)" : current.tipo_corte;
        }
      }

      return { ...prev, [key]: current };
    });
  };

  const handleSaveClick = () => {
    const normalized = {};
    for (const key of sortedKeys) {
      const r = draftRules[key];
      normalized[key] = {
        ...r,
        angulo_corte_quadro: Number(r.angulo_corte_quadro) === 90 ? 90 : 45,
        angulo_corte_puxador: Number(r.angulo_corte_puxador) === 90 ? 90 : 45,
        angulo_corte_divisoria: Number(r.angulo_corte_divisoria) === 90 ? 90 : 45,
        perfil_simetrico_lateral: Boolean(r.perfil_simetrico_lateral),
        perfil_simetrico_puxador: Boolean(r.perfil_simetrico_puxador),
        puxador_adicional_quadro_fechado: Boolean(
          r.puxador_adicional_quadro_fechado
        ),
        comprimento_fixo_puxador_mm: Math.max(
          0,
          Number(r.comprimento_fixo_puxador_mm) || 0
        ),
        codigo_perfil_lateral: String(r.codigo_perfil_lateral || "").trim(),
        codigo_perfil_puxador: String(r.codigo_perfil_puxador || "").trim(),
        largura_perfil_quadro_mm: Number(r.largura_perfil_quadro_mm) || 0,
        largura_perfil_puxador_mm: Number(r.largura_perfil_puxador_mm) || 0,
        desconto_adjacente_puxador_mm: Number(r.desconto_adjacente_puxador_mm) || 0,
        desconto_vertical_mm: Number(r.desconto_vertical_mm) || 0,
        desconto_horizontal_mm: Number(r.desconto_horizontal_mm) || 0,
        desconto_divisoria_mm: Number(r.desconto_divisoria_mm) || 0,
        desconto_vidro_lateral_mm: Number(r.desconto_vidro_lateral_mm) || 0,
        desconto_vidro_puxador_mm: Number(r.desconto_vidro_puxador_mm) || 0,
        observacao: String(r.observacao ?? "").trim(),
      };
    }
    onSaveRules(normalized);
  };

  return (
    <div className="p-6 lg:p-8 space-y-5">
      {/* Cabeçalho das Regras */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="max-w-3xl space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-display font-normal text-base text-lider-ink">
              Configuração de Corte por Modelo (mm)
            </h3>
            {isDirty && (
              <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium border border-lider-terracotta/50 bg-lider-terracotta/10 text-lider-terracotta rounded-[2px]">
                Alterações não salvas
              </span>
            )}
          </div>
          <details className="clean-disclosure text-xs text-lider-slate">
            <summary className="text-lider-slate hover:text-lider-ink select-none py-0.5">
              <span>Como preencher estas regras</span>
            </summary>
            <p className="pt-2 leading-relaxed text-lider-slate">
              Defina os ângulos de corte (Quadro, Puxador e Travessa), marque <strong>Girar Lateral / Puxador (//)</strong> se o perfil permitir giro de 180° na serra, marque <strong>Puxador Fora do Quadro</strong> quando o puxador for uma 5ª peça além do quadro fechado e informe <strong>Puxador Fixo (mm)</strong> quando houver tamanho fixo padrão (medidas na descrição da OP, como PUX.SMART 1000MM, prevalecem automaticamente). Perfis com o mesmo código são unidos na barra de 6 m. Em vidros, informe o desconto por lado normal e por lado com puxador.
            </p>
          </details>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={onResetRules}
            className="h-9 px-3.5 bg-transparent hover:bg-lider-canvas border border-lider-border hover:border-lider-charcoal text-lider-charcoal text-xs font-medium rounded-[2px] inline-flex items-center gap-2 transition-colors disabled:opacity-45"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
            Restaurar Padrão
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveClick}
            className="h-9 px-4 bg-lider-charcoal hover:bg-lider-ink text-white text-xs font-display uppercase tracking-[0.08em] font-medium rounded-[2px] inline-flex items-center gap-2 transition-colors disabled:opacity-45"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Save className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
            Salvar e Recalcular
          </button>
        </div>
      </div>

      {/* Tabela Editável */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="caption-regras"
        className="table-wrapper"
      >
        <table className="lider-table">
          <caption id="caption-regras" className="visually-hidden">
            Regras e descontos de corte por modelo
          </caption>
          <thead>
            <tr>
              <th>Modelo</th>
              <th>Descrição</th>
              <th>Tipo de Corte</th>
              <th>Ângulo Quadro</th>
              <th>Ângulo Puxador</th>
              <th>Ângulo Travessa</th>
              <th title="Perfil lateral permite girar 180° na serra (//) para economizar chanfro; desmarcado corta sem giro (\/)">
                Girar Lateral (//)
              </th>
              <th title="Perfil puxador permite girar 180° na serra (//); desmarcado corta sem giro (\/)">
                Girar Puxador (//)
              </th>
              <th title="Quadro fechado (4 peças) + puxador separado (5ª peça; 6 peças se duplo). Vidro usa desconto de lado normal nos 4 lados.">
                Puxador Fora do Quadro
              </th>
              <th
                className="num-header"
                title="Tamanho fixo padrão do puxador em mm (ex.: 100 mm). Deixe 0 para acompanhar a medida da porta."
              >
                Puxador Fixo (mm)
              </th>
              <th>Código Lateral</th>
              <th>Código Puxador</th>
              <th className="num-header">Largura Quadro (mm)</th>
              <th className="num-header">Largura Puxador (mm)</th>
              <th className="num-header">Desconto Encaixe Puxador (mm)</th>
              <th className="num-header">Desconto Vertical (mm)</th>
              <th className="num-header">Desconto Horizontal (mm)</th>
              <th className="num-header">Desconto Travessa (mm)</th>
              <th className="num-header">Vidro: Lado Normal (mm)</th>
              <th className="num-header">Vidro: Lado Puxador (mm)</th>
              <th>Observação</th>
            </tr>
          </thead>
          <tbody>
            {!sortedKeys.length ? (
              <tr>
                <td colSpan={21} className="empty-cell text-center py-12 text-lider-muted">
                  Carregando regras de corte...
                </td>
              </tr>
            ) : (
              sortedKeys.map((key) => {
                const r = draftRules[key];
                const inputCls =
                  "w-24 h-8 px-2 bg-lider-surface border border-lider-border rounded-[2px] text-right font-mono text-xs text-lider-ink tabular-nums focus:border-lider-wood focus:outline-none transition-colors";
                const codeInputCls =
                  "w-28 h-8 px-2 bg-lider-surface border border-lider-border rounded-[2px] text-left font-mono text-xs text-lider-ink placeholder:text-lider-muted/60 focus:border-lider-wood focus:outline-none transition-colors";
                const angleSelectCls =
                  "h-8 px-2 bg-lider-surface border border-lider-border rounded-[2px] font-mono text-xs text-lider-ink focus:border-lider-wood focus:outline-none";
                const obsTextareaCls =
                  "rule-obs-textarea block px-2.5 py-1.5 bg-lider-surface border border-lider-border rounded-[2px] text-left font-sans text-xs leading-snug text-lider-ink placeholder:text-lider-muted/60 resize-y focus:border-lider-wood focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-lider-wood/40 transition-colors";
                return (
                  <tr key={key}>
                    <th scope="row">
                      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium border border-lider-border bg-lider-canvas text-lider-charcoal rounded-[2px]">
                        {r.modelo}
                      </span>
                    </th>
                    <td className="min-w-[160px] text-xs text-lider-slate">
                      {r.descricao}
                    </td>
                    <td>
                      <select
                        value={r.tipo_corte}
                        onChange={(e) =>
                          handleFieldChange(key, "tipo_corte", e.target.value)
                        }
                        aria-label={`Tipo de corte para ${r.modelo}`}
                        className="h-8 px-2 bg-lider-surface border border-lider-border rounded-[2px] text-xs text-lider-ink focus:border-lider-wood focus:outline-none"
                      >
                        <option value="45°">45°</option>
                        <option value="45° / 90° (Misto)">45° / 90° (Misto)</option>
                        <option value="90° (Topo)">90° (Topo)</option>
                        <option value="90° (Explícito)">90° (Explícito)</option>
                      </select>
                    </td>
                    <td>
                      <select
                        value={Number(r.angulo_corte_quadro) === 90 ? 90 : 45}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "angulo_corte_quadro",
                            e.target.value
                          )
                        }
                        aria-label={`Ângulo de corte quadro para ${r.modelo}`}
                        className={angleSelectCls}
                      >
                        <option value={45}>45°</option>
                        <option value={90}>90°</option>
                      </select>
                    </td>
                    <td>
                      <select
                        value={Number(r.angulo_corte_puxador) === 90 ? 90 : 45}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "angulo_corte_puxador",
                            e.target.value
                          )
                        }
                        aria-label={`Ângulo de corte puxador para ${r.modelo}`}
                        className={angleSelectCls}
                      >
                        <option value={45}>45°</option>
                        <option value={90}>90°</option>
                      </select>
                    </td>
                    <td>
                      <select
                        value={Number(r.angulo_corte_divisoria) === 90 ? 90 : 45}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "angulo_corte_divisoria",
                            e.target.value
                          )
                        }
                        aria-label={`Ângulo de corte divisória para ${r.modelo}`}
                        className={angleSelectCls}
                      >
                        <option value={90}>90°</option>
                        <option value={45}>45°</option>
                      </select>
                    </td>
                    <td className="text-center">
                      <label className="inline-flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(r.perfil_simetrico_lateral)}
                          onChange={(e) =>
                            handleFieldChange(
                              key,
                              "perfil_simetrico_lateral",
                              e.target.checked
                            )
                          }
                          aria-label={`Perfil lateral simétrico (girar 180° //) para ${r.modelo}`}
                          className="w-4 h-4 rounded-[2px] border-lider-border text-lider-wood focus:ring-lider-wood cursor-pointer"
                        />
                      </label>
                    </td>
                    <td className="text-center">
                      <label className="inline-flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(r.perfil_simetrico_puxador)}
                          onChange={(e) =>
                            handleFieldChange(
                              key,
                              "perfil_simetrico_puxador",
                              e.target.checked
                            )
                          }
                          aria-label={`Perfil puxador simétrico (girar 180° //) para ${r.modelo}`}
                          className="w-4 h-4 rounded-[2px] border-lider-border text-lider-wood focus:ring-lider-wood cursor-pointer"
                        />
                      </label>
                    </td>
                    <td className="text-center">
                      <label className="inline-flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(r.puxador_adicional_quadro_fechado)}
                          onChange={(e) =>
                            handleFieldChange(
                              key,
                              "puxador_adicional_quadro_fechado",
                              e.target.checked
                            )
                          }
                          aria-label={`Quadro fechado + puxador adicional (5 peças) para ${r.modelo}`}
                          className="w-4 h-4 rounded-[2px] border-lider-border text-lider-wood focus:ring-lider-wood cursor-pointer"
                        />
                      </label>
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={r.comprimento_fixo_puxador_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "comprimento_fixo_puxador_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Comprimento fixo do puxador em mm para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={r.codigo_perfil_lateral ?? ""}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "codigo_perfil_lateral",
                            e.target.value
                          )
                        }
                        placeholder="Ex: 5307"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-label={`Código do perfil lateral para ${r.modelo}`}
                        className={codeInputCls}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={r.codigo_perfil_puxador ?? ""}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "codigo_perfil_puxador",
                            e.target.value
                          )
                        }
                        placeholder="Ex: 5317"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-label={`Código do perfil puxador para ${r.modelo}`}
                        className={codeInputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={r.largura_perfil_quadro_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "largura_perfil_quadro_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Largura do perfil quadro em mm para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={r.largura_perfil_puxador_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "largura_perfil_puxador_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Largura do perfil puxador em mm para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={r.desconto_adjacente_puxador_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "desconto_adjacente_puxador_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Desconto adjacente ao puxador em mm para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        value={r.desconto_vertical_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(key, "desconto_vertical_mm", e.target.value)
                        }
                        aria-label={`Desconto fixo vertical em mm para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        value={r.desconto_horizontal_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "desconto_horizontal_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Desconto fixo horizontal em mm para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        value={r.desconto_divisoria_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "desconto_divisoria_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Desconto fixo divisória em mm para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={r.desconto_vidro_lateral_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "desconto_vidro_lateral_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Desconto vidro lateral em mm por lado para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={r.desconto_vidro_puxador_mm ?? 0}
                        onChange={(e) =>
                          handleFieldChange(
                            key,
                            "desconto_vidro_puxador_mm",
                            e.target.value
                          )
                        }
                        aria-label={`Desconto vidro lado puxador em mm por lado para ${r.modelo}`}
                        className={inputCls}
                      />
                    </td>
                    <td className="min-w-[260px]">
                      <textarea
                        name={`observacao_${key}`}
                        rows={2}
                        value={r.observacao ?? ""}
                        onChange={(e) =>
                          handleFieldChange(key, "observacao", e.target.value)
                        }
                        placeholder="Adicionar observação..."
                        aria-label={`Observação para ${r.modelo}`}
                        className={obsTextareaCls}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
