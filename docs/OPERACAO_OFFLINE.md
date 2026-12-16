# Estação local e procedimento de campo

## Preparação com internet

1. Instale Docker Engine ou Docker Desktop e teste a instalação antes do dia da prova.
2. Obtenha o código do mesmo commit implantado na nuvem.
3. Copie `.env.example` para `.env` e configure um administrador local, senha exclusiva forte, `SECRET_KEY` e uma chave Fernet distinta em `BACKUP_ENCRYPTION_KEY`.
4. Configure `EGIX_ALLOWED_HOSTS` com o host e a porta do middleware, por exemplo `10.0.0.5:443`. O endereço deve ser estável na rede.
5. Execute `docker compose --env-file .env -f compose.offline.yml up --build -d` e acesse `http://localhost` na porta 80.
6. Entre na instalação local, importe o pacote do evento exportado da nuvem e confira categorias, inscrições, números e tags.
7. Configure o consumidor EGIX e seu certificado confiável localmente. As credenciais da nuvem não dão acesso automático ao middleware.
8. Faça uma simulação com a internet desconectada, mantendo a rede local ativa.

O primeiro build baixa imagens e dependências. Ele precisa ser concluído com internet; depois o contêiner e o SQLite podem operar sem acesso externo. O volume nomeado `crono-local-data` guarda banco e backups. Não remova esse volume nem use comandos de limpeza de volumes durante a prova.

## Rede e alimentação

Use a mesma LAN para computador e middleware, preferencialmente Ethernet. Reserve IPs e teste o cabo. Mantenha Wi-Fi somente quando adequado à operação. Planeje alimentação, nobreak e espaço livre. O navegador da estação acessa o backend local; é esse backend que consulta o leitor.

Para outros operadores da rede acessarem a estação, use o IP local autorizado na origem `APP_ORIGIN` e restrinja acesso por firewall à rede da prova. HTTP é tolerado somente no acesso local à aplicação; o middleware permanece em HTTPS verificado. O servidor central opera em HTTPS. Instalação PWA em outro aparelho por IP HTTP depende das restrições do navegador e não é necessária para a coleta.

## Procedimento antes de desconectar

- Feche inscrições ou defina um horário operacional de corte para evitar inscrições concorrentes na nuvem.
- Exporte o pacote mais recente, registre horário e operador e copie para a estação local.
- Confira totais e amostras de atletas, categorias e tags.
- Guarde um backup local criptografado e uma cópia externa protegida.
- Escolha uma estação responsável pelos cadastros durante o período offline.

Pacotes de evento são arquivos operacionais com dados pessoais; não envie por grupos públicos nem deixe em computador compartilhado. O backup `.crono.enc` possui criptografia própria; um pacote JSON não equivale a esse backup.

## Durante a prova

Permaneça no endereço local. Inicie a coleta, confira o cursor e a última consulta. A internet pode cair enquanto a comunicação Ethernet/Wi-Fi local permanece funcionando. Se a LAN cair, o conector retoma do cursor salvo quando ela volta, desde que o histórico exista no middleware. Nunca redefina cursor ou limpe o histórico para solucionar erro de rede.

Evite desligar computador e equipamento. Pausar a coleta preserva os registros, mas não para a gravação interna do middleware. Monitore os limites de histórico do equipamento; consumidor com retenção não substitui planejamento de espaço.

## Reconciliação ao voltar a internet

1. Faça um backup da estação e da nuvem antes de importar alterações.
2. Exporte o pacote local e envie pelo fluxo de importação/sincronização autenticado do ambiente central.
3. Confira as leituras adicionadas, duplicadas e tags sem vínculo. Reenvios são deduplicados por identificador externo.
4. Resolva conflitos de cadastro com o operador responsável; não suponha que uma alteração concorrente será mesclada automaticamente.
5. Confira novamente a classificação central e faça a aprovação e publicação explícitas.
6. Preserve o backup original até encerrar a auditoria do evento.

Não há replicação automática contínua entre dois bancos independentes. O fluxo de pacotes e sincronização é explícito e auditável. Não há publicação automática de resultados capturados no campo.

O pacote inclui ajustes manuais com justificativas, além de eventos, categorias, atletas, inscrições e leituras. Aprovações e publicações não são transferidas. A sincronização recusa divergências em data, distância, largada, modo de tempo, leitores e intervalo mínimo. Quando a largada efetiva tiver sido definida no posto local, confira e copie esses valores para o evento de destino antes de sincronizar. Conflitos de tag, número, categoria, status ou ajuste precisam ser resolvidos nos dois ambientes antes de reenviar.

## Encerramento

Execute `docker compose -f compose.offline.yml stop` depois de concluir a exportação e o backup. Mantenha o volume até confirmar a restauração e a guarda externa. Para retomar, execute `docker compose -f compose.offline.yml start`. A política de retenção dos dados deve ser aplicada pelo organizador após o evento.
