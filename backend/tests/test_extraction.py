"""Testes automatizados para extração HTML, parser construtivo, corte e API."""

from __future__ import annotations

import glob
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient

from app.bar_optimizer import OptimizationConfig, build_bar_optimization
from app.cutting_engine import (
    CuttingRule,
    build_cutting_plan,
    compute_item_cuts,
    compute_item_glasses,
    load_rules,
)
from app.description_parser import parse_description
from app.html_parser import RawOpRow, parse_op_html
from main import app

SAMPLE_06_11 = Path(
    r"z:\Planejamento e Controle da Producao\Assistente Móveis\OP's\2026\11- NOVEMBRO\PORTAS\06-11.html"
)
SAMPLE_13_11 = Path(
    r"z:\Planejamento e Controle da Producao\Assistente Móveis\OP's\2026\11- NOVEMBRO\PORTAS\13-11.html"
)


class TestExtractionAndCutting(unittest.TestCase):
    def setUp(self) -> None:
        self.rules = load_rules()
        self.client = TestClient(app)

    def test_parse_06_11_and_13_11_files(self) -> None:
        for html_path in (SAMPLE_06_11, SAMPLE_13_11):
            if not html_path.exists():
                self.skipTest(f"Arquivo de amostra não encontrado: {html_path}")

            html_text = html_path.read_text(encoding="utf-8", errors="replace")
            meta, rows = parse_op_html(html_text)
            self.assertEqual(meta["local_producao"], "PORTAS")
            self.assertGreater(len(rows), 0)

            for row in rows:
                ex = parse_description(row)
                self.assertEqual(ex.warnings, [], f"Warnings em {row.codigo}: {ex.warnings}")
                self.assertNotEqual(ex.modelo, "OUTRO")
                if not ex.eh_barra_avulsa:
                    self.assertIsNotNone(ex.largura_mm)
                    self.assertIsNotNone(ex.altura_mm)
                bars = compute_item_cuts(ex, self.rules)
                self.assertGreater(len(bars), 0, f"Sem barras para {row.codigo}")

    def test_specific_cases_from_plan(self) -> None:
        if not SAMPLE_06_11.exists() or not SAMPLE_13_11.exists():
            self.skipTest("Arquivos de amostra 06-11.html ou 13-11.html indisponíveis.")

        _, rows_06 = parse_op_html(
            SAMPLE_06_11.read_text(encoding="utf-8", errors="replace")
        )
        by_code_06 = {r.codigo: parse_description(r) for r in rows_06}

        # 2ESCAAVMFZT5J1: ESCADA ALLU, 2 escadas, 275 x 2236, 4 divisorias
        escada = by_code_06["2ESCAAVMFZT5J1"]
        self.assertEqual(escada.categoria, "LINHA ALLU")
        self.assertEqual(escada.modelo, "ALLU")
        self.assertEqual(escada.qtd_estruturas, 2)
        self.assertEqual(escada.largura_mm, 275.0)
        self.assertEqual(escada.altura_mm, 2236.0)
        self.assertTrue(escada.tem_divisorias)
        self.assertEqual(escada.qtd_divisorias, 4)
        self.assertEqual(escada.divisorias_mm, [150.0, 767.0, 1254.0, 1741.0])

        escada_bars = compute_item_cuts(escada, self.rules)
        bar_map = {b.funcao_barra: (b.qtd_barras, b.medida_corte_mm) for b in escada_bars}
        self.assertEqual(bar_map["Montante Vertical ALLU"], (4, 2236.0))
        self.assertEqual(bar_map["Travessa Quadro ALLU (Sup/Inf)"], (4, 275.0))
        self.assertEqual(bar_map["Divisória Interna ALLU"], (8, 275.0))

        # 2PTNP1FSU59P1 (EXTERNA c/ 2 puxadores) vs 2PTNP1FSU59P3 (INTERNA c/ 1 puxador)
        correr_ext = by_code_06["2PTNP1FSU59P1"]
        self.assertEqual(correr_ext.categoria, "PORTA DE CORRER")
        if "SOFT CLOSING" in correr_ext.descricao.upper():
            self.assertEqual(correr_ext.modelo, "SOFT CLOSING")
            self.assertEqual(correr_ext.tipo_puxador, "RISK")
        else:
            self.assertEqual(correr_ext.modelo, "RISK")
        self.assertEqual(correr_ext.posicao_folha, "EXTERNA")
        self.assertEqual(correr_ext.qtd_puxadores, 2)
        self.assertEqual(correr_ext.posicao_puxador, "DUPLO (DIREITA E ESQUERDA)")

        correr_int = by_code_06["2PTNP1FSU59P3"]
        self.assertEqual(correr_int.posicao_folha, "INTERNA")
        self.assertEqual(correr_int.qtd_puxadores, 1)
        self.assertEqual(correr_int.posicao_puxador, "LATERAL (DIREITA)")

        _, rows_13 = parse_op_html(
            SAMPLE_13_11.read_text(encoding="utf-8", errors="replace")
        )
        by_code_13 = {r.codigo: parse_description(r) for r in rows_13}

        # 2PTAC48WPP631: PORTA BATER CATCH, 425 x 936, SUPERIOR, DIREITA
        catch = by_code_13["2PTAC48WPP631"]
        self.assertEqual(catch.categoria, "PORTA DE BATER")
        self.assertEqual(catch.modelo, "CATCH")
        self.assertEqual(catch.largura_mm, 425.0)
        self.assertEqual(catch.altura_mm, 936.0)
        self.assertEqual(catch.qtd_puxadores, 1)
        self.assertEqual(catch.posicao_puxador, "SUPERIOR")
        self.assertEqual(catch.lado, "DIREITA")
        self.assertEqual(catch.qtd_divisorias, 0)

        # 2PTAG1ZX6TWE1: PORTA BATER CLEAR_S_PUXADOR SUPERIOR (CLEAR sem puxador), 611 x 687, DIREITA
        clear_sem = by_code_13["2PTAG1ZX6TWE1"]
        self.assertEqual(clear_sem.categoria, "PORTA DE BATER")
        self.assertEqual(clear_sem.modelo, "CLEAR")
        self.assertEqual(clear_sem.largura_mm, 611.0)
        self.assertEqual(clear_sem.altura_mm, 687.0)
        self.assertFalse(clear_sem.tem_puxador)
        self.assertEqual(clear_sem.qtd_puxadores, 0)
        self.assertEqual(clear_sem.posicao_puxador, "SEM PUXADOR")
        self.assertEqual(clear_sem.lado, "DIREITA")

    def test_november_2026_batch_zero_warnings(self) -> None:
        nov_files = glob.glob(
            r"z:\Planejamento e Controle da Producao\Assistente Móveis\OP's\2026\11- NOVEMBRO\PORTAS\*.html"
        )
        if not nov_files:
            self.skipTest("Arquivos de novembro/2026 não disponíveis.")

        total_rows = 0
        for fpath in nov_files:
            _, rows = parse_op_html(
                Path(fpath).read_text(encoding="utf-8", errors="replace")
            )
            for row in rows:
                total_rows += 1
                ex = parse_description(row)
                self.assertEqual(
                    ex.warnings, [], f"Falha em {Path(fpath).name} / {row.codigo}: {ex.warnings}"
                )
        self.assertGreater(total_rows, 0)

    def test_api_endpoints_extract_rules_and_export(self) -> None:
        if not SAMPLE_13_11.exists():
            self.skipTest("Arquivo 13-11.html indisponível.")

        html_text = SAMPLE_13_11.read_text(encoding="utf-8", errors="replace")

        # 1) GET / e estáticos do frontend
        res_home = self.client.get("/")
        self.assertEqual(res_home.status_code, 200)
        self.assertIn("Extrator Construtivo", res_home.text)

        res_js = self.client.get("/static/app.js")
        self.assertEqual(res_js.status_code, 200)

        # 2) POST /api/extract/html
        res = self.client.post(
            "/api/extract/html",
            json={"html": html_text, "source_name": "13-11.html"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["meta"]["total_linhas"], 37)
        self.assertGreater(data["kpis"]["total_barras_corte"], 0)

        # 3) GET /api/rules, PUT /api/rules e POST /api/rules/reset
        res_rules = self.client.get("/api/rules")
        self.assertEqual(res_rules.status_code, 200)
        rules_payload = res_rules.json()["rules"]
        self.assertIn("ALLU", rules_payload)

        modified = dict(rules_payload)
        modified["CATCH"] = dict(modified["CATCH"], desconto_vertical_mm=4.0)
        res_put = self.client.put("/api/rules", json={"rules": modified})
        self.assertEqual(res_put.status_code, 200)
        catch_bars = [
            b
            for b in res_put.json()["recalculated"]["corte_detalhado"]
            if b["modelo"] == "CATCH" and b["orientacao"] == "VERTICAL"
        ]
        self.assertTrue(all(b["desconto_mm"] == 4.0 for b in catch_bars))

        res_reset = self.client.post("/api/rules/reset")
        self.assertEqual(res_reset.status_code, 200)
        self.assertEqual(res_reset.json()["rules"]["CATCH"]["desconto_vertical_mm"], 0.0)

        # 4) Exportações XLSX, CSV e JSON
        res_xlsx = self.client.post("/api/export/xlsx", json={})
        self.assertEqual(res_xlsx.status_code, 200)
        self.assertIn(
            "spreadsheetml.sheet", res_xlsx.headers.get("content-type", "")
        )
        self.assertGreater(len(res_xlsx.content), 1000)

        res_csv = self.client.post("/api/export/csv", json={"mode": "corte"})
        self.assertEqual(res_csv.status_code, 200)
        self.assertIn("medida_corte_mm", res_csv.text)

        res_csv_vidro = self.client.post("/api/export/csv", json={"mode": "vidro"})
        self.assertEqual(res_csv_vidro.status_code, 200)
        self.assertIn("largura_corte_mm", res_csv_vidro.text)

        res_json = self.client.post("/api/export/json", json={})
        self.assertEqual(res_json.status_code, 200)
        self.assertIn("corte_agrupado", res_json.json())
        self.assertIn("vidro_agrupado", res_json.json())

        # 5) POST /api/extract/erp (com mock HTTP para validar fluxo completo)
        with patch("app.erp_client.ERPClient.fetch_op_abertura", return_value=html_text):
            res_erp = self.client.post(
                "/api/extract/erp",
                json={
                    "data": "2026-11-13",
                    "cod_empresa": "11",
                    "local": "PORTAS",
                    "phpsessid": "dummy",
                },
            )
            self.assertEqual(res_erp.status_code, 200)
            self.assertEqual(res_erp.json()["meta"]["total_linhas"], 37)

    def test_clear_g_adjacent_handle_discount(self) -> None:
        # Puxador lateral (80mm vs quadro 45mm => -35mm nas horizontais adjacentes)
        row_lat = RawOpRow(
            local_producao="PORTAS",
            data_abertura="2026-11-18",
            data_entrega="25/11/2026",
            codigo="2PTAGIIM4F9I1",
            descricao="PORTA BATER CLEAR G C/PUXADOR LATERAL - DIREITA - LARGURA 279 - ALTURA 1366 - PERFIL ALUMINIO - PLACA INCOLOR - FURACAO PAGINA 170",
            quantidade=1.0,
            op="1990001",
            observacao="",
            pedido="200001",
            item_pedido="100",
            ambiente="COZINHA",
            valor_insumos=None,
            valor_mp=None,
        )
        ex_lat = parse_description(row_lat)
        bars_lat = compute_item_cuts(ex_lat, self.rules)
        by_fn_lat = {b.funcao_barra: b for b in bars_lat}
        self.assertEqual(by_fn_lat["Vertical c/ Puxador (DIREITA)"].medida_corte_mm, 1366.0)
        self.assertEqual(by_fn_lat["Vertical Quadro"].medida_corte_mm, 1366.0)
        self.assertEqual(by_fn_lat["Horizontal Quadro"].desconto_mm, 35.0)
        self.assertEqual(by_fn_lat["Horizontal Quadro"].medida_corte_mm, 244.0)

        # Puxador superior (80mm vs quadro 45mm => -35mm nas verticais adjacentes)
        row_sup = RawOpRow(
            local_producao="PORTAS",
            data_abertura="2026-11-18",
            data_entrega="25/11/2026",
            codigo="2PTAGOKZTR611",
            descricao="PORTA BATER CLEAR G C/PUXADOR SUPERIOR - ESQUERDA - LARGURA 250 - ALTURA 400 - PERFIL STEEL - PLACA PERFURADA - FURACAO PAGINA 160",
            quantidade=1.0,
            op="1990002",
            observacao="",
            pedido="200002",
            item_pedido="100",
            ambiente="COZINHA",
            valor_insumos=None,
            valor_mp=None,
        )
        ex_sup = parse_description(row_sup)
        bars_sup = compute_item_cuts(ex_sup, self.rules)
        by_fn_sup = {b.funcao_barra: b for b in bars_sup}
        self.assertEqual(by_fn_sup["Horizontal c/ Puxador"].medida_corte_mm, 250.0)
        self.assertEqual(by_fn_sup["Horizontal Quadro"].medida_corte_mm, 250.0)
        self.assertEqual(by_fn_sup["Vertical Quadro"].desconto_mm, 35.0)
        self.assertEqual(by_fn_sup["Vertical Quadro"].medida_corte_mm, 365.0)

    def test_glass_cutting_discounts_by_handle_position(self) -> None:
        custom_rules = dict(self.rules)
        for mod_key in ("RISK", "SOFT CLOSING"):
            custom_rules[mod_key] = CuttingRule(
                modelo=mod_key,
                descricao=f"{mod_key} teste vidro",
                tipo_corte="45°",
                desconto_vertical_mm=0.0,
                desconto_horizontal_mm=0.0,
                desconto_divisoria_mm=0.0,
                desconto_vidro_lateral_mm=10.0,
                desconto_vidro_puxador_mm=25.0,
            )

        def make_row(codigo: str, desc: str) -> RawOpRow:
            return RawOpRow(
                local_producao="PORTAS",
                data_abertura="2026-11-18",
                data_entrega="25/11/2026",
                codigo=codigo,
                descricao=desc,
                quantidade=2.0,
                op="1999999",
                observacao="",
                pedido="200000",
                item_pedido="100",
                ambiente="SALA",
                valor_insumos=None,
                valor_mp=None,
            )

        # 1) Sem puxador: 2x Lateral em L e A (2*10 = 20mm em ambos)
        g_sem = compute_item_glasses(
            parse_description(
                make_row(
                    "2PTNP1",
                    "PORTA BATER RISK_DIREITA - SEM PUXADOR - LARGURA 500_ALTURA 1000_PERFIL DAKAR_PLACA ESPELHO PRATA",
                )
            ),
            custom_rules,
        )[0]
        self.assertEqual(g_sem.qtd_pecas, 2)
        self.assertEqual(g_sem.desconto_largura_mm, 20.0)
        self.assertEqual(g_sem.largura_corte_mm, 480.0)
        self.assertEqual(g_sem.desconto_altura_mm, 20.0)
        self.assertEqual(g_sem.altura_corte_mm, 980.0)

        # 2) Puxador Superior: L desconta 2x Lateral (20mm), A desconta 1x Puxador + 1x Lateral (35mm)
        g_sup = compute_item_glasses(
            parse_description(
                make_row(
                    "2PTAG2",
                    "PORTA BATER RISK USINADO SUPERIOR - DIREITA - LARGURA 500 - ALTURA 1000 - PERFIL UMBRA - PLACA ESPELHO PRATA",
                )
            ),
            custom_rules,
        )[0]
        self.assertEqual(g_sup.largura_corte_mm, 480.0)
        self.assertEqual(g_sup.desconto_altura_mm, 35.0)
        self.assertEqual(g_sup.altura_corte_mm, 965.0)

        # 3) Puxador Lateral (1 lado): L desconta 1x Puxador + 1x Lateral (35mm), A desconta 2x Lateral (20mm)
        g_lat = compute_item_glasses(
            parse_description(
                make_row(
                    "2PTNP2",
                    "PORTA BATER RISK_DIREITA_LARGURA 500_ALTURA 1000_PERFIL DAKAR_PLACA ESPELHO PRATA",
                )
            ),
            custom_rules,
        )[0]
        self.assertEqual(g_lat.desconto_largura_mm, 35.0)
        self.assertEqual(g_lat.largura_corte_mm, 465.0)
        self.assertEqual(g_lat.altura_corte_mm, 980.0)

        # 4) Puxador Duplo (2 lados): L desconta 2x Puxador (50mm), A desconta 2x Lateral (20mm)
        g_dup = compute_item_glasses(
            parse_description(
                make_row(
                    "2PTNP3",
                    "PORTA SOFT CLOSING SI OCEAN 80_CORRER RISK_EXTERNA_C/ PUXADOR DIREITO E ESQUERDO_LARGURA 500_ALTURA 1000_PERFIL DAKAR_PLACA ESPELHO PRATA",
                )
            ),
            custom_rules,
        )[0]
        self.assertEqual(g_dup.desconto_largura_mm, 50.0)
        self.assertEqual(g_dup.largura_corte_mm, 450.0)
        self.assertEqual(g_dup.altura_corte_mm, 980.0)

    def test_api_extract_multiple_html_files_and_clear_session(self) -> None:
        html_a = """
        <html><body>
        LOCAL DE PRODUÇÃO = <b>PORTAS</b> DATA DE ABERTURA = <b>2026-11-18</b>
        <table>
          <tr><td><b>Data de Entrega 25/11/2026:</b></td></tr>
          <tr>
            <td>2PTAC1</td>
            <td>PORTA BATER CATCH C/PUXADOR LATERAL - DIREITA - LARGURA 500 - ALTURA 2400 - PERFIL DAKAR - PLACA INCOLOR</td>
            <td>1</td><td>20001</td><td></td><td>6001</td><td>1</td><td>SALA</td>
          </tr>
        </table>
        </body></html>
        """
        html_b = """
        <html><body>
        LOCAL DE PRODUÇÃO = <b>PORTAS</b> DATA DE ABERTURA = <b>2026-11-19</b>
        <table>
          <tr><td><b>Data de Entrega 26/11/2026:</b></td></tr>
          <tr>
            <td>2PTAC2</td>
            <td>PORTA BATER CATCH C/PUXADOR LATERAL - DIREITA - LARGURA 500 - ALTURA 2400 - PERFIL DAKAR - PLACA INCOLOR</td>
            <td>1</td><td>20002</td><td></td><td>6002</td><td>1</td><td>COZINHA</td>
          </tr>
        </table>
        </body></html>
        """

        # 1) Upload múltiplo consolidado via files[]
        res_multi = self.client.post(
            "/api/extract/html",
            json={
                "files": [
                    {"html": html_a, "source_name": "lote_a.html"},
                    {"html": html_b, "source_name": "lote_b.html"},
                ]
            },
        )
        self.assertEqual(res_multi.status_code, 200)
        data_multi = res_multi.json()
        self.assertEqual(data_multi["meta"]["total_linhas"], 2)
        self.assertEqual(len(data_multi["meta"]["consultas"]), 2)
        self.assertEqual(
            [c["origem"] for c in data_multi["meta"]["consultas"]],
            ["lote_a.html", "lote_b.html"],
        )
        self.assertTrue(all(c["total_linhas"] == 1 for c in data_multi["meta"]["consultas"]))
        self.assertEqual(
            data_multi["meta"]["datas_abertura"],
            ["2026-11-18", "2026-11-19"],
        )
        self.assertGreater(data_multi["kpis"]["total_barras_corte"], 0)
        # Duas portas CATCH com lateral 2400mm (1 por HTML) somam 4800mm <= 6000mm
        # + horizontais 500mm => otimização consolida peças dos dois HTMLs em barras 6m
        self.assertEqual(
            data_multi["otimizacao_barras"]["cenarios"]["material"]["resumo"]["total_pecas_entrada"],
            data_multi["kpis"]["total_barras_corte"],
        )
        self.assertEqual(
            data_multi["otimizacao_barras"]["cenarios"]["tempo_execucao"]["resumo"]["total_pecas_entrada"],
            data_multi["kpis"]["total_barras_corte"],
        )

        # 2) Retrocompatibilidade com payload único {html, source_name}
        res_single = self.client.post(
            "/api/extract/html",
            json={"html": html_a, "source_name": "lote_a.html"},
        )
        self.assertEqual(res_single.status_code, 200)
        self.assertEqual(res_single.json()["meta"]["total_linhas"], 1)

        # 3) Validações HTTP 400
        self.assertEqual(self.client.post("/api/extract/html", json={}).status_code, 400)
        self.assertEqual(
            self.client.post("/api/extract/html", json={"files": []}).status_code, 400
        )
        res_empty_file = self.client.post(
            "/api/extract/html",
            json={"files": [{"html": "   ", "source_name": "vazio.html"}]},
        )
        self.assertEqual(res_empty_file.status_code, 400)
        self.assertIn("vazio.html", res_empty_file.json()["detail"])

        # 4) Limpeza da sessão via POST /api/session/clear
        res_clear = self.client.post("/api/session/clear")
        self.assertEqual(res_clear.status_code, 200)
        self.assertEqual(res_clear.json(), {"status": "cleared"})
        self.assertEqual(self.client.post("/api/export/json", json={}).status_code, 400)

    def test_cut_angles_per_end_mixed_and_dividers(self) -> None:
        rules_backup = RULES_FILE_PATH = Path(BACKEND_DIR / "app" / "data" / "regras_corte.json").read_text(encoding="utf-8")
        try:
            mixed_rules = dict(self.rules)
            mixed_rules["CATCH"] = CuttingRule(
                modelo="CATCH",
                descricao="Catch misto",
                tipo_corte="45° / 90° (Misto)",
                desconto_vertical_mm=0.0,
                desconto_horizontal_mm=0.0,
                desconto_divisoria_mm=0.0,
                angulo_corte_quadro=45,
                angulo_corte_puxador=90,
                angulo_corte_divisoria=90,
                perfil_simetrico_lateral=True,
                perfil_simetrico_puxador=False,
                largura_perfil_quadro_mm=45.0,
                largura_perfil_puxador_mm=80.0,
            )

            def make_row(codigo: str, desc: str) -> RawOpRow:
                return RawOpRow(
                    local_producao="PORTAS",
                    data_abertura="2026-11-19",
                    data_entrega="26/11/2026",
                    codigo=codigo,
                    descricao=desc,
                    quantidade=1.0,
                    op="200100",
                    observacao="",
                    pedido="300100",
                    item_pedido="1",
                    ambiente="SALA",
                    valor_insumos=None,
                    valor_mp=None,
                )

            # 0 puxadores -> Quadro 45° / 45°
            bars_0 = compute_item_cuts(
                parse_description(
                    make_row(
                        "2PTAC0",
                        "PORTA BATER CATCH S/PUXADOR - DIREITA - LARGURA 500 - ALTURA 2000 - PERFIL DAKAR - PLACA INCOLOR",
                    )
                ),
                mixed_rules,
            )
            self.assertEqual({(b.angulo_esq, b.angulo_dir) for b in bars_0}, {(45, 45)})

            # 1 puxador lateral + travessa -> Puxador 90°/90°, Quadro Vert 45°/45°, Quadro Horiz 45°/90°, Divisória 90°/90°
            bars_lat = compute_item_cuts(
                parse_description(
                    make_row(
                        "2PTAC1",
                        "PORTA BATER CATCH C/PUXADOR LATERAL - DIREITA - LARGURA 500 - ALTURA 2000 - PERFIL DAKAR - PLACA INCOLOR - TRAVESSA A 1000MM",
                    )
                ),
                mixed_rules,
            )
            by_fn_lat = {b.funcao_barra: (b.angulo_esq, b.angulo_dir, b.angulos_corte) for b in bars_lat}
            self.assertEqual(by_fn_lat["Vertical c/ Puxador (DIREITA)"], (90, 90, "90° / 90°"))
            self.assertEqual(by_fn_lat["Vertical Quadro"], (45, 45, "45° / 45°"))
            self.assertEqual(by_fn_lat["Horizontal Quadro"], (45, 90, "45° / 90°"))
            self.assertEqual(by_fn_lat["Travessa Divisória Interna"], (90, 90, "90° / 90°"))
            sim_by_fn = {
                b.funcao_barra: (b.perfil_simetrico, b.largura_perfil_mm)
                for b in bars_lat
            }
            self.assertEqual(sim_by_fn["Vertical Quadro"], (True, 45.0))
            self.assertEqual(sim_by_fn["Horizontal Quadro"], (True, 45.0))
            self.assertEqual(sim_by_fn["Vertical c/ Puxador (DIREITA)"], (False, 80.0))

            # 1 puxador superior -> Horiz Pux 90°/90°, Horiz Quadro 45°/45°, Vert Quadro 45°/90°
            bars_sup = compute_item_cuts(
                parse_description(
                    make_row(
                        "2PTAC2",
                        "PORTA BATER CATCH C/PUXADOR SUPERIOR - DIREITA - LARGURA 500 - ALTURA 1000 - PERFIL DAKAR - PLACA INCOLOR",
                    )
                ),
                mixed_rules,
            )
            by_fn_sup = {b.funcao_barra: (b.angulo_esq, b.angulo_dir) for b in bars_sup}
            self.assertEqual(by_fn_sup["Horizontal c/ Puxador"], (90, 90))
            self.assertEqual(by_fn_sup["Horizontal Quadro"], (45, 45))
            self.assertEqual(by_fn_sup["Vertical Quadro"], (45, 90))

            # 2 puxadores -> Vert Pux 90°/90°, Horiz Quadro 90°/90°
            bars_dup = compute_item_cuts(
                parse_description(
                    make_row(
                        "2PTAC3",
                        "PORTA CORRER CATCH C/ PUXADOR DIREITO E ESQUERDO - LARGURA 800 - ALTURA 2200 - PERFIL DAKAR - PLACA INCOLOR",
                    )
                ),
                mixed_rules,
            )
            self.assertEqual({(b.angulo_esq, b.angulo_dir) for b in bars_dup}, {(90, 90)})

            # Barra linear avulsa -> sempre 90° / 90°
            bars_av = compute_item_cuts(
                parse_description(
                    make_row(
                        "2BARRA1",
                        "BARRA ALLU - ENVIAR SOMENTE A BARRA CORTADA COM LARGURA DE 1200 MM",
                    )
                ),
                mixed_rules,
            )
            self.assertEqual((bars_av[0].angulo_esq, bars_av[0].angulo_dir), (90, 90))

            # Round-trip PUT /api/rules preservando novos campos angulo_corte_*
            rules_api = self.client.get("/api/rules").json()["rules"]
            rules_api["CATCH"]["tipo_corte"] = "45° / 90° (Misto)"
            rules_api["CATCH"]["angulo_corte_quadro"] = 45
            rules_api["CATCH"]["angulo_corte_puxador"] = 90
            rules_api["CATCH"]["angulo_corte_divisoria"] = 90
            rules_api["CATCH"]["perfil_simetrico_lateral"] = True
            rules_api["CATCH"]["perfil_simetrico_puxador"] = False
            res_put = self.client.put("/api/rules", json={"rules": rules_api})
            self.assertEqual(res_put.status_code, 200)
            catch_saved = res_put.json()["rules"]["CATCH"]
            self.assertEqual(catch_saved["angulo_corte_quadro"], 45)
            self.assertEqual(catch_saved["angulo_corte_puxador"], 90)
            self.assertEqual(catch_saved["angulo_corte_divisoria"], 90)
            self.assertIs(catch_saved["perfil_simetrico_lateral"], True)
            self.assertIs(catch_saved["perfil_simetrico_puxador"], False)
        finally:
            Path(BACKEND_DIR / "app" / "data" / "regras_corte.json").write_text(
                rules_backup, encoding="utf-8"
            )

    def test_rules_api_observacao_roundtrip(self) -> None:
        rules_path = Path(BACKEND_DIR / "app" / "data" / "regras_corte.json")
        original_bytes = rules_path.read_bytes()
        try:
            res_get = self.client.get("/api/rules")
            self.assertEqual(res_get.status_code, 200)
            rules_payload = res_get.json()["rules"]

            rules_payload["CATCH"]["observacao"] = (
                "  Nota editada pelo PCP para perfil 5307/5317  "
            )
            rules_payload["OUTRO"]["observacao"] = ""
            rules_payload["RISK"]["observacao"] = None

            res_put = self.client.put("/api/rules", json={"rules": rules_payload})
            self.assertEqual(res_put.status_code, 200)
            saved = res_put.json()["rules"]
            self.assertEqual(
                saved["CATCH"]["observacao"],
                "Nota editada pelo PCP para perfil 5307/5317",
            )
            self.assertEqual(saved["OUTRO"]["observacao"], "")
            self.assertEqual(saved["RISK"]["observacao"], "")

            res_get_after = self.client.get("/api/rules")
            self.assertEqual(res_get_after.status_code, 200)
            persisted = res_get_after.json()["rules"]
            self.assertEqual(
                persisted["CATCH"]["observacao"],
                "Nota editada pelo PCP para perfil 5307/5317",
            )
            self.assertEqual(persisted["OUTRO"]["observacao"], "")
            self.assertEqual(persisted["RISK"]["observacao"], "")
        finally:
            rules_path.write_bytes(original_bytes)

    def test_risk_closed_frame_plus_additional_handle(self) -> None:
        # 1) Regra RISK carregada de regras_corte.json
        risk_rule = self.rules["RISK"]
        self.assertTrue(risk_rule.puxador_adicional_quadro_fechado)
        self.assertEqual(risk_rule.tipo_corte, "45° / 90° (Misto)")
        self.assertEqual(risk_rule.angulo_corte_quadro, 45)
        self.assertEqual(risk_rule.angulo_corte_puxador, 90)
        self.assertEqual(risk_rule.codigo_perfil_lateral, "RISK")
        self.assertEqual(risk_rule.codigo_perfil_puxador, "RISK")

        def make_row(codigo: str, desc: str, qtd: float = 1.0) -> RawOpRow:
            return RawOpRow(
                local_producao="PORTAS",
                data_abertura="2026-11-25",
                data_entrega="30/11/2026",
                codigo=codigo,
                descricao=desc,
                quantidade=qtd,
                op="200500",
                observacao="",
                pedido="300500",
                item_pedido="1",
                ambiente="DORMITORIO",
                valor_insumos=None,
                valor_mp=None,
            )

        # 2) RISK sem puxador (SEM PUXADOR): 4 peças (45°/45°) e vidro 2x Lateral
        for desc_sem in (
            "PORTA BATER RISK_SEM PUXADOR_ESQUERDA_LARGURA 581_ALTURA 2409_PERFIL GRAFITE _ PLACA REFLETENTE GRIGIO_FURACAO PAGINA 172",
        ):
            ex_sem = parse_description(make_row("2PTNP0", desc_sem))
            bars_sem = compute_item_cuts(ex_sem, self.rules)
            self.assertEqual(sum(b.qtd_barras for b in bars_sem), 4)
            self.assertEqual({(b.angulo_esq, b.angulo_dir) for b in bars_sem}, {(45, 45)})
            self.assertTrue(all(not b.eh_perfil_puxador for b in bars_sem))
            g_sem = compute_item_glasses(ex_sem, self.rules)[0]
            self.assertEqual(g_sem.regra_largura, "2x Lateral")
            self.assertEqual(g_sem.regra_altura, "2x Lateral")

        # 3) RISK com 1 puxador lateral (quantidade=1 -> 5 peças; quantidade=2 -> 10 peças)
        ex_lat = parse_description(
            make_row(
                "2PTNP412ZDM41",
                "PORTA BATER RISK_DIREITA_LARGURA 434_ALTURA 2309_PERFIL PADRAO PRETA - FOSCA_ PLACA INCOLOR LOW IRON_FURACAO PAGINA 172",
                qtd=1.0,
            )
        )
        bars_lat = compute_item_cuts(ex_lat, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_lat), 5)
        by_fn_lat = {b.funcao_barra: b for b in bars_lat}
        self.assertEqual(by_fn_lat["Vertical Quadro"].qtd_barras, 2)
        self.assertEqual(by_fn_lat["Vertical Quadro"].angulos_corte, "45° / 45°")
        self.assertEqual(by_fn_lat["Vertical Quadro"].medida_corte_mm, 2309.0)
        self.assertEqual(by_fn_lat["Horizontal Quadro"].qtd_barras, 2)
        self.assertEqual(by_fn_lat["Horizontal Quadro"].angulos_corte, "45° / 45°")
        self.assertEqual(by_fn_lat["Horizontal Quadro"].medida_corte_mm, 434.0)
        pux_lat = by_fn_lat["Puxador Vertical (DIREITA)"]
        self.assertEqual(pux_lat.qtd_barras, 1)
        self.assertTrue(pux_lat.eh_perfil_puxador)
        self.assertEqual(pux_lat.codigo_perfil, "RISK")
        self.assertEqual(pux_lat.angulos_corte, "90° / 90°")
        self.assertEqual(pux_lat.medida_corte_mm, 2309.0)

        ex_lat_q2 = parse_description(
            make_row(
                "2PTAGON7MBS91",
                "PORTA BATER RISK USINADO LATERAL - ESQUERDA - LARGURA 396 - ALTURA 1206 - PERFIL LACA FOSCA DAKAR - PLACA REFLETENTE BRONZE",
                qtd=2.0,
            )
        )
        bars_lat_q2 = compute_item_cuts(ex_lat_q2, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_lat_q2), 10)

        # Vidro RISK/SOFT CLOSING usa sempre 2x Lateral mesmo com desconto_vidro_puxador_mm diferente
        glass_rules = dict(self.rules)
        for mod_key in ("RISK", "SOFT CLOSING"):
            glass_rules[mod_key] = CuttingRule(
                modelo=mod_key,
                descricao=f"{mod_key} teste vidro quadro fechado",
                tipo_corte="45° / 90° (Misto)",
                desconto_vertical_mm=0.0,
                desconto_horizontal_mm=0.0,
                desconto_divisoria_mm=0.0,
                desconto_vidro_lateral_mm=10.0,
                desconto_vidro_puxador_mm=25.0,
                angulo_corte_quadro=45,
                angulo_corte_puxador=90,
                puxador_adicional_quadro_fechado=True,
            )
        g_lat = compute_item_glasses(ex_lat, glass_rules)[0]
        self.assertEqual(g_lat.regra_largura, "2x Lateral")
        self.assertEqual(g_lat.regra_altura, "2x Lateral")
        self.assertEqual(g_lat.desconto_largura_mm, 20.0)
        self.assertEqual(g_lat.desconto_altura_mm, 20.0)

        # 4) RISK com 1 puxador horizontal (Superior, Gaveta, Báscula) -> 5 peças
        for desc_horiz, larg_exp, alt_exp in (
            (
                "PORTA BATER RISK USINADO SUPERIOR - DIREITA - LARGURA 369 - ALTURA 756 - PERFIL COALA - PLACA PERFURADA",
                369.0,
                756.0,
            ),
            (
                "FRENTE GAVETA RISK USINADO - LARGURA 596 - ALTURA 410 - PERFIL COALA - PLACA PERFURADA",
                596.0,
                410.0,
            ),
            (
                "FRENTE BASCULA INVERSA RISK USINADO - LARGURA 836 - ALTURA 376 - PERFIL COALA - PLACA PERFURADA",
                836.0,
                376.0,
            ),
        ):
            ex_h = parse_description(make_row("2PTAGH", desc_horiz))
            bars_h = compute_item_cuts(ex_h, self.rules)
            self.assertEqual(sum(b.qtd_barras for b in bars_h), 5)
            by_fn_h = {b.funcao_barra: b for b in bars_h}
            self.assertEqual(by_fn_h["Vertical Quadro"].angulos_corte, "45° / 45°")
            self.assertEqual(by_fn_h["Vertical Quadro"].medida_corte_mm, alt_exp)
            self.assertEqual(by_fn_h["Horizontal Quadro"].angulos_corte, "45° / 45°")
            self.assertEqual(by_fn_h["Horizontal Quadro"].medida_corte_mm, larg_exp)
            pux_h = by_fn_h["Puxador Horizontal"]
            self.assertEqual(pux_h.qtd_barras, 1)
            self.assertTrue(pux_h.eh_perfil_puxador)
            self.assertEqual(pux_h.orientacao, "HORIZONTAL")
            self.assertEqual(pux_h.medida_corte_mm, larg_exp)
            self.assertEqual(pux_h.angulos_corte, "90° / 90°")
            g_h = compute_item_glasses(ex_h, glass_rules)[0]
            self.assertEqual(g_h.regra_largura, "2x Lateral")
            self.assertEqual(g_h.regra_altura, "2x Lateral")

        # 5) RISK com 2 puxadores -> 6 peças (4 quadro 45°/45° + 2 puxador 90°/90°)
        ex_dup = parse_description(
            make_row(
                "2PTNP7POYS1N3",
                "PORTA SOFT CLOSING SI OCEAN 80_CORRER RISK_EXTERNA_C/ PUXADOR DIREITO E ESQUERDO_LARGURA 1219.333_ALTURA 2640_PERFIL QUINOA_PLACA REFLETENTE BRONZE",
            )
        )
        bars_dup = compute_item_cuts(ex_dup, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_dup), 6)
        by_fn_dup = {b.funcao_barra: b for b in bars_dup}
        self.assertEqual(by_fn_dup["Puxador Vertical (Dir/Esq)"].qtd_barras, 2)
        self.assertEqual(by_fn_dup["Puxador Vertical (Dir/Esq)"].angulos_corte, "90° / 90°")
        self.assertEqual(by_fn_dup["Puxador Vertical (Dir/Esq)"].medida_corte_mm, 2640.0)
        g_dup = compute_item_glasses(ex_dup, glass_rules)[0]
        self.assertEqual(g_dup.regra_largura, "2x Lateral")
        self.assertEqual(g_dup.regra_altura, "2x Lateral")

        # 6) RISK com divisória interna -> 6 peças (4 quadro + 1 puxador + 1 divisória)
        ex_div = parse_description(
            make_row(
                "2PTNP_DIV",
                "PORTA BATER RISK_DIREITA_LARGURA 500_ALTURA 2000_PERFIL PRETA_PLACA INCOLOR - TRAVESSA A 1000MM",
            )
        )
        bars_div = compute_item_cuts(ex_div, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_div), 6)
        by_fn_div = {b.funcao_barra: b for b in bars_div}
        self.assertEqual(by_fn_div["Travessa Divisória Interna"].qtd_barras, 1)
        self.assertEqual(by_fn_div["Travessa Divisória Interna"].angulos_corte, "90° / 90°")

        # 7) Otimização 6m unificando quadro 45°/45° e puxador 90°/90° no grupo RISK
        detailed_risk, _ = build_cutting_plan([ex_lat], self.rules)
        opt = build_bar_optimization(
            detailed_risk, OptimizationConfig(comprimento_barra_mm=6000.0), self.rules
        )
        for scen_id in ("material", "tempo_execucao"):
            scen = opt["cenarios"][scen_id]
            self.assertEqual(scen["resumo"]["total_pecas_entrada"], 5)
            self.assertEqual(scen["resumo"]["total_pecas_alocadas"], 5)
            self.assertEqual(len(scen["grupos"]), 1)
            grp = scen["grupos"][0]
            self.assertEqual(grp["grupo_nome"], "RISK")
            self.assertEqual(grp["origem_agrupamento"], "codigo_perfil")
            angs = {
                p["angulos_corte"]
                for b in scen["barras_flat"]
                for p in b["pecas"]
            }
            self.assertEqual(angs, {"45° / 45°", "90° / 90°"})

        # 8) Round-trip GET/PUT /api/rules preservando e recalculando puxador_adicional_quadro_fechado
        rules_path = Path(BACKEND_DIR / "app" / "data" / "regras_corte.json")
        original_bytes = rules_path.read_bytes()
        try:
            html_risk = """
            <html><body>
            LOCAL DE PRODUÇÃO = <b>PORTAS</b> DATA DE ABERTURA = <b>2026-11-25</b>
            <table>
              <tr><td><b>Data de Entrega 30/11/2026:</b></td></tr>
              <tr>
                <td>2PTNP412ZDM41</td>
                <td>PORTA BATER RISK_DIREITA_LARGURA 434_ALTURA 2309_PERFIL PRETA_PLACA INCOLOR</td>
                <td>1</td><td>200500</td><td></td><td>300500</td><td>1</td><td>SALA</td>
              </tr>
            </table>
            </body></html>
            """
            res_ext = self.client.post(
                "/api/extract/html",
                json={"html": html_risk, "source_name": "risk.html"},
            )
            self.assertEqual(res_ext.status_code, 200)
            self.assertEqual(res_ext.json()["kpis"]["total_barras_corte"], 5)

            rules_payload = self.client.get("/api/rules").json()["rules"]
            self.assertIs(rules_payload["RISK"]["puxador_adicional_quadro_fechado"], True)
            rules_payload["RISK"]["puxador_adicional_quadro_fechado"] = False
            res_put = self.client.put("/api/rules", json={"rules": rules_payload})
            self.assertEqual(res_put.status_code, 200)
            self.assertIs(
                res_put.json()["rules"]["RISK"]["puxador_adicional_quadro_fechado"],
                False,
            )
            self.assertEqual(
                res_put.json()["recalculated"]["kpis"]["total_barras_corte"], 4
            )
        finally:
            rules_path.write_bytes(original_bytes)

    def test_planilha_fichas_and_fixed_handle_scan_and_rule(self) -> None:
        def make_row(codigo: str, desc: str, qtd: float = 1.0) -> RawOpRow:
            return RawOpRow(
                local_producao="PORTAS",
                data_abertura="2026-12-02",
                data_entrega="10/12/2026",
                codigo=codigo,
                descricao=desc,
                quantidade=qtd,
                op="210001",
                observacao="",
                pedido="310001",
                item_pedido="1",
                ambiente="COZINHA",
                valor_insumos=None,
                valor_mp=None,
            )

        # 1) Regressão 1:1 das fichas técnicas de alumínio da planilha
        # DJEI Superior 844x512 -> Lat 2x 829 [3PER00RM119], Inf 1x 512, Pux 1x 512 [3PER00RM171], Vidro 825x508
        ex_djei_sup = parse_description(
            make_row(
                "2PTAD1",
                "PORTA BATER DJEI C/PUXADOR SUPERIOR - 5307/6817 - DIREITA - LARGURA 512 - ALTURA 844 - PERFIL PRETO - VIDRO CANELADO",
            )
        )
        self.assertIsNone(ex_djei_sup.comprimento_puxador_mm)
        b_djei_sup = {b.funcao_barra: b for b in compute_item_cuts(ex_djei_sup, self.rules)}
        self.assertEqual(b_djei_sup["Vertical Quadro"].medida_corte_mm, 829.0)
        self.assertEqual(b_djei_sup["Vertical Quadro"].codigo_perfil, "3PER00RM119")
        self.assertEqual(b_djei_sup["Horizontal Quadro"].medida_corte_mm, 512.0)
        self.assertEqual(b_djei_sup["Horizontal c/ Puxador"].medida_corte_mm, 512.0)
        self.assertEqual(b_djei_sup["Horizontal c/ Puxador"].codigo_perfil, "3PER00RM171")
        g_djei_sup = compute_item_glasses(ex_djei_sup, self.rules)[0]
        self.assertEqual((g_djei_sup.altura_corte_mm, g_djei_sup.largura_corte_mm), (825.0, 508.0))

        # DJEI Lateral 2400x595 -> Lat 1x 2400, Horiz 2x 580, Pux 1x 2400, Vidro 2396x576
        ex_djei_lat = parse_description(
            make_row(
                "2PTAD2",
                "PORTA BATER DJEI C/PUXADOR LATERAL - 5307/6817 - DIREITA - LARGURA 595 - ALTURA 2400 - PERFIL PRETO - VIDRO FLOAT",
            )
        )
        b_djei_lat = {b.funcao_barra: b for b in compute_item_cuts(ex_djei_lat, self.rules)}
        self.assertEqual(b_djei_lat["Horizontal Quadro"].medida_corte_mm, 580.0)
        self.assertEqual(b_djei_lat["Vertical c/ Puxador (DIREITA)"].medida_corte_mm, 2400.0)
        g_djei_lat = compute_item_glasses(ex_djei_lat, self.rules)[0]
        self.assertEqual((g_djei_lat.altura_corte_mm, g_djei_lat.largura_corte_mm), (2396.0, 576.0))

        # CATCH Superior 713x445 -> 3PER00RM119 / 3PER00RM172, Vidro 709x441
        ex_catch = parse_description(
            make_row(
                "2PTAC1",
                "PORTA BATER CATCH C/PUXADOR SUPERIOR - 5307/5317 - DIREITA - LARGURA 445 - ALTURA 713 - PERFIL PRETO - VIDRO FLOAT",
            )
        )
        b_catch = {b.funcao_barra: b for b in compute_item_cuts(ex_catch, self.rules)}
        self.assertEqual(b_catch["Vertical Quadro"].medida_corte_mm, 713.0)
        self.assertEqual(b_catch["Horizontal c/ Puxador"].codigo_perfil, "3PER00RM172")
        g_catch = compute_item_glasses(ex_catch, self.rules)[0]
        self.assertEqual((g_catch.altura_corte_mm, g_catch.largura_corte_mm), (709.0, 441.0))

        # PERFIL 5307 Sem Puxador 2500x445 -> 3PER00RM119, Vidro 2496x441
        ex_5307 = parse_description(
            make_row(
                "2PTSP1",
                "PORTA BATER PERFIL 5307 S/PUXADOR - PERLARE - 5307 - DIREITA - LARGURA 445 - ALTURA 2500 - PERFIL PRETO - VIDRO FLOAT",
            )
        )
        g_5307 = compute_item_glasses(ex_5307, self.rules)[0]
        self.assertEqual((g_5307.altura_corte_mm, g_5307.largura_corte_mm), (2496.0, 441.0))

        # CLEAR G Superior 417x495 -> 3PER0003895 (382/495) / 3PER0003907 (495), Vidro 378x491
        ex_cg = parse_description(
            make_row(
                "2PTACG1",
                "PORTA BATER CLEAR G C/PUXADOR SUPERIOR - DIREITA - LARGURA 495 - ALTURA 417 - PERFIL PRETO - VIDRO INCOLOR",
            )
        )
        b_cg = {b.funcao_barra: b for b in compute_item_cuts(ex_cg, self.rules)}
        self.assertEqual(b_cg["Vertical Quadro"].medida_corte_mm, 382.0)
        self.assertEqual(b_cg["Vertical Quadro"].codigo_perfil, "3PER0003895")
        self.assertEqual(b_cg["Horizontal c/ Puxador"].codigo_perfil, "3PER0003907")
        g_cg = compute_item_glasses(ex_cg, self.rules)[0]
        self.assertEqual((g_cg.altura_corte_mm, g_cg.largura_corte_mm), (378.0, 491.0))

        # CLEAR MULTIFUNZIONE / FRENTE DUO -> quadro fechado 4 pçs [3PER0003895] + puxador fixo 100mm [3PERALUMPUX] (90°), Vidro 413x491
        for desc_cs, pux_fn_name in (
            (
                "PORTA BATER CLEAR MULTIFUNZIONE - DIREITA - LARGURA 495 - ALTURA 417 - PERFIL PRETO - VIDRO INCOLOR",
                "Puxador Fixo Vertical (DIREITA)",
            ),
            (
                "FRENTE DUO - LARGURA 495 - ALTURA 417 - PERFIL PRETO - PLACA PERFURADA",
                "Puxador Fixo Horizontal",
            ),
        ):
            ex_cs = parse_description(make_row("2PTACS1", desc_cs))
            self.assertEqual(ex_cs.modelo, "CLEAR")
            bars_cs = compute_item_cuts(ex_cs, self.rules)
            self.assertEqual(sum(b.qtd_barras for b in bars_cs), 5)
            b_cs = {b.funcao_barra: b for b in bars_cs}
            self.assertEqual(b_cs["Vertical Quadro"].qtd_barras, 2)
            self.assertEqual(b_cs["Vertical Quadro"].medida_corte_mm, 417.0)
            self.assertEqual(b_cs["Vertical Quadro"].codigo_perfil, "3PER0003895")
            self.assertEqual(b_cs["Horizontal Quadro"].qtd_barras, 2)
            self.assertEqual(b_cs["Horizontal Quadro"].medida_corte_mm, 495.0)
            pux_cs = b_cs[pux_fn_name]
            self.assertEqual(pux_cs.qtd_barras, 1)
            self.assertEqual(pux_cs.codigo_perfil, "3PERALUMPUX")
            self.assertEqual(pux_cs.medida_corte_mm, 100.0)
            self.assertEqual(pux_cs.angulos_corte, "90° / 90°")
            self.assertIn("Puxador Fixo (Regra)", pux_cs.observacao_corte)
            g_cs = compute_item_glasses(ex_cs, self.rules)[0]
            self.assertEqual((g_cs.altura_corte_mm, g_cs.largura_corte_mm), (413.0, 491.0))

        # 2) Varredura de puxador fixo na descrição (INTEIRA c/ PUX.SMART 1000MM)
        ex_smart = parse_description(
            make_row(
                "2PTPPN1AJHBT1",
                "NOVA PORTA DE PASSAGEM SUSPENSA_COM RODIZIO_CORRER INTEIRA ACABAMENTO DOIS LADOS_DIREITA_LARGURA 849_ALTURA 2138_PERFIL PADROES FOSCA ROSA CHA - FOSCA_PLACA EXTERNA ESPELHO PRATA_PLACA INTERNA GRUPO 3\\ 0059 - SEPIA _COM PUX.SMART 1000MM PADRAO S101 - FOSCA (SEPIA E OAK)",
            )
        )
        self.assertEqual(ex_smart.comprimento_puxador_mm, 1000.0)
        bars_smart = compute_item_cuts(ex_smart, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_smart), 5)
        b_smart = {b.funcao_barra: b for b in bars_smart}
        self.assertEqual(b_smart["Vertical Quadro"].qtd_barras, 2)
        self.assertEqual(b_smart["Vertical Quadro"].medida_corte_mm, 2138.0)
        self.assertEqual(b_smart["Horizontal Quadro"].qtd_barras, 2)
        self.assertEqual(b_smart["Horizontal Quadro"].medida_corte_mm, 849.0)
        pux_smart = b_smart["Puxador Fixo Vertical (DIREITA)"]
        self.assertEqual(pux_smart.qtd_barras, 1)
        self.assertEqual(pux_smart.medida_corte_mm, 1000.0)
        self.assertEqual(pux_smart.angulos_corte, "90° / 90°")
        self.assertIn("Puxador Fixo (Descrição)", pux_smart.observacao_corte)

        # 3) Precedência: medida explícita na descrição prevalece sobre regra fixa (CLEAR c/ 250MM)
        ex_override = parse_description(
            make_row(
                "2PTACS2",
                "PORTA BATER CLEAR C/PUXADOR SUPERIOR 250MM - DIREITA - LARGURA 495 - ALTURA 417 - PERFIL PRETO - VIDRO INCOLOR",
            )
        )
        self.assertEqual(ex_override.modelo, "CLEAR")
        self.assertEqual(ex_override.comprimento_puxador_mm, 250.0)
        b_ov = {b.funcao_barra: b for b in compute_item_cuts(ex_override, self.rules)}
        self.assertEqual(b_ov["Puxador Fixo Horizontal"].medida_corte_mm, 250.0)
        self.assertIn("Puxador Fixo (Descrição)", b_ov["Puxador Fixo Horizontal"].observacao_corte)

        # 4) Garantia contra falsos positivos na varredura (TRAVESSA 1000MM, DIAM 6MM)
        ex_fp = parse_description(
            make_row(
                "2PTAG1H03Z651",
                "FRENTE GAVETA CLEAR_S_PUXADOR - LARGURA 496 - ALTURA 160 - PERFIL LACA FOSCA CINZA COBALTO - PLACA PERFURADA DIAM. 6 MM - TRAVESSA A 80MM",
            )
        )
        self.assertIsNone(ex_fp.comprimento_puxador_mm)

        # 5) Round-trip API GET/PUT /api/rules para comprimento_fixo_puxador_mm
        rules_path = Path(BACKEND_DIR / "app" / "data" / "regras_corte.json")
        original_bytes = rules_path.read_bytes()
        try:
            payload = self.client.get("/api/rules").json()["rules"]
            self.assertEqual(payload["CLEAR"]["comprimento_fixo_puxador_mm"], 100.0)
            payload["CATCH"]["comprimento_fixo_puxador_mm"] = 180.0
            res_put = self.client.put("/api/rules", json={"rules": payload})
            self.assertEqual(res_put.status_code, 200)
            self.assertEqual(
                res_put.json()["rules"]["CATCH"]["comprimento_fixo_puxador_mm"], 180.0
            )
        finally:
            rules_path.write_bytes(original_bytes)

    def test_ilha_allu_open_frame_and_mixed_height_angles(self) -> None:
        def make_row(codigo: str, desc: str, qtd: float = 1.0) -> RawOpRow:
            return RawOpRow(
                local_producao="PORTAS",
                data_abertura="2026-12-07",
                data_entrega="14/12/2026",
                codigo=codigo,
                descricao=desc,
                quantidade=qtd,
                op="220001",
                observacao="",
                pedido="320001",
                item_pedido="1",
                ambiente="COZINHA",
                valor_insumos=None,
                valor_mp=None,
            )

        desc_ilha = (
            "ILHA ALLU - PRODUZIR TRES ESCADAS - LARGURA 500 - ALTURA 1951 - "
            "DIVISORIA 1 - 425.5MM - DIVISORIA 2 - 1442.5MM - "
            "ACABAMENTO LACA METALIZADA FOSCA STEEL - METALIZADA FOSCA"
        )
        ex = parse_description(make_row("2ILHA1234561", desc_ilha))
        self.assertEqual(ex.categoria, "LINHA ALLU")
        self.assertEqual(ex.subcategoria, "ILHA ALLU")
        self.assertEqual(ex.modelo, "ALLU")
        self.assertEqual(ex.qtd_estruturas, 3)
        self.assertEqual(ex.largura_mm, 500.0)
        self.assertEqual(ex.altura_mm, 1951.0)
        self.assertEqual(ex.qtd_divisorias, 2)
        self.assertEqual(ex.divisorias_mm, [425.5, 1442.5])
        self.assertEqual(
            ex.acabamento_perfil, "LACA METALIZADA FOSCA STEEL - METALIZADA FOSCA"
        )
        self.assertEqual(ex.warnings, [])

        bars = compute_item_cuts(ex, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars), 15)
        by_fn = {b.funcao_barra: b for b in bars}

        allu_rule = self.rules["ALLU"]
        mont = by_fn["Montante Vertical ALLU (Ilha)"]
        self.assertEqual(mont.qtd_barras, 6)
        self.assertEqual(mont.medida_nominal_mm, 1951.0)
        self.assertEqual(
            mont.medida_corte_mm, round(1951.0 - allu_rule.desconto_vertical_mm, 3)
        )
        self.assertEqual(mont.angulo_esq, 45)
        self.assertEqual(mont.angulo_dir, 90)
        self.assertEqual(mont.angulos_corte, "45° / 90°")

        trav = by_fn["Travessa Quadro ALLU (Ilha)"]
        self.assertEqual(trav.qtd_barras, 3)
        self.assertEqual(trav.medida_nominal_mm, 500.0)
        self.assertEqual(
            trav.medida_corte_mm, round(500.0 - allu_rule.desconto_horizontal_mm, 3)
        )
        self.assertEqual(trav.angulo_esq, 45)
        self.assertEqual(trav.angulo_dir, 45)
        self.assertEqual(trav.angulos_corte, "45° / 45°")

        div = by_fn["Divisória Interna ALLU"]
        self.assertEqual(div.qtd_barras, 6)
        self.assertEqual(div.medida_nominal_mm, 500.0)
        self.assertEqual(
            div.medida_corte_mm, round(500.0 - allu_rule.desconto_divisoria_mm, 3)
        )
        self.assertEqual(div.angulo_esq, 90)
        self.assertEqual(div.angulo_dir, 90)
        self.assertEqual(div.angulos_corte, "90° / 90°")

        self.assertEqual(compute_item_glasses(ex, self.rules), [])

        # Independência do ângulo padrão da regra ALLU
        custom_rules = dict(self.rules)
        custom_rules["ALLU"] = CuttingRule(
            **{
                **allu_rule.to_dict(),
                "tipo_corte": "90° (Explícito)",
                "angulo_corte_quadro": 90,
            }
        )
        ilha_custom = {b.funcao_barra: b for b in compute_item_cuts(ex, custom_rules)}
        self.assertEqual(
            ilha_custom["Montante Vertical ALLU (Ilha)"].angulos_corte, "45° / 90°"
        )
        self.assertEqual(
            ilha_custom["Travessa Quadro ALLU (Ilha)"].angulos_corte, "45° / 45°"
        )

        ex_escada = parse_description(
            make_row(
                "2ESCA1",
                "ESCADA ALLU - PRODUZIR UMA ESCADA - LARGURA 400 - ALTURA 1500 - ACABAMENTO LACA PADRAO PRETA - FOSCA",
            )
        )
        escada_custom = {
            b.funcao_barra: b for b in compute_item_cuts(ex_escada, custom_rules)
        }
        self.assertEqual(escada_custom["Travessa Quadro ALLU (Sup/Inf)"].qtd_barras, 2)
        self.assertEqual(
            escada_custom["Travessa Quadro ALLU (Sup/Inf)"].angulos_corte, "90° / 90°"
        )
        self.assertEqual(
            escada_custom["Montante Vertical ALLU"].angulos_corte, "90° / 90°"
        )

        # Integração ponta a ponta com plano de corte e otimização 6m
        detailed_bars, _ = build_cutting_plan([ex], self.rules)
        opt = build_bar_optimization(
            detailed_bars, OptimizationConfig(comprimento_barra_mm=6000.0), self.rules
        )
        for scen_id in ("material", "tempo_execucao"):
            scen = opt["cenarios"][scen_id]
            self.assertEqual(scen["resumo"]["total_pecas_entrada"], 15)
            self.assertEqual(scen["resumo"]["total_pecas_alocadas"], 15)
            piece_angs = {
                p["angulos_corte"]
                for b in scen["barras_flat"]
                for p in b["pecas"]
            }
            self.assertTrue(
                bool(piece_angs & {"45° / 90°", "90° / 45°"}),
                f"Ângulo misto ausente em {scen_id}: {piece_angs}",
            )
            self.assertIn("45° / 45°", piece_angs)
            self.assertIn("90° / 90°", piece_angs)

    def test_soft_closing_avante_door_models_and_risk_handle(self) -> None:
        def make_row(codigo: str, desc: str, op: str = "230001") -> RawOpRow:
            return RawOpRow(
                local_producao="PORTAS",
                data_abertura="2026-12-08",
                data_entrega="15/12/2026",
                codigo=codigo,
                descricao=desc,
                quantidade=1.0,
                op=op,
                observacao="",
                pedido="330001",
                item_pedido="1",
                ambiente="DORMITORIO",
                valor_insumos=None,
                valor_mp=None,
            )

        # 1) SOFT CLOSING + puxador RISK (1 puxador lateral) -> 5 peças (4 quadro 45°/45° + 1 puxador 90°/90° RISKpx)
        ex_sc1 = parse_description(
            make_row(
                "2PTNP297LIUO1",
                "PORTA SOFT CLOSING SI OCEAN 80_CORRER RISK_EXTERNA_DIREITA_LARGURA 1027_ALTURA 2270_PERFIL PADRAO RAL 9002 - FOSCA (PORCELANA)_PLACA REFLETENTE BRONZE",
                op="230001",
            )
        )
        self.assertEqual(ex_sc1.categoria, "PORTA DE CORRER")
        self.assertEqual(ex_sc1.modelo, "SOFT CLOSING")
        self.assertEqual(ex_sc1.subtipo_modelo, "SOFT CLOSING · PUXADOR RISK")
        self.assertTrue(ex_sc1.tem_puxador)
        self.assertEqual(ex_sc1.qtd_puxadores, 1)
        self.assertEqual(ex_sc1.tipo_puxador, "RISK")
        bars_sc1 = compute_item_cuts(ex_sc1, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_sc1), 5)
        by_fn_sc1 = {b.funcao_barra: b for b in bars_sc1}
        self.assertEqual(by_fn_sc1["Vertical Quadro"].angulos_corte, "45° / 45°")
        self.assertEqual(by_fn_sc1["Vertical Quadro"].codigo_perfil, "")
        self.assertEqual(by_fn_sc1["Horizontal Quadro"].angulos_corte, "45° / 45°")
        self.assertEqual(by_fn_sc1["Puxador Vertical (DIREITA)"].angulos_corte, "90° / 90°")
        self.assertEqual(by_fn_sc1["Puxador Vertical (DIREITA)"].codigo_perfil, "RISKpx")
        g_sc1 = compute_item_glasses(ex_sc1, self.rules)[0]
        self.assertEqual((g_sc1.regra_largura, g_sc1.regra_altura), ("2x Lateral", "2x Lateral"))

        # 2) SOFT CLOSING + puxador RISK duplo -> 6 peças (2x puxador RISKpx)
        ex_sc2 = parse_description(
            make_row(
                "2PTNP7POYS1N3",
                "PORTA SOFT CLOSING SI OCEAN 80_CORRER RISK_EXTERNA_C/ PUXADOR DIREITO E ESQUERDO_LARGURA 1219.333_ALTURA 2640_PERFIL PADRAO QUINOA - FOSCA_PLACA REFLETENTE BRONZE",
                op="230002",
            )
        )
        self.assertEqual(ex_sc2.modelo, "SOFT CLOSING")
        self.assertEqual(ex_sc2.tipo_puxador, "RISK")
        self.assertEqual(ex_sc2.qtd_puxadores, 2)
        bars_sc2 = compute_item_cuts(ex_sc2, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_sc2), 6)
        pux_sc2 = next(b for b in bars_sc2 if b.eh_perfil_puxador)
        self.assertEqual((pux_sc2.qtd_barras, pux_sc2.codigo_perfil), (2, "RISKpx"))

        # 3) SOFT CLOSING + RISK SEM USINAGEM -> mantém puxador RISK na lateral esquerda (5 peças)
        ex_sc_sem = parse_description(
            make_row(
                "2PTNPEBUYM4V1",
                "PORTA SOFT CLOSING SI OCEAN 80_CORRER RISK SEM USINAGEM_EXTERNA_ESQUERDA_LARGURA 896_ALTURA 2400_PERFIL PADRAO CONCRETO- FOSCA_PLACA GRUPO 3\\ 0074 - CONCRETO",
                op="230003",
            )
        )
        self.assertEqual(ex_sc_sem.modelo, "SOFT CLOSING")
        self.assertEqual(ex_sc_sem.subtipo_modelo, "SOFT CLOSING · PUXADOR RISK SEM USINAGEM")
        self.assertTrue(ex_sc_sem.tem_puxador)
        self.assertEqual(ex_sc_sem.qtd_puxadores, 1)
        self.assertEqual(ex_sc_sem.posicao_puxador, "LATERAL (ESQUERDA)")
        self.assertEqual(ex_sc_sem.tipo_puxador, "RISK SEM USINAGEM")
        bars_sc_sem = compute_item_cuts(ex_sc_sem, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_sc_sem), 5)
        pux_sc_sem = next(b for b in bars_sc_sem if b.eh_perfil_puxador)
        self.assertEqual((pux_sc_sem.codigo_perfil, pux_sc_sem.angulos_corte), ("RISKpx", "90° / 90°"))

        # 3b) PORTA BATER RISK SEM USINAGEM LATERAL - ESQUERDA -> puxador RISK na lateral esquerda (5 peças)
        ex_bater_sem_us = parse_description(
            make_row(
                "2PTAG_SEMUS",
                "PORTA BATER RISK SEM USINAGEM LATERAL - ESQUERDA - LARGURA 596 - ALTURA 1746 - PERFIL LACA FOSCA DAKAR - FOSCA - PLACA TRANSLUCIDO\\LISO REFLETENTE BRONZE - FURACAO PAGINA 171",
                op="230011",
            )
        )
        self.assertEqual(ex_bater_sem_us.modelo, "RISK")
        self.assertEqual(ex_bater_sem_us.subtipo_modelo, "RISK SEM USINAGEM")
        self.assertTrue(ex_bater_sem_us.tem_puxador)
        self.assertEqual(ex_bater_sem_us.qtd_puxadores, 1)
        self.assertEqual(ex_bater_sem_us.lado, "ESQUERDA")
        self.assertEqual(ex_bater_sem_us.posicao_puxador, "LATERAL (ESQUERDA)")
        self.assertEqual(ex_bater_sem_us.tipo_puxador, "RISK SEM USINAGEM")
        bars_bater_sem_us = compute_item_cuts(ex_bater_sem_us, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_bater_sem_us), 5)
        by_fn_bsu = {b.funcao_barra: b for b in bars_bater_sem_us}
        self.assertEqual((by_fn_bsu["Vertical Quadro"].qtd_barras, by_fn_bsu["Vertical Quadro"].medida_corte_mm), (2, 1746.0))
        self.assertEqual((by_fn_bsu["Horizontal Quadro"].qtd_barras, by_fn_bsu["Horizontal Quadro"].medida_corte_mm), (2, 596.0))
        pux_bsu = by_fn_bsu["Puxador Vertical (ESQUERDA)"]
        self.assertEqual((pux_bsu.qtd_barras, pux_bsu.medida_corte_mm, pux_bsu.codigo_perfil, pux_bsu.angulos_corte), (1, 1746.0, "RISKpx", "90° / 90°"))

        # 3c) RISK SEM USINAGEM SUPERIOR -> SUPERIOR; RISK SEM PUXADOR -> 0 puxadores (4 peças)
        ex_bater_sem_us_sup = parse_description(
            make_row(
                "2PTAG_SEMUS_SUP",
                "PORTA BATER RISK SEM USINAGEM SUPERIOR - DIREITA - LARGURA 500 - ALTURA 800 - PERFIL DAKAR - PLACA INCOLOR",
                op="230012",
            )
        )
        self.assertEqual(ex_bater_sem_us_sup.posicao_puxador, "SUPERIOR")
        self.assertEqual(ex_bater_sem_us_sup.tipo_puxador, "RISK SEM USINAGEM")

        ex_bater_sem_pux = parse_description(
            make_row(
                "2PTNP85AZ3FZ1",
                "PORTA BATER RISK_SEM PUXADOR_ESQUERDA_LARGURA 581_ALTURA 2409_PERFIL GRAFITE _ PLACA REFLETENTE GRIGIO_FURACAO PAGINA 172",
                op="230013",
            )
        )
        self.assertFalse(ex_bater_sem_pux.tem_puxador)
        self.assertEqual(ex_bater_sem_pux.qtd_puxadores, 0)
        self.assertEqual(sum(b.qtd_barras for b in compute_item_cuts(ex_bater_sem_pux, self.rules)), 4)

        # 4) SOFT CLOSING + CORRER INTEIRA -> modelo SOFT CLOSING; Passagem CORRER INTEIRA -> modelo INTEIRA
        ex_sc_int = parse_description(
            make_row(
                "2PTNPSJCPZ161",
                "PORTA SOFT CLOSING SI OCEAN 80_CORRER INTEIRA_EXTERNA_DIREITA_LARGURA 1169_ALTURA 2490_PERFIL PADRAO K101 - FOSCA (AVELA)_PLACA REFLETENTE BRONZE",
                op="230004",
            )
        )
        self.assertEqual(ex_sc_int.modelo, "SOFT CLOSING")
        self.assertEqual(ex_sc_int.subtipo_modelo, "SOFT CLOSING · INTEIRA")
        self.assertEqual(ex_sc_int.qtd_puxadores, 1)

        ex_int = parse_description(
            make_row(
                "2PTPPN1AJHBT1",
                "NOVA PORTA DE PASSAGEM SUSPENSA_COM RODIZIO_CORRER INTEIRA ACABAMENTO DOIS LADOS_DIREITA_LARGURA 849_ALTURA 2138_PERFIL PADROES FOSCA ROSA CHA - FOSCA_PLACA EXTERNA ESPELHO PRATA_COM PUX.SMART 1000MM",
                op="230005",
            )
        )
        self.assertEqual(ex_int.modelo, "INTEIRA")

        # 5) SISTEMA AVANTE + RISK -> modelo AVANTE; SISTEMA AVANTE + GROOVE -> modelo GROOVE
        ex_av = parse_description(
            make_row(
                "2PTNPYGVL4UP1",
                "PORTA SISTEMA AVANTE_CORRER RISK_C/ PUXADOR DIREITO E ESQUERDO_LARGURA 911_ALTURA 1360_PERFIL PADRAO RAL 9002 - FOSCA_PLACA ESPELHO PRATA",
                op="230006",
            )
        )
        self.assertEqual(ex_av.modelo, "AVANTE")
        self.assertEqual(ex_av.subtipo_modelo, "AVANTE · PUXADOR RISK")
        self.assertEqual(ex_av.tipo_puxador, "RISK")
        bars_av = compute_item_cuts(ex_av, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_av), 6)
        self.assertEqual(next(b for b in bars_av if b.eh_perfil_puxador).codigo_perfil, "RISKpx")

        ex_grv = parse_description(
            make_row(
                "2PTGRV1",
                "PORTA SISTEMA AVANTE_CORRER GROOVE_DIREITA_LARGURA 800_ALTURA 2200_PERFIL PRETA_PLACA ESPELHO PRATA",
                op="230007",
            )
        )
        self.assertEqual(ex_grv.modelo, "GROOVE")

        # 6) PORTA BATER / GAVETA RISK mantêm modelo RISK e tipo_puxador RISK / RISK USINADO
        ex_bater = parse_description(
            make_row(
                "2PTNP412ZDM41",
                "PORTA BATER RISK_DIREITA_LARGURA 434_ALTURA 2309_PERFIL PADRAO PRETA - FOSCA_PLACA INCOLOR",
                op="230008",
            )
        )
        self.assertEqual((ex_bater.modelo, ex_bater.tipo_puxador), ("RISK", "RISK"))

        ex_bater_us = parse_description(
            make_row(
                "2PTAGON7MBS91",
                "PORTA BATER RISK USINADO LATERAL - ESQUERDA - LARGURA 396 - ALTURA 1206 - PERFIL LACA FOSCA DAKAR - PLACA BRONZE",
                op="230009",
            )
        )
        self.assertEqual((ex_bater_us.modelo, ex_bater_us.tipo_puxador), ("RISK", "RISK USINADO"))

        ex_gav = parse_description(
            make_row(
                "2PTAGYX3TFI91",
                "FRENTE GAVETA RISK USINADO - LARGURA 596 - ALTURA 410 - PERFIL COALA - PLACA PERFURADA",
                op="230010",
            )
        )
        self.assertEqual((ex_gav.modelo, ex_gav.tipo_puxador), ("RISK", "RISK USINADO"))

        # 7) Otimização 6m: quadros laterais separados e puxadores unificados em RISKpx
        detailed_mix, _ = build_cutting_plan([ex_sc1, ex_av, ex_bater], self.rules)
        opt = build_bar_optimization(
            detailed_mix, OptimizationConfig(comprimento_barra_mm=6000.0), self.rules
        )
        scen = opt["cenarios"]["material"]
        self.assertEqual(
            scen["resumo"]["total_pecas_alocadas"], scen["resumo"]["total_pecas_entrada"]
        )
        group_names = {g["grupo_nome"] for g in scen["grupos"]}
        self.assertEqual(
            group_names,
            {"SOFT CLOSING — Lateral", "AVANTE — Lateral", "RISK", "RISKpx"},
        )
        riskpx_grp = next(g for g in scen["grupos"] if g["grupo_nome"] == "RISKpx")
        self.assertEqual(set(riskpx_grp["modelos"]), {"SOFT CLOSING", "AVANTE", "RISK"})

        # 8) GET /api/rules inclui SOFT CLOSING, AVANTE e RISK
        rules_api = self.client.get("/api/rules").json()["rules"]
        for expected_model in ("SOFT CLOSING", "AVANTE", "RISK"):
            self.assertIn(expected_model, rules_api)

    def test_clear_sem_puxador_variants(self) -> None:
        def make_row(codigo: str, desc: str, op: str = "240001") -> RawOpRow:
            return RawOpRow(
                local_producao="PORTAS",
                data_abertura="2026-12-09",
                data_entrega="16/12/2026",
                codigo=codigo,
                descricao=desc,
                quantidade=1.0,
                op=op,
                observacao="",
                pedido="340001",
                item_pedido="1",
                ambiente="COZINHA",
                valor_insumos=None,
                valor_mp=None,
            )

        # 1) Descrição exata reportada pelo usuário: CLEAR_S_PUXADOR SUPERIOR -> CLEAR sem puxador (4 peças)
        ex_user = parse_description(
            make_row(
                "2PTAG_USER",
                "PORTA BATER CLEAR_S_PUXADOR SUPERIOR - DIREITA - LARGURA 454 - ALTURA 527 - PERFIL LACA METALIZADA DUNA - METALIZADA FOSCA - PLACA PERFURADA DIAM. 6 MM LACA METALIZADA DUNA - METALIZADA FOSCA - FURACAO PAGINA 150",
                op="240001",
            )
        )
        self.assertEqual(ex_user.categoria, "PORTA DE BATER")
        self.assertEqual(ex_user.modelo, "CLEAR")
        self.assertEqual(ex_user.subtipo_modelo, "CLEAR SEM PUXADOR")
        self.assertFalse(ex_user.tem_puxador)
        self.assertEqual(ex_user.qtd_puxadores, 0)
        self.assertEqual(ex_user.posicao_puxador, "SEM PUXADOR")
        self.assertEqual(ex_user.tipo_puxador, "")
        self.assertEqual(ex_user.lado, "DIREITA")
        self.assertEqual(ex_user.warnings, [])

        bars_user = compute_item_cuts(ex_user, self.rules)
        self.assertEqual(sum(b.qtd_barras for b in bars_user), 4)
        self.assertTrue(all(not b.eh_perfil_puxador for b in bars_user))
        self.assertEqual({(b.angulo_esq, b.angulo_dir) for b in bars_user}, {(45, 45)})
        by_fn_user = {b.funcao_barra: b for b in bars_user}
        self.assertEqual((by_fn_user["Vertical Quadro"].qtd_barras, by_fn_user["Vertical Quadro"].medida_corte_mm, by_fn_user["Vertical Quadro"].codigo_perfil), (2, 527.0, "3PER0003895"))
        self.assertEqual((by_fn_user["Horizontal Quadro"].qtd_barras, by_fn_user["Horizontal Quadro"].medida_corte_mm, by_fn_user["Horizontal Quadro"].codigo_perfil), (2, 454.0, "3PER0003895"))

        g_user = compute_item_glasses(ex_user, self.rules)[0]
        self.assertEqual((g_user.largura_corte_mm, g_user.altura_corte_mm), (450.0, 523.0))
        self.assertEqual((g_user.regra_largura, g_user.regra_altura), ("2x Lateral", "2x Lateral"))

        # 2) Demais variantes CLEAR sem puxador (LATERAL, FRENTE GAVETA, FRENTE BASCULA, CLEAR S/PUXADOR)
        for codigo, desc in (
            (
                "2PTAG_LAT",
                "PORTA BATER CLEAR_S_PUXADOR LATERAL - ESQUERDA - LARGURA 498 - ALTURA 1856 - PERFIL LACA FOSCA FREIJO - FOSCA - PLACA INCOLOR - FURACAO PAGINA 171",
            ),
            (
                "2PTAG_GAV",
                "FRENTE GAVETA CLEAR_S_PUXADOR - LARGURA 496 - ALTURA 160 - PERFIL LACA FOSCA CINZA COBALTO - FOSCA - PLACA PERFURADA DIAM. 6 MM LACA FOSCA CINZA COBALTO - FOSCA - TELESCOPICA BAIXA - FURACAO PAGINA 80",
            ),
            (
                "2PTAG_BASC1",
                "FRENTE BASCULA COMUM CLEAR_S_PUXADOR - LARGURA 804 - ALTURA 424 - PERFIL LACA FOSCA RAL 9002 - PLACA TEXTURIZADO CANELADO - SISTEMA HK BLUM - FURACAO PAGINA 21",
            ),
            (
                "2PTAG_BASC2",
                "FRENTE SUPERIOR BASCULA CLEAR S/PUXADOR - LARGURA 1159 - ALTURA 346 - PERFIL LACA METALIZADA DUNA - PLACA LISO REFLETENTE BRONZE - SISTEMA HF - FURACAO PAGINA 11",
            ),
        ):
            ex_var = parse_description(make_row(codigo, desc, op="240002"))
            self.assertEqual(ex_var.modelo, "CLEAR", f"Falha em {codigo}")
            self.assertFalse(ex_var.tem_puxador, f"Falha em {codigo}")
            self.assertEqual(ex_var.qtd_puxadores, 0, f"Falha em {codigo}")
            self.assertEqual(ex_var.posicao_puxador, "SEM PUXADOR", f"Falha em {codigo}")
            self.assertEqual(ex_var.tipo_puxador, "", f"Falha em {codigo}")
            bars_var = compute_item_cuts(ex_var, self.rules)
            self.assertEqual(sum(b.qtd_barras for b in bars_var), 4, f"Falha em {codigo}")
            self.assertTrue(all(not b.eh_perfil_puxador for b in bars_var), f"Falha em {codigo}")

        # 3) Regressão: CLEAR G mantém modelo CLEAR G e puxador
        ex_cg = parse_description(
            make_row(
                "2PTAG_CG",
                "PORTA BATER CLEAR G C/PUXADOR SUPERIOR - DIREITA - LARGURA 429 - ALTURA 530 - PERFIL ASPARGO - PLACA PERFURADA - FURACAO PAGINA 150",
                op="240003",
            )
        )
        self.assertEqual(ex_cg.modelo, "CLEAR G")
        self.assertTrue(ex_cg.tem_puxador)
        self.assertEqual(ex_cg.qtd_puxadores, 1)
        self.assertEqual(ex_cg.posicao_puxador, "SUPERIOR")
        self.assertEqual(ex_cg.tipo_puxador, "PUXADOR CLEAR")

        # 4) Regressão anti-falso-positivo de S_PUX (palavra terminada em S antes de _PUXADOR)
        ex_no_fp = parse_description(
            make_row(
                "2PTAG_FP",
                "PORTA CORRER RISK_DOIS LADOS_PUXADOR DIREITO E ESQUERDO_LARGURA 900_ALTURA 2200_PERFIL PRETA_PLACA INCOLOR",
                op="240004",
            )
        )
        self.assertTrue(ex_no_fp.tem_puxador)
        self.assertEqual(ex_no_fp.qtd_puxadores, 2)


if __name__ == "__main__":
    unittest.main()
