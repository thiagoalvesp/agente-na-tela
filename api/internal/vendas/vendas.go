// Package vendas responde às consultas do painel a partir da base carregada do S3.
package vendas

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
)

const formatoMes = "2006-01"

var (
	Regioes    = []string{"Sudeste", "Sul", "Nordeste", "Centro-Oeste", "Norte"}
	Categorias = []string{"Software", "Serviços", "Hardware"}
	metricas   = []string{"receita", "pedidos"}
	quebras    = []string{"nenhuma", "regiao", "categoria"}
)

// ErrFiltro marca erros causados por um filtro inválido (viram HTTP 400).
var ErrFiltro = errors.New("filtro inválido")

type linha struct {
	mes, regiao, categoria string
	pedidos, receita       float64
}

type Base struct {
	linhas   []linha
	min, max string
}

type Filtros struct {
	De        string `json:"de"`
	Ate       string `json:"ate"`
	Regiao    string `json:"regiao"`
	Categoria string `json:"categoria"`
	Metrica   string `json:"metrica"`
	Quebra    string `json:"quebra"`
}

type Ponto struct {
	Mes   string  `json:"mes"`
	Valor float64 `json:"valor"`
}

type Serie struct {
	Nome        string    `json:"nome"`
	Valores     []float64 `json:"valores"`
	Total       float64   `json:"total"`
	VariacaoPct *float64  `json:"variacao_pct"`
}

type Resumo struct {
	Receita     float64 `json:"receita"`
	Pedidos     float64 `json:"pedidos"`
	TicketMedio float64 `json:"ticket_medio"`
	// VariacaoPct compara a métrica escolhida com o período anterior de mesma
	// duração. Nula quando a base não cobre esse período inteiro.
	VariacaoPct *float64 `json:"variacao_pct"`
	MelhorMes   Ponto    `json:"melhor_mes"`
	PiorMes     Ponto    `json:"pior_mes"`
}

type Resultado struct {
	Filtros   Filtros   `json:"filtros"`
	Intervalo [2]string `json:"intervalo"`
	Meses     []string  `json:"meses"`
	Series    []Serie   `json:"series"`
	Resumo    Resumo    `json:"resumo"`
}

// Carregar lê o CSV mes,regiao,categoria,pedidos,receita.
func Carregar(r io.Reader) (*Base, error) {
	registros, err := csv.NewReader(r).ReadAll()
	if err != nil {
		return nil, fmt.Errorf("ler csv: %w", err)
	}
	if len(registros) < 2 {
		return nil, errors.New("base de vendas vazia")
	}
	b := &Base{}
	for i, reg := range registros[1:] {
		if len(reg) != 5 {
			return nil, fmt.Errorf("linha %d: esperadas 5 colunas", i+2)
		}
		pedidos, err1 := strconv.ParseFloat(reg[3], 64)
		receita, err2 := strconv.ParseFloat(reg[4], 64)
		_, err3 := time.Parse(formatoMes, reg[0])
		if err := errors.Join(err1, err2, err3); err != nil {
			return nil, fmt.Errorf("linha %d: %w", i+2, err)
		}
		b.linhas = append(b.linhas, linha{reg[0], reg[1], reg[2], pedidos, receita})
		if b.min == "" || reg[0] < b.min {
			b.min = reg[0]
		}
		if reg[0] > b.max {
			b.max = reg[0]
		}
	}
	return b, nil
}

func (b *Base) Consultar(f Filtros) (Resultado, error) {
	f, err := b.normalizar(f)
	if err != nil {
		return Resultado{}, err
	}
	meses := mesesEntre(f.De, f.Ate)
	n := len(meses)
	deAnterior, ateAnterior := somarMeses(f.De, -n), somarMeses(f.De, -1)
	temAnterior := deAnterior >= b.min

	res := Resultado{Filtros: f, Intervalo: [2]string{b.min, b.max}, Meses: meses}
	posicao := make(map[string]int, n)
	for i, m := range meses {
		posicao[m] = i
	}

	nomes := nomesDasSeries(f)
	indice := make(map[string]int, len(nomes))
	anteriores := make([]float64, len(nomes))
	for i, nome := range nomes {
		indice[nome] = i
		res.Series = append(res.Series, Serie{Nome: nome, Valores: make([]float64, n)})
	}

	porMes := make([]float64, n)
	var totalAnterior float64
	for _, l := range b.linhas {
		if (f.Regiao != "Todas" && l.regiao != f.Regiao) || (f.Categoria != "Todas" && l.categoria != f.Categoria) {
			continue
		}
		valor := l.receita
		if f.Metrica == "pedidos" {
			valor = l.pedidos
		}
		s := indice[nomeDaSerie(f, l)]
		if i, ok := posicao[l.mes]; ok {
			res.Series[s].Valores[i] += valor
			res.Series[s].Total += valor
			porMes[i] += valor
			res.Resumo.Receita += l.receita
			res.Resumo.Pedidos += l.pedidos
		} else if l.mes >= deAnterior && l.mes <= ateAnterior {
			anteriores[s] += valor
			totalAnterior += valor
		}
	}

	var total float64
	for i, v := range porMes {
		total += v
		if i == 0 || v > res.Resumo.MelhorMes.Valor {
			res.Resumo.MelhorMes = Ponto{meses[i], v}
		}
		if i == 0 || v < res.Resumo.PiorMes.Valor {
			res.Resumo.PiorMes = Ponto{meses[i], v}
		}
	}
	if res.Resumo.Pedidos > 0 {
		res.Resumo.TicketMedio = math.Round(res.Resumo.Receita / res.Resumo.Pedidos)
	}
	if temAnterior {
		res.Resumo.VariacaoPct = variacao(total, totalAnterior)
		for i := range res.Series {
			res.Series[i].VariacaoPct = variacao(res.Series[i].Total, anteriores[i])
		}
	}
	return res, nil
}

func (b *Base) normalizar(f Filtros) (Filtros, error) {
	f.Regiao = padrao(f.Regiao, "Todas")
	f.Categoria = padrao(f.Categoria, "Todas")
	f.Metrica = padrao(f.Metrica, "receita")
	f.Quebra = padrao(f.Quebra, "nenhuma")
	f.Ate = padrao(f.Ate, b.max)

	for _, c := range []struct {
		nome, valor string
		opcoes      []string
	}{
		{"regiao", f.Regiao, append([]string{"Todas"}, Regioes...)},
		{"categoria", f.Categoria, append([]string{"Todas"}, Categorias...)},
		{"metrica", f.Metrica, metricas},
		{"quebra", f.Quebra, quebras},
	} {
		if !slices.Contains(c.opcoes, c.valor) {
			return f, fmt.Errorf("%w: %s deve ser um de: %s", ErrFiltro, c.nome, strings.Join(c.opcoes, ", "))
		}
	}
	if _, err := time.Parse(formatoMes, f.Ate); err != nil {
		return f, fmt.Errorf("%w: ate deve estar no formato AAAA-MM", ErrFiltro)
	}
	if f.De == "" {
		f.De = max(somarMeses(f.Ate, -11), b.min)
	}
	if _, err := time.Parse(formatoMes, f.De); err != nil {
		return f, fmt.Errorf("%w: de deve estar no formato AAAA-MM", ErrFiltro)
	}
	if f.De > f.Ate {
		return f, fmt.Errorf("%w: o mês inicial (%s) vem depois do final (%s)", ErrFiltro, f.De, f.Ate)
	}
	if f.De < b.min || f.Ate > b.max {
		return f, fmt.Errorf("%w: há dados apenas de %s a %s", ErrFiltro, b.min, b.max)
	}
	return f, nil
}

func nomesDasSeries(f Filtros) []string {
	switch {
	case f.Quebra == "regiao" && f.Regiao == "Todas":
		return Regioes
	case f.Quebra == "regiao":
		return []string{f.Regiao}
	case f.Quebra == "categoria" && f.Categoria == "Todas":
		return Categorias
	case f.Quebra == "categoria":
		return []string{f.Categoria}
	}
	return []string{"Total"}
}

func nomeDaSerie(f Filtros, l linha) string {
	switch f.Quebra {
	case "regiao":
		return l.regiao
	case "categoria":
		return l.categoria
	}
	return "Total"
}

func variacao(atual, anterior float64) *float64 {
	if anterior == 0 {
		return nil
	}
	v := math.Round((atual/anterior-1)*1000) / 10
	return &v
}

func mesesEntre(de, ate string) []string {
	var out []string
	for m := de; m <= ate; m = somarMeses(m, 1) {
		out = append(out, m)
	}
	return out
}

func somarMeses(mes string, n int) string {
	t, _ := time.Parse(formatoMes, mes)
	return t.AddDate(0, n, 0).Format(formatoMes)
}

func padrao(v, d string) string {
	if v == "" {
		return d
	}
	return v
}
