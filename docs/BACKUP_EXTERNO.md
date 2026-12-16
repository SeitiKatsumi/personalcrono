# Cópia externa dos backups

O banco de produção gera snapshots criptografados a cada seis horas, independentemente deste computador. Um exportador do servidor disponibiliza os arquivos completos para uma conta SFTP exclusiva, sem acesso ao banco, ao Docker, às credenciais da aplicação ou aos demais projetos.

Este computador copia os snapshots a cada seis horas e ao entrar na conta do Windows. A tarefa se chama **Meu Personal Crono - Copia externa**. Ela usa a sessão interativa do usuário, sem armazenar sua senha. O computador precisa estar ligado, conectado à internet e com esse usuário conectado para receber novas cópias. Se estiver desligado, os backups do servidor continuam funcionando; a cópia externa retoma quando o computador estiver disponível.

## Onde ficam os arquivos

- No servidor: volume `personalcrono-backups`, pasta `/data/backups` na aplicação. Permissões originais são preservadas.
- Exportação SFTP: `/srv/personalcrono-backup/backups`, com somente arquivos `.crono.enc` criptografados e acesso de leitura.
- Neste computador: `.private/offsite-backups` dentro da pasta do projeto. `index.json` registra tamanho e SHA-256; `last-run.json` mostra o resultado da última execução.
- Chave de acesso exclusiva: `.private/backup-key`. Configuração: `.private/offsite-backup-config.json`. Esses arquivos ficam fora do Git, protegidos para o usuário atual e o SYSTEM.

As cópias locais têm retenção padrão de 30 dias. A mais recente é sempre preservada. A limpeza somente remove nomes reconhecidos que constam no índice e cujo SHA-256 continua igual ao registrado; arquivos estranhos ou alterados não são apagados. Há verificação de espaço livre antes de baixar. A retenção dos snapshots originais permanece a configurada na aplicação, normalmente 14 dias.

## Como verificar e executar

No Agendador de Tarefas do Windows, confira o histórico e o último resultado da tarefa. Resultado `0` significa execução concluída. Consulte também `.private/offsite-backups/last-run.json`: `status` deve ser `ok` e `checked_at` deve ser recente. A tarefa usa `pythonw.exe`, quando disponível, para executar sem abrir uma janela de terminal. Falhas também são registradas em `last-error.json`; esse arquivo preserva o último erro mesmo após uma execução posterior bem-sucedida.

Para executar uma cópia manualmente, na pasta do projeto:

```powershell
python ops/download_backups.py
```

Para registrar novamente a tarefa após uma mudança de pasta ou reinstalação do Windows, confira a configuração privada e execute:

```powershell
python -m pip install -r ops/requirements-backup.txt
./ops/register_backup_task.ps1
```

Não copie a chave privada para o repositório. A chave é usada somente para leitura dos arquivos criptografados; ela não substitui a chave `BACKUP_ENCRYPTION_KEY` necessária para restaurar o banco. Guarde essa chave de criptografia em um local seguro e independente do servidor e destas cópias. Consulte [Backup e recuperação](BACKUP_E_RECUPERACAO.md) para o procedimento de restauração.

## Isolamento e manutenção

A conta `crono-backup` aceita somente chave pública e SFTP de leitura, dentro de um chroot. Senha, terminal, encaminhamento TCP, agente e X11 estão desativados. A chave do host é fixada em `.private/backup-known-hosts`; mudanças inesperadas bloqueiam a conexão.

O serviço `crono-backup-export.service` copia apenas snapshots completos do volume exclusivo do Crono, sem alterar seus arquivos ou permissões. O timer `crono-backup-export.timer` executa essa exportação a cada hora. Arquivos expirados no volume original também saem do cache de exportação; isso não apaga cópias já baixadas neste computador.

```sh
systemctl status crono-backup-export.timer
journalctl -u crono-backup-export.service --since today
```

Para revogar exclusivamente esta cópia externa, um administrador pode remover a chave autorizada de `crono-backup` em `/etc/ssh/authorized_keys/crono-backup`, desabilitar o timer específico e desabilitar a tarefa do Windows. Isso não altera os backups da aplicação.
