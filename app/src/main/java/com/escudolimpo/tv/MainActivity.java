package com.escudolimpo.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.UiModeManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.Toast;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.ByteArrayOutputStream;
import java.lang.ref.WeakReference;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Escudo TV: YouTube com o bloqueador embutido (assets/blocker.js).
 * Detecta o aparelho e se adapta:
 *  - TV: interface de TV do YouTube (youtube.com/tv), controle remoto, ajuste de tela.
 *  - Celular / tablet: YouTube mobile (m.youtube.com), toque, rotação e tela cheia.
 */
public class MainActivity extends Activity {

    // ---------- tipo de aparelho ----------
    enum Device { TV, PHONE, TABLET }

    private static final String HOME_TV = "https://www.youtube.com/tv";
    private static final String HOME_MOBILE = "https://m.youtube.com/";

    // O YouTube só mostra a interface de TV para aparelhos de TV. Se uma identificação
    // não funcionar, o app tenta a próxima automaticamente (ou pelo menu).
    private static final String[] TV_USER_AGENTS = {
        "Mozilla/5.0 (Linux armeabi-v7a; Android 9) Cobalt/22.lts.3.306369-gold (unlike Gecko) "
            + "v8/8.8.278.17-jit gles Starboard/13, Hisense_TV_2023/1.0 (Hisense, GoogleTV, Wireless) "
            + "com.google.android.youtube.tv/2.12.08",
        "Mozilla/5.0 (PS4; Leanback Shell) Gecko/20100101 Firefox/65.0 LeanbackShell/01.00.01.75 "
            + "Sony PS4/ (PS4, , no, CH)",
        "Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) "
            + "85.0.4183.93/6.0 TV Safari/537.36"
    };

    private Device device;
    private FrameLayout root;
    private BackgroundWebView web;
    private FrameLayout fullscreenBox;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private ImageView menuButton;

    private String blockerScript = "";
    private boolean documentStartSupported = false;
    private SharedPreferences prefs;
    private long lastBackPress = 0;
    private int autoRetries = 0;
    private boolean backHeld = false;
    private Updater updater;
    private boolean welcomeQueued = false;
    private boolean playbackServiceOn = false;

    // =====================================================================================
    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("escudo", MODE_PRIVATE);
        device = detectDevice();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Avisa o bloqueador em que modo está ("tv" ou "mobile") antes de qualquer script
        String mode = isTv() ? "tv" : "mobile";
        blockerScript = "window.__escudoMode='" + mode + "';\n" + readAsset("blocker.js");

        // ---------- layout ----------
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        web = new BackgroundWebView(this);
        web.setKeepPlayingInBackground(!isTv());
        web.setBackgroundColor(Color.BLACK);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        fullscreenBox = new FrameLayout(this);
        fullscreenBox.setBackgroundColor(Color.BLACK);
        fullscreenBox.setVisibility(View.GONE);
        root.addView(fullscreenBox, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        if (isTv()) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        } else {
            setupMobileWindow();
            addMenuButton();
        }

        // ---------- navegador ----------
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        if (isTv()) {
            s.setLoadWithOverviewMode(true);
            s.setUseWideViewPort(true);
            s.setUserAgentString(currentTvUserAgent());
        } else {
            // Mesmo navegador do celular, mas sem a marca de "app embutido" (wv),
            // para o YouTube entregar a versão mobile completa.
            String ua = s.getUserAgentString();
            if (ua != null) s.setUserAgentString(ua.replace("; wv)", ")"));
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);

        // Injeta o bloqueador antes dos scripts do YouTube (quando o WebView suporta)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, blockerScript, Collections.singleton("*"));
            documentStartSupported = true;
        }

        web.addJavascriptInterface(new KeysBridge(), "EscudoKeys");

        if (!isTv()) {
            PlaybackService.activityRef = new WeakReference<>(this);
            web.addJavascriptInterface(new PlaybackBridge(), "EscudoNative");
        }

        web.setWebChromeClient(new WebChromeClient() {
            // Tela cheia do vídeo (celular / tablet)
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                enterFullscreen(view, callback);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreen();
            }
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Bloqueia "abrir no app do YouTube" (intent://, vnd.youtube://, market://...)
                String scheme = request.getUrl().getScheme();
                return scheme == null || !(scheme.equals("http") || scheme.equals("https"));
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (!documentStartSupported) view.evaluateJavascript(blockerScript, null);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                maybeShowWelcome();
                syncAutoShorts();
                if (!isTv()) return;
                String fit = prefs.getString("fit", "auto");
                view.evaluateJavascript(
                    "try{if(localStorage.getItem('escudo-fit')!=='" + fit + "'){localStorage.setItem('escudo-fit','" + fit + "');}}catch(e){}"
                        + "if(window.__escudoFit)window.__escudoFit();", null);
                // O YouTube recusou a interface de TV? Tenta a próxima identificação.
                if (url != null && url.contains("youtube.com") && !url.contains("/tv")
                        && autoRetries < TV_USER_AGENTS.length - 1) {
                    autoRetries++;
                    nextTvUserAgent(false);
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
            web.loadUrl(isTv() ? HOME_TV : HOME_MOBILE);
        }
    }

    // =====================================================================================
    // Detecção do aparelho
    // =====================================================================================
    private Device detectDevice() {
        UiModeManager ui = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        PackageManager pm = getPackageManager();
        boolean tv = (ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION)
            || pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
            || pm.hasSystemFeature("android.software.leanback_only");
        if (tv) return Device.TV;
        return getResources().getConfiguration().smallestScreenWidthDp >= 600 ? Device.TABLET : Device.PHONE;
    }

    private boolean isTv() {
        return device == Device.TV;
    }

    private String deviceName() {
        switch (device) {
            case TV: return "TV";
            case TABLET: return "Tablet";
            default: return "Celular";
        }
    }

    // =====================================================================================
    // Celular / tablet: janela, barras do sistema, tela cheia, botão de menu
    // =====================================================================================
    private void setupMobileWindow() {
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        // desenha atrás das barras em todas as versões do Android; o espaçamento é aplicado abaixo
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
        // Mantém o conteúdo fora da barra de status, da barra de navegação e do entalhe da câmera
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            if (fullscreenView != null) {
                v.setPadding(0, 0, 0, 0);
            } else {
                Insets b = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                v.setPadding(b.left, b.top, b.right, b.bottom);
            }
            return WindowInsetsCompat.CONSUMED;
        });
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setAppearanceLightStatusBars(false);
        c.setAppearanceLightNavigationBars(false);
    }

    private void addMenuButton() {
        int size = dp(40);
        menuButton = new ImageView(this);
        menuButton.setImageResource(R.mipmap.ic_launcher);
        menuButton.setPadding(dp(4), dp(4), dp(4), dp(4));
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(0x66000000);
        menuButton.setBackground(bg);
        menuButton.setAlpha(0.55f);
        menuButton.setContentDescription("Menu do Escudo TV");
        menuButton.setOnClickListener(v -> showOptions());
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(size, size, Gravity.END | Gravity.CENTER_VERTICAL);
        lp.setMarginEnd(dp(6));
        root.addView(menuButton, lp);
    }

    private void enterFullscreen(View view, WebChromeClient.CustomViewCallback callback) {
        if (fullscreenView != null) { callback.onCustomViewHidden(); return; }
        fullscreenView = view;
        fullscreenCallback = callback;
        fullscreenBox.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        fullscreenBox.setVisibility(View.VISIBLE);
        web.setVisibility(View.INVISIBLE);
        if (menuButton != null) menuButton.setVisibility(View.GONE);
        if (!isTv()) {
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.hide(WindowInsetsCompat.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            ViewCompat.requestApplyInsets(root);
        }
    }

    private void exitFullscreen() {
        if (fullscreenView == null) return;
        fullscreenBox.removeView(fullscreenView);
        fullscreenBox.setVisibility(View.GONE);
        fullscreenView = null;
        web.setVisibility(View.VISIBLE);
        if (menuButton != null) menuButton.setVisibility(View.VISIBLE);
        if (fullscreenCallback != null) fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
        if (!isTv()) {
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).show(WindowInsetsCompat.Type.systemBars());
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
            ViewCompat.requestApplyInsets(root);
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    // =====================================================================================
    // Celular / tablet: tocar em segundo plano
    // =====================================================================================
    /** Recebe do YouTube (blocker.js) quando o vídeo toca ou pausa. */
    private class PlaybackBridge {
        @JavascriptInterface
        public void state(boolean playing, String title) {
            runOnUiThread(() -> onPlaybackState(playing, title));
        }
    }

    private void onPlaybackState(boolean playing, String title) {
        if (isTv()) return;
        if (!playing && !playbackServiceOn) return;
        if (playing) askNotificationPermissionOnce();
        Intent i = new Intent(this, PlaybackService.class)
            .setAction(PlaybackService.ACTION_UPDATE)
            .putExtra(PlaybackService.EXTRA_PLAYING, playing)
            .putExtra(PlaybackService.EXTRA_TITLE, title);
        try {
            startForegroundService(i);
            playbackServiceOn = true;
        } catch (Exception e) {
            // o Android não deixou iniciar agora (app em segundo plano); tenta na próxima mudança
        }
    }

    /** Chamado pelos botões da notificação / tela de bloqueio / fone. */
    void controlPlayback(String command) {
        runOnUiThread(() -> {
            if ("close".equals(command)) {
                web.evaluateJavascript("(()=>{window.__escudoUserPause=true;const v=document.querySelector('video');if(v)v.pause();})()", null);
                stopPlaybackService();
                finishAndRemoveTask();
                return;
            }
            String js = "play".equals(command)
                ? "(()=>{window.__escudoUserPause=false;const v=document.querySelector('video');if(v)v.play();})()"
                : "(()=>{window.__escudoUserPause=true;const v=document.querySelector('video');if(v)v.pause();})()";
            web.evaluateJavascript(js, null);
        });
    }

    private void stopPlaybackService() {
        if (!playbackServiceOn) return;
        playbackServiceOn = false;
        stopService(new Intent(this, PlaybackService.class));
    }

    private void askNotificationPermissionOnce() {
        if (Build.VERSION.SDK_INT < 33 || prefs.getBoolean("askedNotif", false)) return;
        prefs.edit().putBoolean("askedNotif", true).apply();
        if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 42);
        }
    }

    // =====================================================================================
    // TV: identificação para a interface de TV
    // =====================================================================================
    private String currentTvUserAgent() {
        int i = prefs.getInt("ua", 0);
        if (i < 0 || i >= TV_USER_AGENTS.length) i = 0;
        return TV_USER_AGENTS[i];
    }

    private void nextTvUserAgent(boolean showToast) {
        int i = (prefs.getInt("ua", 0) + 1) % TV_USER_AGENTS.length;
        prefs.edit().putInt("ua", i).apply();
        web.getSettings().setUserAgentString(TV_USER_AGENTS[i]);
        if (showToast) {
            Toast.makeText(this, "Modo de compatibilidade " + (i + 1) + " de " + TV_USER_AGENTS.length,
                Toast.LENGTH_SHORT).show();
        }
        web.loadUrl(HOME_TV);
    }

    // =====================================================================================
    // Teclas / botão voltar
    // =====================================================================================
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();

        if (code == KeyEvent.KEYCODE_BACK) {
            if (fullscreenView != null) {
                if (event.getAction() == KeyEvent.ACTION_UP) exitFullscreen();
                return true;
            }
            return isTv() ? handleTvBack(event) : handleMobileBack(event);
        }

        // MENU / SETTINGS / INFO / GUIDE -> menu de ajustes
        if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_SETTINGS
                || code == KeyEvent.KEYCODE_INFO || code == KeyEvent.KEYCODE_GUIDE) {
            if (event.getAction() == KeyEvent.ACTION_UP) showOptions();
            return true;
        }

        return super.dispatchKeyEvent(event);
    }

    /** TV: VOLTAR vira "Esc" para o YouTube; segurar abre o menu; 2x na tela inicial sai. */
    private boolean handleTvBack(KeyEvent event) {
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

    /** Celular / tablet: volta no histórico do YouTube; na página inicial, 2x para sair. */
    private boolean handleMobileBack(KeyEvent event) {
        if (event.getAction() != KeyEvent.ACTION_UP) return true;
        if (web.canGoBack()) {
            web.goBack();
            return true;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPress < 1500) {
            finish();
        } else {
            lastBackPress = now;
            Toast.makeText(this, "Toque em voltar de novo para sair", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    // =====================================================================================
    // Informativo da primeira abertura
    // =====================================================================================
    private void maybeShowWelcome() {
        if (welcomeQueued || prefs.getBoolean("welcome_v1", false)) return;
        welcomeQueued = true;
        web.postDelayed(() -> {
            if (isFinishing()) return;
            String howTo = isTv()
                ? "COMO ABRIR O MENU\n"
                    + "• Segure o botão VOLTAR do controle por 1 segundo\n"
                    + "• ou aperte MENU (☰), se o seu controle tiver\n\n"
                    + "NO MENU VOCÊ PODE\n"
                    + "• Ajustar o tamanho da imagem na tela\n"
                    + "• Trocar o modo de compatibilidade\n"
                    + "• Recarregar a página\n"
                    + "• Procurar atualização\n\n"
                    + "PARA SAIR\n"
                    + "• Na tela inicial, aperte VOLTAR duas vezes"
                : "COMO ABRIR O MENU\n"
                    + "• Toque no escudo pequeno na lateral direita da tela\n\n"
                    + "NO MENU VOCÊ PODE\n"
                    + "• Ligar a auto-rolagem nos Shorts\n"
                    + "• Recarregar a página\n"
                    + "• Procurar atualização\n\n"
                    + "DICAS\n"
                    + "• Gire o aparelho ou toque em tela cheia no vídeo\n"
                    + "• O vídeo continua tocando com a tela bloqueada ou o app minimizado.\n"
                    + "  Use a notificação para pausar ou fechar\n"
                    + "• Para sair, toque em voltar duas vezes na página inicial";
            new AlertDialog.Builder(this)
                .setTitle("Bem-vindo ao Escudo TV")
                .setMessage("Assista ao YouTube sem comerciais.\n"
                    + "Aparelho detectado: " + deviceName() + "\n\n" + howTo)
                .setPositiveButton("Entendi", (d, w) -> markWelcomeSeen())
                .setNeutralButton("Abrir o menu agora", (d, w) -> { markWelcomeSeen(); showOptions(); })
                .setCancelable(false)
                .show();
        }, 2500);
    }

    private void markWelcomeSeen() {
        prefs.edit().putBoolean("welcome_v1", true).apply();
    }

    // =====================================================================================
    // Auto-rolagem nos Shorts
    // =====================================================================================
    /** Permite ao bloqueador apertar "para baixo" como se fosse o controle (Shorts na TV). */
    private class KeysBridge {
        @JavascriptInterface
        public void down() {
            runOnUiThread(() -> {
                web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DPAD_DOWN));
                web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DPAD_DOWN));
            });
        }
    }

    private boolean autoShortsEnabled() {
        return prefs.getBoolean("autoShorts", false);
    }

    private void syncAutoShorts() {
        web.evaluateJavascript("try{localStorage.setItem('escudo-autoshorts','"
            + (autoShortsEnabled() ? "1" : "0") + "');}catch(e){}", null);
    }

    private void toggleAutoShorts() {
        boolean on = !autoShortsEnabled();
        prefs.edit().putBoolean("autoShorts", on).apply();
        syncAutoShorts();
        Toast.makeText(this, on
            ? "Auto-rolagem nos Shorts LIGADA: ao terminar, passa para o próximo"
            : "Auto-rolagem nos Shorts DESLIGADA", Toast.LENGTH_LONG).show();
    }

    private String autoShortsLabel() {
        return "Auto-rolagem nos Shorts: " + (autoShortsEnabled() ? "LIGADA  ✓" : "desligada");
    }

    // =====================================================================================
    // Menu de ajustes
    // =====================================================================================
    private static final String[] FIT_VALUES = {"auto", "100", "97", "95", "92", "90", "85"};

    private void showOptions() {
        String title = "Escudo TV — versão " + BuildConfig.VERSION_CODE + " (" + deviceName() + ")";
        if (!isTv()) {
            String[] items = {autoShortsLabel(), "Recarregar", "Ir para a página inicial", "Procurar atualização"};
            new AlertDialog.Builder(this)
                .setTitle(title)
                .setItems(items, (d, which) -> {
                    if (which == 0) toggleAutoShorts();
                    else if (which == 1) web.reload();
                    else if (which == 2) web.loadUrl(HOME_MOBILE);
                    else updater.manualCheck();
                })
                .show();
            return;
        }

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
            "Procurar atualização",
            autoShortsLabel()
        };
        new AlertDialog.Builder(this)
            .setTitle(title)
            .setItems(items, (d, which) -> {
                if (which < FIT_VALUES.length) {
                    applyFit(FIT_VALUES[which]);
                    Toast.makeText(this, items[which].replace("  ✓", ""), Toast.LENGTH_SHORT).show();
                } else if (which == FIT_VALUES.length) {
                    nextTvUserAgent(true);
                } else if (which == FIT_VALUES.length + 1) {
                    web.reload();
                } else if (which == FIT_VALUES.length + 2) {
                    updater.manualCheck();
                } else {
                    toggleAutoShorts();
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

    // =====================================================================================
    // Utilidades e ciclo de vida
    // =====================================================================================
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
        // Na TV pausa normalmente. No celular/tablet o vídeo continua (segundo plano).
        if (isTv()) web.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (!isTv()) web.evaluateJavascript("window.__escudoBg=true;", null);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (!isTv() && web != null) web.evaluateJavascript("window.__escudoBg=false;", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (updater != null) updater.resumePendingInstall();
    }

    @Override
    protected void onDestroy() {
        stopPlaybackService();
        if (PlaybackService.activityRef.get() == this) PlaybackService.activityRef = new WeakReference<>(null);
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
