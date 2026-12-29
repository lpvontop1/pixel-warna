// PixelWarna — Host.kt
// Jembatan JavaScript ↔ Kotlin (addJavascriptInterface "AndroidHost").
// Metode dipanggil dari thread JavaBridge milik WebView; apa pun yang menyentuh UI
// dialihkan ke runOnUiThread. Hasil dikirim balik lewat PW.bridge._nativeResult/_nativeError.
//
// Penulis: zdn_gg
package gg.zdn.pixelwarna

import android.Manifest
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL

class Host(private val activity: Activity, private val web: WebView) {
    class PendingSave(val id: String, val name: String, val mime: String, val bytes: ByteArray)

    companion object {
        private const val TAG = "PixelWarna"
        const val UA = "PixelWarna/1.0 (Android; color-by-number game)"
        const val MAX_DOWNLOAD = 25 * 1024 * 1024
    }

    // ── Info & getar ─────────────────────────────────────────────────────
    @JavascriptInterface
    fun getInfo(): String = info().toString()

    private fun info(): JSONObject {
        val v = try { activity.packageManager.getPackageInfo(activity.packageName, 0).versionName } catch (e: Exception) { "?" }
        return JSONObject().put("platform", "android").put("version", v).put("build", Build.VERSION.SDK_INT.toString())
            .put("device", Build.MODEL ?: "").put("author", "zdn_gg")
    }

    @JavascriptInterface
    fun vibrate(ms: Int) {
        try {
            val vib = activity.getSystemService(android.content.Context.VIBRATOR_SERVICE) as android.os.Vibrator
            if (!vib.hasVibrator()) return
            vib.vibrate(android.os.VibrationEffect.createOneShot(ms.coerceIn(10, 400).toLong(), android.os.VibrationEffect.DEFAULT_AMPLITUDE))
        } catch (e: Exception) { Log.w(TAG, "vibrate: ${e.message}") }
    }

    // ── Dispatcher ──────────────────────────────────────────────────────
    /** Dipanggil JS: _call(id, namaMetode, argsJson). Selalu true bila diterima. */
    @JavascriptInterface
    fun _call(id: String, name: String, argsJson: String): Boolean {
        Thread {
            try {
                val args = if (argsJson.isBlank()) JSONObject() else JSONObject(argsJson)
                when (name) {
                    "info" -> respond(id, info())
                    "vibrate" -> { vibrate(args.optInt("ms", 40)); respondOk(id) }
                    "saveFile" -> save(id, args)
                    "share" -> share(id, args)
                    "openExternal" -> openExternal(id, args.optString("url", ""))
                    "fetchUrl" -> fetchUrl(id, args)
                    "copyImage" -> respondError(id, "clipboard gambar tidak didukung di Android")
                    else -> respondError(id, "metode tidak dikenal: $name")
                }
            } catch (e: Exception) {
                Log.w(TAG, "_call $name: ${e.message}")
                respondError(id, e.message ?: "kesalahan host")
            }
        }.start()
        return true
    }

    fun respond(id: String, json: JSONObject) {
        val js = "window.PW&&PW.bridge&&PW.bridge._nativeResult(${JSONObject.quote(id)},${json.toString()})"
        activity.runOnUiThread { web.evaluateJavascript(js, null) }
    }
    fun respondOk(id: String) = respond(id, JSONObject().put("ok", true))
    fun respondError(id: String, msg: String) {
        val js = "window.PW&&PW.bridge&&PW.bridge._nativeError(${JSONObject.quote(id)},${JSONObject.quote(msg)})"
        activity.runOnUiThread { web.evaluateJavascript(js, null) }
    }

    private fun bytesOf(args: JSONObject): ByteArray? {
        val b64 = args.optString("bytes", "") ?: ""
        if (b64.isEmpty()) return null
        return Base64.decode(b64, Base64.DEFAULT)
    }
    private fun safeName(raw: String): String = raw.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trim().ifEmpty { "berkas" }

    // ── Simpan berkas ───────────────────────────────────────────────────
    fun save(id: String, args: JSONObject) {
        val bytes = bytesOf(args) ?: run { respondError(id, "data kosong"); return }
        val name = safeName(args.optString("name", "berkas"))
        val mime = args.optString("mime", "application/octet-stream").ifEmpty { "application/octet-stream" }
        val pending = PendingSave(id, name, mime, bytes)
        if (mime.startsWith("image/")) {
            // Gambar → galeri perangkat (Pictures/PixelWarna)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) activity.runOnUiThread { saveImageQ(pending) }
            else saveImageLegacy(pending)
        } else {
            // Lainnya (mis. .pxw) → pemilih lokasi (SAF)
            activity.runOnUiThread { (activity as? MainActivity)?.saveViaPicker(pending) ?: respondError(id, "tidak tersedia") }
        }
    }

    private fun saveImageQ(p: PendingSave) {
        try {
            val resolver = activity.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, p.name)
                put(MediaStore.Images.Media.MIME_TYPE, p.mime)
                put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/PixelWarna")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                ?: run { respondError(p.id, "tidak bisa menulis ke galeri"); return }
            resolver.openOutputStream(uri)?.use { it.write(p.bytes) } ?: run { resolver.delete(uri, null, null); respondError(p.id, "gagal menulis"); return }
            values.clear(); values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            respond(p.id, JSONObject().put("ok", true).put("path", "Pictures/PixelWarna/" + p.name).put("method", "gallery"))
        } catch (e: Exception) {
            Log.w(TAG, "saveImageQ: ${e.message}"); respondError(p.id, e.message ?: "gagal menyimpan gambar")
        }
    }

    private fun saveImageLegacy(p: PendingSave) {
        // Android 8–9: butuh izin tulis penyimpanan
        val granted = ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        if (!granted) {
            activity.runOnUiThread { (activity as? MainActivity)?.requestStoragePermission(p) ?: respondError(p.id, "izin ditolak") }
            return
        }
        try {
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "PixelWarna")
            dir.mkdirs()
            val file = File(dir, p.name)
            FileOutputStream(file).use { it.write(p.bytes) }
            MediaScannerConnection.scanFile(activity, arrayOf(file.absolutePath), arrayOf(p.mime), null)
            respond(p.id, JSONObject().put("ok", true).put("path", file.absolutePath).put("method", "gallery"))
        } catch (e: Exception) { Log.w(TAG, "saveImageLegacy: ${e.message}"); respondError(p.id, e.message ?: "gagal menyimpan gambar") }
    }

    /** Setelah izin diberikan (Android 8–9) — dipanggil MainActivity. */
    fun onStoragePermission(p: PendingSave, granted: Boolean) { if (granted) saveImageLegacy(p) else respondError(p.id, "izin penyimpanan ditolak") }

    // ── Berbagi ─────────────────────────────────────────────────────────
    private fun share(id: String, args: JSONObject) {
        val bytes = bytesOf(args)
        val title = args.optString("title", "PixelWarna")
        val text = args.optString("text", "")
        activity.runOnUiThread {
            try {
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, text.ifEmpty { title })
                    putExtra(Intent.EXTRA_SUBJECT, title)
                }
                if (bytes != null && !bytes.isEmpty()) {
                    val dir = File(activity.cacheDir, "share").apply { mkdirs() }
                    val file = File(dir, safeName(args.optString("name", "pixelwarna.png")))
                    FileOutputStream(file).use { it.write(bytes) }
                    val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
                    send.type = args.optString("mime", "image/png").ifEmpty { "image/png" }
                    send.putExtra(Intent.EXTRA_STREAM, uri)
                    send.putExtra(Intent.EXTRA_TITLE, title)
                    send.clipData = android.content.ClipData.newRawUri(title, uri)
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                val chooser = Intent.createChooser(send, "Bagikan lewat").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                activity.startActivity(chooser)
                respond(id, JSONObject().put("ok", true).put("method", "chooser"))
            } catch (e: Exception) { Log.w(TAG, "share: ${e.message}"); respondError(id, e.message ?: "gagal berbagi") }
        }
    }

    // ── Tautan luar ──────────────────────────────────────────────────────
    private fun openExternal(id: String, url: String) {
        activity.runOnUiThread {
            try {
                if (!Regex("^https?://").containsMatchIn(url)) throw IllegalArgumentException("url tidak sah")
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                respond(id, JSONObject().put("ok", true))
            } catch (e: Exception) { respond(id, JSONObject().put("ok", false).put("error", e.message)) }
        }
    }

    // ── Fetch asli (tanpa CORS) ──────────────────────────────────────────
    private fun fetchUrl(id: String, args: JSONObject) {
        val url = args.optString("url", "")
        if (!Regex("^https?://").containsMatchIn(url)) { respondError(id, "URL tidak sah"); return }
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 20000; readTimeout = 30000; instanceFollowRedirects = true
                setRequestProperty("User-Agent", UA)
                setRequestProperty("Accept", "*/*")
                val headers = args.optJSONObject("headers")
                headers?.keys()?.asSequence()?.forEach { k -> setRequestProperty(k, headers.optString(k, "")) }
            }
            val status = conn.responseCode
            if (status !in 200..299) { respond(id, JSONObject().put("ok", false).put("status", status).put("error", "HTTP $status")); return }
            val type = conn.contentType ?: ""
            val buf = ByteArrayOutputStream()
            conn.inputStream.use { input ->
                val chunk = ByteArray(64 * 1024); var n: Int; var total = 0
                while (input.read(chunk).also { n = it } > 0) { total += n; if (total > MAX_DOWNLOAD) { respondError(id, "berkas terlalu besar"); return }; buf.write(chunk, 0, n) }
            }
            respond(id, JSONObject().put("ok", true).put("status", status).put("contentType", type).put("bytes", Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP)))
        } catch (e: Exception) {
            Log.w(TAG, "fetchUrl: ${e.message}"); respond(id, JSONObject().put("ok", false).put("error", e.message ?: "kesalahan jaringan"))
        } finally { conn?.disconnect() }
    }
}
