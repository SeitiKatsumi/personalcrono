# Instalar o Meu Personal Crono no celular

O aplicativo pode ser adicionado à tela inicial de Android, iPhone e iPad. Ele abre em uma janela própria, com o ícone do cronômetro e as cores do Meu Personal Crono. A instalação é feita pelo navegador e não exige publicação na Play Store ou App Store.

## Android

1. Abra `https://crono.meupersonalmais.com.br` no Chrome.
2. Use **Instalar aplicativo** quando a opção estiver disponível no próprio site.
3. Alternativamente, abra o menu do Chrome e procure **Instalar e criar atalho → Instalar**. O nome pode variar conforme a versão do navegador.
4. Confirme a instalação e abra o ícone **Personal Crono** na tela inicial.

O navegador decide quando oferecer a instalação. Se ela não aparecer, confirme que o site está aberto diretamente no Chrome, por HTTPS, fora de uma aba de navegação privada, e que o aplicativo ainda não está instalado. Referência: [Ajuda do Chrome sobre apps da Web](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=pt-BR).

## iPhone e iPad

1. Abra o endereço do aplicativo no Safari.
2. Toque em **Compartilhar**. Conforme o layout do Safari, essa opção pode ficar no menu da página.
3. Escolha **Adicionar à Tela de Início**.
4. Quando disponível, mantenha **Abrir como App da Web** ativado e confirme em **Adicionar**.

O iOS pode não apresentar o mesmo botão de instalação usado no Android; o aplicativo mostra essas instruções quando apropriado. Referência: [orientação da Apple para adicionar um site à Tela de Início](https://support.apple.com/pt-br/guide/iphone/iph42ab2f3a7/ios).

## Primeiro acesso e atualizações

Conclua o primeiro acesso com internet. A instalação do service worker baixa a interface, os arquivos JavaScript/CSS, as fontes e os ícones da mesma versão, mesmo que uma tela ainda não tenha sido visitada. Uma instalação incompleta não é tratada como interface disponível offline.

Quando uma nova versão estiver pronta, o aplicativo informa que há uma atualização. Use **Atualizar agora** em um momento adequado, depois de salvar formulários e concluir a operação atual. O aplicativo não ativa uma atualização nem recarrega a tela automaticamente durante a cronometragem. Sem confirmação, a nova versão pode entrar em uso quando todas as janelas antigas forem fechadas.

## O que funciona sem internet

A interface instalada pode abrir e recarregar sem internet. O aplicativo mantém fora do cache do navegador as respostas das APIs, CPF, contatos, inscrições, leituras RFID, documentos administrativos e resultados. As telas informam a indisponibilidade da conexão quando precisam buscar dados no servidor central.

Para cadastrar atletas, coletar RFID e calcular resultados durante uma prova sem internet, utilize a **estação local com SQLite**, preparada na mesma rede dos equipamentos. Instalar o aplicativo no celular não cria esse servidor, não estabelece acesso à rede privada do middleware e não substitui o procedimento de sincronização. Veja [Operação offline](OPERACAO_OFFLINE.md).

O navegador pode remover arquivos locais quando falta espaço ou quando o usuário limpa os dados do site. O cache da interface não é backup. Preserve os backups cifrados do banco e os pacotes de evento conforme o manual.

## Configuração técnica

- Identidade estável no manifesto: `id: "/"`; escopo `/`; início `/?source=pwa`; idioma `pt-BR`; modo `standalone`.
- Ícones PNG reais em 192 e 512 pixels, versões `any` e `maskable`; ícone Apple em 180 pixels. O símbolo deriva do cronômetro já utilizado no projeto. As versões maskable mantêm o símbolo na área central segura, com fundo opaco.
- `viewport-fit=cover` e espaçamento com safe areas permitem acomodar recortes e a barra inferior dos aparelhos, sem bloquear zoom.
- `/sw.js` e `/manifest.webmanifest` são servidos com tipos corretos e revalidação de cache. Produção exige HTTPS válido. `localhost` é uma exceção de desenvolvimento; um IP da LAN em HTTP normalmente não oferece os mesmos recursos de instalação.
- A troca do service worker utiliza a mensagem `{type: "SKIP_WAITING"}` somente depois de uma ação explícita do usuário. A ativação remove apenas caches com prefixo `personal-crono-`.

## Build e validação

`pnpm build` executa o plugin Vite que chama `scripts/build-pwa.mjs` depois da geração dos arquivos. O script gera `dist/sw.js` a partir de `public/sw.js`, injeta todos os recursos estáticos permitidos e calcula uma versão pelo conteúdo. Ele recusa build com manifesto ou ícones obrigatórios ausentes/inválidos.

O cache contém `index.html`, manifesto, ícones, logos e recursos compilados em `assets`, `fonts` e `icons`. Rotas de API, documentos, dados de eventos e conteúdo externo não entram na lista. O service worker recebe a lista pronta no build, sem depender de quais telas o usuário já abriu.

Comandos de verificação:

```sh
pnpm build
pnpm test:pwa
node --check dist/sw.js
python -m pytest tests/test_pwa.py -q
```

No navegador, confira o manifesto e o service worker em **Application**, recarregue uma vez para concluir o controle da página e simule ausência de rede. A interface deve carregar; requisições `/api/` devem falhar como requisições de rede e não retornar dados de cache. Confira também que uma atualização fica aguardando até a confirmação e que nenhuma chave de cache de outro aplicativo é removida.

A validação automatizada de manifesto, ícones, headers e recursos offline complementa testes em aparelhos reais. Android, iOS, versões de navegador e políticas corporativas podem apresentar opções diferentes; faça o ensaio de instalação nos dispositivos da equipe antes da prova.
