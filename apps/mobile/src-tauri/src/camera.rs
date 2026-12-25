//! What the page may ask the phone for: the camera, for the QR scan, and nothing else (microphone,
//! location, ...). The app's own page is the only one that can ask: the webview shows no other
//! (links.rs, OwnPageClient.kt), and the CSP allows no frames.

use tauri::webview::{PermissionKind, PermissionResponse};

/// `Default` leaves the camera to the system's own question
pub fn permission(kind: PermissionKind) -> PermissionResponse {
  match kind {
    PermissionKind::Camera => PermissionResponse::Default,
    _ => PermissionResponse::Deny,
  }
}
