package com.escudolimpo.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Escudo TV: abre a interface de TV do YouTube (youtube.com/tv) num navegador interno
 * e injeta o bloqueador (assets/blocker.js) antes de qualquer script do YouTube.
 */
public class MainActivity extends Activity {

    private static final String HOME = "https://www.youtube.com/tv";

    // O YouTube só mostra a interface de TV para aparelhos de TV. Se uma identificação
    // não funcionar, o app tenta a próxima automaticamente (ou aperte MENU no controle).
    private static final String[] USER_AGENTS = {
        "Mozilla/5.0 (Linux armeabi-v7a; Android 9) Cobalt/22.lts.3.306369-gold (unlike Gecko) "
            + "v8/8.8.278.17-jit gles Starboard/13, Hisense_TV_2023/1.0 (Hisense, GoogleTV, Wireless) "
            + "com.google.android.youtube.tv/2.12.08",
        "Mozilla/5.0 (PS4; Leanback Shell) Gecko/20100101 Firefox/65.0 LeanbackShell/01.00.01.75 "
            + "Sony PS4/ (PS4, , no, CH)",
        "Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) "
            + "85.0.4183.93/6.0 TV Safari/537.36"
    };

    private WebView web;
    private String blockerScript = "";
    private boolean documentStartSupported = false;
    private SharedPreferences prefs;
    private long lastBackPress = 0;
    private int autoRetries = 0;
    private boolean backHeld = false;
    private Updater updater;
    private boolean welcomeQueued = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("escudo", MODE_PRIVATE);
        blockerScript = readAsset("blocker.js");

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setUserAgentString(currentUserAgent());

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);

        // Injeta o bloqueador antes dos scripts do YouTube (quando o WebView da TV suporta)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, blockerScript, Collections.singleton("*"));
            documentStartSupported = true;
        }

        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (!documentStartSupported) view.evaluateJavascript(blockerScript, null);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                maybeShowWelcome();
                String fit = prefs.getString("fit", "auto");
                view.evaluateJavascript(
                    "try{if(localStorage.getItem('escudo-fit')!=='" + fit + "'){localStorage.setItem('escudo-fit','" + fit + "');}}catch(e){}"
                        + "if(window.__escudoFit)window.__escudoFit();", null);
                // O YouTube recusou a interface de TV? Tenta a próxima identificação.
                if (url != null && url.contains("youtube.com") && !url.contains("/tv")
                        && autoRetries < USER_AGENTS.length - 1) {
                    autoRetries++;
                    nextUserAgent(false);
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                recreate();
                return true;
            }
        });

        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.requestFocus();

        updater = new Updater(this, prefs);
        web.postDelayed(() -> updater.autoCheck(), 8000);

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(HOME);
        }
    }

    private String currentUserAgent() {
        int i = prefs.getInt("ua", 0);
        if (i < 0 || i >= USER_AGENTS.length) i = 0;
        return USER_AGENTS[i];
    }

    private void nextUserAgent(boolean showToast) {
        int i = (prefs.getInt("ua", 0) + 1) % USER_AGENTS.length;
        prefs.edit().putInt("ua", i).apply();
        web.getSettings().setUserAgentString(USER_AGENTS[i]);
        if (showToast) {
            Toast.makeText(this, "Modo de compatibilidade " + (i + 1) + " de " + USER_AGENTS.length,
                Toast.LENGTH_SHORT).show();
        }
        web.loadUrl(HOME);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();

        // VOLTAR do controle -> tecla "Esc" para o YouTube (é o "voltar" da interface de TV).
        // Na tela inicial, apertar duas vezes seguidas fecha o app.
        if (code == KeyEvent.KEYCODE_BACK) {
            // Segurar VOLTAR por ~1 segundo abre o menu de ajustes
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 8 && !backHeld) {
                backHeld = true;
                showOptions();
                return true;
            }
            if (event.getAction() == KeyEvent.ACTION_UP && backHeld) {
                backHeld = false;
                return true;
            }
            if (event.getAction() == KeyEvent.ACTION_UP) {
                String url = web.getUrl() == null ? "" : web.getUrl();
                boolean atHome = !url.contains("#/") || url.endsWith("#/") || url.contains("#/browse");
                long now = System.currentTimeMillis();
                if (atHome && now - lastBackPress < 1500) {
                    finish();
                    return true;
                }
                lastBackPress = now;
                web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ESCAPE));
                web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ESCAPE));
                if (atHome) Toast.makeText(this, "Aperte VOLTAR de novo para sair", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        // MENU do controle (ou SETTINGS / botão de opções) -> menu de ajustes do app
        if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_SETTINGS
                || code == KeyEvent.KEYCODE_INFO || code == KeyEvent.KEYCODE_GUIDE) {
            if (event.getAction() == KeyEvent.ACTION_UP) showOptions();
            return true;
        }

        return super.dispatchKeyEvent(event);
    }

    // ---------- Informativo da primeira abertura ----------
    private void maybeShowWelcome() {
        if (welcomeQueued || prefs.getBoolean("welcome_v1", false)) return;
        welcomeQueued = true;
        web.postDelayed(() -> {
            if (isFinishing()) return;
            new AlertDialog.Builder(this)
                .setTitle("Bem-vindo ao Escudo TV")
                .setMessage(
                    "Assista ao YouTube sem comerciais.\n\n"
                    + "COMO ABRIR O MENU\n"
                    + "• Segure o botão VOLTAR do controle por 1 segundo\n"
                    + "• ou aperte MENU (☰), se o seu controle tiver\n\n"
                    + "NO MENU VOCÊ PODE\n"
                    + "• Ajustar o tamanho da imagem na tela\n"
                    + "• Trocar o modo de compatibilidade\n"
                    + "• Recarregar a página\n"
                    + "• Procurar atualização\n\n"
                    + "PARA SAIR\n"
                    + "• Na tela inicial, aperte VOLTAR duas vezes")
                .setPositiveButton("Entendi", (d, w) -> markWelcomeSeen())
                .setNeutralButton("Abrir o menu agora", (d, w) -> { markWelcomeSeen(); showOptions(); })
                .setCancelable(false)
                .show();
        }, 2500);
    }

    private void markWelcomeSeen() {
        prefs.edit().putBoolean("welcome_v1", true).apply();
    }

    // ---------- Menu de ajustes ----------
    private static final String[] FIT_VALUES = {"auto", "100", "97", "95", "92", "90", "85"};

    private void showOptions() {
        String fit = prefs.getString("fit", "auto");
        String[] items = {
            "Ajustar tela: Automático" + ("auto".equals(fit) ? "  ✓" : ""),
            "Ajustar tela: 100% (sem reduzir)" + ("100".equals(fit) ? "  ✓" : ""),
            "Ajustar tela: 97%" + ("97".equals(fit) ? "  ✓" : ""),
            "Ajustar tela: 95%" + ("95".equals(fit) ? "  ✓" : ""),
            "Ajustar tela: 92%" + ("92".equals(fit) ? "  ✓" : ""),
            "Ajustar tela: 90%" + ("90".equals(fit) ? "  ✓" : ""),
            "Ajustar tela: 85%" + ("85".equals(fit) ? "  ✓" : ""),
            "Trocar modo de compatibilidade",
            "Recarregar",
            "Procurar atualização"
        };
        new AlertDialog.Builder(this)
            .setTitle("Escudo TV — versão " + BuildConfig.VERSION_CODE)
            .setItems(items, (d, which) -> {
                if (which < FIT_VALUES.length) {
                    applyFit(FIT_VALUES[which]);
                    Toast.makeText(this, items[which].replace("  ✓", ""), Toast.LENGTH_SHORT).show();
                } else if (which == FIT_VALUES.length) {
                    nextUserAgent(true);
                } else if (which == FIT_VALUES.length + 1) {
                    web.reload();
                } else {
                    updater.manualCheck();
                }
            })
            .show();
    }

    private void applyFit(String value) {
        prefs.edit().putString("fit", value).apply();
        web.evaluateJavascript(
            "try{localStorage.setItem('escudo-fit','" + value + "');}catch(e){}"
                + "if(window.__escudoFit)window.__escudoFit();", null);
    }

    private String readAsset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        } catch (IOException e) {
            return "";
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (updater != null) updater.resumePendingInstall();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
