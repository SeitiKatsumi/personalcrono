# Mensagem para enviar ao fornecedor

Olá, pessoal! Amanhã, 17/12, vamos testar a integração do Meu Personal Crono com os equipamentos na pista de atletismo. Para aproveitarmos o encontro, conseguem preparar os itens abaixo?

**Acesso ao middleware EGIX**

- Endereço/IP completo, protocolo e porta da API na rede local.
- Token de consumidor, nome do consumidor e permissões para consultar leituras e confirmar recebimento.
- Certificado TLS em formato PEM e fingerprint SHA-256 para validar a conexão HTTPS.
- Versões do middleware e do firmware, além de um exemplo real da resposta da API.
- Confirmação do protocolo: `GET /api/v1/reads?after=...&limit=1000` e `POST /api/v1/consumers/{nome}/ack`, incluindo comportamento do cursor, retenção do histórico e recuperação após reinício.

**Equipamentos e rede**

- Leitor, antenas, cabos, fontes, suportes e extensões necessários.
- Roteador/rede local funcionando mesmo sem internet, com os dados de conexão; preferencialmente IP fixo ou reserva DHCP para o middleware.
- Identificação de cada leitor e porta de antena, indicando como separar largada e chegada.
- Pelo menos 10 tags para teste, com a lista dos EPCs completos e orientação de posicionamento no atleta.
- Informação sobre sensibilidade/potência, filtragem de leituras repetidas e precisão/resolução dos horários.

**Testes que precisamos realizar**

- Sincronização dos relógios e horários retornados em UTC com fuso explícito.
- Passagens individuais e simultâneas, em diferentes velocidades.
- Leituras repetidas, tags não vinculadas e possíveis falhas de leitura.
- Operação sem internet, interrupção da conexão e recuperação das leituras armazenadas.
- Definição de como distinguir largada, voltas intermediárias e chegada na pista.
- Comparação dos tempos com uma referência manual/vídeo e reinício controlado do leitor/middleware para conferir a preservação do histórico.

Vamos levar o notebook com o sistema. Precisamos de um técnico de vocês acompanhando a configuração e os testes. Confirmam também o horário, a disponibilidade de energia e se precisamos levar algum adaptador ou cabo específico?

---

## Preparação da equipe Meu Personal Crono

- Notebook com aplicação local instalada, dependências e build já disponíveis; carregador e bateria.
- Cópia do evento e das inscrições na estação local, backup criptografado e chave guardada separadamente.
- Evento de teste com percurso de uma volta e pontos de largada/chegada definidos. A classificação atual encerra no primeiro ponto de chegada válido, conforme a configuração; voltas intermediárias não devem ser usadas como chegada.
- EPC vinculado ao atleta e número de peito antes da passagem.
- Cabo Ethernet e adaptador USB/Ethernet, se necessário; extensão elétrica e roteador conforme acordo com o fornecedor.
- Verificação do relógio do notebook e do middleware antes de iniciar a bateria de testes.
- Registro de casos esperados e observados: individual, grupo, duplicata, tag desconhecida, queda de rede, retomada e funcionamento sem internet.
- Aprovar e publicar somente depois da conferência. Dados pessoais reais não são necessários para testar as leituras; mantenha o evento de validação identificado e restrito enquanto estiver configurando.
