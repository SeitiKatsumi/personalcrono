# Contrato de integração EGIX

Fontes oficiais consultadas em 16/12/2026:

- [API de consulta](https://ajuda-agente.egix.com.br/integracao/api-de-consulta)
- [Formato das leituras](https://ajuda-agente.egix.com.br/integracao/formato-das-leituras)
- [Autenticação](https://ajuda-agente.egix.com.br/integracao/autenticacao)
- [Erros e limites](https://ajuda-agente.egix.com.br/integracao/erros-e-limites)

## Protocolo implementado

`GET {base_url}/api/v1/reads?after={cursor}&limit=1000` com `Authorization: Bearer {token}`. Filtros opcionais: `reader`, `antenna`; `from` é o início do dia do evento em America/Sao_Paulo, convertido para UTC. Não são abertas conexões de entrada no middleware nem utilizados os canais do painel administrativo.

Resposta documentada:

```json
{
  "reads": [{
    "seq": 120035,
    "readAt": "2026-12-04T15:00:01.250Z",
    "readerId": 1,
    "antenna": 2,
    "epc": "E28011700000020A1B2C3D4E",
    "rssi": -55.4,
    "count": 3
  }],
  "next": 120035,
  "lastSeq": 120410,
  "hasMore": true
}
```

O EPC vira `tag`; `readAt` vira timestamp UTC com milissegundos; leitor vira `readerId:antenna`. A chave externa é `egix:{device_id}:{seq}`. O JSON original fica em `raw_json`, inclusive campos futuros desconhecidos. `next` define a próxima consulta, inclusive quando os filtros deixam a página sem leituras.

O gravador usa uma transação para leituras e cursor. Depois do commit, confirma o consumidor em `POST /api/v1/consumers/{name}/ack` com `{"seq": cursor}` limitado ao `lastSeq` informado. Se o ack falha, o estado local continua salvo e a confirmação é repetida nas consultas seguintes. Erros de formato ou sequência não avançam o cursor. Um backlog é drenado em até dez páginas por ciclo, para não monopolizar o servidor.

O consumidor precisa pertencer à integração. O backend não cria automaticamente consumidores nem troca a senha do equipamento. O token deve ter escopo de consumidor e a senha padrão do middleware deve ter sido alterada pelo responsável.

## Segurança de rede

`EGIX_ALLOWED_HOSTS` contém destinos exatos `host:porta`, separados por vírgula. Vazio desabilita destinos. Redirecionamentos e proxies de ambiente são desabilitados. URLs com credenciais, caminhos, parâmetros ou fragmentos são recusadas. Endereços link-local, multicast e não especificados são recusados mesmo quando listados.

HTTPS verifica cadeia e hostname. Um certificado PEM próprio pode ser acrescentado à cadeia confiável após conferência da impressão digital SHA-256 no equipamento. Não existe opção de desativar TLS pelo painel. `EGIX_ALLOW_HTTP=true` é uma exceção de infraestrutura para ensaio local isolado e não deve ser usada em produção. Não autorize domínio que possa mudar de controle; a lista deve conter somente equipamentos sob administração da operação.

Tokens e certificado configurado são cifrados com Fernet, com chave derivada por SHA-256 da `EGIX_SECRET_KEY` ou, na ausência dela, `SECRET_KEY`. A chave precisa ter pelo menos 32 caracteres e deve permanecer estável. As respostas da API retornam apenas indicadores de presença, nunca token ou texto do certificado.

## Rotas do aplicativo

Todas exigem sessão e permissão para o evento:

| Método e rota | Operação |
| --- | --- |
| `GET /api/events/{id}/integration` | Estado e configuração sem segredos |
| `PUT /api/events/{id}/integration` | Configurar conexão, token opcional e certificado opcional |
| `POST /api/events/{id}/integration/start` | Habilitar coleta periódica |
| `POST /api/events/{id}/integration/stop` | Pausar coleta |
| `POST /api/events/{id}/integration/poll` | Consultar uma página imediatamente |

Corpo de configuração: `base_url`, `token`, `consumer_name`, `device_id`, `reader`, `antenna`, `poll_interval_seconds`, `ca_certificate`. `token` omitido ou vazio mantém o atual; `ca_certificate` omitido mantém, vazio remove a CA adicional. `reset_cursor=true` é exigido ao trocar a origem com histórico já processado. Pause a coleta antes de editar.

Execute uma única instância/worker coletor por banco. O bloqueio por evento evita consultas concorrentes dentro do processo. Múltiplas réplicas coletoras exigem eleição de líder ou bloqueio distribuído adicional; o deploy padrão usa uma réplica e um worker.

## Verificação

`python -m pytest integration/test_egix.py -q` verifica o payload oficial, milissegundos, fuso, preservação de campos, páginas filtradas, sequências inválidas e rejeição de destinos não autorizados. Testes unitários de protocolo não homologam alcance físico, interferência, posição de antenas, relógio do equipamento nem desempenho em uma largada real. Faça ensaio com os equipamentos antes do uso oficial.
