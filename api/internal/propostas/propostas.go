// Package propostas valida e grava as propostas comerciais no DynamoDB.
package propostas

import (
	"context"
	"crypto/rand"
	"fmt"
	"net/mail"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"poc/api/internal/vendas"
)

const particao = "PROPOSTA"

var prioridades = []string{"baixa", "normal", "alta"}

type Dados struct {
	Cliente     string  `json:"cliente" dynamodbav:"cliente"`
	Email       string  `json:"email" dynamodbav:"email"`
	Regiao      string  `json:"regiao" dynamodbav:"regiao"`
	Categoria   string  `json:"categoria" dynamodbav:"categoria"`
	Valor       float64 `json:"valor" dynamodbav:"valor"`
	Desconto    float64 `json:"desconto" dynamodbav:"desconto"`
	Entrega     string  `json:"entrega" dynamodbav:"entrega"`
	Prioridade  string  `json:"prioridade" dynamodbav:"prioridade"`
	Observacoes string  `json:"observacoes" dynamodbav:"observacoes"`
}

type Proposta struct {
	Dados
	ID       string `json:"id" dynamodbav:"id"`
	CriadoEm string `json:"criado_em" dynamodbav:"criado_em"`
}

// Validar devolve um erro por campo. A tela tem as mesmas regras, mas quem
// decide é o servidor: o navegador (e o agente) não são confiáveis.
func (d Dados) Validar(hoje time.Time) map[string]string {
	erros := map[string]string{}
	if n := utf8.RuneCountInString(strings.TrimSpace(d.Cliente)); n < 2 || n > 120 {
		erros["cliente"] = "Informe o nome do cliente (2 a 120 caracteres)."
	}
	if end, err := mail.ParseAddress(d.Email); err != nil || end.Address != d.Email {
		erros["email"] = "Informe um e-mail válido."
	}
	if !slices.Contains(vendas.Regioes, d.Regiao) {
		erros["regiao"] = "Escolha uma região."
	}
	if !slices.Contains(vendas.Categorias, d.Categoria) {
		erros["categoria"] = "Escolha uma categoria."
	}
	if !(d.Valor > 0 && d.Valor <= 10_000_000) {
		erros["valor"] = "O valor deve ser maior que zero e até R$ 10 milhões."
	}
	if !(d.Desconto >= 0 && d.Desconto <= 30) {
		erros["desconto"] = "O desconto vai de 0% a 30%."
	}
	if _, err := time.Parse(time.DateOnly, d.Entrega); err != nil || d.Entrega < hoje.Format(time.DateOnly) {
		erros["entrega"] = "A entrega não pode ser no passado."
	}
	if !slices.Contains(prioridades, d.Prioridade) {
		erros["prioridade"] = "Escolha a prioridade."
	}
	if utf8.RuneCountInString(d.Observacoes) > 500 {
		erros["observacoes"] = "Use no máximo 500 caracteres."
	}
	return erros
}

type Repositorio struct {
	Cliente *dynamodb.Client
	Tabela  string
}

func (r *Repositorio) Criar(ctx context.Context, d Dados) (Proposta, error) {
	agora := time.Now().UTC()
	p := Proposta{Dados: d, ID: "P-" + rand.Text()[:8], CriadoEm: agora.Format(time.RFC3339)}
	item, err := attributevalue.MarshalMap(p)
	if err != nil {
		return p, fmt.Errorf("serializar proposta: %w", err)
	}
	item["pk"] = &types.AttributeValueMemberS{Value: particao}
	item["sk"] = &types.AttributeValueMemberS{Value: agora.Format("2006-01-02T15:04:05.000Z") + "#" + p.ID}
	_, err = r.Cliente.PutItem(ctx, &dynamodb.PutItemInput{TableName: &r.Tabela, Item: item})
	if err != nil {
		return p, fmt.Errorf("gravar proposta: %w", err)
	}
	return p, nil
}

// Recentes lista as últimas propostas, da mais nova para a mais antiga.
func (r *Repositorio) Recentes(ctx context.Context, limite int32) ([]Proposta, error) {
	out, err := r.Cliente.Query(ctx, &dynamodb.QueryInput{
		TableName:                 &r.Tabela,
		KeyConditionExpression:    aws.String("pk = :pk"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": &types.AttributeValueMemberS{Value: particao}},
		ScanIndexForward:          aws.Bool(false),
		Limit:                     &limite,
	})
	if err != nil {
		return nil, fmt.Errorf("listar propostas: %w", err)
	}
	propostas := []Proposta{}
	if err := attributevalue.UnmarshalListOfMaps(out.Items, &propostas); err != nil {
		return nil, fmt.Errorf("ler propostas: %w", err)
	}
	return propostas, nil
}
