# Manual do super administrador

Meu Personal Crono · versão 1.0 · 16 de dezembro de 2026

## Acesso inicial

Abra `https://crono.meupersonalmais.com.br/login` e entre com o e-mail e a senha definidos pelo responsável pela implantação. O primeiro super administrador é criado pelas variáveis `ADMIN_EMAIL`, `ADMIN_PASSWORD` e, opcionalmente, `ADMIN_NAME`, somente quando o banco está vazio. A senha precisa ter pelo menos 12 caracteres. Não existe senha de demonstração.

Guarde os acessos em um gerenciador de senhas. Use uma conta pessoal para cada operador. Nunca reutilize a senha do servidor, GitHub ou CapRover como senha da aplicação.

O super administrador administra todos os eventos, a base compartilhada de atletas, as contas de acesso, a auditoria e os backups. Um gerente vê apenas os eventos atribuídos a sua conta e os atletas inscritos nesses eventos. As permissões são verificadas na API, inclusive em URLs digitadas diretamente.

## Criar e preparar um evento

1. Abra **Eventos** e escolha **Novo evento**.
2. Preencha nome, identificador da URL, data, local, descrição e distância. O identificador aceita letras minúsculas, números e hífens; por exemplo, `corrida-da-cidade-2027`.
3. Mantenha o evento em rascunho enquanto revisa os dados. Abra as inscrições e escolha o estado público quando o conteúdo estiver pronto.
4. Cadastre as categorias do evento, informando nome, sexo e idades mínima e máxima, ambas inclusivas.
5. Revise a página pública em `/eventos/identificador-do-evento` antes de divulgar o endereço.

As categorias pertencem ao evento. É possível usar faixas de um, cinco ou dez anos: por exemplo, F 20–24, F 25–29, M 20–29. A idade é calculada na data do evento. Evite faixas sobrepostas com o mesmo sexo; categorias abertas podem ser utilizadas deliberadamente. Defina antecipadamente a regra esportiva para atletas que poderiam participar de mais de uma categoria.

Uma imagem de capa pode ser uma URL HTTPS ou asset local. Use imagens otimizadas em WebP ou AVIF. Não coloque documentos pessoais no banner. O site possui páginas de privacidade e termos; preencha os contatos efetivos do organizador e revise o regulamento específico da prova.

## Atletas, inscrições, número e tag

A base de atletas é compartilhada entre os eventos. A inscrição é sempre individual por evento. CPF, nome completo, WhatsApp, e-mail, nascimento, sexo e equipe são obrigatórios. Para atleta sem equipe, use uma identificação consistente, como **Avulso**. A categoria válida é escolhida na inscrição de cada evento.

O CPF passa por validação matemática e evita duplicidade na base. Essa validação não comprova identidade. Confira o documento na retirada do kit conforme o procedimento do organizador, sem armazenar fotografia do documento se não houver necessidade definida.

1. Cadastre ou localize o atleta.
2. Selecione o evento e a categoria compatível com idade e sexo.
3. Atribua o número de peito e o EPC completo da tag. Preserve todos os dígitos, inclusive zeros iniciais.
4. Confira número, nome e tag com o atleta; faça uma leitura de teste.
5. Use uma tag única por atleta dentro do evento. A mesma base de atletas pode participar de diversos eventos.

O formulário público pede consentimento para o tratamento informado na política. As listagens públicas e os resultados não mostram CPF, e-mail, WhatsApp, nascimento nem o EPC da tag. O nome, equipe, número e categoria são utilizados na identificação esportiva pública.

## Usuários e gerentes

Em **Usuários**, crie uma conta por pessoa. Para gerente, selecione o papel `event_manager` e atribua somente os eventos sob sua responsabilidade. Para acesso global, utilize `super_admin` somente quando indispensável.

Uma alteração de papel ou escopo não depende de controles do navegador: o servidor consulta a conta em cada requisição. Desative a conta quando o acesso terminar. Sessões expiradas exigem novo login. Não exclua a última conta de administração operacional.

## Conectar o middleware RFID

O middleware EGIX possui histórico próprio e uma API local. A aplicação lê esse histórico e grava os dados no seu banco. O middleware continua responsável por antenas, filtros físicos e armazenamento embarcado.

Antes de configurar, obtenha do equipamento:

- URL HTTPS do painel na rede da prova, por exemplo `https://10.0.0.5`.
- Token de **consumidor** exclusivo para este sistema e o nome desse consumidor.
- Certificado PEM confiável do middleware. Confira a impressão digital SHA-256 diretamente na tela **Sistema** do equipamento.
- Identificação estável da caixa, leitor e antena ou ponto de chegada.

Esses dados não estavam nos documentos fornecidos. A compra dos equipamentos não define automaticamente o endereço de rede nem o token.

O administrador da infraestrutura precisa autorizar o destino em `EGIX_ALLOWED_HOSTS`, com host e porta exatos, por exemplo `10.0.0.5:443`. No painel, abra a integração do evento, informe conexão, token, nome do consumidor e identificador da caixa. Cole o certificado quando o middleware usa certificado próprio. O token é cifrado no banco e não volta nas respostas da API.

Use um consumidor dedicado com retenção habilitada, se disponível. No painel EGIX, crie o consumidor `personalcrono` e guarde o token retornado. A criação começa no cursor atual do middleware, mas o conector utiliza seu cursor explícito e o início do dia do evento para a consulta histórica. Leituras já removidas do equipamento não podem ser recuperadas por esta aplicação.

Clique **Consultar agora**, confira as primeiras leituras e depois **Iniciar coleta**. O intervalo padrão é de dois segundos; o histórico pendente é processado em páginas. O estado da conexão mostra o cursor, a última consulta e os erros. **Pausar coleta** interrompe novas consultas sem apagar os dados já gravados.

Uma falha de rede preserva o cursor. A retomada consulta o histórico restante e deduplica pela combinação equipamento/seq dentro do evento. O cursor e as leituras são confirmados na mesma transação, antes do `ack` remoto. Um erro de confirmação informa que os dados já foram salvos e repete a confirmação posteriormente.

O servidor na internet normalmente não consegue alcançar um IP privado da rede da prova. Execute a estação local na mesma rede do middleware para operar sem internet. Não publique o painel RFID diretamente na internet e não desative a verificação TLS para contornar erro de certificado.

## Definir a regra de cronometragem

Cadastre o horário de largada com fuso explícito, por exemplo `2027-01-10T07:00:00-03:00`. Leituras são armazenadas em UTC com milissegundos. Confira o relógio do equipamento e do computador antes da prova; o horário do sensor é a referência da passagem.

- **Tempo bruto / gun:** contado a partir do horário oficial de largada.
- **Tempo líquido / chip:** requer ponto de largada e chegada separados e corretamente identificados.
- **Identificação de ponto:** o conector grava leitor e antena como `readerId:antenna`, por exemplo `1:2`. Use exatamente esse valor nos campos de leitor de largada/chegada do evento.
- **Intervalo mínimo:** configure o intervalo entre passagens para reduzir leituras repetidas. O padrão de dez segundos precisa ser ajustado à modalidade e ao desenho físico da prova.

Configure o ponto de chegada explicitamente. Um único leitor com quatro antenas pode atender pontos diferentes; antena de largada não deve ser interpretada como chegada. O filtro opcional de antena do conector limita a coleta; não utilize um filtro que descarte a largada quando precisar do tempo líquido. Faça o ensaio completo com os mesmos leitores, antenas, tags e configuração da prova.

A primeira versão atende provas com largada e chegada e classificação por evento/categoria/sexo. Circuitos de múltiplas voltas, controles intermediários obrigatórios, ondas com largadas diferentes, revezamentos e regras de federação exigem modelagem e homologação adicionais antes de uso oficial.

## Acompanhar, revisar e publicar resultados

Durante a prova, acompanhe leituras recentes, tags não vinculadas e a classificação provisória no painel. As leituras originais são preservadas. Para uma alteração manual, informe a inscrição, o estado esportivo e a justificativa. Os estados incluem concluído, não largou, não concluiu e desclassificado.

Antes da publicação:

1. Confira horário de largada, leitor e antena corretos, fusos e intervalo mínimo.
2. Resolva tags sem inscrição, tags atribuídas incorretamente, chegadas ausentes e passagens duplicadas.
3. Confira os primeiros colocados geral, por sexo e categoria.
4. Revise os ajustes manuais e as justificativas.
5. Escolha **Aprovar**, com uma justificativa de revisão.
6. Escolha **Publicar** para disponibilizar a versão aprovada no site do evento.

A aprovação cria uma fotografia da classificação. A publicação exige que a classificação atual corresponda à versão aprovada; se os dados mudarem, uma nova revisão é necessária. O site público mostra somente a fotografia efetivamente publicada. Coleta em tempo real não publica resultados por conta própria.

Uma versão já publicada permanece estável quando novas leituras chegam. Para corrigir resultados públicos, revise novamente, aprove uma nova revisão e publique essa revisão. Não trate uma classificação provisória como resultado oficial.

## Operação sem internet

Leia também [o procedimento de campo](OPERACAO_OFFLINE.md). A estação local executa a aplicação completa com SQLite na porta 80, junto à rede dos leitores. Ela deve ser instalada e preparada enquanto há internet.

A instalação PWA e o cache do navegador ajudam a abrir a interface, mas não substituem o banco local e a conexão com o middleware. Sem servidor local, não há garantia de captura RFID nem cadastro administrativo persistente offline.

Exporte o pacote do evento na nuvem e importe na estação local antes da prova. Esse arquivo contém dados pessoais e deve ser protegido. Mantenha uma única estação como autoridade operacional durante o período offline; não altere simultaneamente os mesmos cadastros na nuvem e no campo. Ao reconectar, exporte o pacote local e importe/sincronize no ambiente central conforme os controles do painel. As leituras utilizam identificadores idempotentes. Os resultados continuam sujeitos a revisão e aprovação na nuvem.

As configurações de conexão RFID e as credenciais de usuários não devem circular em pacotes de evento. Guarde backups criptografados separadamente.

## Segurança, backups e restauração

Em **Backups**, confira se há uma cópia recente e ausência de erro. A aplicação cria uma cópia criptografada ao iniciar quando necessário e a cada seis horas, por padrão. A retenção padrão é de 14 dias. O super administrador pode gerar uma cópia imediatamente e baixar o arquivo `.crono.enc`.

O backup inclui cadastros, inscrições, leituras, ajustes, versões publicadas, auditoria e configuração cifrada do conector. Sessões de acesso são excluídas. O arquivo é cifrado com `BACKUP_ENCRYPTION_KEY`; a credencial de integração exige também a `SECRET_KEY` original, ou o token deverá ser cadastrado novamente após a restauração.

Guarde as duas chaves fora do servidor e fora do repositório, em cofre controlado. Sem a chave de backup, os arquivos não podem ser recuperados. Uma cópia no mesmo servidor protege de erros lógicos, mas não protege contra perda do servidor; baixe cópias periodicamente para armazenamento externo independente, com controle de acesso e retenção definida.

Nesta instalação, a cópia externa para o computador preparado já está automatizada a cada seis horas e ao entrar no Windows, usando uma conta SFTP dedicada de leitura. O computador precisa estar ligado, conectado e com o usuário conectado. A retenção local é de 30 dias. Consulte `https://crono.meupersonalmais.com.br/docs/BACKUP_EXTERNO.md` para conferir o agendamento e a última execução.

O procedimento técnico está em [BACKUP_E_RECUPERACAO.md](BACKUP_E_RECUPERACAO.md). Restaure primeiro em um ambiente isolado, usando a mesma versão do código. O restaurador verifica versão, estrutura e integridade antes de inserir dados, exige banco vazio por padrão, invalida sessões e pausa os conectores. Faça um ensaio de restauração antes de cada evento importante.

## Auditoria e privacidade

O painel de auditoria registra ações administrativas, atribuições, alterações, revisão/publicação e operações de backup. Investigue horário, usuário, evento e justificativa em conjunto. Evite incluir dados sensíveis desnecessários no texto livre de justificativas.

Defina responsável pelo tratamento, finalidade, base legal, prazo de retenção, atendimento aos titulares e resposta a incidentes. O consentimento do formulário não elimina as demais obrigações do organizador. Pedidos de correção, acesso ou exclusão precisam considerar os registros esportivos e outras obrigações aplicáveis, com análise do responsável. Esta documentação orienta a operação técnica e não certifica conformidade jurídica.

Consulte os [materiais educativos da ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes) e revise os textos públicos com o responsável pela privacidade antes de abrir inscrições reais.

## Diagnóstico rápido

| Situação | Verificação |
| --- | --- |
| Login recusado | E-mail, senha, conta ativa e limite de tentativas; não compartilhe credenciais. |
| Middleware não conecta | Rede local, host/porta autorizados, DNS, certificado, token e consumidor correto. |
| HTTP 401/403 do EGIX | Token revogado/expirado, consumidor errado ou senha padrão do middleware ainda não alterada. |
| Tag não identifica atleta | EPC completo, zeros iniciais, inscrição no evento selecionado e vínculo único. |
| Tempo incorreto | Relógios, fuso da largada, `readerId:antenna`, ponto de chegada e modo bruto/líquido. |
| Publicação recusada | Nova leitura ou ajuste mudou a classificação; revise e aprove novamente. |
| Backup falhou | Chave válida, espaço livre, permissões e volume persistente. Confira `/api/backups/status`. |
| Internet caiu | Continue na estação local previamente preparada; preserve os dados e sincronize ao reconectar. |

## Checklist da prova

- Na véspera: banco e backup restaurável, pacote local, listas/tags, categorias, permissões, regulamento, contatos e clocks revisados.
- Antes da largada: energia e rede, leitura de cada antena, EPC real, relógio UTC, largada oficial e captura em andamento.
- Durante: última consulta recente, armazenamento disponível, leituras desconhecidas, logs do middleware e backup local.
- Depois: coleta estabilizada, ajustes justificados, classificação revisada, aprovação, publicação e cópia externa.
- Encerramento: desativar acessos temporários, guardar material com acesso restrito e aplicar a retenção definida pelo organizador.
