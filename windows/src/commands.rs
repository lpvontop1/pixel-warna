// PixelWarna untuk Windows — perintah host (dipanggil bridge.js lewat invoke).
// Satu dispatcher: pw_call(name, argsJson) → JSON hasil. Operasi berat (HTTP, dialog,
// clipboard) berjalan di thread pekerja agar UI WebView2 tidak tersumbat.
//
// Penulis: zdn_gg
use base64::Engine as _;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
const AUTHOR: &str = "zdn_gg";
const TITLE: &str = "PixelWarna";
const MAX_DOWNLOAD: usize = 25 * 1024 * 1024; // 25 MB, sama seperti batas bridge.js
pub const UA: &str = "PixelWarna/1.0 (+https://github.com/lpvontop1/pixel-warna; color-by-number game; contact: zdn_gg)";

static CLOSE_PENDING: AtomicBool = AtomicBool::new(false);
static LOG_FILE: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn init_log() {
    if let Some(dir) = data_dir() {
        let _ = std::fs::create_dir_all(&dir);
        *LOG_FILE.lock().unwrap() = Some(dir.join("host.log"));
    }
    log(&format!("mulai {TITLE} {VERSION}"));
}

pub fn log(msg: &str) {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("[{secs}] {msg}\n");
    if let Some(path) = LOG_FILE.lock().unwrap().as_ref() {
        use std::io::Write;
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = f.write_all(line.as_bytes());
        }
    }
}

fn data_dir() -> Option<PathBuf> {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        if !local.trim().is_empty() {
            return Some(PathBuf::from(local).join("PixelWarna"));
        }
    }
    std::env::var("USERPROFILE").ok().filter(|s| !s.trim().is_empty()).map(|h| PathBuf::from(h).join("PixelWarna"))
}

fn home_dir() -> PathBuf {
    if let Ok(p) = std::env::var("USERPROFILE") {
        if !p.trim().is_empty() {
            return PathBuf::from(p);
        }
    }
    PathBuf::from(".")
}

fn pictures_dir() -> PathBuf { home_dir().join("Pictures").join("PixelWarna") }

fn s<'a>(args: &'a Value, key: &str) -> String {
    args.get(key).and_then(Value::as_str).unwrap_or("").to_string()
}

fn bytes_of(args: &Value) -> Option<Vec<u8>> {
    let b64 = s(args, "bytes");
    if b64.is_empty() {
        return None;
    }
    base64::engine::general_purpose::STANDARD.decode(b64.as_bytes()).ok()
}

fn safe_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| if c < ' ' || "\\/:*?\"<>|".contains(c) { '_' } else { c })
        .collect();
    let t = cleaned.trim();
    if t.is_empty() { "berkas".into() } else { t.to_string() }
}

// ── Dispatcher ───────────────────────────────────────────────────────────

/// bridge.js: PW.bridge.call(name, args) → invoke('pw_call', {name, args: JSON}).
#[tauri::command]
pub async fn pw_call(app: tauri::AppHandle, name: String, args: String) -> Result<String, String> {
    let parsed: Value = serde_json::from_str(&args).unwrap_or(Value::Null);
    tauri::async_runtime::spawn_blocking(move || handle(app, &name, &parsed))
        .await
        .map_err(|e| format!("thread pekerja gagal: {e}"))?
}

fn handle(app: tauri::AppHandle, name: &str, args: &Value) -> Result<String, String> {
    let out = match name {
        "info" => json!({
            "ok": true, "platform": "windows", "version": VERSION,
            "build": std::env::var("OS").unwrap_or_default(), "author": AUTHOR
        }),
        "vibrate" => json!({ "ok": false, "supported": false }), // Windows tanpa getar; UI memakai peringatan kecil
        "saveFile" => save_file(&app, args),
        "share" => share(&app, args),
        "copyImage" => match bytes_of(args) {
            Some(b) if !b.is_empty() => match copy_image(&app, &b) {
                Ok(()) => json!({ "ok": true }),
                Err(e) => json!({ "ok": false, "error": e }),
            },
            _ => json!({ "ok": false, "error": "data kosong" }),
        },
        "openExternal" => open_external(&s(args, "url")),
        "fetchUrl" => fetch_url(args),
        other => json!({ "ok": false, "error": format!("metode tidak dikenal: {other}") }),
    };
    Ok(out.to_string())
}

// ── Simpan berkas (dialog "Simpan sebagai"; gambar default ke Pictures\PixelWarna) ──

fn save_file(app: &tauri::AppHandle, args: &Value) -> Value {
    use tauri_plugin_dialog::DialogExt;
    let Some(bytes) = bytes_of(args).filter(|b| !b.is_empty()) else {
        return json!({ "ok": false, "error": "data kosong" });
    };
    let mut name = safe_name(&s(args, "name"));
    if !name.contains('.') {
        // Nama tanpa ekstensi → tambahkan sesuai tipe
        let mime = s(args, "mime");
        if mime.starts_with("image/") {
            name.push_str(".png");
        } else if mime.contains("json") {
            name.push_str(".json");
        }
    }
    let is_image = s(args, "mime").starts_with("image/") || name.to_lowercase().ends_with(".png");
    let dir = if is_image { pictures_dir() } else { home_dir().join("Documents") };
    let _ = std::fs::create_dir_all(&dir);
    let mut dlg = app.dialog().file().set_file_name(&name).set_directory(dir);
    if is_image {
        dlg = dlg.add_filter("Gambar PNG", &["png"]);
    } else if name.to_lowercase().ends_with(".pxw") {
        dlg = dlg.add_filter("Karya PixelWarna (*.pxw)", &["pxw"]);
    }
    dlg = dlg.add_filter("Semua berkas", &["*.*"]);
    let Some(picked) = dlg.blocking_save_file() else {
        return json!({ "ok": false, "canceled": true });
    };
    let Ok(mut path) = picked.into_path() else {
        return json!({ "ok": false, "error": "lokasi tidak sah" });
    };
    if path.extension().is_none() {
        let want = Path::new(&name).extension().map(|e| e.to_os_string()).unwrap_or_default();
        if !want.is_empty() {
            path.set_extension(want);
        }
    }
    match std::fs::write(&path, &bytes) {
        Ok(()) => {
            log(&format!("simpan: {} ({} bait)", path.display(), bytes.len()));
            json!({ "ok": true, "path": path.to_string_lossy(), "method": "dialog" })
        }
        Err(e) => {
            log(&format!("simpan gagal {}: {e}", path.display()));
            json!({ "ok": false, "error": e.to_string() })
        }
    }
}

// ── Bagikan (galeri Pictures\PixelWarna + salin ke clipboard + Explorer) ──

fn share(app: &tauri::AppHandle, args: &Value) -> Value {
    let text = s(args, "text");
    let Some(bytes) = bytes_of(args).filter(|b| !b.is_empty()) else {
        // Teks saja → clipboard
        return match write_text(app, &text) {
            Ok(()) => json!({ "ok": true, "method": "clipboard" }),
            Err(e) => json!({ "ok": false, "error": e }),
        };
    };
    let dir = pictures_dir();
    let _ = std::fs::create_dir_all(&dir);
    let mut file = dir.join(safe_name(&s(args, "name")));
    if !file.to_string_lossy().to_lowercase().ends_with(".png") {
        file.set_extension("png");
    }
    if let Err(e) = std::fs::write(&file, &bytes) {
        return json!({ "ok": false, "error": e.to_string() });
    }
    let copied = copy_image(app, &bytes).is_ok();
    let shown = open_in_explorer(&file);
    if !shown && !copied {
        return json!({ "ok": false, "error": "Explorer tidak bisa dibuka", "path": file.to_string_lossy() });
    }
    json!({ "ok": true, "method": if shown { "explorer" } else { "clipboard" }, "path": file.to_string_lossy(), "copied": copied })
}

fn open_in_explorer(path: &Path) -> bool {
    std::process::Command::new("explorer.exe")
        .arg(format!("/select,\"{}\"", path.display()))
        .spawn()
        .is_ok()
}

fn copy_image(app: &tauri::AppHandle, png: &[u8]) -> Result<(), String> {
    use tauri::image::Image;
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let img = image::load_from_memory(png).map_err(|e| format!("PNG tidak sah: {e}"))?;
    let rgba = img.to_rgba8();
    app.clipboard()
        .write_image(&Image::new(rgba.as_raw(), rgba.width(), rgba.height()))
        .map_err(|e| format!("clipboard: {e}"))
}

fn write_text(app: &tauri::AppHandle, text: &str) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard().write_text(text.to_string()).map_err(|e| format!("clipboard: {e}"))
}

// ── Buka tautan di browser default ───────────────────────────────────────

#[cfg(windows)]
fn open_external(url: &str) -> Value {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return json!({ "ok": false, "error": "url tidak sah" });
    }
    let h = HSTRING::from(url);
    let r = unsafe { ShellExecuteW(None, w!("open"), &h, PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    json!({ "ok": r.0 as isize > 32 })
}

#[cfg(not(windows))]
fn open_external(_url: &str) -> Value {
    json!({ "ok": false, "error": "tidak didukung" })
}

// ── HTTP GET asli (WinHTTP: tanpa CORS, proxy sistem, TLS SChannel) ──────

fn fetch_url(args: &Value) -> Value {
    let url = s(args, "url");
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return json!({ "ok": false, "error": "URL tidak sah" });
    }
    let mut headers: Vec<(String, String)> = Vec::new();
    if let Some(map) = args.get("headers").and_then(Value::as_object) {
        for (k, v) in map {
            if k.trim().is_empty() {
                continue;
            }
            // header terlarang (diatur WinHTTP sendiri) dilewati
            let lk = k.to_ascii_lowercase();
            if matches!(lk.as_str(), "user-agent" | "host" | "connection" | "content-length" | "transfer-encoding" | "if-modified-since" | "if-none-match" | "range" | "expect") {
                continue;
            }
            headers.push((k.clone(), v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string())));
        }
    }
    match crate::net::get(&url, &headers, MAX_DOWNLOAD) {
        Ok((status, ctype, body)) => {
            if !(200..300).contains(&status) {
                return json!({ "ok": false, "status": status, "error": format!("HTTP {status}") });
            }
            json!({
                "ok": true, "status": status, "contentType": ctype,
                "bytes": base64::engine::general_purpose::STANDARD.encode(body)
            })
        }
        Err(e) => {
            log(&format!("fetchUrl {url}: {e}"));
            json!({ "ok": false, "error": e })
        }
    }
}

// ── Tutup jendela dengan jabat tangan: JS menyimpan (flush IndexedDB) dulu ──

pub fn on_run_event(app: &tauri::AppHandle, event: tauri::RunEvent) {
    use tauri::{Emitter, Manager};
    if let tauri::RunEvent::WindowEvent { event: tauri::WindowEvent::CloseRequested { api, .. }, .. } = event {
        api.prevent_close();
        if CLOSE_PENDING.swap(true, Ordering::SeqCst) {
            return; // sudah menunggu jawaban JS
        }
        let id = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let _ = app.emit("pw-event", json!({ "type": "event", "name": "flush", "id": format!("close-{id}") }));
        // Penjaga: bila JS tidak menjawab dalam 2,5 detik, tutup paksa.
        let app2 = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(2500));
            if CLOSE_PENDING.swap(false, Ordering::SeqCst) {
                if let Some(w) = app2.get_webview_window("main") {
                    let _ = w.destroy();
                }
            }
        });
    }
}

/// bridge.js: hostReply(id) → invoke('pw_event_reply', {id}).
#[tauri::command]
pub fn pw_event_reply(window: tauri::WebviewWindow, _id: String) -> Result<(), String> {
    if CLOSE_PENDING.swap(false, Ordering::SeqCst) {
        log("tutup: data tersimpan, jendela ditutup");
        window.destroy().map_err(|e| e.to_string())?;
    }
    Ok(())
}
