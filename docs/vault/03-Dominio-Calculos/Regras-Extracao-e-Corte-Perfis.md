---
modulo: "description_parser.py + cutting_engine.py"
tipo: "dominio"
data_atualizacao: 2026-12-09
tags: [regras-negocio, calculo, parametros, portas]
---

# Regra: Extração Construtiva e Cálculo de Corte de Perfis

**Contexto:** Converte descrições textuais heterogêneas do PCP (`PORTAS`) em especificações estruturadas de construção e lista de barras de corte com descontos por modelo. O sistema combina **regras paramétricas declarativas** em `./backend/app/data/regras_corte.json` (editáveis na interface web e via `PUT /api/rules`) com **regras estruturais e textuais** implementadas em Python (`./backend/app/description_parser.py`, `./backend/app/cutting_engine.py`, `./backend/app/html_parser.py` e `./backend/app/bar_optimizer.py`).

## Lógica e Parâmetros

- **Variáveis de Entrada Obrigatórias:**
  - `RawOpRow` (`codigo`, `descricao`, `quantidade`, `op`, `pedido`, `data_entrega`, `ambiente`) extraído por `./backend/app/html_parser.py`.
  - `regras_corte.json`: `codigo_perfil_lateral`, `codigo_perfil_puxador`, `desconto_vertical_mm`, `desconto_horizontal_mm`, `desconto_divisoria_mm`, `largura_perfil_quadro_mm`, `largura_perfil_puxador_mm`, `desconto_adjacente_puxador_mm`, `desconto_vidro_lateral_mm`, `desconto_vidro_puxador_mm`, `puxador_adicional_quadro_fechado`, `comprimento_fixo_puxador_mm` e `tipo_corte` por modelo.
- **Condicionais Críticas:**
  - **ALLU (`ESCADA`, `NICHO`, `LATERAL`, `PE`, `ILHA`):** Um quadro externo fechado (`2` verticais na altura + `2` horizontais na largura, ou `1` horizontal se `ALLU EM U`) somado às divisórias internas na largura (`qtd_divisorias`), multiplicado por `quantidade * qtd_estruturas`. No subtipo **`ILHA ALLU`**, o quadro **não fecha**: cada escada gera `2` alturas com uma ponta em 45° e outra ponta reta em 90° (`45° / 90°`) + `1` lateral/travessa em `45° / 45°` + divisórias internas em `90° / 90°`.
  - **`CLEAR` (`CLEAR_S_PUXADOR` / `S/PUXADOR` vs com puxador):** `CLEAR_S_PUXADOR` (inclusive seguido de `SUPERIOR` ou `LATERAL`), `CLEAR S/PUXADOR` e demais tokens negativos (`S/PUXADOR`, `S/ PUXADOR`, regex `(?:^|[\s_-])S\s*[/_]\s*PUX`, `SEM PUXADOR`, `SEM PUXADRO`, `_SEM PUX`, `SEM PUX`) identificam o modelo `CLEAR` **sem puxador** (apenas as 4 peças do quadro fechado `3PER0003895`). Já `CLEAR ... MULTIFUNZIONE`, `FRENTE DUO` e `CLEAR C/PUXADOR` identificam o modelo `CLEAR` **com puxador**. `RISK SEM USINAGEM` mantém o puxador `RISK` (sem usinagem adicional).
  - **Portas e Frentes:** Separa barras com perfil puxador (`SUPERIOR`, `HORIZONTAL`, `LATERAL (DIREITA/ESQUERDA)` ou `DUPLO`) das demais barras do quadro, e adiciona travessas internas quando há `TRAVESSA`/`DIVISAO` ou `VAO`.
  - **Concepção Modelos de Porta vs Puxador `RISK`:** `SOFT CLOSING` (`SOFT CLOSING` / `SOFT CLOSE`, inclusive `CORRER INTEIRA`) e `AVANTE` (`SISTEMA AVANTE` sem `GROOVE`) são classificados como **modelos de porta** dedicados com `codigo_perfil_lateral = ""` (para não misturar quadros laterais com portas de bater `RISK`), enquanto `RISK` passa a ser registrado como **modelo de puxador** (`tipo_puxador`: `"RISK"`, `"RISK USINADO"`, `"RISK INCLINADO"` ou `"RISK SEM USINAGEM"`), mantendo `codigo_perfil_puxador = "RISKpx"` unificado na otimização 6 m. Itens sem `SOFT CLOSING`/`AVANTE` (`PORTA BATER RISK`, `FRENTE GAVETA/BASCULA RISK USINADO`) permanecem no modelo `RISK`.
  - **Quadro Fechado + Puxador Adicional (`puxador_adicional_quadro_fechado`, padrão em `SOFT CLOSING`, `AVANTE`, `RISK` e `CLEAR`):** Emite sempre o quadro fechado de 4 barras (`2x Vertical Quadro` + `2x Horizontal Quadro`, ângulo `angulo_corte_quadro`, `45°/45°`) e soma a(s) barra(s) adicional(is) de puxador (`1x` no ângulo `angulo_corte_puxador` = `90°/90°`, totalizando **5 peças/porta**, ou `2x` = **6 peças** quando duplo; `0` = **4 peças** quando sem puxador), e o vidro utiliza sempre `2x Lateral`.
  - **Puxador Fixo (Varredura na Descrição + Opção por Modelo):**
    - Em `./backend/app/description_parser.py`, `_extract_comprimento_puxador_mm()` varre a descrição procurando comprimento fixo explícito junto ao token de puxador (`PUX.SMART 1000MM`, `PUXADOR FIXO 100MM`, `PUXADOR SLIM 300MM`, `PUXADOR DE 200MM`, etc.), populando `ExtractedItem.comprimento_puxador_mm`.
    - Em `./backend/app/cutting_engine.py`, a medida detectada na descrição prevalece sobre `rule.comprimento_fixo_puxador_mm` (ex.: `100.0 mm` configurado em `CLEAR`). Sempre que um comprimento fixo `> 0` estiver ativo para item com puxador, o motor fecha automaticamente o quadro com 4 peças (`aq / aq`), emite a(s) barra(s) `Puxador Fixo ...` com o comprimento fixo (desconto `0.0`, ângulo `90° / 90°` quando oriundo da descrição ou `ap / ap` da regra) e calcula o vidro como `2x Lateral`.
  - **Desconto em Peças Adjacentes ao Puxador (ex.: `CLEAR G`):** Quando o perfil puxador é mais largo que o perfil quadro (ex.: `80 mm - 45 mm = 35 mm`) e o modelo não usa `puxador_adicional_quadro_fechado`, o valor `desconto_adjacente_puxador_mm` é somado automaticamente às barras perpendiculares ao puxador:
    - Puxador `SUPERIOR` / `HORIZONTAL`: desconta `1x` nas `2` barras **Verticais Quadro**.
    - Puxador `LATERAL` (1 lado): desconta `1x` nas `2` barras **Horizontais Quadro** (e nas travessas divisórias internas).
    - Puxador `DUPLO` (2 lados): desconta `2x` nas `2` barras **Horizontais Quadro** (e nas travessas divisórias internas).
  - **Corte de Vidros / Placas:** Soma os descontos por lado (`desconto_vidro_lateral_mm` para cada lado sem puxador e `desconto_vidro_puxador_mm` para cada lado com puxador) em cada eixo (modelos com `puxador_adicional_quadro_fechado` utilizam sempre `2 * Lateral` em ambos os eixos):
    - `SEM PUXADOR`: Largura `- 2 * Lateral`, Altura `- 2 * Lateral`.
    - `SUPERIOR` / `HORIZONTAL`: Largura `- 2 * Lateral`, Altura `- (Puxador + Lateral)`.
    - `LATERAL` (1 lado): Largura `- (Puxador + Lateral)`, Altura `- 2 * Lateral`.
    - `DUPLO` (2 lados): Largura `- 2 * Puxador`, Altura `- 2 * Lateral`.
  - **Cristaleira Provence Urda:** Utiliza os comprimentos explícitos do perfil `MINI KENDO + BAGUETE` informados na descrição.
- **Saída Esperada:**
  - Lista de `ExtractedItem` (medidas, modelo, puxadores, divisórias, acabamentos, furação), `CutBar` por OP e resumo agrupado para serra.

## Documentação Aprofundada

- [[03-Dominio-Calculos/Guia-Completo-Regras-e-Manutencao]] — Funcionamento completo das 5 camadas, invariantes, playbooks para inserir/alterar modelos e parâmetros, protocolos de teste e roadmap arquitetural.
- [[03-Dominio-Calculos/Catalogo-Modelos-e-Particularidades]] — Fichas técnicas dos 14 modelos e 8 categorias com exemplos reais do ERP e cálculos passo a passo.
- [[03-Dominio-Calculos/Otimizacao-Barras-6m]] — Regras de agrupamento por código de perfil e otimização linear nos 2 cenários (`material` e `tempo_execucao`).

## Dependências

**⬅️ Consumido por:** [[02-Backend-API/API-Extracao-ERP-Portas]], [[03-Dominio-Calculos/Otimizacao-Barras-6m]]
