// PixelWarna — Pw.kt
// Binding JNA ke pwwebview2.dll (shim C WebView2). Semua string wchar_t memakai WString.
// Konvensi panggil stdcall (satu-satunya ABI x64 Windows).
//
// Penulis: zdn_gg
package gg.zdn.pixelwarna

import com.sun.jna.Callback
import com.sun.jna.Library
import com.sun.jna.Native
import com.sun.jna.WString
import java.io.File

object Pw {
    interface MessageCb : Callback { fun invoke(json: WString) }
    interface ReadyCb : Callback { fun invoke(ok: Int, detail: WString) }
    interface VoidCb : Callback { fun invoke() }
    interface UiFn : Callback { fun invoke(token: Int) }

    interface User32 : Library {
        fun MessageBoxW(hwnd: Int?, text: WString, caption: WString, type: Int): Int
    }

    @Suppress("FunctionName")   // nama C
    interface Api : Library {
        /** 0 jendela ditutup; 2 loader hilang; 3 runtime WebView2 hilang; 4 jendela gagal dibuat. Memblokir. */
        fun pw_run(title: WString, url: WString, host: WString, folder: WString, userData: WString,
                   width: Int, height: Int, cb: MessageCb, ready: ReadyCb, onClose: VoidCb, debug: Int): Int
        fun pw_post(json: WString): Int
        fun pw_save_dialog(defaultName: WString, filter: WString, out: CharArray, cap: Int): Int
        fun pw_open_external(url: WString): Int
        fun pw_copy_image(data: ByteArray, len: Int): Int
        fun pw_copy_text(text: WString): Int
        fun pw_share(path: WString): Int
        fun pw_run_ui(token: Int, fn: UiFn): Int
        fun pw_quit()
        fun pw_force_close()
        fun pw_notify(text: WString)
    }

    fun load(path: String): Api = Native.load(path, Api::class.java)

    private var user32: User32? = null
    /** Kotak pesan Windows (juga dipakai saat kesalahan fatal). */
    fun messageBox(text: String, title: String, icon: Int): Int {
        try {
            val u = user32 ?: Native.load("user32", User32::class.java).also { user32 = it }
            return u.MessageBoxW(null, WString(text), WString(title), 0x1000 /* MB_SYSTEMMODAL */ or icon)
        } catch (e: Throwable) {
            // upaya terakhir: rundll32 (format argumen tidak resmi, tetapi tanpa JNA)
            try { ProcessBuilder("rundll32.exe", "user32.dll,MessageBoxW", text, title, "0x30").start().waitFor() } catch (e2: Exception) { }
            return 0
        }
    }
}
