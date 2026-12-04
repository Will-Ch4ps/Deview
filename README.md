# Deview

Canvas livre para pré-visualizar um site em várias telas ao mesmo tempo, sem multiplicar as chamadas de API. Feito com Electron + React + Vite; roda em Windows, Linux e macOS.

## Instalar e rodar
Precisa de **Node.js 20+** e git.

```bash
git clone https://github.com/Will-Ch4ps/Deview.git
cd Deview
npm install
npm start                              # build + abre o app
```

Outros comandos:

```bash
npm run dev                            # desenvolvimento (hot reload da interface)
npm run build && npx electron . --url=localhost:3000   # abre direto numa URL
```

### Linux
Funciona igual (`npm install && npm start`). Se o Electron fechar logo ao abrir com um erro sobre
**`chrome-sandbox`** / *SUID sandbox helper* (comum no Ubuntu 23.10+ e derivados), escolha uma opção:

```bash
# A) corrigir a permissão do sandbox (recomendado; refazer após reinstalar dependências)
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox

# B) ou rodar sem o sandbox do Chromium
npm run build && npx electron . --no-sandbox
```

Para um atalho no menu de aplicativos, crie `~/.local/share/applications/deview.desktop`:

```ini
[Desktop Entry]
Name=Deview
Exec=bash -c "cd /caminho/para/Deview && npx electron ."
Type=Application
Terminal=false
Categories=Development;
```
(rode `npm run build` uma vez antes, e de novo depois de cada `git pull`.)

## Uso
- **URL**: aceita `localhost:3000`, só a porta (`5173`) ou `https://site.com`.
- **Canvas**: arraste o fundo para mover · Ctrl+scroll no fundo = zoom do canvas · `Ctrl+0` enquadra (a página escolhida ou todas) · `Ctrl+1` volta a 100% · `Ctrl+R` recarrega as telas da página ativa (`Ctrl+Shift+R` sem cache).
- **Cada tela** é independente:
  - arraste pelo cabeçalho; as bordas mudam a viewport (px CSS); Shift+arrastar o canto muda só o tamanho de exibição;
  - **Ctrl+scroll em cima da tela** (ou Ctrl+= / Ctrl+- / Ctrl+0 com o foco na página) dá zoom no **conteúdo**, como no navegador, só naquela tela. O selo "125%" no cabeçalho volta a 100% com um clique;
  - ícone de ajustes (ou duplo clique no cabeçalho): trocar dispositivo, nome, viewport, girar, tamanho, navegador (user-agent), recarregar sem cache, copiar screenshot, DevTools, duplicar, salvar como preset, remover.
- **Janela separada**: o ícone ↗ abre a tela numa janela própria (leve para outro monitor). A página se ajusta ao tamanho da janela; tem "sempre no topo" e ela reabre sozinha na próxima vez. Fechar a janela devolve a tela ao canvas.
- **Páginas (URLs diferentes ao mesmo tempo)**: **+ Página** abre outra URL numa tela independente (ex.: o app em celular+desktop e, ao lado, o painel admin ou a documentação).
  - Cada página tem uma cor (faixa no cabeçalho das telas). A barra de URL e os botões ←/→/↻ controlam a página da tela em que você clicou (a borda da barra fica com a cor dela).
  - **Chip de páginas** (à esquerda da URL): escolha uma página para ver **só as telas dela** (o canvas enquadra nelas; as outras ficam ocultas, sem recarregar) ou **Todas as páginas**. **Enquadrar** / `Ctrl+0` seguem essa escolha. O ✕ fecha uma página (pede confirmação).
  - **+ Tela** adiciona uma tela à página ativa. No menu ⚙ da tela, "Página" move a tela para outra página ou a separa numa página própria.
  - Fechar a última tela de uma página fecha a página.
- **Sincronizar navegação**: navegou numa tela (inclusive numa janela separada), as outras telas **da mesma página** seguem.
- **Login compartilhado**: todas as telas usam a mesma sessão; logou numa, logou em todas.
- Layout, URL, presets e configurações são salvos automaticamente.

## Deduplicação
Todas as telas compartilham uma sessão. O processo principal intercepta HTTP/HTTPS (`electron/dedupe.js`):
- `GET` idênticos em andamento viram **uma** requisição; as outras telas recebem cópia da resposta.
- A resposta continua sendo reaproveitada por um tempo curto (padrão 1500 ms, ajustável no painel ⚡).
- `POST/PUT/PATCH/DELETE`, streams (SSE), `Range`, vídeo/áudio e respostas > 25 MB vão sempre direto.
- O user-agent **não** entra na chave: se o seu servidor devolve HTML diferente por user-agent, desligue o dedupe no painel.

## Testar
`node scripts/test-server.js` sobe um servidor em `localhost:4100` que conta acessos (`/hits`).
