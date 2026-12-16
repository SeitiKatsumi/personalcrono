# Estação local preparada para o teste de pista

A estação deste computador foi preparada para `http://127.0.0.2`, na porta 80. O endereço `127.0.0.1:80` já estava ocupado por outro projeto e foi preservado.

1. Abra **Iniciar Meu Personal Crono.cmd** na pasta do projeto.
2. Mantenha a janela do servidor aberta durante a operação.
3. Acesse `http://127.0.0.2/login` e utilize o mesmo acesso de super administrador definido para o projeto.
4. O evento **Teste de Pista · 17/12/2026** fica em rascunho, com categorias de teste e sem inscrições reais. Antes de cronometrar, confirme os pontos de largada/chegada e o horário da largada com o técnico.

O servidor usa SQLite em `data/crono.db`, separado do PostgreSQL do site. Backups locais cifrados ficam em `data/backups`. A configuração e as chaves ficam em `.env`, ignorado pelo Git. Não compartilhe esse arquivo.

## Quando receber o endereço do middleware

Edite em `.env` somente `EGIX_ALLOWED_HOSTS`, informando o host e a porta exatos, sem protocolo. Exemplo: `EGIX_ALLOWED_HOSTS=192.168.1.50:443`. Reinicie o servidor. Depois, no painel **Cronometragem**, cadastre URL HTTPS, token, consumidor, identificador do dispositivo e certificado PEM.

O site na nuvem normalmente não alcança um IP privado na rede da pista. A coleta deve ocorrer pela estação conectada à rede local dos equipamentos. A internet pode ser desligada; mantenha a rede local e o servidor funcionando.

## Sincronizar depois dos testes

Na estação local, exporte o pacote do evento em **Operação offline**. No site online, selecione o mesmo evento e sincronize o arquivo. Configurações de horário/pontos de cronometragem precisam coincidir nos dois ambientes. Divergências são bloqueadas para revisão. Ajustes e leituras acompanham o pacote; a publicação continua exigindo aprovação separada no site.

Consulte também [operação offline](OPERACAO_OFFLINE.md), [manual do super administrador](SUPER_ADMIN.md) e [mensagem ao fornecedor](SOLICITACAO_FORNECEDOR.md).
