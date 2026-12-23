package propostas

import (
	"testing"
	"time"
)

func valida() Dados {
	return Dados{Cliente: "Acme", Email: "compras@acme.com", Regiao: "Sul", Categoria: "Serviços",
		Valor: 50000, Desconto: 10, Entrega: "2026-12-20", Prioridade: "alta"}
}

func TestValidar(t *testing.T) {
	hoje := time.Date(2026, 12, 20, 15, 0, 0, 0, time.UTC)
	if e := valida().Validar(hoje); len(e) != 0 {
		t.Fatalf("proposta válida recusada: %v", e)
	}
	casos := map[string]func(*Dados){
		"cliente":    func(d *Dados) { d.Cliente = " " },
		"email":      func(d *Dados) { d.Email = "Acme <compras@acme.com>" },
		"regiao":     func(d *Dados) { d.Regiao = "Todas" },
		"categoria":  func(d *Dados) { d.Categoria = "" },
		"valor":      func(d *Dados) { d.Valor = 0 },
		"desconto":   func(d *Dados) { d.Desconto = 31 },
		"entrega":    func(d *Dados) { d.Entrega = "2026-12-19" },
		"prioridade": func(d *Dados) { d.Prioridade = "urgente" },
	}
	for campo, quebrar := range casos {
		d := valida()
		quebrar(&d)
		if e := d.Validar(hoje); len(e) != 1 || e[campo] == "" {
			t.Errorf("%s: erros = %v", campo, e)
		}
	}
}
