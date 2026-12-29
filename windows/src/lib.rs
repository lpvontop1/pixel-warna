// PixelWarna untuk Windows — host Tauri 2 (Rust) + WebView2.
// Antarmuka (www/) disematkan ke PixelWarna.exe dan dilayani lewat protokol
// aset Tauri; JS ↔ Rust lewat window.__TAURI__.core.invoke (lihat www/js/bridge.js).
// Alat pengembang (inspect) dimatikan; klik kanan kanvas game tetap dipakai untuk pan.
//
// Penulis: zdn_gg
pub mod commands;
#[cfg(windows)]
pub mod net;

#[cfg(windows)]
pub fn try_run() -> Result<(), String> {
    commands::init_log();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            commands::pw_call,
            commands::pw_event_reply
        ])
        .build(tauri::generate_context!())
        .map_err(|e| format!("antarmuka aplikasi gagal disiapkan: {e}"))?;
    app.run(|handle, event| commands::on_run_event(handle, event));
    Ok(())
}

/// Bukan target Windows (hanya agar `cargo check` di host lain tetap jalan).
#[cfg(not(windows))]
pub fn try_run() -> Result<(), String> {
    Err("host ini hanya untuk Windows".into())
}

/// Kegagalan fatal: catat + kotak pesan (jangan crash diam-diam).
#[cfg(windows)]
pub fn fatal(err: &str) {
    commands::log(&format!("FATAL: {err}"));
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_SETFOREGROUND, MB_TOPMOST};
    let msg = format!(
        "PixelWarna tidak bisa dimulai.\n\n{err}\n\nBila masalahnya WebView2, pasang \"Microsoft Edge WebView2 Runtime\" \
         (gratis, dari Microsoft) lalu jalankan PixelWarna lagi.\nhttps://developer.microsoft.com/microsoft-edge/webview2/"
    );
    unsafe {
        MessageBoxW(None, &HSTRING::from(msg), &HSTRING::from("PixelWarna"), MB_ICONERROR | MB_SETFOREGROUND | MB_TOPMOST);
    }
}

#[cfg(not(windows))]
pub fn fatal(err: &str) {
    eprintln!("PixelWarna: {err}");
}
