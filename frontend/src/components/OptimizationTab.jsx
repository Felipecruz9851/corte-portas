import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  Play,
  RotateCcw,
  Scissors,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { fmtNum } from "../utils/formatters";

const SEGMENT_COLORS = [
  "#222222",
  "#8B5A2B",
  "#444444",
  "#6E4722",
  "#595959",
  "#A0522D",
];

function pieceMatchesQuery(p, q) {
  if (!q) return true;
  return [
    p.op,
    p.codigo,
    p.modelo,
    p.codigo_perfil,
    p.tipo_perfil,
    p.funcao_barra,
    p.acabamento_perfil,
    p.angulos_corte,
    p.tipo_corte,
    p.medida_corte_mm,
    p.observacao_regra,
    p.observacao_corte,
    p.observacao_op,
  ]
    .join(" ")
    .toLowerCase()
    .includes(q);
}

function barMatchesFilter(bar, grupoFilter, q) {
  if (grupoFilter && bar.grupo_key !== grupoFilter) return false;
  if (!q) return true;
  const headerHay = [
    bar.grupo_nome,
    bar.codigo_perfil,
    bar.angulos_resumo,
    bar.padrao_corte,
    bar.sequencia_corte,
    bar.ops,
  ]
    .join(" ")
    .toLowerCase();
  if (headerHay.includes(q)) return true;
  return (bar.pecas || []).some((p) => pieceMatchesQuery(p, q));
}

function normPieceAngles(p) {
  const e = Number(p.angulo_esq) === 90 ? 90 : 45;
  const d = Number(p.angulo_dir) === 90 ? 90 : 45;
  return [e, d];
}

function formatCanonAngleSig(e, d) {
  const lo = Math.min(e, d);
  const hi = Math.max(e, d);
  return `${lo}° / ${hi}°`;
}

function reannotateSequentialAdjustments(bars, { countMeasure = true } = {}) {
  let totalChanges = 0;
  let totalAngleChanges = 0;
  let prevMed = null;
  let prevAngle = null;

  const annotated = bars.map((b) => {
    let internalChanges = 0;
    let entryChange = false;
    let internalAng = 0;
    let entryAng = false;
    const anglesSeen = new Set();

    const pieces = (b.pecas || []).map((p, idx) => {
      const med = Math.round((Number(p.medida_corte_mm) || 0) * 1000) / 1000;
      const [aEsq, aDir] = normPieceAngles(p);
      anglesSeen.add(formatCanonAngleSig(aEsq, aDir));

      if (countMeasure && prevMed !== null && med !== prevMed) {
        totalChanges += 1;
        if (idx === 0) {
          entryChange = true;
        } else {
          internalChanges += 1;
        }
      }
      prevMed = med;

      let pEntryAng = false;
      if (prevAngle !== null && aEsq !== prevAngle) {
        totalAngleChanges += 1;
        pEntryAng = true;
        if (idx === 0) {
          entryAng = true;
        } else {
          internalAng += 1;
        }
      }
      const pIntraAng = aEsq !== aDir;
      if (pIntraAng) {
        totalAngleChanges += 1;
        internalAng += 1;
      }
      prevAngle = aDir;

      return {
        ...p,
        angulo_esq: aEsq,
        angulo_dir: aDir,
        angulos_corte: p.angulos_corte || `${aEsq}° / ${aDir}°`,
        troca_angulo_entrada: pEntryAng,
        troca_angulo_interna: pIntraAng,
      };
    });

    return {
      ...b,
      pecas: pieces,
      ...(countMeasure
        ? {
            troca_entrada: entryChange,
            ajustes_internos: internalChanges,
            ajustes_barra: internalChanges + (entryChange ? 1 : 0),
          }
        : {}),
      troca_angulo_entrada: entryAng,
      trocas_angulo_internas: internalAng,
      trocas_angulo_barra: internalAng + (entryAng ? 1 : 0),
      angulos_resumo: Array.from(anglesSeen).sort().join(", "),
    };
  });

  return { annotated, totalChanges, totalAngleChanges };
}

function filterScenarioAndComputeMetrics(
  scenarioData,
  scenarioId,
  grupoFilter,
  searchTerm,
  activeBarraMm,
  pecasInviaveisFlat = [],
  preserveStepOrder = false
) {
  if (!scenarioData) {
    return {
      filteredGroups: [],
      filteredBarsFlat: [],
      filteredRoteiroFlat: [],
      filteredInviaveis: [],
      metrics: {
        totalBarras: 0,
        totalPecas: 0,
        totalMetrosPecas: 0,
        aproveitamentoMedioPct: 0,
        totalPerdaMm: 0,
        totalPerdaMetros: 0,
        perdaMediaBarraMm: 0,
        totalAjustes: 0,
        totalTrocasAngulo: 0,
        totalEconomiaChanfroMm: 0,
        totalCortesParalelos: 0,
        totalCortesV: 0,
        totalBarrasComplexas: 0,
        totalRetomadasSobras: 0,
        picoSobrasSimultaneas: 0,
        totalSobrasEncerradasLimite: 0,
        totalCiclosDrenagem: 0,
        gruposExibidos: 0,
        totalGrupos: 0,
        pecasInviaveis: 0,
      },
    };
  }

  const q = searchTerm.trim().toLowerCase();
  const hasFilter = Boolean(grupoFilter || q);
  const allGroups = scenarioData.grupos || [];

  const filteredGroups = [];
  const filteredBarsFlat = [];
  const filteredRoteiroFlat = [];

  for (const g of allGroups) {
    if (grupoFilter && g.grupo_key !== grupoFilter) continue;

    const rawVisBars = (g.barras || []).filter((b) => barMatchesFilter(b, "", q));
    if (!rawVisBars.length) continue;

    let visBars = rawVisBars;
    let groupAjustes = 0;
    let groupTrocasAngulo = 0;
    let groupRetomadas = 0;
    let groupPicoSobras = 0;
    let groupEncerradasLimite = 0;
    let groupCiclosDrenagem = 0;
    let visRoteiro = [];

    if (scenarioId === "material") {
      if (!hasFilter) {
        visBars = rawVisBars;
        groupAjustes = Number(g.ajustes_corte) || 0;
        groupTrocasAngulo = Number(g.trocas_angulo) || 0;
      } else {
        const re = reannotateSequentialAdjustments(rawVisBars, { countMeasure: true });
        visBars = re.annotated;
        groupAjustes = re.totalChanges;
        groupTrocasAngulo = re.totalAngleChanges;
      }
    } else {
      const visBarNumSet = new Set(visBars.map((b) => b.barra_numero));
      const groupHeaderMatches =
        !q ||
        [
          g.grupo_nome,
          g.codigo_perfil,
          ...(g.modelos || []),
          ...(g.acabamentos || []),
          ...(g.angulos_presentes || []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);

      for (const step of g.roteiro_medidas || []) {
        const matchingAllocs = (step.alocacoes || []).filter((alloc) => {
          if (!visBarNumSet.has(alloc.barra_numero)) return false;
          if (!q || groupHeaderMatches) return true;
          if (String(step.medida_corte_mm).toLowerCase().includes(q)) return true;
          if (String(step.angulos_corte || "").toLowerCase().includes(q)) return true;
          if (String(step.modelo || "").toLowerCase().includes(q)) return true;
          if (String(step.observacao || "").toLowerCase().includes(q)) return true;
          if (String(alloc.modelo || "").toLowerCase().includes(q)) return true;
          if (String(alloc.observacao || "").toLowerCase().includes(q)) return true;
          if ((alloc.ops || "").toLowerCase().includes(q)) return true;
          return (alloc.pecas || []).some((p) => pieceMatchesQuery(p, q));
        });
        if (matchingAllocs.length > 0) {
          visRoteiro.push({
            ...step,
            alocacoes: matchingAllocs,
          });
        }
      }

      if (hasFilter) {
        const reTmp = reannotateSequentialAdjustments(rawVisBars, { countMeasure: false });
        visBars = reTmp.annotated;
        let curRouteAngle = null;
        let sumStepAng = 0;
        visRoteiro = visRoteiro.map((step, sIdx, arr) => {
          let stepAngChanges = 0;
          for (const alloc of step.alocacoes || []) {
            for (const p of alloc.pecas || []) {
              const [aEsq, aDir] = normPieceAngles(p);
              if (curRouteAngle !== null && aEsq !== curRouteAngle) {
                stepAngChanges += 1;
              }
              if (aEsq !== aDir) {
                stepAngChanges += 1;
              }
              curRouteAngle = aDir;
            }
          }
          sumStepAng += stepAngChanges;
          return {
            ...step,
            passo: sIdx + 1,
            troca_medida:
              sIdx > 0 && step.medida_corte_mm !== arr[sIdx - 1].medida_corte_mm,
            troca_angulo: stepAngChanges > 0,
            trocas_angulo_passo: stepAngChanges,
          };
        });
        groupAjustes = visRoteiro.reduce(
          (acc, s, i, arr) =>
            acc + (i > 0 && s.medida_corte_mm !== arr[i - 1].medida_corte_mm ? 1 : 0),
          0
        );
        groupTrocasAngulo = sumStepAng;
        const barSteps = new Map();
        for (const step of visRoteiro) {
          for (const alloc of step.alocacoes || []) {
            if (alloc.eh_sobra) {
              groupRetomadas += 1;
            }
            const list = barSteps.get(alloc.barra_numero) || [];
            list.push(step.passo);
            barSteps.set(alloc.barra_numero, list);
          }
        }
        for (let pIdx = 1; pIdx <= visRoteiro.length; pIdx++) {
          let wip = 0;
          for (const stepsArr of barSteps.values()) {
            const minS = Math.min(...stepsArr);
            const maxS = Math.max(...stepsArr);
            if (minS < pIdx && pIdx <= maxS) wip += 1;
          }
          if (wip > groupPicoSobras) groupPicoSobras = wip;
        }
        groupCiclosDrenagem = Number(g.ciclos_drenagem) || 0;
      } else {
        groupAjustes = Number(g.ajustes_corte) || 0;
        groupTrocasAngulo = Number(g.trocas_angulo) || 0;
        groupRetomadas = Number(g.retomadas_sobras) || 0;
        groupPicoSobras = Number(g.pico_sobras_simultaneas) || 0;
        groupEncerradasLimite = Number(g.sobras_encerradas_limite) || 0;
        groupCiclosDrenagem = Number(g.ciclos_drenagem) || 0;
      }
    }

    const barrasComplexas = visBars.filter(
      (b) =>
        (Number(b.medidas_distintas_barra) ||
          new Set((b.pecas || []).map((p) => p.medida_corte_mm)).size) >= 4
    ).length;

    const somaPecasMm = visBars.reduce(
      (acc, b) => acc + (Number(b.soma_pecas_mm) || 0),
      0
    );
    const econChanfroMm = visBars.reduce(
      (acc, b) => acc + (Number(b.economia_chanfro_mm) || 0),
      0
    );
    const somaUtilMm = Math.max(0, somaPecasMm - econChanfroMm);
    const cortesParalelos = visBars.reduce(
      (acc, b) => acc + (Number(b.cortes_paralelos_qtd) || 0),
      0
    );
    const cortesV = visBars.reduce(
      (acc, b) => acc + (Number(b.cortes_v_qtd) || 0),
      0
    );
    const perdaMm = visBars.reduce((acc, b) => acc + (Number(b.perda_mm) || 0), 0);
    const totalPecas = visBars.reduce((acc, b) => acc + (Number(b.qtd_pecas) || 0), 0);
    const qtdBarras = visBars.length;
    const aprovPct =
      qtdBarras > 0 && activeBarraMm > 0
        ? Math.min(100, (somaUtilMm / (qtdBarras * activeBarraMm)) * 100)
        : 0;
    const perdaMediaMm = qtdBarras > 0 ? perdaMm / qtdBarras : 0;

    filteredGroups.push({
      ...g,
      qtd_barras: qtdBarras,
      total_pecas_alocadas: totalPecas,
      total_metros_pecas: Math.round(somaPecasMm) / 1000,
      economia_chanfro_mm: Math.round(econChanfroMm * 1000) / 1000,
      cortes_paralelos_qtd: cortesParalelos,
      cortes_v_qtd: cortesV,
      barras_complexas_qtd: barrasComplexas,
      retomadas_sobras: groupRetomadas,
      pico_sobras_simultaneas: groupPicoSobras,
      sobras_encerradas_limite: groupEncerradasLimite,
      ciclos_drenagem: groupCiclosDrenagem,
      total_perda_mm: Math.round(perdaMm * 1000) / 1000,
      total_perda_metros: Math.round(perdaMm) / 1000,
      perda_media_barra_mm: Math.round(perdaMediaMm * 100) / 100,
      aproveitamento_medio_pct: Math.round(aprovPct * 100) / 100,
      ajustes_corte: groupAjustes,
      trocas_angulo: groupTrocasAngulo,
      barras: visBars,
      roteiro_medidas: visRoteiro,
    });

    visBars.forEach((b) => filteredBarsFlat.push(b));
    visRoteiro.forEach((s) => filteredRoteiroFlat.push(s));
  }

  filteredBarsFlat.sort((a, b) => {
    const cmp = String(a.grupo_nome || "").localeCompare(String(b.grupo_nome || ""), "pt-BR");
    if (cmp !== 0) return cmp;
    return (Number(a.barra_numero) || 0) - (Number(b.barra_numero) || 0);
  });

  filteredRoteiroFlat.sort((a, b) => {
    if (!preserveStepOrder) {
      const diffMed = (Number(b.medida_corte_mm) || 0) - (Number(a.medida_corte_mm) || 0);
      if (diffMed !== 0) return diffMed;
    }
    const cmp = String(a.grupo_nome || "").localeCompare(String(b.grupo_nome || ""), "pt-BR");
    if (cmp !== 0) return cmp;
    return (Number(a.passo) || 0) - (Number(b.passo) || 0);
  });

  const filteredInviaveis = (pecasInviaveisFlat || []).filter((p) => {
    if (grupoFilter && p.grupo_key !== grupoFilter) return false;
    if (!q) return true;
    return (
      String(p.grupo_nome || "").toLowerCase().includes(q) ||
      String(p.codigo_perfil || "").toLowerCase().includes(q) ||
      pieceMatchesQuery(p, q)
    );
  });

  const totalBarras = filteredBarsFlat.length;
  const totalPecas = filteredGroups.reduce((acc, g) => acc + g.total_pecas_alocadas, 0);
  const somaPecasMm = filteredBarsFlat.reduce(
    (acc, b) => acc + (Number(b.soma_pecas_mm) || 0),
    0
  );
  const totalEconomiaChanfroMm = filteredBarsFlat.reduce(
    (acc, b) => acc + (Number(b.economia_chanfro_mm) || 0),
    0
  );
  const totalCortesParalelos = filteredBarsFlat.reduce(
    (acc, b) => acc + (Number(b.cortes_paralelos_qtd) || 0),
    0
  );
  const totalCortesV = filteredBarsFlat.reduce(
    (acc, b) => acc + (Number(b.cortes_v_qtd) || 0),
    0
  );
  const somaUtilMm = Math.max(0, somaPecasMm - totalEconomiaChanfroMm);
  const totalPerdaMm = filteredBarsFlat.reduce(
    (acc, b) => acc + (Number(b.perda_mm) || 0),
    0
  );
  const totalAjustes = filteredGroups.reduce((acc, g) => acc + g.ajustes_corte, 0);
  const totalTrocasAngulo = filteredGroups.reduce(
    (acc, g) => acc + (g.trocas_angulo || 0),
    0
  );
  const totalBarrasComplexas = filteredGroups.reduce(
    (acc, g) => acc + (g.barras_complexas_qtd || 0),
    0
  );
  const totalRetomadasSobras = filteredGroups.reduce(
    (acc, g) => acc + (g.retomadas_sobras || 0),
    0
  );
  const picoSobrasSimultaneas = filteredGroups.reduce(
    (acc, g) => Math.max(acc, g.pico_sobras_simultaneas || 0),
    0
  );
  const totalSobrasEncerradasLimite = filteredGroups.reduce(
    (acc, g) => acc + (g.sobras_encerradas_limite || 0),
    0
  );
  const totalCiclosDrenagem = filteredGroups.reduce(
    (acc, g) => acc + (g.ciclos_drenagem || 0),
    0
  );
  const aproveitamentoMedioPct =
    totalBarras > 0 && activeBarraMm > 0
      ? Math.round(Math.min(100, (somaUtilMm / (totalBarras * activeBarraMm)) * 100) * 100) / 100
      : 0;
  const perdaMediaBarraMm =
    totalBarras > 0 ? Math.round((totalPerdaMm / totalBarras) * 100) / 100 : 0;

  return {
    filteredGroups,
    filteredBarsFlat,
    filteredRoteiroFlat,
    filteredInviaveis,
    metrics: {
      totalBarras,
      totalPecas,
      totalMetrosPecas: Math.round(somaPecasMm) / 1000,
      aproveitamentoMedioPct,
      totalPerdaMm: Math.round(totalPerdaMm * 1000) / 1000,
      totalPerdaMetros: Math.round(totalPerdaMm) / 1000,
      perdaMediaBarraMm,
      totalAjustes,
      totalTrocasAngulo,
      totalEconomiaChanfroMm: Math.round(totalEconomiaChanfroMm * 1000) / 1000,
      totalCortesParalelos,
      totalCortesV,
      totalBarrasComplexas,
      totalRetomadasSobras,
      picoSobrasSimultaneas,
      totalSobrasEncerradasLimite,
      totalCiclosDrenagem,
      gruposExibidos: filteredGroups.length,
      totalGrupos: allGroups.length,
      pecasInviaveis: filteredInviaveis.length,
    },
  };
}

function AngleLegend() {
  return (
    <details className="clean-disclosure text-xs text-lider-slate">
      <summary className="py-1 text-lider-slate hover:text-lider-ink select-none inline-flex">
        <span>Legenda do desenho das barras</span>
      </summary>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 border border-lider-border rounded-[2px] bg-lider-canvas/60 text-[11px] text-lider-slate">
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 38 14" className="w-8 h-3.5 shrink-0" aria-hidden="true">
            <polygon points="5,1 19,1 23,13 1,13" fill="#222222" />
            <polygon points="19,1 37,1 33,13 23,13" fill="#8B5A2B" />
          </svg>
          <span>Gira 180° (//)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 38 14" className="w-8 h-3.5 shrink-0" aria-hidden="true">
            <polygon points="5,1 14,1 18,13 1,13" fill="#222222" />
            <polygon points="24,1 33,1 37,13 20,13" fill="#444444" />
          </svg>
          <span>Sem giro (\/)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 24 14" className="w-5 h-3.5 shrink-0" aria-hidden="true">
            <polygon points="5,1 23,1 23,13 1,13" fill="#8B5A2B" />
          </svg>
          <span>45° / 90°</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 24 14" className="w-5 h-3.5 shrink-0" aria-hidden="true">
            <polygon points="1,1 23,1 23,13 1,13" fill="#444444" />
          </svg>
          <span>90° / 90°</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-0.5 h-3.5 bg-lider-terracotta inline-block" aria-hidden="true" />
          <span>Troca de ângulo</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-3 border border-lider-border loss-hatch inline-block" aria-hidden="true" />
          <span>Sobra</span>
        </span>
      </div>
    </details>
  );
}

function BarCard({ bar, desponteMm = 0, showGroupBadge = false, isMaterial = true }) {
  const [showPieces, setShowPieces] = useState(false);
  const hatchId = useId();
  const barLen = Number(bar.comprimento_barra_mm) || 6000;
  const pieces = bar.pecas || [];
  const despontePct = desponteMm > 0 ? Math.min(100, (desponteMm / barLen) * 100) : 0;
  const perdaPct = Math.max(0, ((Number(bar.perda_mm) || 0) / barLen) * 100);
  const kerfTotalMm = Math.max(0, (Number(bar.perda_serra_desponte_mm) || 0) - desponteMm);
  const kerfTotalPct = (kerfTotalMm / barLen) * 100;

  const badgeCls = isMaterial
    ? "bg-lider-charcoal text-white"
    : "bg-lider-wood text-white";

  const seqText = bar.sequencia_corte || bar.padrao_corte;
  const ajustesBarra = Number(bar.ajustes_barra) || 0;
  const trocasAnguloBarra = Number(bar.trocas_angulo_barra) || 0;
  const econChanfroMm = Number(bar.economia_chanfro_mm) || 0;
  const isBarSimetrico = Boolean(bar.perfil_simetrico);

  const svgGeometry = useMemo(() => {
    let cursorX = (despontePct / 100) * 1000;
    const desponteW = cursorX;
    let prevBR = 0;
    const segments = pieces.map((p, idx) => {
      const medMm = Number(p.medida_corte_mm) || 0;
      const econMm = Number(p.economia_chanfro_mm) || 0;
      const segW = (medMm / barLen) * 1000;
      const econW = (econMm / barLen) * 1000;
      const x0 = cursorX;
      const x1 = Math.max(x0 + 1, x0 + segW - econW);
      cursorX = x1;
      const effPct = ((x1 - x0) / 1000) * 100;

      const [aEsq, aDir] = normPieceAngles(p);
      const inv = Boolean(p.invertida);
      const juncao = p.juncao_entrada || "";

      const bR = aDir === 45 ? Math.min(10, segW * 0.26) : 0;
      const bL =
        aEsq === 45
          ? juncao === "//"
            ? Math.min(prevBR, segW * 0.45)
            : Math.min(10, segW * 0.26)
          : 0;
      prevBR = bR;

      let topLeft;
      let botLeft;
      let topRight;
      let botRight;
      if (!inv) {
        topLeft = juncao === "//" ? x0 : x0 + bL;
        botLeft = juncao === "//" ? x0 - bL : x0;
        topRight = x1 - bR;
        botRight = x1;
      } else {
        topLeft = juncao === "//" ? x0 - bL : x0;
        botLeft = juncao === "//" ? x0 : x0 + bL;
        topRight = x1;
        botRight = x1 - bR;
      }

      return {
        idx,
        p,
        effPct,
        x0,
        x1,
        topLeft,
        topRight,
        botRight,
        botLeft,
        aEsq,
        aDir,
        inv,
        juncao,
        econMm,
        bg: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
      };
    });
    const kerfX = cursorX;
    const kerfW = (kerfTotalPct / 100) * 1000;
    const lossX = Math.min(1000, kerfX + kerfW);
    const lossW = Math.max(0, 1000 - lossX);
    return { desponteW, segments, kerfX, kerfW, lossX, lossW };
  }, [pieces, barLen, despontePct, kerfTotalPct]);

  return (
    <div className="border border-lider-border rounded-[2px] bg-lider-surface p-4 space-y-2.5">
      {/* Cabeçalho enxuto da Barra */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center px-2 py-0.5 font-mono text-xs font-medium rounded-[2px] ${badgeCls}`}
          >
            #{showGroupBadge ? bar.barra_global_numero || bar.barra_numero : bar.barra_numero}
          </span>
          {showGroupBadge && (
            <span className="font-mono text-xs text-lider-wood font-medium">
              {bar.grupo_nome}
            </span>
          )}
          <span className="font-mono text-xs sm:text-[13px] font-medium text-lider-ink">
            {seqText}
          </span>
          {bar.angulos_resumo && (
            <span className="font-mono text-[11px] text-lider-muted">
              · {bar.angulos_resumo}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
          <span className="text-lider-slate">
            Sobra <strong className="font-medium text-lider-ink">{fmtNum(bar.perda_mm)} mm</strong>
          </span>
          <span className="font-mono font-medium text-lider-wood">
            {fmtNum(bar.aproveitamento_pct)}%
          </span>
        </div>
      </div>

      {/* Diagrama 1D proporcional da barra em SVG com chanfros reais (// vs \/) */}
      <div className="relative w-full h-9 border border-lider-border rounded-[2px] bg-lider-canvas overflow-hidden select-none">
        <svg
          viewBox="0 0 1000 36"
          preserveAspectRatio="none"
          className="w-full h-full block"
          role="img"
          aria-label={`Barra ${bar.barra_numero}: ${seqText}, ${
            isBarSimetrico ? "perfil simétrico //" : "perfil assimétrico \\/"
          }, ângulos ${bar.angulos_resumo || "45° / 45°"}, perda ${fmtNum(
            bar.perda_mm
          )} mm (${fmtNum(bar.aproveitamento_pct)}% aproveitamento)`}
        >
          <defs>
            <pattern
              id={hatchId}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <rect width="8" height="8" fill="rgba(160, 82, 45, 0.08)" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                stroke="rgba(160, 82, 45, 0.25)"
                strokeWidth="3"
              />
            </pattern>
          </defs>

          {svgGeometry.desponteW > 0 && (
            <rect
              x="0"
              y="2"
              width={svgGeometry.desponteW.toFixed(2)}
              height="32"
              fill="rgba(117, 117, 117, 0.35)"
            />
          )}

          {svgGeometry.segments.map(
            ({ idx, p, x0, topLeft, topRight, botRight, botLeft, bg }) => (
              <g key={`svg-${p.op}-${p.codigo}-${idx}`}>
                <polygon
                  points={`${topLeft.toFixed(2)},2 ${topRight.toFixed(
                    2
                  )},2 ${botRight.toFixed(2)},34 ${botLeft.toFixed(2)},34`}
                  fill={bg}
                  stroke="#FFFFFF"
                  strokeWidth="1.4"
                  vectorEffect="non-scaling-stroke"
                />
                {p.troca_angulo_entrada && (
                  <line
                    x1={x0.toFixed(2)}
                    y1="0"
                    x2={x0.toFixed(2)}
                    y2="36"
                    stroke="#A0522D"
                    strokeWidth="2.5"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </g>
            )
          )}

          {svgGeometry.kerfW > 0.5 && (
            <rect
              x={svgGeometry.kerfX.toFixed(2)}
              y="2"
              width={svgGeometry.kerfW.toFixed(2)}
              height="32"
              fill="rgba(117, 117, 117, 0.25)"
            />
          )}

          {svgGeometry.lossW > 0 && (
            <rect
              x={svgGeometry.lossX.toFixed(2)}
              y="2"
              width={svgGeometry.lossW.toFixed(2)}
              height="32"
              fill={`url(#${hatchId})`}
            />
          )}
        </svg>

        {/* Overlay tipográfico 1:1 alinhado com cada segmento (sem distorção de texto) */}
        <div aria-hidden="true" className="absolute inset-0 flex">
          {despontePct > 0 && (
            <div
              style={{ width: `${despontePct}%` }}
              title={`Desponte: ${fmtNum(desponteMm)} mm`}
              className="h-full shrink-0"
            />
          )}
          {svgGeometry.segments.map(
            ({ idx, p, effPct, aEsq, aDir, inv, juncao, econMm }) => (
              <div
                key={`ov-${p.op}-${p.codigo}-${idx}`}
                style={{ width: `${effPct}%` }}
                title={`${idx + 1}º corte: ${fmtNum(
                  p.medida_corte_mm
                )} mm · ${aEsq}° / ${aDir}° · ${
                  p.perfil_simetrico
                    ? inv
                      ? "Girado 180° (//)"
                      : juncao === "//"
                      ? "Normal (//)"
                      : "Simétrico"
                    : juncao === "\\/"
                    ? "Sem giro (\\/)"
                    : "Assimétrico"
                }${econMm > 0 ? ` · Econ. chanfro: ${fmtNum(econMm)} mm` : ""} · ${
                  p.modelo
                } (${p.funcao_barra}) · OP ${p.op} · ${p.acabamento_perfil}${
                  p.troca_angulo_entrada ? " · Troca de ângulo na entrada" : ""
                }`}
                className="h-full flex items-center justify-between px-1.5 font-mono text-white shrink-0 overflow-hidden"
              >
                {effPct >= 11 ? (
                  <>
                    <span className="text-[9px] opacity-85 shrink-0">{aEsq}°</span>
                    <span className="truncate text-[11px] font-medium px-0.5">
                      {fmtNum(p.medida_corte_mm)}
                    </span>
                    <span className="text-[9px] opacity-85 shrink-0">{aDir}°</span>
                  </>
                ) : effPct >= 5.5 ? (
                  <span className="truncate mx-auto text-[11px]">
                    {fmtNum(p.medida_corte_mm)}
                  </span>
                ) : null}
              </div>
            )
          )}
          {kerfTotalPct > 0.2 && (
            <div
              style={{ width: `${kerfTotalPct}%` }}
              title={`Perda da serra: ${fmtNum(kerfTotalMm)} mm`}
              className="h-full shrink-0"
            />
          )}
          {perdaPct > 0 && (
            <div
              style={{ width: `${perdaPct}%` }}
              title={`Sobra / Perda na barra: ${fmtNum(bar.perda_mm)} mm (${fmtNum(
                bar.perda_cm
              )} cm)`}
              className="h-full flex items-center justify-center overflow-hidden px-1 text-[10px] font-mono text-lider-terracotta flex-1 min-w-0"
            >
              {perdaPct >= 3.5 && (
                <span className="truncate">-{fmtNum(bar.perda_mm)}</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Rodapé discreto da barra */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-lider-slate">
        <span className="font-mono truncate">
          OPs: {bar.ops || "-"}
        </span>
        <button
          type="button"
          onClick={() => setShowPieces((v) => !v)}
          aria-expanded={showPieces}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-lider-charcoal hover:text-lider-ink rounded-[2px] hover:bg-lider-canvas transition-colors"
        >
          {showPieces ? (
            <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
          )}
          <span>
            {showPieces ? "Ocultar detalhes" : `Detalhes (${bar.qtd_pecas})`}
          </span>
        </button>
      </div>

      {showPieces && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-lider-slate tabular-nums">
            <span>Usado: {fmtNum(bar.soma_pecas_mm)} mm</span>
            {Number(bar.perda_serra_desponte_mm) > 0 && (
              <span>Serra/Apara: {fmtNum(bar.perda_serra_desponte_mm)} mm</span>
            )}
            <span>{isBarSimetrico ? "Permite girar (//)" : "Sem giro (\\/)"}</span>
            {isMaterial && (
              <span>
                {ajustesBarra} {ajustesBarra === 1 ? "regulagem" : "regulagens"}
              </span>
            )}
            {trocasAnguloBarra > 0 && (
              <span>{trocasAnguloBarra} troca(s) de ângulo</span>
            )}
            {econChanfroMm > 0 && (
              <span className="text-lider-wood">
                Economia no giro: {fmtNum(econChanfroMm)} mm
              </span>
            )}
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label={`Peças da barra ${bar.barra_numero}`}
            className="table-wrapper stack-narrow max-h-[300px]"
          >
          <table className="lider-table">
            <caption className="visually-hidden">
              Sequência de cortes na barra {bar.barra_numero}
            </caption>
            <thead>
              <tr>
                <th className="num-header">Ordem</th>
                <th>OP</th>
                <th>Código</th>
                <th>Entrega</th>
                <th>Modelo</th>
                <th>Tipo</th>
                <th>Função</th>
                <th>Ângulos</th>
                <th>Acabamento</th>
                <th className="num-header">Medida Corte (mm)</th>
              </tr>
            </thead>
            <tbody>
              {pieces.map((p, idx) => {
                const [aEsq, aDir] = normPieceAngles(p);
                const isMixed = aEsq !== aDir;
                return (
                  <tr key={`${p.op}-${p.codigo}-${idx}`}>
                    <th scope="row" data-label="Ordem" className="font-mono text-xs">
                      {idx + 1}º
                    </th>
                    <td data-label="OP" className="font-mono text-xs">
                      {p.op}
                    </td>
                    <td data-label="Código">
                      <code className="font-mono text-xs">{p.codigo}</code>
                    </td>
                    <td data-label="Entrega" className="whitespace-nowrap">
                      {p.data_entrega || "-"}
                    </td>
                    <td data-label="Modelo">{p.modelo}</td>
                    <td data-label="Tipo">{p.tipo_perfil}</td>
                    <td data-label="Função">{p.funcao_barra}</td>
                    <td data-label="Ângulos" className="whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={[
                            "inline-flex items-center px-1.5 py-0.5 font-mono text-[11px] border rounded-[2px]",
                            isMixed
                              ? "border-lider-wood/40 bg-lider-wood/10 text-lider-wood font-medium"
                              : "border-lider-border bg-lider-canvas text-lider-charcoal",
                          ].join(" ")}
                        >
                          {p.angulos_corte || `${aEsq}° / ${aDir}°`}
                        </span>
                        {p.invertida && (
                          <span className="inline-flex items-center px-1 py-0.5 font-mono text-[10px] border border-lider-wood/40 bg-lider-wood/10 text-lider-wood rounded-[2px]">
                            // gir.
                          </span>
                        )}
                        {p.juncao_entrada === "\\/" && (
                          <span className="inline-flex items-center px-1 py-0.5 font-mono text-[10px] border border-lider-border bg-lider-canvas text-lider-slate rounded-[2px]">
                            \/
                          </span>
                        )}
                        {p.troca_angulo_entrada && (
                          <span className="inline-flex items-center px-1 py-0.5 text-[10px] border border-lider-terracotta/40 bg-lider-terracotta/5 text-lider-terracotta rounded-[2px]">
                            Troca
                          </span>
                        )}
                      </div>
                    </td>
                    <td data-label="Acabamento" className="text-xs text-lider-slate">
                      {p.acabamento_perfil}
                    </td>
                    <td data-label="Medida Corte (mm)" className="num font-medium">
                      {fmtNum(p.medida_corte_mm)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </div>
      )}
    </div>
  );
}

function resolveAllocObservacao(step, alloc) {
  const direct = String(alloc.observacao || step.observacao || "").trim();
  if (direct) return direct;
  const pcs = alloc.pecas || [];
  if (!pcs.length) return "";
  const parts = [];
  const seenTexts = new Set();
  const regraPairs = [];
  const seenPairs = new Set();
  for (const p of pcs) {
    const obsReg = String(p.observacao_regra || "").trim();
    if (!obsReg) continue;
    const mod = String(p.modelo || "").trim();
    const pairKey = `${mod}::${obsReg}`;
    if (!seenPairs.has(pairKey)) {
      seenPairs.add(pairKey);
      regraPairs.push([mod, obsReg]);
    }
  }
  const distinctRegraTexts = new Set(regraPairs.map(([, obs]) => obs));
  if (distinctRegraTexts.size === 1) {
    const onlyObs = regraPairs[0][1];
    parts.push(onlyObs);
    seenTexts.add(onlyObs);
  } else if (distinctRegraTexts.size > 1) {
    for (const [mod, obs] of regraPairs) {
      const formatted = mod ? `${mod}: ${obs}` : obs;
      if (!seenTexts.has(formatted)) {
        parts.push(formatted);
        seenTexts.add(formatted);
      }
    }
  }
  for (const field of ["observacao_corte", "observacao_op"]) {
    for (const p of pcs) {
      const val = String(p[field] || "").trim();
      if (val && !seenTexts.has(val)) {
        parts.push(val);
        seenTexts.add(val);
      }
    }
  }
  return parts.join(" | ");
}

function ExecutionRouteTable({
  steps = [],
  showGroupCol = false,
  captionId,
}) {
  const flatRows = useMemo(() => {
    const out = [];
    for (const step of steps) {
      for (const alloc of step.alocacoes || []) {
        out.push({ step, alloc });
      }
    }
    return out;
  }, [steps]);

  if (!flatRows.length) {
    return (
      <div className="border border-lider-border rounded-[2px] bg-lider-canvas/60 px-4 py-6 text-center text-xs text-lider-slate">
        Nenhum passo de corte corresponde aos filtros aplicados.
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className="table-wrapper stack-narrow"
    >
      <table className="lider-table">
        <caption id={captionId} className="visually-hidden">
          Roteiro de execução por medida da maior para a menor com reaproveitamento de sobras
        </caption>
        <thead>
          <tr>
            <th className="num-header">Passo</th>
            <th>Modelo</th>
            <th>Perfil</th>
            <th>Ângulos</th>
            <th>Barra de Origem</th>
            <th className="num-header">Qtd Cortes</th>
            <th className="num-header">Medida (mm)</th>
            <th className="num-header">Sobra Antes → Depois (mm)</th>
            <th>Destino da Sobra</th>
            <th>OPs</th>
            <th>Observação</th>
          </tr>
        </thead>
        <tbody>
          {flatRows.map(({ step, alloc }, idx) => {
            const barNumDisplay = showGroupCol
              ? alloc.barra_global_numero || alloc.barra_numero
              : alloc.barra_numero;
            const acaoBadgeCls =
              alloc.vaga_cavalete && !alloc.eh_fim_barra
                ? "border-lider-wood/40 bg-lider-wood/10 text-lider-wood"
                : alloc.vaga_cavalete && alloc.eh_fim_barra
                ? "border-lider-charcoal/30 bg-lider-canvas text-lider-charcoal"
                : "border-lider-border bg-lider-canvas/60 text-lider-muted";
            const modeloDisplay =
              alloc.modelo ||
              step.modelo ||
              Array.from(
                new Set((alloc.pecas || []).map((p) => p.modelo).filter(Boolean))
              )
                .sort()
                .join(", ") ||
              (step.modelos || []).join(", ") ||
              "-";
            const isCodPerfil =
              step.origem_agrupamento === "codigo_perfil" &&
              Boolean(step.grupo_nome || step.codigo_perfil);
            const codPerfilDisplay = isCodPerfil
              ? step.grupo_nome || step.codigo_perfil
              : alloc.codigo_perfil || step.codigo_perfil || step.grupo_nome || "-";
            const obsDisplay = resolveAllocObservacao(step, alloc);
            return (
              <tr
                key={`${step.grupo_key}-${step.passo}-${alloc.barra_numero}-${idx}`}
              >
                <th scope="row" data-label="Passo" className="font-mono text-xs">
                  <div className="inline-flex flex-wrap items-center gap-1.5">
                    <span>#{step.passo}</span>
                    {step.eh_drenagem && (
                      <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] border border-lider-charcoal/30 bg-lider-charcoal/5 text-lider-charcoal rounded-[2px]">
                        Limpar cavalete
                      </span>
                    )}
                    {step.troca_medida && (
                      <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] border border-lider-wood/40 bg-lider-wood/5 text-lider-wood rounded-[2px]">
                        Troca
                      </span>
                    )}
                    {step.troca_angulo && (
                      <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] border border-lider-terracotta/40 bg-lider-terracotta/5 text-lider-terracotta rounded-[2px]">
                        Troca âng.
                      </span>
                    )}
                  </div>
                </th>
                <td data-label="Modelo">
                  <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium border border-lider-border bg-lider-canvas text-lider-charcoal rounded-[2px]">
                    {modeloDisplay}
                  </span>
                </td>
                <td data-label="Cód. Perfil">
                  <span
                    className={[
                      "inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-[2px]",
                      isCodPerfil
                        ? "border-lider-wood/40 bg-lider-wood/5 text-lider-wood font-mono"
                        : "border-lider-border bg-lider-canvas text-lider-slate",
                    ].join(" ")}
                  >
                    {codPerfilDisplay}
                  </span>
                </td>
                <td data-label="Ângulos" className="whitespace-nowrap">
                  <span className="inline-flex items-center px-1.5 py-0.5 font-mono text-[11px] border border-lider-border bg-lider-canvas text-lider-charcoal rounded-[2px]">
                    {alloc.angulos_corte || step.angulos_corte || "45° / 45°"}
                  </span>
                </td>
                <td data-label="Origem na Barra">
                  {alloc.eh_sobra ? (
                    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium border border-lider-wood/40 bg-lider-wood/10 text-lider-wood rounded-[2px]">
                      Sobra da Barra #{barNumDisplay}
                      {alloc.vaga_cavalete ? ` · Vaga #${alloc.vaga_cavalete}` : ""}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium bg-lider-charcoal text-white rounded-[2px]">
                      Barra #{barNumDisplay} (nova)
                    </span>
                  )}
                </td>
                <td data-label="Qtd Cortes" className="num font-medium">
                  {alloc.qtd_cortes}×
                </td>
                <td
                  data-label="Medida (mm)"
                  className="num font-mono font-medium text-lider-ink"
                >
                  {fmtNum(step.medida_corte_mm)} mm
                </td>
                <td
                  data-label="Sobra Antes → Depois (mm)"
                  className="num font-mono text-xs text-lider-slate"
                >
                  {fmtNum(alloc.sobra_antes_mm)} →{" "}
                  <strong className="font-medium text-lider-ink">
                    {fmtNum(alloc.sobra_depois_mm)}
                  </strong>
                </td>
                <td data-label="Ação / Cavalete" className="whitespace-nowrap">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 text-[11px] border rounded-[2px] ${acaoBadgeCls}`}
                  >
                    {alloc.acao_cavalete || (alloc.eh_sobra ? "Sobra" : "—")}
                  </span>
                </td>
                <td data-label="OPs" className="font-mono text-xs text-lider-slate">
                  {alloc.ops || "-"}
                </td>
                <td
                  data-label="Observação"
                  className="text-xs text-lider-slate max-w-[300px]"
                >
                  {obsDisplay || "-"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function OptimizationTab({
  optimization,
  config,
  isOptimizing = false,
  onOptimize,
  onExport,
  exportingKey = null,
  hasData = false,
}) {
  const effectiveConfig = config || optimization?.config || {
    comprimento_barra_mm: 6000,
    espessura_serra_mm: 3,
    desponte_mm: 0,
    separar_por_acabamento: false,
    priorizar_mesma_medida: false,
    limite_sobras_simultaneas: 5,
  };

  const [barraMm, setBarraMm] = useState(
    String(effectiveConfig.comprimento_barra_mm ?? 6000)
  );
  const [serraMm, setSerraMm] = useState(
    String(effectiveConfig.espessura_serra_mm ?? 3)
  );
  const [desponteMm, setDesponteMm] = useState(
    String(effectiveConfig.desponte_mm ?? 0)
  );
  const [separarAcabamento, setSepararAcabamento] = useState(
    Boolean(effectiveConfig.separar_por_acabamento)
  );
  const [priorizarMesmaMedida, setPriorizarMesmaMedida] = useState(
    Boolean(effectiveConfig.priorizar_mesma_medida)
  );
  const [limiteSobras, setLimiteSobras] = useState(
    effectiveConfig.limite_sobras_simultaneas != null
      ? String(effectiveConfig.limite_sobras_simultaneas)
      : ""
  );
  const [errors, setErrors] = useState({});
  const [paramsOpen, setParamsOpen] = useState(false);

  const [activeScenario, setActiveScenario] = useState("material");
  const [tempoDisplayMode, setTempoDisplayMode] = useState("roteiro");
  const [viewMode, setViewMode] = useState("grupos");
  const [grupoFilter, setGrupoFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedMap, setExpandedMap] = useState({});

  const uid = useId();
  const barraRef = useRef(null);
  const serraRef = useRef(null);
  const desponteRef = useRef(null);
  const limiteSobrasRef = useRef(null);

  useEffect(() => {
    const src = config || optimization?.config;
    if (!src) return;
    setBarraMm(String(src.comprimento_barra_mm ?? 6000));
    setSerraMm(String(src.espessura_serra_mm ?? 3));
    setDesponteMm(String(src.desponte_mm ?? 0));
    setSepararAcabamento(Boolean(src.separar_por_acabamento));
    setPriorizarMesmaMedida(Boolean(src.priorizar_mesma_medida));
    setLimiteSobras(
      src.limite_sobras_simultaneas != null
        ? String(src.limite_sobras_simultaneas)
        : ""
    );
    setErrors({});
  }, [config, optimization?.config]);

  const validateFields = (
    bVal = barraMm,
    sVal = serraMm,
    dVal = desponteMm,
    lVal = limiteSobras
  ) => {
    const nextErrors = {};
    const bNum = Number(bVal);
    const sNum = Number(sVal);
    const dNum = Number(dVal);

    if (!Number.isFinite(bNum) || bNum < 100) {
      nextErrors.barraMm = "Informe um comprimento >= 100 mm.";
    }
    if (!Number.isFinite(sNum) || sNum < 0) {
      nextErrors.serraMm = "A espessura de serra deve ser >= 0 mm.";
    }
    if (!Number.isFinite(dNum) || dNum < 0 || (Number.isFinite(bNum) && dNum >= bNum)) {
      nextErrors.desponteMm = "Desponte deve ser >= 0 e menor que a barra.";
    }

    const lTrim = String(lVal ?? "").trim();
    let lNum = null;
    if (lTrim !== "") {
      if (!/^\d+$/.test(lTrim) || parseInt(lTrim, 10) < 1) {
        nextErrors.limiteSobras = "Use inteiro >= 1 ou deixe vazio.";
      } else {
        lNum = parseInt(lTrim, 10);
      }
    }

    return { nextErrors, parsed: { bNum, sNum, dNum, lNum } };
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const { nextErrors, parsed } = validateFields();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.barraMm) barraRef.current?.focus();
      else if (nextErrors.serraMm) serraRef.current?.focus();
      else if (nextErrors.desponteMm) desponteRef.current?.focus();
      else if (nextErrors.limiteSobras) limiteSobrasRef.current?.focus();
      return;
    }

    onOptimize({
      comprimento_barra_mm: parsed.bNum,
      espessura_serra_mm: parsed.sNum,
      desponte_mm: parsed.dNum,
      separar_por_acabamento: separarAcabamento,
      priorizar_mesma_medida: priorizarMesmaMedida,
      limite_sobras_simultaneas: parsed.lNum,
    });
  };

  const activeBarraMm = Number(optimization?.config?.comprimento_barra_mm ?? 6000);
  const activeDesponteMm = Number(optimization?.config?.desponte_mm ?? 0);
  const activePriorizarMesmaMedida = Boolean(
    optimization?.config?.priorizar_mesma_medida
  );
  const activeLimiteSobras =
    optimization?.config?.limite_sobras_simultaneas ?? null;
  const cenarios = optimization?.cenarios;
  const pecasInviaveisFlat = optimization?.pecas_inviaveis_flat || [];

  const grupoOptions = useMemo(() => {
    const src = cenarios?.material?.grupos || [];
    return src.map((g) => ({ key: g.grupo_key, label: g.grupo_nome }));
  }, [cenarios?.material?.grupos]);

  const materialView = useMemo(
    () =>
      filterScenarioAndComputeMetrics(
        cenarios?.material,
        "material",
        grupoFilter,
        searchTerm,
        activeBarraMm,
        pecasInviaveisFlat
      ),
    [cenarios?.material, grupoFilter, searchTerm, activeBarraMm, pecasInviaveisFlat]
  );

  const tempoView = useMemo(
    () =>
      filterScenarioAndComputeMetrics(
        cenarios?.tempo_execucao,
        "tempo_execucao",
        grupoFilter,
        searchTerm,
        activeBarraMm,
        pecasInviaveisFlat,
        Boolean(activeLimiteSobras != null)
      ),
    [
      cenarios?.tempo_execucao,
      grupoFilter,
      searchTerm,
      activeBarraMm,
      pecasInviaveisFlat,
      activeLimiteSobras,
    ]
  );

  const activeView = activeScenario === "material" ? materialView : tempoView;
  const mMat = materialView.metrics;
  const mTmp = tempoView.metrics;
  const activeMetrics = activeView.metrics;

  const hasActiveFilter = Boolean(grupoFilter || searchTerm.trim());

  const diffBarsTmpVsMat = mTmp.totalBarras - mMat.totalBarras;
  const diffAdjTmpVsMat = mMat.totalAjustes - mTmp.totalAjustes;
  const reducaoAdjPct =
    mMat.totalAjustes > 0
      ? Math.round((diffAdjTmpVsMat / mMat.totalAjustes) * 1000) / 10
      : 0;

  // Payload filtrado enviado nos CSVs caso haja filtro aplicado
  const buildFilteredExportOptimization = () => {
    if (!optimization || !hasActiveFilter) return undefined;
    return {
      ...optimization,
      cenarios: {
        material: {
          ...cenarios?.material,
          grupos: materialView.filteredGroups,
          barras_flat: materialView.filteredBarsFlat,
        },
        tempo_execucao: {
          ...cenarios?.tempo_execucao,
          grupos: tempoView.filteredGroups,
          barras_flat: tempoView.filteredBarsFlat,
          roteiro_flat: tempoView.filteredRoteiroFlat,
        },
      },
      pecas_inviaveis_flat: activeView.filteredInviaveis,
    };
  };

  const filteredGroups = activeView.filteredGroups;
  const isGroupOpen = (key, idx) => {
    if (Object.prototype.hasOwnProperty.call(expandedMap, key)) {
      return Boolean(expandedMap[key]);
    }
    return idx === 0;
  };

  const allExpanded =
    filteredGroups.length > 0 &&
    filteredGroups.every((g, idx) => isGroupOpen(g.grupo_key, idx));

  const handleToggleAll = () => {
    const nextOpen = !allExpanded;
    const next = { ...expandedMap };
    filteredGroups.forEach((g) => {
      next[g.grupo_key] = nextOpen;
    });
    setExpandedMap(next);
  };

  const resetFilters = () => {
    setGrupoFilter("");
    setSearchTerm("");
  };

  const inputBaseCls =
    "w-full h-10 px-3 bg-lider-surface border rounded-[2px] font-mono text-sm text-lider-ink tabular-nums focus:outline-none transition-colors";
  const barraMetrosLabel = fmtNum(activeBarraMm / 1000);
  const activeSerraMm = Number(optimization?.config?.espessura_serra_mm ?? 3);

  return (
    <div className="p-5 sm:p-6 lg:p-8 space-y-6">
      {/* Painel recolhível de parâmetros de corte (mantém a tela limpa no dia a dia) */}
      <details
        open={paramsOpen || !hasData || Object.keys(errors).length > 0}
        onToggle={(e) => setParamsOpen(e.currentTarget.open)}
        className="clean-disclosure border border-lider-border rounded-[2px] bg-lider-canvas/60"
      >
        <summary className="px-4 sm:px-5 py-3.5 select-none hover:bg-lider-canvas transition-colors">
          <SlidersHorizontal
            className="w-4 h-4 text-lider-wood shrink-0"
            strokeWidth={1.5}
          />
          <span className="font-display font-medium text-xs uppercase tracking-[0.08em] text-lider-ink">
            Configurações de Corte
          </span>
          <span className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-lider-slate tabular-nums">
            <span>Barra {barraMetrosLabel} m</span>
            <span aria-hidden="true" className="text-lider-border">·</span>
            <span>Serra {fmtNum(activeSerraMm)} mm</span>
            <span aria-hidden="true" className="text-lider-border">·</span>
            <span>Apara {fmtNum(activeDesponteMm)} mm</span>
            <span aria-hidden="true" className="text-lider-border">·</span>
            <span>
              {activeLimiteSobras != null
                ? `Até ${activeLimiteSobras} cavalete(s)`
                : "Cavaletes ilimitados"}
            </span>
          </span>
        </summary>

        <form
          onSubmit={handleSubmit}
          noValidate
          aria-label="Configurações de corte das barras"
          className="px-4 sm:px-5 pb-5 pt-4 border-t border-lider-border space-y-4 bg-lider-surface/60"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <p className="text-xs text-lider-slate">
              Perfis com o mesmo código são unidos automaticamente para aproveitar melhor as barras.
            </p>
            {Object.keys(errors).length > 0 && (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-xs text-red-800 bg-red-50 border border-red-700/30 px-2.5 py-1 rounded-[2px]"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                <span>Corrija os campos destacados antes de recalcular.</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-start">
            {/* Tamanho da barra (mm) */}
            <div className="space-y-1">
              <label
                htmlFor={`${uid}-barra`}
                className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate"
              >
                Tamanho da Barra (mm)
              </label>
              <input
                ref={barraRef}
                id={`${uid}-barra`}
                name="comprimento_barra_mm"
                type="text"
                inputMode="decimal"
                value={barraMm}
                onChange={(e) => {
                  setBarraMm(e.target.value);
                  if (errors.barraMm || errors.desponteMm) {
                    setErrors((prev) => ({
                      ...prev,
                      barraMm: undefined,
                      desponteMm: undefined,
                    }));
                  }
                }}
                onBlur={() => {
                  const { nextErrors } = validateFields();
                  setErrors((prev) => ({
                    ...prev,
                    barraMm: nextErrors.barraMm,
                    desponteMm: nextErrors.desponteMm,
                  }));
                }}
                aria-invalid={errors.barraMm ? "true" : undefined}
                aria-describedby={`${uid}-barra-help`}
                className={`${inputBaseCls} ${
                  errors.barraMm
                    ? "border-red-700 focus:border-red-700"
                    : "border-lider-border focus:border-lider-charcoal"
                }`}
              />
              <p
                id={`${uid}-barra-help`}
                className={`text-[11px] ${
                  errors.barraMm ? "text-red-700" : "text-lider-muted"
                }`}
              >
                {errors.barraMm || `Equivale a ${fmtNum((Number(barraMm) || 0) / 1000)} m`}
              </p>
            </div>

            {/* Espessura da Serra (mm) */}
            <div className="space-y-1">
              <label
                htmlFor={`${uid}-serra`}
                className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate"
              >
                Espessura da Serra (mm)
              </label>
              <input
                ref={serraRef}
                id={`${uid}-serra`}
                name="espessura_serra_mm"
                type="text"
                inputMode="decimal"
                value={serraMm}
                onChange={(e) => {
                  setSerraMm(e.target.value);
                  if (errors.serraMm) {
                    setErrors((prev) => ({ ...prev, serraMm: undefined }));
                  }
                }}
                onBlur={() => {
                  const { nextErrors } = validateFields();
                  setErrors((prev) => ({ ...prev, serraMm: nextErrors.serraMm }));
                }}
                aria-invalid={errors.serraMm ? "true" : undefined}
                aria-describedby={`${uid}-serra-help`}
                className={`${inputBaseCls} ${
                  errors.serraMm
                    ? "border-red-700 focus:border-red-700"
                    : "border-lider-border focus:border-lider-charcoal"
                }`}
              />
              <p
                id={`${uid}-serra-help`}
                className={`text-[11px] ${
                  errors.serraMm ? "text-red-700" : "text-lider-muted"
                }`}
              >
                {errors.serraMm || "Perda do disco a cada corte"}
              </p>
            </div>

            {/* Apara das Pontas (mm) */}
            <div className="space-y-1">
              <label
                htmlFor={`${uid}-desponte`}
                className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate"
              >
                Apara das Pontas (mm)
              </label>
              <input
                ref={desponteRef}
                id={`${uid}-desponte`}
                name="desponte_mm"
                type="text"
                inputMode="decimal"
                value={desponteMm}
                onChange={(e) => {
                  setDesponteMm(e.target.value);
                  if (errors.desponteMm) {
                    setErrors((prev) => ({ ...prev, desponteMm: undefined }));
                  }
                }}
                onBlur={() => {
                  const { nextErrors } = validateFields();
                  setErrors((prev) => ({ ...prev, desponteMm: nextErrors.desponteMm }));
                }}
                aria-invalid={errors.desponteMm ? "true" : undefined}
                aria-describedby={`${uid}-desponte-help`}
                className={`${inputBaseCls} ${
                  errors.desponteMm
                    ? "border-red-700 focus:border-red-700"
                    : "border-lider-border focus:border-lider-charcoal"
                }`}
              />
              <p
                id={`${uid}-desponte-help`}
                className={`text-[11px] ${
                  errors.desponteMm ? "text-red-700" : "text-lider-muted"
                }`}
              >
                {errors.desponteMm || "Corte de limpeza nas pontas"}
              </p>
            </div>

            {/* Limite de Cavaletes */}
            <div className="space-y-1">
              <label
                htmlFor={`${uid}-cavalete`}
                className="block text-[11px] uppercase tracking-[0.06em] text-lider-slate"
              >
                Limite de Cavaletes
              </label>
              <input
                ref={limiteSobrasRef}
                id={`${uid}-cavalete`}
                name="limite_sobras_simultaneas"
                type="text"
                inputMode="numeric"
                placeholder="Ilimitado"
                value={limiteSobras}
                onChange={(e) => {
                  setLimiteSobras(e.target.value);
                  if (errors.limiteSobras) {
                    setErrors((prev) => ({ ...prev, limiteSobras: undefined }));
                  }
                }}
                onBlur={() => {
                  const { nextErrors } = validateFields();
                  setErrors((prev) => ({ ...prev, limiteSobras: nextErrors.limiteSobras }));
                }}
                aria-invalid={errors.limiteSobras ? "true" : undefined}
                aria-describedby={`${uid}-cavalete-help`}
                className={`${inputBaseCls} ${
                  errors.limiteSobras
                    ? "border-red-700 focus:border-red-700"
                    : "border-lider-border focus:border-lider-charcoal"
                }`}
              />
              <p
                id={`${uid}-cavalete-help`}
                className={`text-[11px] ${
                  errors.limiteSobras ? "text-red-700" : "text-lider-muted"
                }`}
              >
                {errors.limiteSobras || "Máx. de sobras abertas (vazio = ilimitado)"}
              </p>
            </div>

            {/* Botão Recalcular */}
            <div className="lg:pt-5 flex justify-end">
              <button
                type="submit"
                disabled={!hasData || isOptimizing}
                className="w-full h-10 px-4 bg-lider-charcoal hover:bg-lider-ink disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-display uppercase tracking-[0.08em] font-medium rounded-[2px] inline-flex items-center justify-center gap-2 transition-colors"
              >
                {isOptimizing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
                <span>Recalcular Plano</span>
              </button>
            </div>
          </div>

          {/* Opções adicionais */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-3 border-t border-lider-border/70">
            <div className="flex items-center">
              <input
                id={`${uid}-acab`}
                name="separar_por_acabamento"
                type="checkbox"
                checked={separarAcabamento}
                onChange={(e) => setSepararAcabamento(e.target.checked)}
                className="w-4 h-4 rounded-[2px] border-lider-border text-lider-wood focus:ring-lider-wood cursor-pointer shrink-0"
              />
              <label
                htmlFor={`${uid}-acab`}
                className="ml-2 text-xs text-lider-ink cursor-pointer select-none leading-snug"
              >
                Separar barras por cor / acabamento
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <input
                id={`${uid}-mesma-medida`}
                name="priorizar_mesma_medida"
                type="checkbox"
                checked={priorizarMesmaMedida}
                onChange={(e) => setPriorizarMesmaMedida(e.target.checked)}
                className="w-4 h-4 rounded-[2px] border-lider-border text-lider-wood focus:ring-lider-wood cursor-pointer shrink-0"
              />
              <label
                htmlFor={`${uid}-mesma-medida`}
                className="text-xs text-lider-ink cursor-pointer select-none leading-snug"
              >
                Agrupar peças iguais na mesma barra
              </label>
              <span className="text-[11px] text-lider-muted">
                (menos regulagens no batente, sem acumular sobras no cavalete)
              </span>
            </div>
          </div>
        </form>
      </details>

      {!hasData || !cenarios ? (
        <div className="border border-lider-border rounded-[2px] bg-lider-surface px-6 py-14 text-center text-sm text-lider-muted">
          Nenhum lote carregado. Use o menu lateral <strong>Carregar Ordens</strong> para enviar arquivos HTML ou consultar o ERP.
        </div>
      ) : (
        <>
          {/* 2 Cartões Limpos de Modo de Corte (sem faixa duplicada de KPIs) */}
          <div
            role="radiogroup"
            aria-label="Modo de corte das barras"
            className="grid grid-cols-1 lg:grid-cols-2 gap-4"
          >
            {/* Modo 1: Menor Consumo */}
            <label
              htmlFor={`${uid}-scen-mat`}
              className={[
                "cursor-pointer border rounded-[2px] p-5 flex flex-col justify-between gap-4 transition-colors select-none",
                activeScenario === "material"
                  ? "border-lider-charcoal bg-lider-surface"
                  : "border-lider-border bg-lider-canvas/40 hover:bg-lider-surface/80",
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="radio"
                    id={`${uid}-scen-mat`}
                    name="opt_scenario"
                    value="material"
                    checked={activeScenario === "material"}
                    onChange={() => setActiveScenario("material")}
                    className="mt-1 text-lider-charcoal focus:ring-lider-charcoal"
                  />
                  <div>
                    <span className="block font-display font-medium text-sm text-lider-ink">
                      Menor Consumo de Barras
                    </span>
                    <span className="block text-xs text-lider-slate mt-0.5">
                      {activePriorizarMesmaMedida
                        ? "Agrupa peças iguais na mesma barra, sem sobras no cavalete."
                        : `Prioriza gastar menos barras de ${barraMetrosLabel} m.`}
                    </span>
                  </div>
                </div>
                <Scissors className="w-4 h-4 text-lider-wood/80 shrink-0 mt-0.5" strokeWidth={1.5} />
              </div>

              <div className="grid grid-cols-4 gap-3 pt-3 border-t border-lider-border/80 tabular-nums">
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Barras
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-ink">
                    {mMat.totalBarras}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Aproveit.
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-wood">
                    {fmtNum(mMat.aproveitamentoMedioPct)}%
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Sobra
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-ink">
                    {fmtNum(mMat.totalPerdaMetros)} m
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Regulagens
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-ink">
                    {mMat.totalAjustes}
                  </strong>
                </div>
              </div>
            </label>

            {/* Modo 2: Corte Mais Rápido */}
            <label
              htmlFor={`${uid}-scen-tmp`}
              className={[
                "cursor-pointer border rounded-[2px] p-5 flex flex-col justify-between gap-4 transition-colors select-none",
                activeScenario === "tempo_execucao"
                  ? "border-lider-wood bg-lider-surface"
                  : "border-lider-border bg-lider-canvas/40 hover:bg-lider-surface/80",
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="radio"
                    id={`${uid}-scen-tmp`}
                    name="opt_scenario"
                    value="tempo_execucao"
                    checked={activeScenario === "tempo_execucao"}
                    onChange={() => setActiveScenario("tempo_execucao")}
                    className="mt-1 text-lider-wood focus:ring-lider-wood"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-medium text-sm text-lider-ink">
                        Corte Mais Rápido
                      </span>
                      {diffAdjTmpVsMat > 0 && (
                        <span className="text-[11px] font-medium text-lider-wood">
                          −{fmtNum(reducaoAdjPct)}% regulagens
                        </span>
                      )}
                    </div>
                    <span className="block text-xs text-lider-slate mt-0.5">
                      Corta da maior para a menor medida
                      {activeLimiteSobras != null
                        ? ` · até ${mTmp.picoSobrasSimultaneas} de ${activeLimiteSobras} cavaletes`
                        : ""}
                      .
                    </span>
                  </div>
                </div>
                <Clock className="w-4 h-4 text-lider-wood/80 shrink-0 mt-0.5" strokeWidth={1.5} />
              </div>

              <div className="grid grid-cols-4 gap-3 pt-3 border-t border-lider-border/80 tabular-nums">
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Barras
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-ink">
                    {mTmp.totalBarras}
                  </strong>
                  {diffBarsTmpVsMat !== 0 && (
                    <span className="ml-1 text-[11px] text-lider-muted">
                      {diffBarsTmpVsMat > 0 ? `+${diffBarsTmpVsMat}` : diffBarsTmpVsMat}
                    </span>
                  )}
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Aproveit.
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-wood">
                    {fmtNum(mTmp.aproveitamentoMedioPct)}%
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Sobra
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-ink">
                    {fmtNum(mTmp.totalPerdaMetros)} m
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.06em] text-lider-muted">
                    Regulagens
                  </span>
                  <strong className="font-display font-normal text-lg text-lider-wood">
                    {mTmp.totalAjustes}
                  </strong>
                </div>
              </div>
            </label>
          </div>

          {/* Barra de Filtros e Exibição em 1 linha limpa */}
          <search>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <label htmlFor={`${uid}-busca`} className="visually-hidden">
                    Buscar perfil, OP ou medida
                  </label>
                  <Search
                    className="w-3.5 h-3.5 text-lider-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.5}
                  />
                  <input
                    type="search"
                    id={`${uid}-busca`}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar perfil, OP ou medida..."
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="w-full h-9 pl-9 pr-8 bg-lider-surface border border-lider-border rounded-[2px] text-xs text-lider-ink placeholder:text-lider-muted/70 focus:border-lider-charcoal focus:outline-none transition-colors"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm("")}
                      aria-label="Limpar busca"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-lider-muted hover:text-lider-ink"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                </div>

                <div className="min-w-[165px]">
                  <label htmlFor={`${uid}-filtro-grupo`} className="visually-hidden">
                    Filtrar perfil
                  </label>
                  <select
                    id={`${uid}-filtro-grupo`}
                    value={grupoFilter}
                    onChange={(e) => setGrupoFilter(e.target.value)}
                    className="w-full h-9 px-3 bg-lider-surface border border-lider-border rounded-[2px] text-xs text-lider-ink focus:border-lider-charcoal focus:outline-none transition-colors"
                  >
                    <option value="">Todos os perfis ({activeMetrics.totalGrupos})</option>
                    {grupoOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="h-9 px-2.5 inline-flex items-center gap-1.5 text-xs border border-lider-border rounded-[2px] text-lider-slate hover:text-lider-ink hover:bg-lider-canvas transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Limpar</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeScenario === "tempo_execucao" && (
                  <div
                    role="group"
                    aria-label="Formato de exibição"
                    className="inline-flex border border-lider-border rounded-[2px] bg-lider-canvas p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setTempoDisplayMode("roteiro")}
                      aria-pressed={tempoDisplayMode === "roteiro"}
                      className={[
                        "px-2.5 py-1 text-xs rounded-[2px] transition-colors",
                        tempoDisplayMode === "roteiro"
                          ? "bg-lider-surface text-lider-ink font-medium shadow-sm"
                          : "text-lider-slate hover:text-lider-ink",
                      ].join(" ")}
                    >
                      Passo a Passo
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempoDisplayMode("barras")}
                      aria-pressed={tempoDisplayMode === "barras"}
                      className={[
                        "px-2.5 py-1 text-xs rounded-[2px] transition-colors",
                        tempoDisplayMode === "barras"
                          ? "bg-lider-surface text-lider-ink font-medium shadow-sm"
                          : "text-lider-slate hover:text-lider-ink",
                      ].join(" ")}
                    >
                      Barras
                    </button>
                  </div>
                )}

                <div
                  role="group"
                  aria-label="Agrupamento"
                  className="inline-flex border border-lider-border rounded-[2px] bg-lider-canvas p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode("grupos")}
                    aria-pressed={viewMode === "grupos"}
                    className={[
                      "px-2.5 py-1 text-xs rounded-[2px] transition-colors",
                      viewMode === "grupos"
                        ? "bg-lider-surface text-lider-ink font-medium shadow-sm"
                        : "text-lider-slate hover:text-lider-ink",
                    ].join(" ")}
                  >
                    Por Perfil
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("consolidado")}
                    aria-pressed={viewMode === "consolidado"}
                    className={[
                      "px-2.5 py-1 text-xs rounded-[2px] transition-colors",
                      viewMode === "consolidado"
                        ? "bg-lider-surface text-lider-ink font-medium shadow-sm"
                        : "text-lider-slate hover:text-lider-ink",
                    ].join(" ")}
                  >
                    Lista Única
                  </button>
                </div>

                {viewMode === "grupos" && filteredGroups.length > 1 && (
                  <button
                    type="button"
                    aria-expanded={allExpanded}
                    onClick={handleToggleAll}
                    className="h-9 px-2.5 text-xs rounded-[2px] border border-lider-border hover:border-lider-charcoal bg-lider-surface text-lider-slate hover:text-lider-ink transition-colors"
                  >
                    {allExpanded ? "Recolher" : "Expandir"}
                  </button>
                )}

                {onExport && (
                  <details className="relative">
                    <summary className="list-none h-9 px-2.5 text-xs rounded-[2px] border border-lider-border hover:border-lider-charcoal bg-lider-surface hover:bg-lider-canvas text-lider-charcoal inline-flex items-center gap-1.5 cursor-pointer select-none transition-colors">
                      <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>CSV</span>
                      <ChevronDown className="w-3 h-3 text-lider-muted" strokeWidth={1.5} />
                    </summary>
                    <div className="absolute right-0 mt-1.5 w-52 bg-lider-surface border border-lider-border rounded-[2px] shadow-lider p-1 z-20 space-y-0.5">
                      <button
                        type="button"
                        disabled={!hasData || Boolean(exportingKey)}
                        onClick={() =>
                          onExport(
                            "csv-opt-mat",
                            "/api/export/csv",
                            {
                              mode: "otimizacao_material",
                              bar_optimization: buildFilteredExportOptimization(),
                            },
                            "otimizacao_material_6m.csv"
                          )
                        }
                        className="w-full text-left px-2.5 py-2 text-xs text-lider-charcoal hover:bg-lider-canvas rounded-[2px] transition-colors disabled:opacity-45"
                      >
                        Menor Consumo (Barras)
                      </button>
                      <button
                        type="button"
                        disabled={!hasData || Boolean(exportingKey)}
                        onClick={() =>
                          onExport(
                            "csv-opt-rot",
                            "/api/export/csv",
                            {
                              mode: "otimizacao_tempo_roteiro",
                              bar_optimization: buildFilteredExportOptimization(),
                            },
                            "otimizacao_tempo_roteiro_6m.csv"
                          )
                        }
                        className="w-full text-left px-2.5 py-2 text-xs text-lider-charcoal hover:bg-lider-canvas rounded-[2px] transition-colors disabled:opacity-45"
                      >
                        Corte Mais Rápido (Passo a Passo)
                      </button>
                      <button
                        type="button"
                        disabled={!hasData || Boolean(exportingKey)}
                        onClick={() =>
                          onExport(
                            "csv-opt-tmp",
                            "/api/export/csv",
                            {
                              mode: "otimizacao_tempo_barras",
                              bar_optimization: buildFilteredExportOptimization(),
                            },
                            "otimizacao_tempo_barras_6m.csv"
                          )
                        }
                        className="w-full text-left px-2.5 py-2 text-xs text-lider-charcoal hover:bg-lider-canvas rounded-[2px] transition-colors disabled:opacity-45"
                      >
                        Corte Mais Rápido (Barras)
                      </button>
                    </div>
                  </details>
                )}
              </div>
            </div>
          </search>

          {/* Aviso de peças maiores que a barra útil */}
          {activeView.filteredInviaveis.length > 0 && (
            <div className="border border-lider-terracotta/40 bg-lider-terracotta/5 rounded-[2px] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-lider-terracotta">
                <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                <span>
                  {activeView.filteredInviaveis.length} peça(s) maiores que a barra útil (
                  {fmtNum(activeBarraMm - activeDesponteMm)} mm):
                </span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-mono">
                {activeView.filteredInviaveis.map((p, i) => (
                  <span
                    key={`${p.op}-${p.codigo}-${i}`}
                    className="px-2 py-0.5 bg-lider-surface border border-lider-terracotta/30 rounded-[2px] text-lider-ink"
                  >
                    {p.grupo_nome}: {fmtNum(p.medida_corte_mm)} mm (OP {p.op})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Legenda recolhível quando exibindo desenho das barras */}
          {(activeScenario === "material" || tempoDisplayMode === "barras") && (
            <AngleLegend />
          )}

          {/* Conteúdo por Agrupamento */}
          {viewMode === "grupos" ? (
            !filteredGroups.length ? (
              <div className="border border-lider-border rounded-[2px] bg-lider-surface px-6 py-12 text-center text-sm text-lider-muted">
                Nenhum perfil ou barra corresponde aos filtros aplicados.
              </div>
            ) : (
              <section
                className="opt-accordion space-y-3"
                aria-label="Barras agrupadas por perfil"
              >
                {filteredGroups.map((g, gIdx) => {
                  const open = isGroupOpen(g.grupo_key, gIdx);
                  const modelosText = (g.modelos || []).join(", ");
                  const showModelosSub =
                    modelosText &&
                    modelosText.toUpperCase() !== String(g.grupo_nome || "").toUpperCase();
                  return (
                    <details
                      key={g.grupo_key}
                      open={open}
                      onToggle={(e) => {
                        const isOpenNow = e.currentTarget.open;
                        setExpandedMap((prev) => {
                          if (prev[g.grupo_key] === isOpenNow) return prev;
                          return { ...prev, [g.grupo_key]: isOpenNow };
                        });
                      }}
                      className="border border-lider-border rounded-[2px] bg-lider-surface"
                    >
                      <summary className="px-4 sm:px-5 py-3.5 bg-lider-canvas/50 hover:bg-lider-canvas transition-colors select-none">
                        <div className="flex flex-1 flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                            <span className="font-display font-medium text-sm text-lider-ink">
                              {g.grupo_nome}
                            </span>
                            {showModelosSub && (
                              <span className="text-xs text-lider-muted truncate">
                                {modelosText}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-lider-slate shrink-0">
                            <strong className="font-medium text-lider-ink">
                              {g.qtd_barras} {g.qtd_barras === 1 ? "barra" : "barras"}
                            </strong>
                            <span aria-hidden="true" className="text-lider-border">·</span>
                            <span className="font-medium text-lider-wood">
                              {fmtNum(g.aproveitamento_medio_pct)}%
                            </span>
                            <span aria-hidden="true" className="text-lider-border">·</span>
                            <span>Sobra {fmtNum(g.total_perda_metros)} m</span>
                            <span aria-hidden="true" className="text-lider-border">·</span>
                            <span>
                              {g.ajustes_corte}{" "}
                              {g.ajustes_corte === 1 ? "regulagem" : "regulagens"}
                            </span>
                          </div>
                        </div>
                      </summary>

                      <div className="p-4 sm:p-5 border-t border-lider-border">
                        {activeScenario === "tempo_execucao" &&
                        tempoDisplayMode === "roteiro" ? (
                          <ExecutionRouteTable
                            steps={g.roteiro_medidas || []}
                            captionId={`${uid}-cap-rot-${gIdx}`}
                          />
                        ) : (
                          <div className="space-y-3">
                            {(g.barras || []).map((bar) => (
                              <BarCard
                                key={`${g.grupo_key}-${activeScenario}-bar-${bar.barra_numero}`}
                                bar={bar}
                                desponteMm={activeDesponteMm}
                                isMaterial={activeScenario === "material"}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </details>
                  );
                })}
              </section>
            )
          ) : (
            /* Lista Única */
            <section className="space-y-3" aria-label="Lista consolidada de barras">
              {activeScenario === "tempo_execucao" && tempoDisplayMode === "roteiro" ? (
                <ExecutionRouteTable
                  steps={activeView.filteredRoteiroFlat}
                  showGroupCol
                  captionId={`${uid}-cap-cons-rot`}
                />
              ) : !activeView.filteredBarsFlat.length ? (
                <div className="border border-lider-border rounded-[2px] bg-lider-surface px-4 py-10 text-center text-xs text-lider-muted">
                  Nenhuma barra corresponde aos filtros aplicados.
                </div>
              ) : (
                <div className="space-y-3">
                  {activeView.filteredBarsFlat.map((bar) => (
                    <BarCard
                      key={`flat-${activeScenario}-${bar.grupo_key}-${bar.barra_numero}`}
                      bar={bar}
                      desponteMm={activeDesponteMm}
                      showGroupBadge
                      isMaterial={activeScenario === "material"}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
