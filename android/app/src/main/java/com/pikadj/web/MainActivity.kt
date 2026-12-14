package com.pikadj.web

import android.Manifest
import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var localServer: PikaWebLocalServer
    private var playbackService: DjPlaybackService? = null
    private var serviceBound = false

    private val serviceConn = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val binder = service as? DjPlaybackService.LocalBinder
            playbackService = binder?.getService()
            serviceBound = true
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            playbackService = null
            serviceBound = false
        }
    }

    inner class PikaBridge {
        @JavascriptInterface
        fun updatePlayback(title: String, artist: String, artworkUrl: String, playing: Boolean) {
            playbackService?.updateNowPlaying(title, artist, artworkUrl, playing)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.parseColor("#121212")
        window.navigationBarColor = Color.parseColor("#121212")

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 101)
            }
        }

        localServer = PikaWebLocalServer(applicationContext)
        val port = localServer.start()

        val serviceIntent = Intent(this, DjPlaybackService::class.java)
        ContextCompat.startForegroundService(this, serviceIntent)
        bindService(serviceIntent, serviceConn, Context.BIND_AUTO_CREATE)

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#121212"))
            overScrollMode = WebView.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_DEFAULT
            }

            addJavascriptInterface(PikaBridge(), "PikaNative")

            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    request?.grant(request.resources)
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val u = request?.url?.toString() ?: return false
                    return !u.startsWith("http://127.0.0.1:$port")
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    injectNativeMediaBridge()
                }
            }
        }

        ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
            val sys = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.updatePadding(top = sys.top, bottom = sys.bottom)
            insets
        }

        setContentView(webView)
        webView.loadUrl("http://127.0.0.1:$port/")

        DjPlaybackService.actionListener = { action ->
            runOnUiThread {
                val js = when (action) {
                    "play" -> "window.__pikaDispatchMedia && window.__pikaDispatchMedia('play');"
                    "pause" -> "window.__pikaDispatchMedia && window.__pikaDispatchMedia('pause');"
                    "next" -> "window.__pikaDispatchMedia && window.__pikaDispatchMedia('nexttrack');"
                    "prev" -> "window.__pikaDispatchMedia && window.__pikaDispatchMedia('previoustrack');"
                    else -> ""
                }
                if (js.isNotEmpty()) webView.evaluateJavascript(js, null)
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    moveTaskToBack(true)
                }
            }
        })
    }

    private fun injectNativeMediaBridge() {
        val script = """
            (function() {
              if (window.__pikaNativeHooked) return;
              window.__pikaNativeHooked = true;
              const handlers = {};
              if (navigator.mediaSession) {
                const origSetAction = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
                navigator.mediaSession.setActionHandler = function(action, fn) {
                  handlers[action] = fn;
                  try { origSetAction(action, fn); } catch(e) {}
                };
              }
              window.__pikaDispatchMedia = function(action) {
                if (typeof handlers[action] === 'function') {
                  handlers[action]();
                  return;
                }
                const audios = document.querySelectorAll('audio');
                if (action === 'play') audios.forEach(a => a.paused && a.src && a.play().catch(()=>{}));
                if (action === 'pause') audios.forEach(a => !a.paused && a.pause());
              };
              setInterval(function() {
                if (!window.PikaNative) return;
                const ms = navigator.mediaSession;
                const meta = ms && ms.metadata;
                const title = (meta && meta.title) || 'PikaDJ';
                const artist = (meta && meta.artist) || 'DJ Mix';
                const art = (meta && meta.artwork && meta.artwork[0] && meta.artwork[0].src) || '';
                const audios = Array.from(document.querySelectorAll('audio'));
                const playing = audios.some(a => !a.paused && !a.ended && a.currentTime > 0);
                window.PikaNative.updatePlayback(title, artist, art, playing);
              }, 1500);
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    override fun onDestroy() {
        DjPlaybackService.actionListener = null
        if (serviceBound) {
            runCatching { unbindService(serviceConn) }
            serviceBound = false
        }
        localServer.stop()
        webView.destroy()
        super.onDestroy()
    }
}
