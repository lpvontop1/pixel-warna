// PixelWarna — Host.kt (Windows)
// Jembatan JavaScript ↔ Kotlin/JVM lewat WebView2 (chrome.webview.postMessage).
// bridge.js mengirim {id, name, args} (string JSON); host membalas {id, ok, result|error} lewat pw_post.
// Operasi berat berjalan di thread pekerja; yang menyentuh UI (dialog, clipboard, Explorer) di-marshal
// ke thread UI lewat pw_run_ui agar tidak memblokir event WebView2.
//
// Penulis: zdn_gg
package gg.zdn.pixelwarna

import com.sun.jna.WString
import java.io.File
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.Base64
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.logging.FileHandler
import java.util.logging.Level
import java.util.logging.Logger
import java.util.logging.SimpleFormatter

class Host(val lib: Pw.Api, val appDir: File, val dataRoot: File) {
    companion object {
        const val VERSION = "1.0.0"
        const val AUTHOR = "zdn_gg"
        const val TITLE = "PixelWarna"
        const val VIRTUAL_HOST = "pixelwarna.app"
        const val UA = "PixelWarna/1.0 (Windows; color-by-number game; contact: zdn_gg)"
        const val MAX_DOWNLOAD = 25 * 1024 * 1024
        private val URL_OK = Regex("^https?://", RegexOption.IGNORE_CASE)
        private val BAD_NAME = Regex("[\\\\/:*?\"<>|\\p{Cntrl}]")
    }

    private val log = Logger.getLogger("pixelwarna")
    private val uiCalls = ConcurrentHashMap<Int, () -> Any?>()
    private val uiSeq = AtomicInteger()
    private val replies = ConcurrentHashMap<String, CompletableFuture<Boolean>>()
    private val replySeq = AtomicInteger()

    /** Dipanggil pwwebview2.dll pada thread UI: cari closure lalu jalankan. */
    private val uiFn = object : Pw.UiFn {
        override fun invoke(token: Int) {
            val fn = uiCalls.remove(token) ?: return
            try { fn() } catch (e: Throwable) { log.log(Level.WARNING, "ui: $e") }
        }
    }

    /** Pesan dari WebView2 (thread UI). Dilempar ke thread pekerja supaya event loop bebas. */
    val onMessage = object : Pw.MessageCb {
        override fun invoke(json: WString) {
            try {
                val msg = Json.parseObject(json.toString())
                val id = str(msg, "id")
                val name = str(msg, "name")
                if (name.isEmpty()) {
                    // balasan JS untuk event host (mis. 'flush' saat jendela ditutup)
                    replies.remove(id)?.complete(true)
                    return
                }
                @Suppress("UNCHECKED_CAST")
                val args = (msg["args"] as? Map<String, Any?>) ?: emptyMap()
                Thread({ handle(id, name, args) }, "pw-host").start()
            } catch (e: Exception) {
                log.log(Level.WARNING, "pesan tidak sah", e)
                lib.pw_notify(WString("PixelWarna menerima pesan tidak sah dari WebView: ${e.message}"))
            }
        }
    }

    /** WebView siap (ok = 1) atau gagal (ok = 0, detail). */
    val onReady = object : Pw.ReadyCb {
        override fun invoke(ok: Int, detail: WString) {
            if (ok == 1) {
                post(mapOf("type" to "ready", "platform" to "windows", "version" to VERSION))
                log.info("WebView2 siap")
            } else {
                val d = detail?.toString() ?: ""
                log.severe("WebView2 gagal: $d")
                Pw.messageBox("$TITLE tidak bisa menampilkan antarmuka.\n$d", TITLE, 0x10)
                lib.pw_force_close()
            }
        }
    }

    /** WM_CLOSE: minta JS menyimpan (flush IndexedDB) dulu, tunggu maksimal 2 detik, lalu tutup. */
    val onClose = object : Pw.VoidCb {
        override fun invoke() {
            Thread({
                val id = "close-" + replySeq.incrementAndGet()
                val f = CompletableFuture<Boolean>()
                replies[id] = f
                post(mapOf("type" to "event", "name" to "flush", "id" to id))
                try { f.get(2, TimeUnit.SECONDS) } catch (e: Exception) { }
                replies.remove(id)
                lib.pw_force_close()
            }, "pw-close").start()
        }
    }

    // ── Util ─────────────────────────────────────────────────────────────
    private fun str(args: Map<String, Any?>, key: String): String = args[key]?.toString() ?: ""
    private fun bytesOf(args: Map<String, Any?>): ByteArray? {
        val b64 = str(args, "bytes")
        if (b64.isEmpty()) return null
        return Base64.getDecoder().decode(b64)
    }
    private fun safeName(raw: String): String = raw.replace(BAD_NAME, "_").trim().ifBlank { "berkas" }
    private fun homeDir(): File = File(System.getenv("USERPROFILE") ?: (System.getenv("LOCALAPPDATA") ?: appDir.absolutePath))
    private fun picturesDir(): File = File(File(homeDir(), "Pictures"), "PixelWarna")

    fun post(obj: Map<String, Any?>) { lib.pw_post(WString(Json.write(obj))) }
    fun respond(id: String, result: Any?) { post(mapOf("id" to id, "ok" to true, "result" to result)) }
    fun respondError(id: String, msg: String) { post(mapOf("id" to id, "ok" to false, "error" to msg)) }

    /** Jalankan fn di thread UI dan tunggu hasilnya (jangan dipanggil dari thread UI sendiri). */
    private fun <T> onUi(fn: () -> T): T {
        val f = CompletableFuture<T>()
        val token = uiSeq.incrementAndGet()
        uiCalls[token] = { try { f.complete(fn()) } catch (e: Throwable) { f.completeExceptionally(e) } }
        if (lib.pw_run_ui(token, uiFn) != 1) { uiCalls.remove(token); throw IllegalStateException("thread antarmuka tidak tersedia") }
        return try { f.get(15, TimeUnit.MINUTES) } catch (e: java.util.concurrent.ExecutionException) { throw (e.cause as? Exception) ?: e }
    }

    // ── Dispatcher ──────────────────────────────────────────────────────
    private fun handle(id: String, name: String, args: Map<String, Any?>) {
        try {
            when (name) {
                "info" -> respond(id, mapOf("platform" to "windows", "version" to VERSION, "build" to System.getProperty("os.version"), "author" to AUTHOR))
                "vibrate" -> respond(id, mapOf("ok" to false, "supported" to false))   // Windows tanpa getar; UI memakai peringatan kecil
                "saveFile" -> saveFile(id, args)
                "share" -> share(id, args)
                "openExternal" -> {
                    val url = str(args, "url")
                    if (!URL_OK.containsMatchIn(url)) { respond(id, mapOf("ok" to false, "error" to "url tidak sah")); return }
                    val r = onUi { lib.pw_open_external(WString(url)) }
                    respond(id, mapOf("ok" to (r == 1)))
                }
                "copyImage" -> {
                    val bytes = bytesOf(args)
                    val r = onUi { if (bytes == null || bytes.isEmpty()) 0 else lib.pw_copy_image(bytes, bytes.size) }
                    respond(id, mapOf("ok" to (r == 1)))
                }
                "fetchUrl" -> fetchUrl(id, args)
                else -> respondError(id, "metode tidak dikenal: $name")
            }
        } catch (e: Exception) {
            log.log(Level.WARNING, "$name gagal", e)
            respondError(id, e.message ?: e.toString())
        }
    }

    // ── Simpan berkas (dialog "Simpan sebagai"; gambar default ke Pictures\PixelWarna) ──
    private fun saveFile(id: String, args: Map<String, Any?>) {
        val bytes = bytesOf(args)
        if (bytes == null || bytes.isEmpty()) { respondError(id, "data kosong"); return }
        val name = safeName(str(args, "name").ifBlank { "berkas" })
        val mime = str(args, "mime").ifBlank { "application/octet-stream" }
        val image = mime.startsWith("image/")
        val dir = if (image) picturesDir() else File(homeDir(), "Documents")
        runCatching { dir.mkdirs() }
        val filter = when {
            image -> "Gambar PNG\u0000*.png\u0000Semua berkas\u0000*.*\u0000"
            name.endsWith(".pxw", true) -> "Karya PixelWarna (*.pxw)\u0000*.pxw\u0000Semua berkas\u0000*.*\u0000"
            else -> "Semua berkas\u0000*.*\u0000"
        }
        val out = CharArray(1024)
        val chosen = onUi {
            val def = File(dir, name).absolutePath
            if (lib.pw_save_dialog(WString(def), WString(filter), out, out.size) == 1) String(out).substringBefore('\u0000') else null
        }
        if (chosen.isNullOrEmpty()) { respond(id, mapOf("ok" to false, "canceled" to true)); return }
        File(chosen).writeBytes(bytes)
        log.info("simpan: $chosen (${bytes.size} bait)")
        respond(id, mapOf("ok" to true, "path" to chosen, "method" to "dialog"))
    }

    // ── Bagikan (galeri Pictures\PixelWarna + dialog Bagikan Windows / Explorer) ──
    private fun share(id: String, args: Map<String, Any?>) {
        val bytes = bytesOf(args)
        val text = str(args, "text")
        val title = str(args, "title").ifBlank { TITLE }
        if (bytes == null || bytes.isEmpty()) {
            val ok = onUi { lib.pw_copy_text(WString(text.ifBlank { title })) } == 1
            respond(id, mapOf("ok" to ok, "method" to "clipboard"))
            return
        }
        val dir = picturesDir()
        runCatching { dir.mkdirs() }
        val file = File(dir, safeName(str(args, "name").ifBlank { "pixelwarna.png" }))
        file.writeBytes(bytes)
        val method = onUi { lib.pw_copy_image(bytes, bytes.size); lib.pw_share(WString(file.absolutePath)) }
        if (method == 0) respond(id, mapOf("ok" to false, "error" to "Explorer tidak bisa dibuka", "path" to file.absolutePath))
        else respond(id, mapOf("ok" to true, "method" to (if (method == 1) "share" else "explorer"), "path" to file.absolutePath))
    }

    // ── Fetch asli tanpa CORS ────────────────────────────────────────────
    private val httpClient: HttpClient by lazy {
        HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NORMAL).connectTimeout(Duration.ofSeconds(20)).build()
    }

    private fun fetchUrl(id: String, args: Map<String, Any?>) {
        val url = str(args, "url")
        if (!URL_OK.containsMatchIn(url)) { respondError(id, "URL tidak sah"); return }
        try {
            val builder = HttpRequest.newBuilder(URI.create(url.trim())).timeout(Duration.ofSeconds(30))
                .header("User-Agent", UA).header("Accept", "*/*")
            @Suppress("UNCHECKED_CAST")
            (args["headers"] as? Map<String, Any?>)?.forEach { (k, v) ->
                val key = k.toString()
                if (key.isNotBlank()) runCatching { builder.header(key, v?.toString() ?: "") }   // header terlarang dilewati
            }
            val resp = httpClient.send(builder.GET().build(), HttpResponse.BodyHandlers.ofInputStream())
            val body = resp.body().use { input ->
                val buf = java.io.ByteArrayOutputStream()
                val chunk = ByteArray(64 * 1024)
                var total = 0L
                while (true) {
                    val n = input.read(chunk)
                    if (n < 0) break
                    total += n
                    if (total > MAX_DOWNLOAD) { resp.body().close(); respondError(id, "berkas terlalu besar"); return }
                    buf.write(chunk, 0, n)
                }
                buf.toByteArray()
            }
            val status = resp.statusCode()
            if (status !in 200..299) { respond(id, mapOf("ok" to false, "status" to status, "error" to "HTTP $status")); return }
            val type = resp.headers().firstValue("content-type").orElse("")
            respond(id, mapOf("ok" to true, "status" to status, "contentType" to type, "bytes" to Base64.getEncoder().encodeToString(body)))
        } catch (e: Exception) {
            log.info("fetchUrl $url: ${e.message}")
            respond(id, mapOf("ok" to false, "error" to (e.message ?: e.toString())))
        }
    }

    // ── Log ─────────────────────────────────────────────────────────────
    fun initLog() {
        runCatching {
            val fh = FileHandler(File(dataRoot, "host.log").absolutePath, 256_000, 2, true)
            fh.encoding = "UTF-8"
            fh.formatter = SimpleFormatter()
            log.addHandler(fh)
            log.useParentHandlers = false
            log.level = Level.INFO
        }
    }
}
