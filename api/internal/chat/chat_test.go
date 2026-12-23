package chat

import (
	"bufio"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// O primeiro evento precisa chegar ao navegador antes de o agente terminar.
func TestProxyEntregaEventosSemEsperarOFim(t *testing.T) {
	liberar := make(chan struct{})
	agente := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "event: token\ndata: {\"text\":\"oi\"}\n\n")
		w.(http.Flusher).Flush()
		<-liberar
		fmt.Fprint(w, "event: done\ndata: {}\n\n")
	}))
	defer agente.Close()
	api := httptest.NewServer(Proxy(agente.URL, http.DefaultClient))
	defer api.Close()

	resp, err := http.Post(api.URL, "application/json", strings.NewReader(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	linhas := make(chan string)
	go func() {
		s := bufio.NewScanner(resp.Body)
		for s.Scan() {
			linhas <- s.Text()
		}
		close(linhas)
	}()
	select {
	case l := <-linhas:
		if l != "event: token" {
			t.Errorf("primeira linha = %q", l)
		}
	case <-time.After(3 * time.Second):
		t.Error("o proxy segurou o evento")
	}
	close(liberar)
	resto := ""
	for l := range linhas {
		resto += l + "\n"
	}
	if !strings.Contains(resto, "event: done") {
		t.Errorf("faltou o fim: %q", resto)
	}
}

func TestProxyRecusaEntradaRuimEAgenteForaDoAr(t *testing.T) {
	h := Proxy("http://127.0.0.1:1", http.DefaultClient)
	for corpo, esperado := range map[string]int{
		"{":  http.StatusBadRequest,
		"{}": http.StatusBadGateway,
		`"` + strings.Repeat("a", limiteCorpo) + `"`: http.StatusRequestEntityTooLarge,
	} {
		w := httptest.NewRecorder()
		h(w, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(corpo)))
		if w.Code != esperado {
			t.Errorf("corpo de %d bytes: status %d, esperava %d", len(corpo), w.Code, esperado)
		}
	}
}
