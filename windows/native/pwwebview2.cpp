// PixelWarna — pwwebview2.cpp
// Shim C (ABI) di atas Microsoft Edge WebView2 untuk host Kotlin/JVM (Windows 11).
//
//  pw_run   : buat jendela + WebView2, jalankan message loop sampai jendela ditutup.
//             Setiap pesan JS (chrome.webview.postMessage(JSON string)) diteruskan ke
//             callback Kotlin (di thread UI). Balasan dari Kotlin masuk lewat pw_post.
//  pw_post  : thread-safe — marshal ke thread UI lewat PostMessage → PostWebMessageAsJson.
//  pw_save_dialog : dialog "Simpan sebagai" native (modal, thread UI).
//  pw_copy_image  : PNG → clipboard (CF_DIB) lewat WIC.
//  pw_open_external, pw_notify, pw_quit.
//
// Dikompilasi: zig c++ -target x86_64-windows-gnu -shared  (lihat tools/build-windows.sh)
// Penulis: zdn_gg
#include <windows.h>
#include <shlwapi.h>
#include <commdlg.h>
#include <wincodec.h>
#include <objbase.h>
#include <shellapi.h>
#include <string>
#include <vector>
#include <cstdlib>
#include "WebView2.h"   // dari NuGet Microsoft.Web.WebView2 (MIT)

typedef void(__stdcall *PW_MESSAGE_CB)(LPCWSTR json);
typedef void(__stdcall *PW_READY_CB)(int ok, LPCWSTR detail);
typedef void(__stdcall *PW_VOID_CB)();
typedef void(__stdcall *PW_UI_FN)(int token);
struct UiCall { PW_UI_FN fn; int token; };
static PW_VOID_CB g_closeCb = nullptr;   // WM_CLOSE → Kotlin flush IndexedDB dulu, lalu pw_force_close()
static bool g_closing = false;

static HINSTANCE g_hInst = nullptr;
static HWND g_hWnd = nullptr;
static ICoreWebView2Controller *g_ctl = nullptr;
static ICoreWebView2 *g_core = nullptr;
static PW_MESSAGE_CB g_cb = nullptr;
static PW_READY_CB g_ready = nullptr;
static bool g_debug = false;
static const UINT WM_PW_POST = WM_APP + 1;
static const UINT WM_PW_UI = WM_APP + 2;
static HMODULE g_loader = nullptr;
static EventRegistrationToken g_msgToken{};

typedef HRESULT(__stdcall *PFN_CreateEnv)(PCWSTR browserFolder, PCWSTR userDataFolder, ICoreWebView2EnvironmentOptions *opts, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *cb);
typedef HRESULT(__stdcall *PFN_GetVersion)(PCWSTR folder, LPWSTR *ver);
static PFN_CreateEnv pfnCreateEnv = nullptr;

static bool loadLoader() {
  if (g_loader) return true;
  wchar_t dir[MAX_PATH]; GetModuleFileNameW(g_hInst, dir, MAX_PATH);
  std::wstring p(dir); size_t s = p.find_last_of(L"\\/"); if (s != std::wstring::npos) p = p.substr(0, s + 1);
  p += L"WebView2Loader.dll";
  g_loader = LoadLibraryW(p.c_str());
  if (!g_loader) g_loader = LoadLibraryW(L"WebView2Loader.dll");
  if (!g_loader) return false;
  pfnCreateEnv = (PFN_CreateEnv)GetProcAddress(g_loader, "CreateCoreWebView2EnvironmentWithOptions");
  return pfnCreateEnv != nullptr;
}

// Makro boilerplate COM untuk handler kita
#define PW_COM_IMPL(CLASS, IFACE)                                                 \
  ULONG ref_ = 1;                                                                 \
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **obj) override {    \
    if (riid == __uuidof(IUnknown) || riid == IID_##IFACE) { *obj = this; AddRef(); return S_OK; } \
    *obj = nullptr; return E_NOINTERFACE; }                                       \
  ULONG STDMETHODCALLTYPE AddRef() override { return ++ref_; }                     \
  ULONG STDMETHODCALLTYPE Release() override { ULONG r = --ref_; if (!r) delete this; return r; }

class MessageHandler : public ICoreWebView2WebMessageReceivedEventHandler {
  PW_COM_IMPL(MessageHandler, ICoreWebView2WebMessageReceivedEventHandler)
public:
  HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2 *, ICoreWebView2WebMessageReceivedEventArgs *args) override {
    LPWSTR msg = nullptr;
    if (SUCCEEDED(args->TryGetWebMessageAsString(&msg)) && msg) {
      if (g_cb) g_cb(msg);                 // string JSON dari bridge.js → Kotlin mem-parse
      CoTaskMemFree(msg);
    } else {
      LPWSTR js = nullptr;                  // bukan string (objek) → JSON mentah
      if (SUCCEEDED(args->get_WebMessageAsJson(&js)) && js) { if (g_cb) g_cb(js); CoTaskMemFree(js); }
    }
    return S_OK;
  }
};

class ControllerCompleted : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
  PW_COM_IMPL(ControllerCompleted, ICoreWebView2CreateCoreWebView2ControllerCompletedHandler)
  std::wstring url_, host_, folder_;
public:
  ControllerCompleted(const std::wstring &url, const std::wstring &host, const std::wstring &folder) : url_(url), host_(host), folder_(folder) {}
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT err, ICoreWebView2Controller *ctl) override {
    if (FAILED(err) || !ctl) { if (g_ready) g_ready(0, L"CreateCoreWebView2Controller gagal."); return E_FAIL; }
    g_ctl = ctl;
    ctl->get_CoreWebView2(&g_core);
    // Pengaturan: matikan menu konteks/zoom/pinch/swipe/akselerator browser — aplikasi mengelola sendiri.
    ICoreWebView2Settings *s = nullptr;
    if (SUCCEEDED(g_core->get_Settings(&s)) && s) {
      s->put_AreDefaultContextMenusEnabled(false);
      s->put_AreDevToolsEnabled(g_debug);
      s->put_IsZoomControlEnabled(false);
      ICoreWebView2Settings3 *s3 = nullptr;
      if (SUCCEEDED(s->QueryInterface(IID_ICoreWebView2Settings3, (void **)&s3)) && s3) { s3->put_AreBrowserAcceleratorKeysEnabled(false); s3->Release(); }
      ICoreWebView2Settings5 *s5 = nullptr;   // IsPinchZoomEnabled (zoom cubit dikelola aplikasi)
      if (SUCCEEDED(s->QueryInterface(IID_ICoreWebView2Settings5, (void **)&s5)) && s5) { s5->put_IsPinchZoomEnabled(false); s5->Release(); }
      s->Release();
    }
    // Host virtual: https://<host>/… → folder www (konteks aman, bukan file://)
    std::wstring start = url_;
    ICoreWebView2_3 *c3 = nullptr;
    if (!host_.empty() && !folder_.empty() && SUCCEEDED(g_core->QueryInterface(IID_ICoreWebView2_3, (void **)&c3)) && c3) {
      if (SUCCEEDED(c3->SetVirtualHostNameToFolderMapping(host_.c_str(), folder_.c_str(), COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW)))
        start = L"https://" + host_ + L"/index.html";
      c3->Release();
    }
    ICoreWebView2_2 *c2 = nullptr;
    if (SUCCEEDED(g_core->QueryInterface(IID_ICoreWebView2_2, (void **)&c2)) && c2) { c2->add_WebMessageReceived(new MessageHandler(), &g_msgToken); c2->Release(); }
    RECT r; GetClientRect(g_hWnd, &r); ctl->put_Bounds(r);
    ctl->put_ZoomFactor(1.0);
    g_core->Navigate(start.c_str());
    if (g_ready) g_ready(1, L"");
    return S_OK;
  }
};

class EnvCompleted : public ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
  PW_COM_IMPL(EnvCompleted, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler)
  std::wstring url_, host_, folder_;
public:
  EnvCompleted(const std::wstring &url, const std::wstring &host, const std::wstring &folder) : url_(url), host_(host), folder_(folder) {}
  HRESULT STDMETHODCALLTYPE Invoke(HRESULT err, ICoreWebView2Environment *env) override {
    if (FAILED(err) || !env) { if (g_ready) g_ready(0, L"WebView2 Runtime tidak tersedia (CreateCoreWebView2Environment gagal)."); return E_FAIL; }
    return env->CreateCoreWebView2Controller(g_hWnd, new ControllerCompleted(url_, host_, folder_));
  }
};

static void updateBounds() {
  if (!g_ctl) return;
  RECT r; GetClientRect(g_hWnd, &r); g_ctl->put_Bounds(r);
}

static LRESULT CALLBACK wndProc(HWND h, UINT msg, WPARAM wp, LPARAM lp) {
  switch (msg) {
    case WM_SIZE: updateBounds(); return 0;
    case WM_SETFOCUS: if (g_ctl) g_ctl->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC); return 0;
    case WM_GETMINMAXINFO: { auto *m = (MINMAXINFO *)lp; m->ptMinTrackSize.x = 360; m->ptMinTrackSize.y = 240; return 0; }
    case WM_CLOSE:
      if (g_closing || !g_closeCb) DestroyWindow(h); else g_closeCb();   // Kotlin: tunggu flush lalu pw_force_close()
      return 0;
    case WM_APP + 2: { auto *c = (UiCall *)lp; if (c) c->fn(c->token); delete c; return 0; }
    case WM_DESTROY:
      if (g_core) {
        ICoreWebView2_2 *c2 = nullptr;
        if (SUCCEEDED(g_core->QueryInterface(IID_ICoreWebView2_2, (void **)&c2)) && c2) { c2->remove_WebMessageReceived(g_msgToken); c2->Release(); }
        g_core->Release(); g_core = nullptr;
      }
      if (g_ctl) { g_ctl->Close(); g_ctl->Release(); g_ctl = nullptr; }
      PostQuitMessage(0); return 0;
    case WM_APP + 1: { auto *txt = (LPWSTR)lp; if (txt) { if (g_core) g_core->PostWebMessageAsJson(txt); free(txt); } return 0; }
  }
  return DefWindowProcW(h, msg, wp, lp);
}

extern "C" {
  /** Jalankan aplikasi (memblokir sampai jendela ditutup). 0 = normal; 2 loader hilang; 3 runtime hilang. */
  __declspec(dllexport) int __stdcall pw_run(LPCWSTR title, LPCWSTR url, LPCWSTR host, LPCWSTR folder, LPCWSTR userData, int width, int height, PW_MESSAGE_CB cb, PW_READY_CB ready, PW_VOID_CB onClose, int debug) {
    g_cb = cb; g_ready = ready; g_closeCb = onClose; g_debug = debug != 0; g_closing = false;
    if (!loadLoader()) { if (ready) ready(0, L"WebView2Loader.dll tidak ditemukan di folder aplikasi."); return 2; }
    PFN_GetVersion getVersion = (PFN_GetVersion)GetProcAddress(g_loader, "GetAvailableCoreWebView2BrowserVersionString");
    if (getVersion) { LPWSTR v = nullptr; HRESULT hr = getVersion(nullptr, &v); if (v) CoTaskMemFree(v); if (FAILED(hr) || !v) { if (ready) ready(0, L"WebView2 Runtime belum terpasang di Windows ini."); return 3; } }
    // DPI per-monitor agar kanvas piksel tajam (abaikan bila JVM sudah menyetel)
    HMODULE u32 = GetModuleHandleW(L"user32");
    if (u32) { typedef BOOL(WINAPI *PFN_DPI)(HANDLE); PFN_DPI sd = (PFN_DPI)GetProcAddress(u32, "SetProcessDpiAwarenessContext"); if (sd) sd((HANDLE)(INT_PTR)-4); /* DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4 */ }
    OleInitialize(nullptr);
    WNDCLASSEXW wc{}; wc.cbSize = sizeof(wc); wc.style = CS_HREDRAW | CS_VREDRAW; wc.lpfnWndProc = wndProc;
    wc.hInstance = g_hInst; wc.hCursor = LoadCursorW(nullptr, (LPCWSTR)IDC_ARROW);
    wc.hIcon = LoadIconW(g_hInst, MAKEINTRESOURCEW(1)); wc.hIconSm = LoadIconW(g_hInst, MAKEINTRESOURCEW(1));   // ikon aplikasi (resource 1)

    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1); wc.lpszClassName = L"PixelWarnaWindow";
    RegisterClassExW(&wc);
    g_hWnd = CreateWindowExW(0, L"PixelWarnaWindow", title, WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT, width > 0 ? width : 1280, height > 0 ? height : 800, nullptr, nullptr, g_hInst, nullptr);
    if (!g_hWnd) return 4;
    ShowWindow(g_hWnd, SW_SHOWMAXIMIZED); updateBounds();
    std::wstring sUrl(url ? url : L""), sHost(host ? host : L""), sFolder(folder ? folder : L""), sUserData(userData && *userData ? userData : L"");
    pfnCreateEnv(nullptr, sUserData.c_str(), nullptr, new EnvCompleted(sUrl, sHost, sFolder));
    MSG m;
    while (GetMessageW(&m, nullptr, 0, 0) > 0) { TranslateMessage(&m); DispatchMessageW(&m); }
    OleUninitialize();
    return 0;
  }
  __declspec(dllexport) int __stdcall pw_post(LPCWSTR json) {
    if (!g_hWnd || !json) return 0;
    size_t n = (wcslen(json) + 1) * sizeof(wchar_t);
    LPWSTR copy = (LPWSTR)malloc(n); if (!copy) return 0;
    memcpy(copy, json, n);
    return PostMessageW(g_hWnd, WM_APP + 1, 0, (LPARAM)copy) ? 1 : (free(copy), 0);
  }
  /** Mengembalikan 1 bila path terisi di out, 0 bila dibatalkan. */
  __declspec(dllexport) int __stdcall pw_save_dialog(LPCWSTR defaultName, LPCWSTR filter, LPWSTR out, int cap) {
    if (out && cap > 0) out[0] = 0;
    wchar_t file[MAX_PATH] = {0}; if (defaultName) wcsncpy(file, defaultName, MAX_PATH - 1);
    OPENFILENAMEW ofn{}; ofn.lStructSize = sizeof(ofn); ofn.hwndOwner = g_hWnd;
    ofn.lpstrFilter = filter && *filter ? filter : L"Semua berkas\0*.*\0";
    ofn.lpstrFile = file; ofn.nMaxFile = MAX_PATH;
    ofn.lpstrDefExt = (filter && wcsstr(filter, L"*.pxw")) ? L"pxw" : L"png";
    ofn.Flags = OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
    if (!GetSaveFileNameW(&ofn)) return 0;
    if (out && cap > 0) { wcsncpy(out, file, cap - 1); out[cap - 1] = 0; }
    return 1;
  }
  __declspec(dllexport) int __stdcall pw_open_external(LPCWSTR url) { return (INT_PTR)ShellExecuteW(g_hWnd, L"open", url, nullptr, nullptr, SW_SHOWNORMAL) > 32 ? 1 : 0; }
  /** PNG → clipboard (CF_DIB top-down). 1 = sukses. */
  __declspec(dllexport) int __stdcall pw_copy_image(const unsigned char *data, int len) {
    if (!data || len <= 0) return 0;
    int ok = 0;
    IWICImagingFactory *fac = nullptr; IWICStream *stm = nullptr; IWICBitmapDecoder *dec = nullptr; IWICBitmapFrameDecode *frame = nullptr; IWICFormatConverter *conv = nullptr;
    if (SUCCEEDED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&fac))) &&
        SUCCEEDED(fac->CreateStream(&stm)) && SUCCEEDED(stm->InitializeFromMemory((BYTE *)data, (DWORD)len)) &&
        SUCCEEDED(fac->CreateDecoderFromStream(stm, nullptr, WICDecodeMetadataCacheOnLoad, &dec)) && SUCCEEDED(dec->GetFrame(0, &frame)) &&
        SUCCEEDED(fac->CreateFormatConverter(&conv)) && SUCCEEDED(conv->Initialize(frame, GUID_WICPixelFormat24bppBGR, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom))) {
      UINT w = 0, h = 0; conv->GetSize(&w, &h);
      if (w && h) {
        UINT stride = ((w * 3 + 3) / 4) * 4;
        std::vector<BYTE> buf((size_t)stride * h);
        if (SUCCEEDED(conv->CopyPixels(nullptr, stride, (UINT)buf.size(), buf.data()))) {
          BITMAPINFOHEADER bih{}; bih.biSize = sizeof(BITMAPINFOHEADER); bih.biWidth = (LONG)w; bih.biHeight = -(LONG)h; bih.biPlanes = 1; bih.biBitCount = 24; bih.biCompression = BI_RGB; bih.biSizeImage = (DWORD)buf.size();
          size_t total = sizeof(BITMAPINFOHEADER) + buf.size();
          HGLOBAL hg = GlobalAlloc(GMEM_MOVEABLE, total);
          if (hg) {
            BYTE *p = (BYTE *)GlobalLock(hg);
            if (p) { memcpy(p, &bih, sizeof(BITMAPINFOHEADER)); memcpy(p + sizeof(BITMAPINFOHEADER), buf.data(), buf.size()); GlobalUnlock(hg);
              if (OpenClipboard(g_hWnd)) { EmptyClipboard(); ok = SetClipboardData(CF_DIB, hg) != nullptr; CloseClipboard(); } }
            if (!ok) GlobalFree(hg);
          }
        }
      }
    }
    if (conv) conv->Release(); if (frame) frame->Release(); if (dec) dec->Release(); if (stm) stm->Release(); if (fac) fac->Release();
    return ok;
  }
  __declspec(dllexport) void __stdcall pw_quit() { if (g_hWnd) PostMessageW(g_hWnd, WM_CLOSE, 0, 0); }
  /** Tutup tanpa handshake (dipanggil setelah Kotlin selesai flush). */
  __declspec(dllexport) void __stdcall pw_force_close() { g_closing = true; if (g_hWnd) PostMessageW(g_hWnd, WM_CLOSE, 0, 0); }
  /** Jalankan fn(token) pada thread UI. 1 bila masuk antrean. */
  __declspec(dllexport) int __stdcall pw_run_ui(int token, PW_UI_FN fn) {
    if (!g_hWnd || !fn) return 0;
    auto *c = new UiCall{fn, token};
    if (!PostMessageW(g_hWnd, WM_PW_UI, 0, (LPARAM)c)) { delete c; return 0; }
    return 1;
  }
  /** Salin teks ke clipboard. 1 = sukses. */
  __declspec(dllexport) int __stdcall pw_copy_text(LPCWSTR text) {
    if (!text || !*text) return 0;
    size_t bytes = (wcslen(text) + 1) * sizeof(wchar_t);
    HGLOBAL hg = GlobalAlloc(GMEM_MOVEABLE, bytes);
    if (!hg) return 0;
    void *p = GlobalLock(hg);
    if (!p) { GlobalFree(hg); return 0; }
    memcpy(p, text, bytes); GlobalUnlock(hg);
    int ok = 0;
    if (OpenClipboard(g_hWnd)) { EmptyClipboard(); ok = SetClipboardData(CF_UNICODETEXT, hg) != nullptr; CloseClipboard(); }
    if (!ok) GlobalFree(hg);
    return ok;
  }
  /**
   * Bagikan berkas lewat Windows: 1 = dialog Bagikan Windows terbuka,
   * 2 = berkas ditampilkan di Explorer (pilih "Bagikan" di bilah perintah), 0 = gagal.
   */
  __declspec(dllexport) int __stdcall pw_share(LPCWSTR path) {
    if (!path || !*path) return 0;
    HINSTANCE h = ShellExecuteW(g_hWnd, L"share", path, nullptr, nullptr, SW_SHOWNORMAL);
    if ((INT_PTR)h > 32) return 1;
    std::wstring args = L"/select,\"" + std::wstring(path) + L"\"";
    h = ShellExecuteW(g_hWnd, L"open", L"explorer.exe", args.c_str(), nullptr, SW_SHOWNORMAL);
    return (INT_PTR)h > 32 ? 2 : 0;
  }
  __declspec(dllexport) void __stdcall pw_notify(LPCWSTR text) { if (text && g_hWnd) MessageBoxW(g_hWnd, text, L"PixelWarna", MB_OK | MB_ICONINFORMATION); }
}
BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, LPVOID) { if (reason == DLL_PROCESS_ATTACH) { g_hInst = h; DisableThreadLibraryCalls(h); } return TRUE; }
