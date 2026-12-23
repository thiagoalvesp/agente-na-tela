package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/s3"

	"poc/api/internal/chat"
	"poc/api/internal/propostas"
	"poc/api/internal/servidor"
	"poc/api/internal/vendas"
)

func main() {
	// A imagem final não tem shell; o próprio binário serve de healthcheck.
	if len(os.Args) > 1 && os.Args[1] == "-health" {
		resp, err := http.Get("http://127.0.0.1:8080/healthz")
		if err != nil || resp.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		return
	}
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := executar(); err != nil {
		slog.Error("encerrado com erro", "erro", err)
		os.Exit(1)
	}
}

func executar() error {
	ctx, parar := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer parar()

	// AWS_ENDPOINT_URL aponta o SDK para o emulador; na AWS ela não existe.
	cfg, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		return fmt.Errorf("config aws: %w", err)
	}
	base, err := carregarVendas(ctx, s3.NewFromConfig(cfg, func(o *s3.Options) {
		o.UsePathStyle = os.Getenv("S3_PATH_STYLE") == "true"
	}))
	if err != nil {
		return err
	}

	s := &servidor.Servidor{
		Vendas:    base,
		Propostas: &propostas.Repositorio{Cliente: dynamodb.NewFromConfig(cfg), Tabela: os.Getenv("TABELA_PROPOSTAS")},
		Chat:      chat.Proxy(os.Getenv("AGENTE_URL"), &http.Client{}),
	}
	srv := &http.Server{
		Addr:              ":8080",
		Handler:           s.Rotas(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second, // o chat remove este limite para o streaming
	}
	erros := make(chan error, 1)
	go func() { erros <- srv.ListenAndServe() }()
	slog.Info("api no ar", "endereco", srv.Addr)

	select {
	case err := <-erros:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
	}
	fim, cancelar := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelar()
	return srv.Shutdown(fim)
}

func carregarVendas(ctx context.Context, cliente *s3.Client) (*vendas.Base, error) {
	bucket, chave := os.Getenv("BUCKET_DADOS"), os.Getenv("CHAVE_VENDAS")
	ctx, cancelar := context.WithTimeout(ctx, 20*time.Second)
	defer cancelar()
	obj, err := cliente.GetObject(ctx, &s3.GetObjectInput{Bucket: &bucket, Key: &chave})
	if err != nil {
		return nil, fmt.Errorf("baixar s3://%s/%s: %w", bucket, chave, err)
	}
	defer obj.Body.Close()
	return vendas.Carregar(obj.Body)
}
