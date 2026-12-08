---
modulo: "frontend/src/* (Vite + React + Tailwind CSS)"
tipo: "frontend"
linguagem: "javascript-react-css"
data_atualizacao: 2026-12-08
tags: [codigo, frontend, react, vite, tailwind, ui, lider-design]
---

# Módulo: Interface Web — Corte local portas (Lider Design)

**Responsabilidade:** Aplicação SPA em **React + Vite + Tailwind CSS** estilizada sob a identidade visual **Lider Design** (`./docs/referencias/Guia_Consolidado_UI_UX_Lider.md` e `./docs/referencias/Guia de Identidade UI_UX_ Estilo Lider Design.md`), com **barra lateral fixa de rolagem independente dividida em menus**, cabeçalho compacto com ação contextual única, nomenclaturas em português claro (sem jargões técnicos), autenticação ERP exclusiva via **Usuário e Senha** (sem PHPSESSID) e otimização de barras iniciando por padrão com **serra de 3 mm** e **limite de 5 cavaletes**.

## Arquitetura e Componentes (`./frontend/src/`)
* `App.jsx`: Orquestração de estado (React Hooks, `optimizationConfig` padrão com `espessura_serra_mm: 3` e `limite_sobras_simultaneas: 5`, `erpForm` apenas com usuário/senha, gerenciamento de lote HTML e painéis com `hidden="until-found"` + `beforematch`). Exibe `MetricsCards` apenas nas telas de extração (`Peças e Medidas`, `Lista de Perfis` e `Lista de Vidros`), mantendo `Aproveitamento de Barras` e `Regras por Modelo` visualmente limpas.
* `components/Sidebar.jsx`: Barra lateral fixa (`lg:sticky lg:top-0 lg:h-dvh`) com rolagem independente (`.sidebar-scroller` usando `scrollbar-width: thin`, `scrollbar-color` com contraste WCAG >= 3:1 e `overscroll-behavior: contain`) dividida em 4 menus:
  1. **Menu Principal (`<nav>`)**: `Peças e Medidas`, `Lista de Perfis`, `Aproveitamento de Barras`, `Lista de Vidros` e `Regras por Modelo` (com contadores sutis);
  2. **Carregar Ordens (`<details>`)**: alternância limpa entre `Arquivos HTML` (arrastar/selecionar, adicionar, remover, limpar) e `Consulta ERP` (apenas Usuário e Senha, sem PHPSESSID);
  3. **Exportar Arquivos (`<details>`)**: `Planilha Completa (.xlsx)`, `Passo a Passo da Serra (.xlsx)`, `Lista de Peças (.csv)`, `Lista de Perfis (.csv)`, `Lista de Vidros (.csv)` e `Dados em JSON`;
  4. **Resumo do Lote (`<details>`)** + rodapé fixo de status operacional.
* `components/Header.jsx`: Cabeçalho compacto em linha única com título/subtítulo da tela ativa e apenas 1 ação primária contextual (`Exportar Excel` ou `Excel Passo a Passo`).
* `components/MetricsCards.jsx`: Faixa enxuta com 6 indicadores claros (`Ordens (OPs)`, `Estruturas`, `Cortes de Perfil`, `Vidros e Placas`, `Puxadores` e `Com Travessas`).
* `components/ItemsTab.jsx`, `components/BarsCutTab.jsx` & `components/GlassCutTab.jsx`: Filtros, ordenação e tabelas responsivas (`@container (width < 640px)`), incluindo indicador `Fixo <N>mm` quando detectado pela varredura de puxador fixo.
* `components/OptimizationTab.jsx`: Layout minimalista com painel recolhível `Configurações de Corte` (`Barra 6 m · Serra 3 mm · Apara 0 mm · Até 5 cavaletes`), 2 cartões comparativos limpos (`Menor Consumo de Barras` e `Corte Mais Rápido` — eliminando a faixa duplicada de KPIs), barra única de filtros/exibição com menu `CSV`, legenda recolhível via `<details>`, acordeões de perfis sem excesso de badges e cartões de barra enxutos (`BarCard` exibe apenas número, sequência, ângulo, sobra e aproveitamento no topo, movendo metadados extras para `Detalhes (N)`), além da tabela `Lista Passo a Passo` alinhada 1:1 com o XLSX.
* `components/RulesTab.jsx`: Grade editável com rótulos diretos (`Girar Lateral (//)`, `Girar Puxador (//)`, `Puxador Fora do Quadro`, `Puxador Fixo (mm)`, `Desconto Encaixe Puxador (mm)`, `Vidro: Lado Normal / Lado Puxador`) e guia de preenchimento recolhível via `<details>`.
* `components/PieceDetailDialog.jsx`: Modal nativo `<dialog closedby="any">` com navegação Anterior/Próxima, diagrama 2D SVG (incluindo quadro aberto `ILHA ALLU` / `ALLU EM U`) e detalhamento técnico.

## Dependências (Grafo)
**⬅️ Quem chama este módulo (Entrada):**
* Navegador do usuário via `./backend/main.py` (`GET /`, `/logo_lider.png` e `/static/*` servindo `./frontend/dist/`) ou `vite dev` na porta `5173` com proxy `/api`.

**➡️ Quem este módulo chama (Saída/Uso):**
* [[02-Backend-API/API-Extracao-ERP-Portas]]
* **Bibliotecas Externas:** `react`, `react-dom`, `lucide-react`, `tailwindcss`, `vite`.
