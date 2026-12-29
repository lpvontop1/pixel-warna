/* PixelWarna — launcher.c
   Peluncur PixelWarna.exe (subsistem GUI, tanpa jendela konsol).
   Memuat runtime Java bawaan (runtime\bin\server\jvm.dll) lewat JNI_CreateJavaVM di proses
   yang sama, lalu memanggil gg.zdn.pixelwarna.MainKt.main — host Kotlin yang menjalankan
   WebView2. Bila runtime rusak, kotak pesan menjelaskan.

   Dikompilasi: zig cc -target x86_64-windows-gnu -mwindows  (lihat tools/build-windows.sh)
   Penulis: zdn_gg */
#include <windows.h>
#include <jni.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>

typedef jint (JNICALL *PFN_CREATE)(JavaVM **, void **, JavaVMInitArgs *);

static wchar_t exeDir[MAX_PATH];

static void show(const wchar_t *msg) { MessageBoxW(NULL, msg, L"PixelWarna", MB_OK | MB_ICONERROR | MB_SYSTEMMODAL); }

static void join(wchar_t *dst, size_t cap, const wchar_t *a, const wchar_t *b) { _snwprintf(dst, cap, L"%ls%ls", a, b); dst[cap - 1] = 0; }

/* UTF-16 → UTF-8 untuk optionString JVM (nama pengguna boleh berisi karakter non-ASCII). */
static void u8(const wchar_t *in, char *out, int cap) {
  WideCharToMultiByte(CP_UTF8, 0, in, -1, out, cap, NULL, NULL); out[cap - 1] = 0;
}

/* Tulis kesalahan Java ke %LOCALAPPDATA%\PixelWarna\launcher-error.log lalu tampilkan. */
static void reportJavaException(JNIEnv *env) {
  if (!(*env)->ExceptionCheck(env)) return;
  jthrowable ex = (*env)->ExceptionOccurred(env);
  (*env)->ExceptionClear(env);
  char text[2048] = "";
  jclass cls = (*env)->FindClass(env, "java/lang/Throwable");
  if (cls) {
    jmethodID ts = (*env)->GetMethodID(env, cls, "toString", "()Ljava/lang/String;");
    if (ts) {
      jstring s = (jstring)(*env)->CallObjectMethod(env, ex, ts);
      if (s) {
        const char *u = (*env)->GetStringUTFChars(env, s, NULL);
        if (u) { strncpy(text, u, sizeof(text) - 1); (*env)->ReleaseStringUTFChars(env, s, u); }
      }
    }
  }
  wchar_t path[MAX_PATH] = L""; wchar_t local[MAX_PATH] = L"";
  DWORD n = GetEnvironmentVariableW(L"LOCALAPPDATA", local, MAX_PATH);
  if (n > 0 && n < MAX_PATH) { join(path, MAX_PATH, local, L"\\PixelWarna"); CreateDirectoryW(path, NULL); join(path, MAX_PATH, path, L"\\launcher-error.log"); FILE *f = _wfopen(path, L"w"); if (f) { fputs(text, f); fclose(f); } }
  wchar_t msg[2600]; _snwprintf(msg, 2600, L"Kesalahan saat menjalankan PixelWarna:\n%S\n\n%s", text, (n > 0 && n < MAX_PATH) ? L"Rincian: %LOCALAPPDATA%\\PixelWarna\\launcher-error.log" : L"");
  msg[2599] = 0; show(msg);
}

int main(void) {
  wchar_t exe[MAX_PATH]; GetModuleFileNameW(NULL, exe, MAX_PATH);
  wchar_t *slash = wcsrchr(exe, L'\\'); if (slash) *slash = 0; wcscpy(exeDir, exe);
  wchar_t bin[MAX_PATH], jvmPath[MAX_PATH];
  join(bin, MAX_PATH, exeDir, L"\\runtime\\bin");
  join(jvmPath, MAX_PATH, bin, L"\\server\\jvm.dll");

  /* java.dll, net.dll, zip.dll, vcruntime140.dll tinggal di runtime\bin → cari di sana. */
  wchar_t oldPath[32767]; DWORD n = GetEnvironmentVariableW(L"PATH", oldPath, 32767);
  wchar_t newPath[32768]; _snwprintf(newPath, 32768, L"%ls;%ls", bin, (n > 0 && n < 32767) ? oldPath : L""); newPath[32767] = 0;
  SetEnvironmentVariableW(L"PATH", newPath);
  SetDllDirectoryW(bin);

  HMODULE jvm = LoadLibraryW(jvmPath);
  if (!jvm) {
    wchar_t m[700]; _snwprintf(m, 700, L"Runtime Java bawaan PixelWarna tidak ditemukan atau rusak:\n%ls\n\nInstal ulang PixelWarna.", jvmPath); m[699] = 0;
    show(m); return 1;
  }
  PFN_CREATE create = (PFN_CREATE)GetProcAddress(jvm, "JNI_CreateJavaVM");
  if (!create) { show(L"runtime\\bin\\server\\jvm.dll bukan berkas yang benar.\nInstal ulang PixelWarna."); return 1; }

  char dir8[MAX_PATH * 3], bin8[MAX_PATH * 3];
  u8(exeDir, dir8, sizeof(dir8)); u8(bin, bin8, sizeof(bin8));
  static char optDir[MAX_PATH * 3 + 16], optLib[MAX_PATH * 3 + 24], optJna[MAX_PATH * 3 + 24], optCp[(MAX_PATH * 3) * 4 + 160], optErr[MAX_PATH * 3 + 64];
  _snwprintf_s: ;
  snprintf(optDir, sizeof(optDir), "-Dpw.dir=%s", dir8);
  snprintf(optLib, sizeof(optLib), "-Djava.library.path=%s", bin8);
  snprintf(optJna, sizeof(optJna), "-Djna.library.path=%s", dir8);
  snprintf(optCp, sizeof(optCp), "-Djava.class.path=%s\\app\\PixelWarna.jar;%s\\lib\\kotlin-stdlib.jar;%s\\lib\\annotations.jar;%s\\lib\\jna.jar", dir8, dir8, dir8, dir8);
  wchar_t local[MAX_PATH] = L""; DWORD nl = GetEnvironmentVariableW(L"LOCALAPPDATA", local, MAX_PATH);
  char err8[MAX_PATH * 3 + 64] = "";
  if (nl > 0 && nl < MAX_PATH) {
    wchar_t p[MAX_PATH]; join(p, MAX_PATH, local, L"\\PixelWarna"); CreateDirectoryW(p, NULL); join(p, MAX_PATH, p, L"\\hs_err");
    char p8[MAX_PATH * 3]; u8(p, p8, sizeof(p8)); snprintf(err8, sizeof(err8), "-XX:ErrorFile=%s", p8);
  }
  JavaVMOption opts[16]; int k = 0;
  opts[k++].optionString = optCp;
  opts[k++].optionString = optLib;
  opts[k++].optionString = optJna;
  opts[k++].optionString = optDir;
  opts[k++].optionString = "-Xmx512m";
  opts[k++].optionString = "-XX:+UseSerialGC";
  opts[k++].optionString = "-XX:TieredStopAtLevel=1";   /* mulai cepat: aplikasi kecil, JIT penuh tak dibutuhkan */
  opts[k++].optionString = "-Xss1m";
  opts[k++].optionString = "-Dfile.encoding=UTF-8";
  opts[k++].optionString = "-Dstdout.encoding=UTF-8";
  opts[k++].optionString = "-Dstderr.encoding=UTF-8";
  opts[k++].optionString = "-Djava.awt.headless=true";
  opts[k++].optionString = "-XX:+ExitOnOutOfMemoryError";
  if (err8[0]) opts[k++].optionString = err8;
  opts[k++].optionString = "exit";
  JavaVMInitArgs vmArgs; memset(&vmArgs, 0, sizeof(vmArgs));
  vmArgs.version = JNI_VERSION_1_8; vmArgs.nOptions = k; vmArgs.options = opts; vmArgs.ignoreUnrecognized = JNI_TRUE;
  JavaVM *vm = NULL; JNIEnv *env = NULL;
  jint rc = create(&vm, (void **)&env, &vmArgs);
  if (rc != JNI_OK || !env) {
    wchar_t m[300]; _snwprintf(m, 300, L"Java Virtual Machine tidak bisa dimulai (kode %d).\nInstal ulang PixelWarna.", (int)rc); show(m); return 1;
  }
  jclass cls = (*env)->FindClass(env, "gg/zdn/pixelwarna/MainKt");
  if (!cls) { reportJavaException(env); show(L"app\\PixelWarna.jar tidak ditemukan atau rusak.\nInstal ulang PixelWarna."); ExitProcess(2); }
  jmethodID mid = (*env)->GetStaticMethodID(env, cls, "main", "([Ljava/lang/String;)V");
  if (!mid) { reportJavaException(env); ExitProcess(2); }
  jclass sc = (*env)->FindClass(env, "java/lang/String");
  jobjectArray arr = (*env)->NewObjectArray(env, 0, sc, NULL);
  (*env)->CallStaticVoidMethod(env, cls, mid, arr);
  reportJavaException(env);
  ExitProcess(0);   /* WebView sudah ditutup: keluar tanpa menunggu thread JVM */
  return 0;
}
