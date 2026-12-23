// Package servidor expõe a API HTTP usada pela tela.
package servidor

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"
	_ "time/tzdata"

	"poc/api/internal/propostas"
	"poc/api/internal/vendas"
)

type Repositorio interface {
	Criar(context.Context, propostas.Dados) (propostas.Proposta, error)
	Recentes(context.Context, int32) ([]propostas.Proposta, error)
}

type Servidor struct {
	Vendas    *vendas.Base
	Propostas Repositorio
	Chat      http.Handler
}

func (s *Servidor) Rotas() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		responder(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /api/vendas", s.vendas)
	mux.HandleFunc("GET /api/propostas", s.listarPropostas)
	mux.HandleFunc("POST /api/propostas", s.criarProposta)
	mux.Handle("POST /api/chat", s.Chat)
	return mux
}

func (s *Servidor) vendas(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	res, err := s.Vendas.Consultar(vendas.Filtros{
		De: q.Get("de"), Ate: q.Get("ate"), Regiao: q.Get("regiao"),
		Categoria: q.Get("categoria"), Metrica: q.Get("metrica"), Quebra: q.Get("quebra"),
	})
	if errors.Is(err, vendas.ErrFiltro) {
		responder(w, http.StatusBadRequest, map[string]string{"erro": err.Error()})
		return
	}
	if err != nil {
		interno(w, err)
		return
	}
	responder(w, http.StatusOK, res)
}

func (s *Servidor) listarPropostas(w http.ResponseWriter, r *http.Request) {
	lista, err := s.Propostas.Recentes(r.Context(), 10)
	if err != nil {
		interno(w, err)
		return
	}
	responder(w, http.StatusOK, lista)
}

func (s *Servidor) criarProposta(w http.ResponseWriter, r *http.Request) {
	var d propostas.Dados
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&d); err != nil {
		responder(w, http.StatusBadRequest, map[string]string{"erro": "Dados da proposta inválidos."})
		return
	}
	if erros := d.Validar(agoraNoBrasil()); len(erros) > 0 {
		responder(w, http.StatusUnprocessableEntity, map[string]any{"erro": "Revise os campos.", "campos": erros})
		return
	}
	p, err := s.Propostas.Criar(r.Context(), d)
	if err != nil {
		interno(w, err)
		return
	}
	responder(w, http.StatusCreated, p)
}

func agoraNoBrasil() time.Time {
	local, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return time.Now()
	}
	return time.Now().In(local)
}

func interno(w http.ResponseWriter, err error) {
	slog.Error("erro interno", "erro", err)
	responder(w, http.StatusInternalServerError, map[string]string{"erro": "Algo falhou do nosso lado. Tente de novo."})
}

func responder(w http.ResponseWriter, status int, corpo any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(corpo)
}
