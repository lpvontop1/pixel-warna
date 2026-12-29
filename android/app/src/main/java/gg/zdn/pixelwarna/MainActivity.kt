// PixelWarna — MainActivity.kt
// WebView layar penuh (immersive, edge-to-edge, safe-area notch) yang memuat www/index.html
// lewat WebViewAssetLoader (origin https://appassets.androidplatform.net → konteks aman,
// IndexedDB/WebAudio/fetch bekerja seperti di browser). Jembatan JS: Host.kt.
//
// Penulis: zdn_gg
package gg.zdn.pixelwarna

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.WindowManager
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat

class MainActivity : AppCompatActivity() {
    companion object {
        const val ASSET_HOST = "appassets.androidplatform.net"
        private const val TAG = "PixelWarna"
    }

    private lateinit var web: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private lateinit var host: Host
    private var fileChooserCb: ValueCallback<Array<Uri>>? = null
    private var pendingSave: Host.PendingSave? = null
    private var pendingPermSave: Host.PendingSave? = null

    // Simpan berkas non-gambar (.pxw) lewat pemilih lokasi Android (SAF)
    private val createDoc = registerForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
        val p = pendingSave; pendingSave = null
        if (p == null) return@registerForActivityResult
        if (uri == null) { host.respond(p.id, org.json.JSONObject().put("ok", false).put("canceled", true)); return@registerForActivityResult }
        try {
            val os = contentResolver.openOutputStream(uri) ?: throw java.io.IOException("tidak bisa membuka berkas tujuan")
            os.use { it.write(p.bytes) }
            host.respond(p.id, org.json.JSONObject().put("ok", true).put("path", p.name).put("method", "saf"))
            Toast.makeText(this, "Tersimpan: ${p.name}", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) { Log.w(TAG, "createDoc: ${e.message}"); host.respondError(p.id, e.message ?: "gagal menyimpan") }
    }
    private val openDoc = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileChooserCb?.onReceiveValue(uri?.let { arrayOf(it) } ?: null); fileChooserCb = null
    }
    private val writePerm = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        pendingPermSave?.let { host.onStoragePermission(it, ok) }; pendingPermSave = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        immersive()
        val paper = if ((resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES) 0xFF161418.toInt() else 0xFFF4ECDD.toInt()
        web = WebView(this)
        web.setBackgroundColor(paper)
        web.isVerticalScrollBarEnabled = false
        // Menahan jari di teks/gambar tidak memunculkan menu "Salin / Terjemahkan / Pilih semua"
        // (diperkuat user-select: none di CSS; kolom isian tetap bisa disalin).
        web.isLongClickable = false
        web.setOnLongClickListener { true }
        web.isHorizontalScrollBarEnabled = false
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100                       // skala font sistem tidak merusak tata letak piksel
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setGeolocationEnabled(false)
        }
        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(ASSET_HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == ASSET_HOST) return false
                // tautan luar dibuka di browser, bukan di dalam WebView
                try { startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (e: Exception) { Log.w(TAG, "open: ${e.message}") }
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(webView: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileChooserCb?.onReceiveValue(null)
                fileChooserCb = cb
                return try {
                    openDoc.launch(params.acceptTypes)
                    true
                } catch (e: Exception) { fileChooserCb = null; false }
            }
            override fun onJsAlert(view: WebView, title: String, message: String, result: JsResult): Boolean {
                Toast.makeText(this@MainActivity, message, Toast.LENGTH_SHORT).show(); result.confirm(); return true
            }
        }
        host = Host(this, web)
        web.addJavascriptInterface(host, "AndroidHost")
        setContentView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // PW.back() → "true" bila aplikasi menangani (tutup modal/kembali layar), "false" bila di menu → keluar ke latar
                web.evaluateJavascript("(function(){ try { return String(window.PW && window.PW.back ? window.PW.back() : false); } catch (e) { return 'false'; } })()") { handled ->
                    if (handled != "\"true\"") moveTaskToBack(true)
                }
            }
        })
        if (savedInstanceState == null) web.loadUrl("https://$ASSET_HOST/assets/www/index.html")
        else web.restoreState(savedInstanceState)
    }

    private fun immersive() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
        }
        val ctl = WindowInsetsControllerCompat(window, window.decorView)
        ctl.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        ctl.hide(WindowInsetsCompat.Type.systemBars())
    }

    override fun onResume() {
        super.onResume()
        immersive()
    }

    override fun onPause() {
        web.evaluateJavascript("window.PW && window.PW.flush && window.PW.flush()", null)
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        web.removeJavascriptInterface("AndroidHost")
        web.destroy()
        super.onDestroy()
    }

    fun saveViaPicker(p: Host.PendingSave) {
        pendingSave = p
        try { createDoc.launch(p.name) } catch (e: Exception) { pendingSave = null; host.respondError(p.id, e.message ?: "pemilih berkas tidak tersedia") }
    }

    fun requestStoragePermission(p: Host.PendingSave) {
        pendingPermSave = p
        writePerm.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
    }
}
