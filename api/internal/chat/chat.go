// Package chat repassa a conversa do navegador ao agente, sem guardar estado.
// É o ponto certo para autenticação, cota por usuário e auditoria.
package chat

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"time"
)

const limiteCorpo = 256 << 10

func Proxy(agenteURL string, cliente *http.Client) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		corpo, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limiteCorpo))
		if err != nil {
			var grande *http.MaxBytesError
			if errors.As(err, &grande) {
				falha(w, http.StatusRequestEntityTooLarge, "Mensagem grande demais.")
				return
			}
			falha(w, http.StatusBadRequest, "Não foi possível ler a mensagem.")
			return
		}
		if !json.Valid(corpo) {
			falha(w, http.StatusBadRequest, "JSON inválido.")
			return
		}

		// O contexto da requisição cancela o agente quando o usuário clica em Parar.
		req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, agenteURL+"/chat", bytes.NewReader(corpo))
		if err != nil {
			falha(w, http.StatusInternalServerError, "Falha ao chamar o agente.")
			return
		}
		req.Header.Set("Content-Type", "application/json")
		resp, err := cliente.Do(req)
		if err != nil {
			if r.Context().Err() == nil {
				slog.Error("agente indisponível", "erro", err)
				falha(w, http.StatusBadGateway, "O agente está indisponível no momento.")
			}
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			detalhe, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
			slog.Error("agente recusou a chamada", "status", resp.StatusCode, "detalhe", string(detalhe))
			falha(w, http.StatusBadGateway, "O agente recusou a mensagem.")
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Accel-Buffering", "no")
		rc := http.NewResponseController(w)
		_ = rc.SetWriteDeadline(time.Time{})
		buf := make([]byte, 4096)
		for {
			n, err := resp.Body.Read(buf)
			if n > 0 {
				if _, e := w.Write(buf[:n]); e != nil {
					return
				}
				_ = rc.Flush()
			}
			if err != nil {
				return
			}
		}
	}
}

func falha(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"erro": msg})
}
