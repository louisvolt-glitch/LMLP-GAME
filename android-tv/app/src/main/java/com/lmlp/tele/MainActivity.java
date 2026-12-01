package com.lmlp.tele;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * LMLP Télé : ouvre directement l'écran télé du jeu en ligne.
 * L'app affiche toujours la dernière version du site GitHub Pages :
 * les modifications du jeu apparaissent sans réinstaller l'app.
 */
public class MainActivity extends Activity {

    private static final String ADRESSE = "https://louisvolt-glitch.github.io/LMLP-GAME/?tele=1";

    private WebView web;

    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);   // la télé ne se met pas en veille pendant la partie
        cacherBarres();

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#050a16"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // sons et vidéos sans devoir cliquer
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " LMLP-TV");

        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView vue, WebResourceRequest req) {
                return false;   // tous les liens restent dans l'app
            }

            @Override
            public void onReceivedError(WebView vue, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) afficherHorsLigne();
            }
        });

        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        setContentView(web);
        web.requestFocus();

        if (etat != null) web.restoreState(etat);
        else web.loadUrl(ADRESSE);
    }

    private void afficherHorsLigne() {
        String page = "<html><head><meta charset=\"utf-8\"></head><body style=\"margin:0;background:#050a16;color:#e2e8f0;font-family:sans-serif;"
                + "display:flex;align-items:center;justify-content:center;height:100vh;text-align:center\">"
                + "<div><div style=\"font-size:80px\">📡</div><h1 style=\"color:#a5f3fc\">Pas de connexion</h1>"
                + "<p style=\"font-size:22px;color:#94a3b8\">Vérifiez Internet sur la télé, puis réessayez.</p>"
                + "<button autofocus onclick=\"location.href='" + ADRESSE + "'\" "
                + "style=\"font-size:26px;padding:16px 40px;border-radius:14px;border:3px solid #22d3ee;"
                + "background:#0e7490;color:#fff;font-weight:bold\">Réessayer</button>"
                + "<p id=\"n\" style=\"font-size:18px;color:#64748b;margin-top:22px\"></p></div>"
                + "<script>var s=10;setInterval(function(){s--;document.getElementById('n').textContent="
                + "'Nouvel essai automatique dans '+Math.max(0,s)+' s';if(s<=0)location.href='" + ADRESSE + "';},1000);</script>"
                + "</body></html>";
        web.loadDataWithBaseURL(null, page, "text/html", "utf-8", null);
    }

    private void cacherBarres() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) cacherBarres();
    }

    // Télécommande :
    //  - ⏯ Lecture/Pause : met la partie en pause pour tout le monde (géré par la page) ;
    //  - Retour : la page demande « Quitter l'écran télé ? » ; sur l'écran du code, Retour ferme l'app.
    @Override
    public boolean dispatchKeyEvent(KeyEvent ev) {
        int k = ev.getKeyCode();
        boolean media = k == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || k == KeyEvent.KEYCODE_MEDIA_PLAY || k == KeyEvent.KEYCODE_MEDIA_PAUSE;
        if (web != null && (media || k == KeyEvent.KEYCODE_BACK)) {
            if (ev.getAction() == KeyEvent.ACTION_DOWN && ev.getRepeatCount() == 0) {
                if (media) {
                    web.evaluateJavascript("window.tvTouche && tvTouche('pause')", null);
                } else {
                    web.evaluateJavascript("(window.tvRetour && tvRetour()) ? 1 : 0", new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String r) {
                            if ("1".equals(r)) return;
                            if (web.canGoBack()) web.goBack(); else finish();
                        }
                    });
                }
            }
            return true;
        }
        return super.dispatchKeyEvent(ev);
    }

    @Override
    protected void onSaveInstanceState(Bundle etat) {
        super.onSaveInstanceState(etat);
        if (web != null) web.saveState(etat);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
