# openapi-audit

Independent demo, not affiliated with G5 IT (cliente não diz). / Demo independente, sem ligação com a G5 IT.

Lê um arquivo OpenAPI 3.x em JSON e lista problemas de contrato que costumam dar dor depois: operação sem `operationId`, rota pública sem querer, parâmetro de caminho não declarado, resposta de erro que ninguém descreveu. Node puro, sem dependências, cerca de 100 linhas de regras.

Fiz porque a vaga pede APIs REST com JWT/OAuth2 e OpenAPI. Em vez de dizer que sei, deixei uma ferramenta pequena que lê um contrato e mostra o que está frouxo.

## Como rodar

Precisa de Node 20 ou mais novo.

```bash
node src/cli.mjs examples/sample-billing-api.json
node src/cli.mjs examples/petstore-v3.json --json
node --test
```

O comando sai com código 1 se achar algum erro (`error`), 0 se só houver avisos, 2 se não conseguir ler o arquivo. Dá para usar como trava em CI.

## Regras

| Regra | Nível |
|---|---|
| `missing-operation-id`, `duplicate-operation-id` | warn, error |
| `no-security` (sem `security` global nem na operação; `security: []` conta como público de propósito) | warn |
| `undefined-security-scheme`, `unused-security-scheme` | error, info |
| `no-success-response`, `no-error-response`, `no-responses` | warn, warn, error |
| `undeclared-path-param` | error |
| `missing-summary` | info |

## Um achado real

`examples/petstore-v3.json` é uma cópia do contrato público do Swagger Petstore v3 (https://petstore3.swagger.io/api/v3/openapi.json), baixada em 2026-12-02. A ferramenta acha 19 operações e 10 delas sem nenhum requisito de segurança, incluindo `PUT /user/{username}` e `DELETE /user/{username}`. É um contrato de exemplo, feito para ensinar; o achado mostra o que a regra pega, não um defeito de produto.

`examples/sample-billing-api.json` é um contrato inventado, marcado como exemplo, com erros plantados (operationId repetido, esquema `oauth2` usado e nunca definido, parâmetro `{id}` sem declaração).

## What was tested

- 18 testes automáticos (`node --test`), todos offline: cada regra tem pelo menos um caso, mais o código de saída da CLI e a contagem do snapshot do Petstore.
- Rodei os 18 testes na minha máquina (Node 26). O workflow `.github/workflows/test.yml` roda os mesmos testes no GitHub Actions (Node 22).
- Rodei a CLI à mão nos dois exemplos e conferi a saída com o arquivo.

## What was not tested

- Só JSON. YAML não é lido (não quis puxar dependência).
- Não segui `$ref`. Parâmetros e respostas que vêm de `components` por referência não são resolvidos, então pode haver falso alarme em contratos que usam muito `$ref` para parâmetros.
- Não rodei em contratos grandes de verdade (milhares de rotas) nem em OpenAPI 3.1 com recursos novos.
- Não valida o contrato inteiro contra o esquema oficial do OpenAPI. É uma checagem de higiene, não um validador.
- Não testei em Windows.
