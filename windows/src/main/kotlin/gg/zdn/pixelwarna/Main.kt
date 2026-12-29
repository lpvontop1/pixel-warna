// PixelWarna — Main.kt (Windows)
// Titik masuk host Kotlin/JVM. Dipanggil peluncur PixelWarna.exe (JNI_CreateJavaVM, proses sama).
// Tugas: muat pwwebview2.dll, cek WebView2 Runtime, jalankan WebView fullscreen (pw_run memblok).
//
// Penulis: zdn_gg
package gg.zdn.pixelwarna

import com.sun.jna.WString
import java.io.File

fun main(args: Array<String>) {
    try {
        run()
    } catch (e: Throwable) {
        try { Pw.messageBox("PixelWarna gagal dimulai.\n\n${e.message ?: e}", "PixelWarna", 0x10) } catch (e2: Throwable) { }
        Runtime.getRuntime().halt(1)
    }
}

private fun debugEnabled(): Boolean = System.getProperty("pw.debug") != null

private fun run() {
    val dir = File(System.getProperty("pw.dir") ?: ".").absoluteFile
    val local = System.getenv("LOCALAPPDATA")
    val dataRoot = File(if (local != null && local.isNotBlank()) local else dir.absolutePath, "PixelWarna")
    dataRoot.mkdirs()

    val dll = File(dir, "pwwebview2.dll")
    if (!dll.isFile) throw IllegalStateException("Berkas ${dll.name} tidak ditemukan di $dir.\nInstal ulang PixelWarna.")
    val www = File(dir, "www")
    if (!File(www, "index.html").isFile) throw IllegalStateException("Folder www tidak ditemukan di $dir.\nInstal ulang PixelWarna.")
    val lib = Pw.load(dll.absolutePath)
    val host = Host(lib, dir, dataRoot)
    host.initLog()

    // WebView2 Runtime ada? (pw_run = 3 bila tidak) → tawarkan pemasangan dari bootstrapper yang dibundel.
    val userData = File(dataRoot, "webview2").apply { mkdirs() }
    val opts = arrayOf(
        WString(Host.TITLE), WString("https://${Host.VIRTUAL_HOST}/index.html"), WString(Host.VIRTUAL_HOST),
        WString(www.absolutePath), WString(userData.absolutePath)
    )
    fun start(): Int = lib.pw_run(opts[0], opts[1], opts[2], opts[3], opts[4], 1280, 800, host.onMessage, host.onReady, host.onClose, if (debugEnabled()) 1 else 0)
    var rc = start()
    if (rc == 3) {
        val boot = File(dir, "redist").listFiles()?.firstOrNull { it.name.equals("MicrosoftEdgeWebview2Setup.exe", true) || it.name.equals("WebView2Bootstrapper.exe", true) }
        if (boot != null && Pw.messageBox(
                "PixelWarna memakai Microsoft Edge WebView2 Runtime untuk antarmukanya, tetapi belum terpasang di Windows ini.\n\nInstal sekarang? (unduh ±2 MB dari Microsoft, butuh internet)",
                Host.TITLE, 0x24 /* MB_YESNO | MB_ICONQUESTION */) == 6 /* IDYES */) {
            val code = ProcessBuilder(boot.absolutePath, "/silent").inheritIO().start().waitFor()
            if (code == 0) rc = start() else Pw.messageBox("Pemasangan WebView2 Runtime gagal (kode $code).\nInstal manual dari halaman Microsoft Edge WebView2.", Host.TITLE, 0x30)
        }
        if (rc == 3) lib.pw_open_external(WString("https://developer.microsoft.com/microsoft-edge/webview2/"))
    }
}
