# Meu Personal Crono

Instale no celular em `https://crono.meupersonalmais.com.br/instalar`. O Android usa a confirmação nativa quando disponível; iPhone e iPad recebem o guia de instalação pelo Safari. Veja [instalação PWA e limites offline](docs/PWA.md).

Gestão de corridas, inscrições e cronometragem RFID com operação local sem internet e publicação revisada de resultados.

## Componentes

- Interface React e TypeScript com páginas públicas por evento e painel em português.
- API FastAPI com sessões protegidas, permissões por evento e histórico de auditoria.
- PostgreSQL na nuvem; SQLite na estação local da prova.
- Adaptador EGIX de consulta incremental, cursor persistido e confirmação após gravação.
- Resultados com tempo bruto/líquido, classificação geral e por categoria, revisão e publicação em etapas distintas.
- Backups criptografados e restauração por ferramenta administrativa.

Nenhum dado de demonstração ou senha padrão é criado. O primeiro administrador é configurado por variáveis de ambiente.

## Executar localmente

Requisitos: Node.js 24, pnpm, Python 3.11 ou superior. Para Docker, use Docker Compose.

```powershell
Copy-Item .env.example .env
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
pnpm install --frozen-lockfile
pnpm build
```

Preencha `.env` com `ADMIN_EMAIL`, `ADMIN_PASSWORD` de pelo menos 12 caracteres e chaves de criptografia próprias. Para gerar uma chave Fernet:

```powershell
.venv/Scripts/python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Gere chaves distintas para a integração e para os backups. Nunca envie `.env` ao GitHub.

```powershell
./scripts/start-local.ps1
```

Acesse `http://localhost` e `http://localhost/login`. O servidor usa a porta 80. O script local escuta apenas no próprio computador. Para usar outros computadores na rede da prova, configure a interface de rede e o firewall com o administrador, preferencialmente com HTTPS na LAN. Não exponha a estação local diretamente à internet.

## Operação offline

O aplicativo no navegador sozinho não coleta do leitor quando o computador está desligado ou sem servidor local. Antes da prova, instale a aplicação e suas dependências, gere o build e importe o pacote do evento na estação local. O middleware, o leitor e a estação devem estar na mesma rede, mesmo sem acesso à internet.

Use o painel local para inscrições, tags, coleta, correções e conferência. Ao reconectar, exporte o pacote local e use a sincronização do evento no painel online. Leituras são deduplicadas. Divergências são rejeitadas para revisão; aprovação e publicação não são transportadas automaticamente. A versão pública continua mostrando a última classificação efetivamente publicada.

O cache PWA mantém os arquivos da interface disponíveis após a primeira visita. Os dados e resultados sem internet são servidos pelo banco da estação local. APIs, informações privadas e sessões não são armazenadas no cache do service worker. Pacotes de evento contêm dados pessoais: transporte-os apenas entre computadores autorizados e remova as cópias após uso.

## Integração EGIX

Consulte o [manual do super administrador](docs/SUPER_ADMIN.md) e a [documentação oficial do equipamento](https://ajuda-agente.egix.com.br/integracao/api-de-consulta).

A integração precisa do endereço do middleware, token de consumidor, nome do consumidor e certificado TLS confiável. O host e a porta precisam estar explicitamente autorizados em `EGIX_ALLOWED_HOSTS`. Os pontos de cronometragem usam o identificador `leitor:antena`, por exemplo `1:1`.

Valide relógio, sincronização UTC, EPC real da etiqueta, sentido de passagem e posicionamento das antenas em uma prova controlada antes de uma corrida oficial. O software não substitui a homologação do conjunto físico de cronometragem.

## Produção e CapRover

O `captain-definition` usa o `Dockerfile` com build separado da interface e execução Python com usuário sem privilégios. Porta HTTP do contêiner: **80**. Utilize uma única instância da API enquanto os workers de coleta e backup forem executados dentro do processo.

1. Crie um PostgreSQL exclusivo e persistente, acessível somente na rede interna do CapRover.
2. Configure `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `COOKIE_SECURE=true`, `APP_ORIGIN=https://crono.meupersonalmais.com.br`, `EGIX_SECRET_KEY`, `BACKUP_ENCRYPTION_KEY` e `BACKUP_DIR=/data/backups`.
3. Monte um volume persistente em `/data`, preservando as permissões do UID 10001.
4. Publique o repositório, conecte `meupersonal-crono` ao branch `main` e faça o build.
5. Adicione o domínio `crono.meupersonalmais.com.br`, emita HTTPS e force o redirecionamento.
6. Verifique `/api/health`, login, cadastro de evento, inscrição, leitores e ciclo aprovar/publicar.
7. Execute um backup, baixe uma cópia fora do servidor e valide a restauração em um banco isolado.

Backups no mesmo servidor protegem contra alguns erros operacionais. Mantenha também cópia externa com acesso restrito e preserve as chaves separadamente. Sem a chave, o arquivo criptografado não pode ser restaurado.

A instalação deste projeto possui [cópia externa automatizada](docs/BACKUP_EXTERNO.md) para o computador preparado, com conta SFTP de leitura exclusiva, chave própria e retenção local de 30 dias. Ela precisa do computador ligado e com o usuário conectado. A [estação local](docs/ESTACAO_LOCAL.md) pode ser iniciada por `Iniciar Meu Personal Crono.cmd`.

## Verificação

```powershell
pnpm build
python -m pytest -q
docker build -t personalcrono:local .
```

O pipeline de CI verifica a compilação TypeScript, testes de domínio/API e criação da imagem Docker. Alterações de esquema devem receber migrações explícitas antes de modificar bancos já em uso; `create_all` inicializa uma instalação nova e não migra colunas existentes.

## Rotas

| Rota | Uso |
| --- | --- |
| `/` | Agenda pública |
| `/eventos/:slug` | Landing page, inscrição, inscritos e resultados |
| `/login` | Acesso administrativo |
| `/admin` | Painel de operação |
| `/privacidade` | Política de privacidade |
| `/termos` | Termos de uso |
| `/contato` | Contato com a organização |
| `/api/health` | Verificação de disponibilidade do banco e da API |

Leia os procedimentos e limites operacionais em `docs/` antes da primeira prova.
