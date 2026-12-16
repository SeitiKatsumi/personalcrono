# Registro de implantação

Implantação inicial realizada em 16/12/2026.

- Site: `https://crono.meupersonalmais.com.br`.
- Painel: `https://crono.meupersonalmais.com.br/login`.
- CapRover: aplicação `meupersonal-crono`, uma instância, porta HTTP interna 80.
- PostgreSQL 17: serviço exclusivo `meupersonal-crono-db`, sem portas públicas e com volume persistente.
- Usuário da aplicação `crono_app` sem privilégios de superusuário, criação de banco, criação de papéis ou replicação.
- HTTPS obrigatório, cookie Secure/HttpOnly/SameSite e cabeçalhos de segurança ativos.
- Container da aplicação executa com UID 10001, limitado a 1 GiB de memória e duas CPUs.
- Volume `personalcrono-backups` montado em `/data`; backups cifrados a cada seis horas, retenção de 14 dias. Atualizações usam `stop-first` para evitar dois coletores ao mesmo tempo.

O app existente não tinha a opção de persistência nativa habilitada. Seu domínio e certificado foram preservados. O volume de backups e a fixação no nó foram configurados pelo recurso oficial **Service Update Override** do CapRover. Preserve esse campo nas futuras alterações do app. O PostgreSQL possui persistência nativa própria.

## Verificações executadas

- Build de produção e verificação TypeScript.
- Ruff sem erros e auditorias Python/pnpm sem vulnerabilidades conhecidas na data da implantação.
- 32 testes aprovados no GitHub Actions, incluindo PostgreSQL 17 e build da imagem Docker.
- Rotas públicas, assets, HTTPS/redirecionamento, login e cookie seguro verificados pelo domínio.
- Layouts conferidos em desktop, tablet e celular.
- Backup real da instalação baixado para este computador e restaurado em SQLite isolado, sem alterar o banco online.
- Benchmark isolado: mil inscrições e dez mil leituras, mediana de 251 ms para calcular a classificação, cinco consultas SQL. Esse resultado não representa homologação física ou teste de carga concorrente.

## Operação

A integração com o leitor aguarda o endereço, consumidor/token, certificado e mapeamento das antenas fornecidos pela equipe dos equipamentos. Os dados necessários estão em [solicitação ao fornecedor](SOLICITACAO_FORNECEDOR.md).

O evento de pista de 17/12 fica em rascunho, sem inscrições reais e com largada/pontos ainda por configurar. Consulte [estação local](ESTACAO_LOCAL.md) para usar o computador sem internet.

As chaves e os acessos não fazem parte do repositório. Há uma cópia local restrita em `.private/` e a configuração da estação em `.env`. Guarde as chaves em um local seguro separado dos backups. A cópia externa automática foi configurada neste computador, com uma conta SFTP exclusiva de leitura e retenção local de 30 dias. Ela executa a cada seis horas e ao entrar no Windows; depende do computador ligado, conectado e com este usuário conectado. Os backups do servidor continuam independentes. Consulte [cópia externa](BACKUP_EXTERNO.md).

Não execute deploys, restaurações ou alterações de categorias durante a bateria de cronometragem sem interromper e conferir a operação. Para recuperar dados, siga [backup e recuperação](BACKUP_E_RECUPERACAO.md).
