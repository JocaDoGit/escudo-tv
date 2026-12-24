# Escudo Limpo — extensão para Chrome

Bloqueia anúncios, pop-ups de cookies e distrações, alerta sobre links maliciosos
e remove avisos de "desative o adblock".

## Instalar
1. Descompacte o `.zip`.
2. Abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
3. **Carregar sem compactação** → selecione a pasta `anti-adblock-wall`.
4. Fixe o ícone 🧩 → 📌.

Ao atualizar de uma versão anterior: **Remover** a antiga e carregar a nova
(as permissões mudaram).

## Recursos
| Recurso | Arquivo | O que faz |
|---|---|---|
| Bloquear anúncios | `rules/ads.json`, `adblock.js`, `inject.js` | Bloqueia ~90 redes de anúncio na rede, esconde espaços de anúncio e simula o Google Ads para o site não travar |
| Pop-ups de cookies | `cookies.js` | Clica em "Rejeitar / Somente necessários"; se não houver, esconde. Nunca aceita |
| Controle de distrações | `distractions.js` | Pop-ups de newsletter, pedidos de notificação, vídeos flutuantes, barras "baixe o app" |
| Links maliciosos | `malicious.js` | Marca links suspeitos em vermelho e mostra um alerta antes de abrir |
| Avisos de adblock | `content.js` | Remove a tela que pede para desativar o adblock |
| YouTube | `youtube.js` | Esconde anúncios da página e pula/acelera comerciais |
| Modo leitura | `reader.html/js` | Cópia limpa do artigo numa aba sem scripts do site |

## Como os links são avaliados
Sem depender de lista online, a extensão procura sinais de golpe:
- marca famosa no subdomínio de outro site (`paypal.com.conta-segura.xyz`)
- marca misturada com palavras de golpe (`itau-atualizacao-segura.com`)
- letras trocadas (`paypa1.com`, `g00gle.com`, `arnazon.com.br`)
- endereço de IP, truque com `@`, caracteres disfarçados (`xn--`)
- texto do link mostra um site, mas leva para outro
- domínios baratos (.top, .xyz...) com palavras como login/conta/pix
- downloads de programas (.exe, .apk, .bat...) — alerta amarelo

É uma análise por sinais: pode deixar passar golpes novos ou, raramente, marcar
um link legítimo. A proteção do próprio Chrome (Configurações → Privacidade e
segurança → Navegação segura → **Proteção reforçada**) complementa muito bem.

## Contadores
O número no ícone mostra o que foi bloqueado na aba atual; vira **!** vermelho
quando há link suspeito. O contador de anúncios usa um recurso do Chrome
disponível para extensões carregadas sem compactação.
