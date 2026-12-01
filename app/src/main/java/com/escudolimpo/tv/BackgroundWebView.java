package com.escudolimpo.tv;

import android.content.Context;
import android.view.View;
import android.webkit.WebView;

/**
 * Navegador que continua "achando" que está na tela quando o app é minimizado
 * ou a tela é bloqueada. Sem isso, o Android pausa vídeos com som em segundo plano.
 * Só é ativado no celular / tablet (na TV o comportamento é o normal).
 */
public class BackgroundWebView extends WebView {

    private boolean keepPlayingInBackground = false;

    public BackgroundWebView(Context context) {
        super(context);
    }

    public void setKeepPlayingInBackground(boolean keep) {
        keepPlayingInBackground = keep;
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        // Minimizar o app ou bloquear a tela manda GONE/INVISIBLE para o navegador,
        // que então pausa o vídeo. No celular/tablet, ele continua sempre "visível".
        super.onWindowVisibilityChanged(keepPlayingInBackground ? View.VISIBLE : visibility);
    }

    @Override
    protected void onVisibilityChanged(View changedView, int visibility) {
        super.onVisibilityChanged(changedView, keepPlayingInBackground ? View.VISIBLE : visibility);
    }
}
