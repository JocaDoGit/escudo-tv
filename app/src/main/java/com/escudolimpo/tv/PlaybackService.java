package com.escudolimpo.tv;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.lang.ref.WeakReference;

/**
 * Mantém o vídeo tocando com a tela bloqueada ou o app minimizado (celular / tablet).
 * Mostra uma notificação de mídia com Tocar/Pausar e Fechar, e controles na tela de bloqueio.
 */
public class PlaybackService extends Service {

    static final String ACTION_UPDATE = "com.escudolimpo.tv.UPDATE";
    static final String ACTION_PLAY = "com.escudolimpo.tv.PLAY";
    static final String ACTION_PAUSE = "com.escudolimpo.tv.PAUSE";
    static final String ACTION_CLOSE = "com.escudolimpo.tv.CLOSE";
    static final String EXTRA_PLAYING = "playing";
    static final String EXTRA_TITLE = "title";

    private static final String CHANNEL_ID = "escudo_playback";
    private static final int NOTIFICATION_ID = 7;

    /** O app que está tocando (para repassar os botões da notificação). */
    static WeakReference<MainActivity> activityRef = new WeakReference<>(null);

    private MediaSession session;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private boolean playing = false;
    private String title = "Escudo TV";

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Reprodução", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Controles do vídeo tocando em segundo plano");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);

        session = new MediaSession(this, "EscudoTV");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { forward("play"); }
            @Override public void onPause() { forward("pause"); }
            @Override public void onStop() { forward("pause"); }
        });
        session.setActive(true);

        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "EscudoTV:playback");
        wakeLock.setReferenceCounted(false);
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wm != null) {
            wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "EscudoTV:playback");
            wifiLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_UPDATE.equals(action)) {
            playing = intent.getBooleanExtra(EXTRA_PLAYING, false);
            String t = intent.getStringExtra(EXTRA_TITLE);
            if (t != null && !t.trim().isEmpty()) title = t.trim();
            refresh();
        } else if (ACTION_PLAY.equals(action)) {
            forward("play");
            refresh();
        } else if (ACTION_PAUSE.equals(action)) {
            forward("pause");
            refresh();
        } else if (ACTION_CLOSE.equals(action)) {
            forward("close");
            shutdown();
        } else {
            refresh();
        }
        return START_NOT_STICKY;
    }

    private void forward(String command) {
        MainActivity a = activityRef.get();
        if (a != null) a.controlPlayback(command);
    }

    private void refresh() {
        // tela de bloqueio / fone de ouvido
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build());
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, "Escudo TV")
            .build());

        Notification n = buildNotification();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, n);
        }

        // Mantém processador e Wi-Fi ativos só enquanto toca
        if (playing) {
            if (!wakeLock.isHeld()) wakeLock.acquire();
            if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
        } else {
            releaseLocks();
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        PendingIntent openPi = PendingIntent.getActivity(this, 0, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Action toggle = new Notification.Action.Builder(
            Icon.createWithResource(this, playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play),
            playing ? "Pausar" : "Tocar",
            servicePi(playing ? ACTION_PAUSE : ACTION_PLAY, 1)).build();
        Notification.Action close = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
            "Fechar", servicePi(ACTION_CLOSE, 2)).build();

        return new Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_escudo)
            .setContentTitle(title)
            .setContentText(playing ? "Tocando em segundo plano" : "Pausado")
            .setContentIntent(openPi)
            .setOngoing(playing)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(toggle)
            .addAction(close)
            .setStyle(new Notification.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0, 1))
            .build();
    }

    private PendingIntent servicePi(String action, int code) {
        Intent i = new Intent(this, PlaybackService.class).setAction(action);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void releaseLocks() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
    }

    private void shutdown() {
        releaseLocks();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /** Fechou o app pela lista de apps recentes: para tudo. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        forward("pause");
        shutdown();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        releaseLocks();
        if (session != null) session.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
