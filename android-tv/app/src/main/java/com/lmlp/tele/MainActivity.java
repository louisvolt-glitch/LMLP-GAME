package com.lmlp.tele;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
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
        String page = "<html><body style=\"margin:0;background:#050a16;color:#e2e8f0;font-family:sans-serif;"
                + "display:flex;align-items:center;justify-content:center;height:100vh;text-align:center\">"
                + "<div><div style=\"font-size:80px\">📡</div><h1 style=\"color:#a5f3fc\">Pas de connexion</h1>"
                + "<p style=\"font-size:22px;color:#94a3b8\">Vérifiez Internet sur la télé, puis réessayez.</p>"
                + "<button autofocus onclick=\"location.href='" + ADRESSE + "'\" "
                + "style=\"font-size:26px;padding:16px 40px;border-radius:14px;border:3px solid #22d3ee;"
                + "background:#0e7490;color:#fff;font-weight:bold\">Réessayer</button></div></body></html>";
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

    // Bouton « Retour » de la télécommande : page précédente, sinon quitter l'app
    @Override
    public boolean onKeyDown(int code, KeyEvent ev) {
        if (code == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(code, ev);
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
