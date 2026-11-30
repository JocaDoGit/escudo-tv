package com.escudolimpo.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Procura a versão mais recente publicada em Releases no GitHub, baixa o .apk e abre o instalador.
 */
public class Updater {

    /** Repositório onde o GitHub publica as versões. */
    private static final String REPO = "JocaDoGit/escudo-tv";
    private static final String LATEST_URL = "https://api.github.com/repos/" + REPO + "/releases/latest";
    private static final long AUTO_CHECK_INTERVAL_MS = 6L * 60 * 60 * 1000; // 6 horas

    private final Activity activity;
    private final SharedPreferences prefs;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private File pendingApk = null;
    private boolean busy = false;

    public Updater(Activity activity, SharedPreferences prefs) {
        this.activity = activity;
        this.prefs = prefs;
    }

    /** Verificação silenciosa ao abrir o app (no máximo a cada 6 horas). */
    public void autoCheck() {
        long last = prefs.getLong("lastUpdateCheck", 0);
        if (System.currentTimeMillis() - last < AUTO_CHECK_INTERVAL_MS) return;
        check(false);
    }

    /** Verificação pedida pelo usuário no menu. */
    public void manualCheck() {
        check(true);
    }

    private void check(boolean manual) {
        if (busy) return;
        busy = true;
        if (manual) toast("Procurando atualização...");
        worker.execute(() -> {
            try {
                JSONObject release = new JSONObject(httpGetText(LATEST_URL));
                prefs.edit().putLong("lastUpdateCheck", System.currentTimeMillis()).apply();

                int latest = parseVersion(release.optString("tag_name", ""));
                String apkUrl = null;
                long apkSize = 0;
                JSONArray assets = release.optJSONArray("assets");
                if (assets != null) {
                    for (int i = 0; i < assets.length(); i++) {
                        JSONObject a = assets.getJSONObject(i);
                        if (a.optString("name", "").toLowerCase().endsWith(".apk")) {
                            apkUrl = a.optString("browser_download_url", null);
                            apkSize = a.optLong("size", 0);
                            break;
                        }
                    }
                }
                final String url = apkUrl;
                final long size = apkSize;
                final String notes = release.optString("name", "");

                ui.post(() -> {
                    busy = false;
                    if (latest > BuildConfig.VERSION_CODE && url != null) {
                        askToUpdate(latest, url, size, notes);
                    } else if (manual) {
                        toast("Você já está com a versão mais recente (" + BuildConfig.VERSION_CODE + ")");
                    }
                });
            } catch (Exception e) {
                ui.post(() -> {
                    busy = false;
                    if (manual) {
                        toast("Não foi possível verificar. Confira a internet e se o repositório está público.");
                    }
                });
            }
        });
    }

    private void askToUpdate(int version, String url, long size, String notes) {
        String mb = size > 0 ? String.format(" (%.1f MB)", size / 1048576.0) : "";
        new AlertDialog.Builder(activity)
            .setTitle("Nova versão disponível")
            .setMessage("Versão " + version + mb + " pronta para instalar.\nVocê está na versão "
                + BuildConfig.VERSION_CODE + ".\n\nAtualizar agora?")
            .setPositiveButton("Atualizar", (d, w) -> download(url))
            .setNegativeButton("Depois", null)
            .show();
    }

    private void download(String url) {
        AlertDialog progress = new AlertDialog.Builder(activity)
            .setTitle("Baixando atualização")
            .setMessage("0%")
            .setCancelable(false)
            .show();

        worker.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = new File(activity.getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("sem pasta");
                File out = new File(dir, "EscudoTV.apk");

                conn = open(url);
                long total = conn.getContentLengthLong();
                try (InputStream in = conn.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                    byte[] buf = new byte[32768];
                    long done = 0;
                    int n;
                    int lastPct = -1;
                    while ((n = in.read(buf)) != -1) {
                        os.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int pct = (int) (done * 100 / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                ui.post(() -> progress.setMessage(pct + "%"));
                            }
                        }
                    }
                }
                ui.post(() -> {
                    progress.dismiss();
                    pendingApk = out;
                    install();
                });
            } catch (Exception e) {
                ui.post(() -> {
                    progress.dismiss();
                    toast("Falha ao baixar a atualização. Tente de novo mais tarde.");
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    /** Chamado também no onResume, caso o usuário tenha acabado de dar a permissão. */
    public void resumePendingInstall() {
        if (pendingApk != null && activity.getPackageManager().canRequestPackageInstalls()) install();
    }

    private void install() {
        if (pendingApk == null || !pendingApk.exists()) return;

        // A TV precisa permitir que o Escudo TV instale apps (pedido só na primeira vez)
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            try {
                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
                toast("Ative \"Permitir desta fonte\" e volte. A instalação continua sozinha.");
            } catch (ActivityNotFoundException e) {
                new AlertDialog.Builder(activity)
                    .setTitle("Permissão necessária")
                    .setMessage("Vá em Configurações → Apps → Segurança e restrições → Fontes desconhecidas "
                        + "e ative o Escudo TV. Depois abra o app de novo.")
                    .setPositiveButton("OK", null)
                    .show();
            }
            return;
        }

        File apk = pendingApk;
        pendingApk = null;
        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            activity.startActivity(intent);
        } catch (ActivityNotFoundException e) {
            toast("Esta TV não abriu o instalador. Instale o .apk pelo pen drive.");
        }
    }

    // ---------- utilidades ----------

    private static int parseVersion(String tag) {
        String digits = tag.replaceAll("[^0-9]", "");
        if (digits.isEmpty()) return 0;
        try {
            return Integer.parseInt(digits.length() > 9 ? digits.substring(0, 9) : digits);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("User-Agent", "EscudoTV-Updater");
        c.setRequestProperty("Accept", "application/vnd.github+json, application/octet-stream");
        int code = c.getResponseCode();
        if (code >= 400) throw new Exception("HTTP " + code);
        return c;
    }

    private static String httpGetText(String url) throws Exception {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            c.disconnect();
        }
    }

    private void toast(String msg) {
        Toast.makeText(activity, msg, Toast.LENGTH_LONG).show();
    }
}
