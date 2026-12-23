package servidor

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"poc/api/internal/propostas"
	"poc/api/internal/vendas"
)

type falso struct{ criadas []propostas.Dados }

func (f *falso) Criar(_ context.Context, d propostas.Dados) (propostas.Proposta, error) {
	f.criadas = append(f.criadas, d)
	return propostas.Proposta{Dados: d, ID: "P-1"}, nil
}
func (f *falso) Recentes(context.Context, int32) ([]propostas.Proposta, error) {
	return []propostas.Proposta{}, nil
}

func TestRotas(t *testing.T) {
	base, err := vendas.Carregar(strings.NewReader("mes,regiao,categoria,pedidos,receita\n2026-01,Sul,Software,1,100\n"))
	if err != nil {
		t.Fatal(err)
	}
	repo := &falso{}
	h := (&Servidor{Vendas: base, Propostas: repo, Chat: http.NotFoundHandler()}).Rotas()
	ok := `{"cliente":"Acme","email":"a@acme.com","regiao":"Sul","categoria":"Software","valor":10,"desconto":0,"entrega":"2999-01-01","prioridade":"normal","observacoes":""}`

	for _, c := range []struct {
		metodo, url, corpo string
		status             int
		contem             string
	}{
		{"GET", "/healthz", "", 200, "ok"},
		{"GET", "/api/vendas", "", 200, `"receita":100`},
		{"GET", "/api/vendas?regiao=Marte", "", 400, "Sudeste"},
		{"GET", "/api/propostas", "", 200, "[]"},
		{"POST", "/api/propostas", ok, 201, "P-1"},
		{"POST", "/api/propostas", `{"cliente":"Acme"}`, 422, "email"},
		{"POST", "/api/propostas", `{"admin":true}`, 400, "erro"},
	} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(c.metodo, c.url, strings.NewReader(c.corpo)))
		if w.Code != c.status || !strings.Contains(w.Body.String(), c.contem) {
			t.Errorf("%s %s: %d %s", c.metodo, c.url, w.Code, w.Body)
		}
	}
	if len(repo.criadas) != 1 {
		t.Errorf("criadas = %d", len(repo.criadas))
	}
}
