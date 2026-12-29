// PixelWarna — tools/hosttest/HostTest.kt
// Uji fungsional host Kotlin (Windows) di Linux dengan Pw.Api palsu:
// dispatcher, fetchUrl asli (HTTPS), saveFile, share, copyImage, openExternal,
// handshake tutup jendela, event ready, dan pesan tak sah.
// Dijalankan oleh tools/test-windows-host.sh — juga di atas runtime jlink dengan
// daftar modul yang sama dengan payload Windows (membuktikan modul cukup).
//
// Penulis: zdn_gg
package gg.zdn.pixelwarna.hosttest

import com.sun.jna.WString
import gg.zdn.pixelwarna.Host
import gg.zdn.pixelwarna.Json
import gg.zdn.pixelwarna.Pw
import java.io.File
import java.util.Base64
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.TimeUnit

class FakeApi : Pw.Api {
    val posted = ConcurrentLinkedQueue<String>()
    var nextSavePath: String? = null
    var shareResult = 2
    var copyResult = 1
    var external: String? = null
    var forceClosed = 0
    var notified: String? = null
    override fun pw_run(title: WString, url: WString, host: WString, folder: WString, userData: WString, width: Int, height: Int, cb: Pw.MessageCb, ready: Pw.ReadyCb, onClose: Pw.VoidCb, debug: Int): Int = 0
    override fun pw_post(json: WString): Int { posted.add(json.toString()); return 1 }
    override fun pw_save_dialog(defaultName: WString, filter: WString, out: CharArray, cap: Int): Int {
        val p = nextSavePath ?: return 0
        p.toCharArray().copyInto(out)
        return 1
    }
    override fun pw_open_external(url: WString): Int { external = url.toString(); return 1 }
    override fun pw_copy_image(data: ByteArray, len: Int): Int = copyResult
    override fun pw_copy_text(text: WString): Int = 1
    override fun pw_share(path: WString): Int = shareResult
    override fun pw_run_ui(token: Int, fn: Pw.UiFn): Int { fn.invoke(token); return 1 }
    override fun pw_quit() {}
    override fun pw_force_close() { forceClosed++ }
    override fun pw_notify(text: WString) { notified = text.toString() }
}

var failures = 0
fun check(cond: Boolean, label: String, detail: Any? = null) {
    if (cond) println("  OK   $label") else { failures++; println("  GAGAL $label  ${detail ?: ""}") }
}

fun main(args: Array<String>) {
    val tmp = createTempDir(prefix = "pw-host-")
    System.setProperty("LOCALAPPDATA", tmp.path)   // digunakan Host.initLog
    val api = FakeApi()
    val host = Host(api, File(args.getOrElse(0) { "." }), tmp)
    host.initLog()
    java.util.logging.Logger.getLogger("pixelwarna").let { it.useParentHandlers = true; it.addHandler(java.util.logging.ConsoleHandler().also { c -> c.level = java.util.logging.Level.ALL }) }
    fun call(json: String): Map<String, Any?> {
        while (api.posted.isNotEmpty()) api.posted.poll()
        host.onMessage.invoke(WString(json))
        var wait = 0
        while (api.posted.isEmpty() && wait++ < 600) Thread.sleep(25)   // ≤15 dtk (fetchUrl)
        val r = api.posted.poll() ?: return emptyMap()
        @Suppress("UNCHECKED_CAST") return Json.parseObject(r)
    }

    println("1. info")
    var r = call("""{"id":"c1","name":"info","args":{}}""")
    @Suppress("UNCHECKED_CAST") var res = r["result"] as? Map<String, Any?>
    check(r["id"] == "c1" && r["ok"] == true && res?.get("platform") == "windows" && res["author"] == "zdn_gg", "info platform/author", r)
    check(res!!["version"] == Host.VERSION, "info versi", res)

    println("2. fetchUrl nyata (HTTPS, UA)")
    r = call("""{"id":"c2","name":"fetchUrl","args":{"url":"https://httpbin.org/get?.pixel=1","headers":{"Accept":"application/json"}}}""")
    res = r["result"] as? Map<String, Any?>
    check(r["ok"] == true && res?.get("ok") == true && res["status"].toString() == "200", "fetchUrl 200", r.toString().take(120))
    val bytes = Base64.getDecoder().decode(res?.get("bytes").toString())
    check(bytes.size > 100 && String(bytes).contains("\"url\""), "isi JSON httpbin", String(bytes).take(80))
    println("     contentType=${res?.get("contentType")} ukuran=${bytes.size}")
    r = call("""{"id":"c3","name":"fetchUrl","args":{"url":"https://httpbin.org/status/404"}}""")
    check(r["ok"] == true && (r["result"] as Map<*, *>)["ok"] == false, "fetchUrl non-2xx dilaporkan", r.toString().take(200))
    r = call("""{"id":"c4","name":"fetchUrl","args":{"url":"ftp://x/y"}}""")
    check(r["ok"] == false && (r["error"] as String).contains("tidak sah"), "fetchUrl url ditolak", r)
    r = call("""{"id":"c5","name":"fetchUrl","args":{"url":"https://127.0.0.1:9/"}}""")
    check(r["ok"] == true && (r["result"] as Map<*, *>)["ok"] == false, "fetchUrl gagal koneksi → ok:false", r.toString().take(200))

    println("3. saveFile")
    val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47.toByte(), 13, 10, 26, 10, 1, 2, 3)
    val b64 = Base64.getEncoder().encodeToString(png)
    val dest = File(tmp, "Pictures/PixelWarna/karya saya.png").apply { parentFile.mkdirs() }
    api.nextSavePath = dest.path
    r = call("""{"id":"c6","name":"saveFile","args":{"name":"karya saya.png","mime":"image/png","bytes":"$b64"}}""")
    res = r["result"] as? Map<String, Any?>
    check(r["ok"] == true && res?.get("ok") == true && res["path"] == dest.path && dest.readBytes().contentEquals(png), "saveFile menulis berkas", r)
    api.nextSavePath = null   // dialog dibatalkan
    r = call("""{"id":"c7","name":"saveFile","args":{"name":"karya.png","mime":"image/png","bytes":"$b64"}}""")
    res = r["result"] as? Map<String, Any?>
    check(r["ok"] == true && (r["result"] as? Map<*, *>)?.get("canceled") == true, "saveFile dibatalkan", r)
    r = call("""{"id":"c8","name":"saveFile","args":{"name":"karya.png","mime":"image/png","bytes":""}}""")
    check(r["ok"] == false, "saveFile data kosong", r)

    println("4. share")
    val shareFile = File(File(System.getenv("USERPROFILE") ?: tmp.path, "Pictures"), "PixelWarna/bagi.png")
    api.shareResult = 2
    r = call("""{"id":"c9","name":"share","args":{"name":"bagi.png","mime":"image/png","bytes":"$b64","text":"karya","title":"PixelWarna"}}""")
    res = (r["result"] as? Map<String, Any?>) ?: emptyMap()
    check(r["ok"] == true && res["method"] == "explorer" && shareFile.readBytes().contentEquals(png), "share → Pictures + explorer", r)
    api.shareResult = 1
    r = call("""{"id":"c10","name":"share","args":{"name":"bagi.png","mime":"image/png","bytes":"$b64","text":"karya"}}""")
    check((r["result"] as Map<*, *>)["method"] == "share", "share → dialog Bagikan Windows", r)
    r = call("""{"id":"c11","name":"share","args":{"text":"karya","title":"T"}}""")
    check(r["ok"] == true && (r["result"] as Map<*, *>)["method"] == "clipboard", "share teks → clipboard", r)

    println("5. copyImage / openExternal / vibrate / tak dikenal")
    r = call("""{"id":"c12","name":"copyImage","args":{"bytes":"$b64","mime":"image/png"}}""")
    check(r["ok"] == true && (r["result"] as Map<*, *>)["ok"] == true, "copyImage", r)
    r = call("""{"id":"c13","name":"openExternal","args":{"url":"https://example.com/x?a=1"}}""")
    check(r["ok"] == true && api.external == "https://example.com/x?a=1", "openExternal", r)
    r = call("""{"id":"c14","name":"openExternal","args":{"url":"javascript:alert(1)"}}""")
    check(r["ok"] == true && (r["result"] as Map<*, *>)["ok"] == false, "openExternal menolak skema lain", r)
    r = call("""{"id":"c15","name":"vibrate","args":{}}""")
    check(r["ok"] == true && (r["result"] as Map<*, *>)["ok"] == false, "vibrate → didukung=false", r)
    r = call("""{"id":"c16","name":"nobادي","args":{}}""")
    check(r["ok"] == false && (r["error"] as String).contains("tidak dikenal"), "metode tak dikenal", r)

    println("6. ready / handshake tutup")
    while (api.posted.isNotEmpty()) api.posted.poll()
    host.onReady.invoke(1, WString(""))
    check(api.posted.poll()?.contains("\"type\":\"ready\"") == true, "event ready dikirim")
    api.posted.clear()
    host.onClose.invoke()
    var ev = ""; var wait = 0
    while (ev.isEmpty() && wait++ < 100) { ev = api.posted.poll() ?: ""; Thread.sleep(20) }
    check(ev.contains("\"name\":\"flush\"") && ev.contains("\"id\":\"close-"), "event flush dikirim saat WM_CLOSE", ev)
    val id = Json.parseObject(ev)["id"].toString()
    host.onMessage.invoke(WString("""{"id":"$id","ok":true,"result":{"ok":true}}"""))   // balasan JS
    wait = 0; while (api.forceClosed == 0 && wait++ < 100) Thread.sleep(20)
    check(api.forceClosed == 1, "jendela ditutup setelah JS membalas", api.forceClosed)

    println("7. pesan tak sah & JSON")
    host.onMessage.invoke(WString("{bukan json"))
    wait = 0; while (api.notified == null && wait++ < 50) Thread.sleep(20)
    check(api.notified?.contains("tidak sah") == true, "pesan rusak → kotak pesan, tanpa crash", api.notified)
    val pj = Json.parse("""{"a":[1,2.5,-3e2,true,null],"b":"x\u00e9\n"}""").toString(); check(pj == "{a=[1, 2.5, -300.0, true, null], b=xé\n}", "parse lengkap", pj)
    check(Json.write(mapOf("k" to "é\"\\", "n" to 5L, "d" to 1.5, "z" to null)) == """{"k":"é\"\\","n":5,"d":1.5,"z":null}""", "write + escape")

    println("8. JNA dimuat")
    try {
        val libc = com.sun.jna.Native.load("c", Clib::class.java)
        check(libc.getpid() > 0, "JNA geteuid/getpid")
    } catch (e: Throwable) { check(false, "JNA", e) }

    println(if (failures == 0) "SEMUA UJI HOST LULUS" else "$failures UJI HOST GAGAL")
    kotlin.system.exitProcess(if (failures == 0) 0 else 1)
}

interface Clib : com.sun.jna.Library {
    fun getpid(): Int
}
