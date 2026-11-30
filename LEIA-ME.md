# Escudo TV — YouTube sem anúncios para Google TV

App para TV com Google TV / Android TV (testado para Hisense). Abre a interface de TV
do próprio YouTube, usada com o controle remoto, com o bloqueador embutido.

## Parte 1 — Gerar o APK no GitHub (uma vez, ~10 min)

1. Crie uma conta gratuita em **github.com** (se ainda não tiver).
2. Clique em **+** (canto superior direito) → **New repository**.
   - Nome: `escudo-tv`
   - Marque **Private**
   - Clique em **Create repository**.
3. Na página do repositório, clique em **uploading an existing file**.
4. Descompacte o `escudo-tv.zip` no computador, abra a pasta `escudo-tv` e
   **arraste todo o conteúdo** (a pasta `app` e os arquivos soltos) para a página.
   Clique em **Commit changes**.
5. Crie o arquivo que manda o GitHub gerar o APK:
   - Clique em **Add file → Create new file**.
   - No nome do arquivo, digite exatamente: `.github/workflows/build.yml`
   - Copie e cole o conteúdo do arquivo `.github/workflows/build.yml` que está no zip
     (abra com o Bloco de Notas). Esse passo existe porque a pasta `.github` costuma
     ficar escondida e não ir junto ao arrastar.
   - Clique em **Commit changes**.
6. Vá na aba **Actions**. Vai aparecer "Gerar APK" rodando (bolinha amarela).
   Em uns 5 minutos fica verde ✅.
7. Clique nessa execução e, no fim da página, em **Artifacts**, baixe **EscudoTV-apk**.
   Descompacte: dentro está o **EscudoTV.apk**.

Se ficar vermelho ❌, abra a execução, copie a mensagem de erro e me mande.

## Parte 2 — Instalar na TV Hisense (Google TV)

**Liberar a instalação de apps (uma vez):**
1. TV: **Configurações → Sistema → Sobre → Build do SO Android TV**.
   Aperte OK **7 vezes** até aparecer "Você agora é um desenvolvedor".

**Mandar o APK para a TV — escolha um jeito:**

- **Pelo celular (mais fácil):** instale o app **Send Files to TV** na TV (Play Store)
  e no celular. Passe o `EscudoTV.apk` do computador para o celular, abra o Send Files
  nos dois e envie para a TV.
- **Por pen drive:** copie o `EscudoTV.apk` para um pen drive, conecte na TV e abra com
  um gerenciador de arquivos (ex.: **File Commander** ou **X-plore**, da Play Store).

**Instalar:**
1. Na TV, abra o APK. Ela vai pedir permissão para o app que está abrindo
   (Send Files ou o gerenciador): **Configurações → Permitir desta fonte → ligar**.
2. Volte e toque em **Instalar**.
3. O **Escudo TV** aparece em **Seus apps** na tela inicial.

## Parte 3 — Usar

- **Entrar na sua conta:** no Escudo TV vá em **Entrar**. Ele mostra um código; no
  celular, abra **youtube.com/activate** e digite o código. Você não digita senha na TV.
- **Voltar:** botão voltar do controle. Na tela inicial, aperte **duas vezes** para sair.
- **A tela não abriu direito?** Aperte **MENU** (ou ☰) no controle para trocar o
  "modo de compatibilidade". O app tem 3 modos e tenta sozinho se o primeiro falhar.

## Como o bloqueio funciona
1. Apaga a lista de comerciais dos dados do vídeo antes do player ler. Assim o
   comercial nem carrega.
2. Apaga e fecha o aviso de "bloqueadores não são permitidos".
3. Se algum comercial passar, tira o som, acelera e pula.

## Limitações
- É a versão web de TV do YouTube, não o app oficial. Em TVs mais fracas pode ficar um
  pouco mais lenta.
- O YouTube muda com frequência. Se os comerciais voltarem, o `blocker.js` (em
  `app/src/main/assets`) precisa de ajuste. Depois de mudar qualquer arquivo no
  GitHub, ele gera um APK novo sozinho.
- Os termos de uso do YouTube não permitem bloqueadores.
