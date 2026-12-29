// PixelWarna untuk Windows — HTTP GET dengan WinHTTP (sistem operasi sendiri:
// proxy, TLS SChannel, redirect). Sinksron, dipanggil dari thread pekerja.
//
// Penulis: zdn_gg
use std::ffi::c_void;
use std::ptr::{null, null_mut};

#[cfg(windows)]
pub fn get(url: &str, headers: &[(String, String)], max_bytes: usize) -> Result<(u16, String, Vec<u8>), String> {
    use windows::core::{Error, HSTRING, PCWSTR};
    use windows::Win32::Networking::WinHttp::*;

    let u = url::Url::parse(url.trim()).map_err(|e| format!("URL tidak sah: {e}"))?;
    let secure = u.scheme() == "https";
    let host = u.host_str().ok_or("URL tanpa nama host")?.to_string();
    let port = u.port_or_known_default().unwrap_or(if secure { 443 } else { 80 });
    let mut path = u.path().to_string();
    if path.is_empty() {
        path.push('/');
    }
    if let Some(q) = u.query() {
        path.push('?');
        path.push_str(q);
    }

    // Pegangan WinHTTP ditutup otomatis saat keluar (termasuk lewat `?`).
    struct Handle(*mut c_void);
    impl Drop for Handle {
        fn drop(&mut self) {
            unsafe { let _ = WinHttpCloseHandle(self.0); }
        }
    }
    fn check(h: *mut c_void, stage: &str) -> Result<Handle, String> {
        if h.is_null() {
            Err(err_text(&Error::from_win32(), stage))
        } else {
            Ok(Handle(h))
        }
    }

    let agent = HSTRING::from(super::commands::UA);
    let session = check(
        unsafe { WinHttpOpen(&agent, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, PCWSTR::null(), PCWSTR::null(), 0) },
        "sesi",
    )?;
    unsafe { WinHttpSetTimeouts(session.0, 0, 15000, 20000, 30000) }.map_err(|e| err_text(&e, "waktu tunggu"))?;

    let host_w = HSTRING::from(host.as_str());
    let connect = check(unsafe { WinHttpConnect(session.0, &host_w, port, 0) }, "koneksi")?;

    let path_w = HSTRING::from(path.as_str());
    let flags = if secure { WINHTTP_FLAG_SECURE } else { WINHTTP_OPEN_REQUEST_FLAGS(0) };
    let request = check(
        unsafe {
            WinHttpOpenRequest(connect.0, PCWSTR::null(), &path_w, PCWSTR::null(), PCWSTR::null(), null(), flags)
        },
        "permintaan",
    )?;

    for (k, v) in headers {
        let wide: Vec<u16> = format!("{k}: {v}\r\n").encode_utf16().collect();
        unsafe { WinHttpAddRequestHeaders(request.0, &wide, WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE) }
            .map_err(|e| err_text(&e, "header"))?;
    }
    unsafe { WinHttpSendRequest(request.0, None, None, 0, 0, 0) }.map_err(|e| err_text(&e, "kirim"))?;
    unsafe { WinHttpReceiveResponse(request.0, null_mut()) }.map_err(|e| err_text(&e, "respons"))?;

    let mut status: u32 = 0;
    let mut len = 4u32;
    unsafe {
        WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some(&mut status as *mut u32 as *mut c_void),
            &mut len,
            null_mut(),
        )
    }
    .map_err(|e| err_text(&e, "status"))?;

    let mut ctype = String::new();
    let mut buf = vec![0u16; 256];
    let mut len = (buf.len() * 2) as u32;
    if unsafe {
        WinHttpQueryHeaders(request.0, WINHTTP_QUERY_CONTENT_TYPE, PCWSTR::null(), Some(buf.as_mut_ptr() as *mut c_void), &mut len, null_mut())
    }
    .is_ok()
    {
        let n = (len as usize / 2).min(buf.len());
        ctype = String::from_utf16_lossy(&buf[..n]).trim().to_string();
    }

    let mut body: Vec<u8> = Vec::new();
    let mut chunk = vec![0u8; 64 * 1024];
    loop {
        let mut avail: u32 = 0;
        unsafe { WinHttpQueryDataAvailable(request.0, &mut avail) }.map_err(|e| err_text(&e, "data"))?;
        if avail == 0 {
            break;
        }
        let mut read: u32 = 0;
        let want = (avail as usize).min(chunk.len()) as u32;
        unsafe { WinHttpReadData(request.0, chunk.as_mut_ptr() as *mut c_void, want, &mut read) }
            .map_err(|e| err_text(&e, "baca"))?;
        if read == 0 {
            break;
        }
        if body.len() + read as usize > max_bytes {
            return Err("berkas terlalu besar".into());
        }
        body.extend_from_slice(&chunk[..read as usize]);
    }
    Ok((status as u16, ctype, body))
}

/// Kode WinHTTP/Win32 → pesan yang bisa dipahami pemain. */
#[cfg(windows)]
fn err_text(e: &windows::core::Error, stage: &str) -> String {
    let code = e.code().0 as u32;
    let known = match code {
        // HRESULT_FROM_WIN32 kode WinHTTP yang sering ditemui pemain
        0x8007_2EE7 => Some("nama server tidak ditemukan (periksa koneksi internet)"),          // 12007
        0x8007_2EE2 => Some("waktu tunggu habis"),                                              // 12002
        0x8007_2EFD => Some("tidak bisa terhubung ke server"),                                  // 12029
        0x8007_2F8F | 0x8007_2F7D => Some("koneksi aman (TLS) gagal"),                          // 12175 / 12157
        0x8007_2EEF | 0x8007_2EEE => Some("koneksi terputus"),                                   // 12031 / 12030
        0x8007_2F5C | 0x8007_2F0F => Some("pengalihan alamat (redirect) gagal"),               // 12156 / 12047
        _ => None,
    };
    match known {
        Some(k) => format!("{stage}: {k}"),
        None => format!("{stage}: {e}"),
    }
}

#[cfg(not(windows))]
pub fn get(_url: &str, _headers: &[(String, String)], _max: usize) -> Result<(u16, String, Vec<u8>), String> {
    Err("WinHTTP hanya di Windows".into())
}
