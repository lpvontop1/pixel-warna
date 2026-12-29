// PixelWarna untuk Windows — titik masuk.
// Host Tauri 2 (Rust) + WebView2. Antarmuka = www/ (disematkan ke exe).
//
// Penulis: zdn_gg
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Err(e) = pixelwarna_lib::try_run() {
        // Jangan crash diam-diam (subsistem GUI tanpa konsol): jelaskan lewat kotak pesan.
        pixelwarna_lib::fatal(&e);
        std::process::exit(1);
    }
}
