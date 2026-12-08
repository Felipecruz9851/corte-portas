import React from "react";
import {
  Layers,
  Frame,
  Ruler,
  Maximize2,
  GripVertical,
  SplitSquareVertical,
} from "lucide-react";

export default function MetricsCards({ kpis, meta }) {
  if (!kpis) return null;

  const datas = (meta?.datas_abertura || []).join(", ") || "-";

  const cards = [
    {
      label: "Ordens (OPs)",
      value: kpis.total_linhas_op ?? 0,
      sub: `${kpis.total_pecas_op ?? 0} peças no lote`,
      icon: Layers,
    },
    {
      label: "Estruturas",
      value: kpis.total_estruturas ?? 0,
      sub: `${kpis.itens_especiais ?? 0} especiais`,
      icon: Frame,
    },
    {
      label: "Cortes de Perfil",
      value: kpis.total_barras_corte ?? 0,
      sub: `${kpis.total_metros_lineares ?? 0} m totais`,
      icon: Ruler,
    },
    {
      label: "Vidros e Placas",
      value: kpis.total_pecas_vidro ?? 0,
      sub: `${kpis.total_area_vidro_m2 ?? 0} m² totais`,
      icon: Maximize2,
    },
    {
      label: "Puxadores",
      value: kpis.total_puxadores ?? 0,
      sub: `em ${kpis.itens_com_puxador ?? 0} peças`,
      icon: GripVertical,
    },
    {
      label: "Com Travessas",
      value: kpis.itens_com_divisoria ?? 0,
      sub: `Abertura: ${datas}`,
      icon: SplitSquareVertical,
    },
  ];

  return (
    <section
      aria-label="Resumo geral do lote"
      className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <article
            key={card.label}
            className="bg-lider-surface border border-lider-border rounded-[2px] px-4 py-3.5 flex flex-col justify-between gap-2 transition-colors hover:border-lider-wood/40"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-[10px] uppercase tracking-[0.1em] text-lider-muted font-medium">
                {card.label}
              </span>
              <Icon className="w-3.5 h-3.5 text-lider-wood/80 shrink-0" strokeWidth={1.5} />
            </div>

            <div>
              <strong className="block font-display font-normal text-xl sm:text-2xl leading-tight text-lider-ink tabular-nums">
                {card.value}
              </strong>
              <span className="block text-[11px] text-lider-slate mt-0.5 truncate" title={card.sub}>
                {card.sub}
              </span>
            </div>
          </article>
        );
      })}
    </section>
  );
}
