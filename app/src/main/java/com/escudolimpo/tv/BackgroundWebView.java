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
        if (keepPlayingInBackground && visibility != View.GONE) {
            // Minimizado (INVISIBLE) ou tela bloqueada: continua como visível
            super.onWindowVisibilityChanged(View.VISIBLE);
        } else {
            super.onWindowVisibilityChanged(visibility);
        }
    }
}
