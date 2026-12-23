package vendas

import (
	"errors"
	"strings"
	"testing"
)

const csvTeste = `mes,regiao,categoria,pedidos,receita
2026-01,Sul,Software,10,1000
2026-01,Norte,Hardware,5,500
2026-02,Sul,Software,20,2000
2026-02,Norte,Hardware,5,400
2026-03,Sul,Software,30,3000
2026-03,Norte,Hardware,5,600
2026-04,Sul,Software,10,3000
2026-04,Norte,Hardware,10,300
`

func base(t *testing.T) *Base {
	t.Helper()
	b, err := Carregar(strings.NewReader(csvTeste))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestTotalEVariacaoContraPeriodoAnterior(t *testing.T) {
	r, err := base(t).Consultar(Filtros{De: "2026-03", Ate: "2026-04"})
	if err != nil {
		t.Fatal(err)
	}
	if r.Resumo.Receita != 6900 || r.Resumo.Pedidos != 55 {
		t.Errorf("resumo = %+v", r.Resumo)
	}
	// 6900 contra 3900 em jan-fev.
	if r.Resumo.VariacaoPct == nil || *r.Resumo.VariacaoPct != 76.9 {
		t.Errorf("variação = %v", r.Resumo.VariacaoPct)
	}
	if r.Resumo.MelhorMes != (Ponto{"2026-03", 3600}) || r.Resumo.PiorMes != (Ponto{"2026-04", 3300}) {
		t.Errorf("melhor/pior = %+v / %+v", r.Resumo.MelhorMes, r.Resumo.PiorMes)
	}
}

func TestVariacaoNulaSemPeriodoAnteriorCompleto(t *testing.T) {
	r, err := base(t).Consultar(Filtros{De: "2026-02", Ate: "2026-04"})
	if err != nil {
		t.Fatal(err)
	}
	if r.Resumo.VariacaoPct != nil {
		t.Errorf("esperava nil, veio %v", *r.Resumo.VariacaoPct)
	}
}

func TestQuebraPorRegiaoMantemOrdemFixa(t *testing.T) {
	r, err := base(t).Consultar(Filtros{De: "2026-01", Ate: "2026-04", Quebra: "regiao", Metrica: "pedidos"})
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Series) != len(Regioes) {
		t.Fatalf("séries = %d", len(r.Series))
	}
	for i, s := range r.Series {
		if s.Nome != Regioes[i] {
			t.Errorf("série %d = %s, esperava %s", i, s.Nome, Regioes[i])
		}
	}
	if r.Series[1].Total != 70 || r.Series[4].Total != 25 {
		t.Errorf("Sul=%v Norte=%v", r.Series[1].Total, r.Series[4].Total)
	}
}

func TestFiltroRestringeAUmaSerie(t *testing.T) {
	r, err := base(t).Consultar(Filtros{De: "2026-01", Ate: "2026-02", Regiao: "Norte", Quebra: "regiao"})
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Series) != 1 || r.Series[0].Nome != "Norte" || r.Series[0].Total != 900 {
		t.Errorf("séries = %+v", r.Series)
	}
}

func TestFiltrosInvalidos(t *testing.T) {
	for nome, f := range map[string]Filtros{
		"região desconhecida": {Regiao: "Marte"},
		"métrica":             {Metrica: "lucro"},
		"formato do mês":      {De: "03/2026"},
		"ordem":               {De: "2026-04", Ate: "2026-01"},
		"fora da base":        {De: "2020-01", Ate: "2026-01"},
	} {
		if _, err := base(t).Consultar(f); !errors.Is(err, ErrFiltro) {
			t.Errorf("%s: err = %v", nome, err)
		}
	}
}
