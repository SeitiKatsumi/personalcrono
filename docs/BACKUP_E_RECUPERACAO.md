# Backup, implantação e recuperação

## Banco e persistência

Produção usa PostgreSQL via `DATABASE_URL=postgresql+psycopg://...`. A estação local usa SQLite em `/data/crono.db`. Guarde `/data` em volume persistente; um contêiner sem volume perde backups quando é substituído. O backend atende na porta 80, atrás do HTTPS do CapRover no domínio configurado.

Use uma réplica e um worker para o coletor periódico. Proteja PostgreSQL na rede interna do Docker, sem porta pública. Configure `COOKIE_SECURE=true`, `APP_ORIGIN=https://crono.meupersonalmais.com.br`, senha forte do administrador e chaves externas ao Git. Configure `COOKIE_SECURE=false` somente na estação local HTTP. A política de proxy confiável deve corresponder ao CapRover; não exponha diretamente a porta administrativa do banco.

Variáveis de backup:

| Variável | Uso |
| --- | --- |
| `BACKUP_ENCRYPTION_KEY` | Chave Fernet exclusiva, obrigatória para gerar/restaurar cópias |
| `BACKUP_DIR` | Diretório persistente, padrão `./data/backups` |
| `BACKUP_INTERVAL_HOURS` | Intervalo, padrão 6 horas |
| `BACKUP_RETENTION_DAYS` | Retenção, padrão 14 dias |
| `SECRET_KEY` | Segredo persistente para credenciais de integração |

Gere chaves diferentes com `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Guarde em cofre e em cópia externa com acesso restrito. Nunca inclua chaves em `.env` versionado, em print de painel ou em tickets públicos.

## Conteúdo e consistência

O backup portátil possui formato `personalcrono.backup`, versão 1 e hash da estrutura de tabelas. É cifrado e autenticado por Fernet. Inclui todas as tabelas registradas, exceto sessões. O PostgreSQL usa uma transação `REPEATABLE READ` e `READ ONLY`; SQLite inicia explicitamente uma transação de leitura, permitindo uma fotografia consistente entre tabelas.

A gravação usa arquivo temporário, `fsync` e substituição atômica. A limpeza de retenção fica restrita a nomes de backup reconhecidos dentro do diretório resolvido, sem seguir links simbólicos. A última cópia criada permanece preservada. O processo agenda tentativas automaticamente e informa falhas no estado administrativo. Não há envio automático por e-mail ou para terceiros.

Essas cópias são geradas em memória; para bases muito grandes, acrescente backups nativos de PostgreSQL com streaming e recuperação point-in-time. O método portátil atende a migração entre SQLite e PostgreSQL para a mesma versão da aplicação, mas não substitui uma estratégia externa de recuperação de desastre.

## Backup manual

No painel, utilize o botão de backup e baixe o arquivo criptografado. Alternativamente, dentro do ambiente da aplicação:

```sh
python scripts/backup.py
```

Rotas de super administrador: `GET /api/backups/status`, `GET /api/backups`, `POST /api/backups` e `GET /api/backups/{arquivo}`. O download exige sessão e é registrado na auditoria. O nome do arquivo não contém dados de atletas.

Uma cópia no mesmo servidor não protege contra perda do disco, do host ou comprometimento da conta de infraestrutura. Copie regularmente para armazenamento externo criptografado, defina responsáveis e teste a recuperação. A entrega não configura automaticamente um provedor externo sem um destino autorizado.

## Restaurar em ambiente isolado

1. Separe o arquivo `.crono.enc`, a chave de backup e o commit da aplicação que o gerou.
2. Prepare uma instalação isolada com banco vazio e aplicação parada.
3. Configure `DATABASE_URL` do banco de destino e `BACKUP_ENCRYPTION_KEY` da origem.
4. Execute o comando abaixo antes de iniciar a aplicação:

```sh
python scripts/restore.py /caminho/arquivo.crono.enc
```

5. O restaurador valida autenticação criptográfica, formato, versão, estrutura e colunas. Insere todas as tabelas na ordem das dependências, numa transação. Um erro desfaz a operação.
6. Inicie a aplicação, autentique novamente e confira eventos, totais, tags, amostras de leituras e versões publicadas.
7. Restaure a `SECRET_KEY` original para decifrar as credenciais do coletor, ou cadastre um token novo.
8. Os conectores voltam **pausados**, para que um operador valide rede e cursor antes de reiniciar a coleta. Sessões antigas não são restauradas.

O comportamento padrão recusa qualquer banco que contenha dados. `--replace` apaga as tabelas da aplicação antes da restauração, dentro da transação; use somente quando o responsável tiver confirmado o destino e parado a aplicação. Faça um backup do destino antes de uma substituição deliberada. Não execute restauração contra o banco de uma prova em andamento.

## Ensaio e limites de recuperação

Execute `python -m pytest integration/test_backup.py -q` para verificar geração cifrada, restauração, preservação de cursor, pausa de conectores, ausência de sessões, recusa de banco não vazio e recusa de chave errada antes de mutação.

Com intervalo padrão de seis horas, a cópia agendada pode perder até seis horas de alterações se o banco e o host forem perdidos entre cópias. Durante prova crítica, gere cópias extras e mantenha a gravação embarcada do middleware. O tempo de recuperação depende do tamanho da base, do acesso às chaves e da disponibilidade do ambiente; deve ser medido no ensaio da operação.

## Atualização e rollback

Antes de implantar: execute testes, build da interface e backup. Registre o commit, a imagem e as variáveis configuradas. A imagem precisa conter backend, `dist`, integração e documentação; não deve conter `.env`, bancos locais ou anexos pessoais. Após o deploy, valide saúde, login, permissão de gerente, landing page, formulário, assets, publicação e visual mobile.

Alterações de estrutura futuras precisam de migrações versionadas. Esta versão inicial cria as tabelas em banco vazio; ela não aplica migrações destrutivas nem transforma automaticamente estruturas incompatíveis. Para rollback de código, mantenha imagem/commit anterior e um plano de compatibilidade do banco.
