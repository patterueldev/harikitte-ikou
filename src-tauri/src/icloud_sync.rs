//! Cross-device settings sync, macOS half. Wraps
//! `NSUbiquitousKeyValueStore` (iCloud key-value storage) as a bare
//! get/set-a-string surface — the JSON envelope, timestamps, and
//! last-write-wins merge logic all live on the TypeScript side
//! (`apps/web/src/storage.ts`), mirroring the iOS plugin
//! (`native/ios/ICloudSyncPlugin.swift`) exactly so there's one format
//! owned in one place.
//!
//! Only actually syncs anything if the app is signed with a certificate and
//! entitlements that grant the iCloud capability (see
//! docs/mobile-background.md) — macOS silently no-ops
//! `NSUbiquitousKeyValueStore` rather than erroring when that's missing
//! (e.g. the ad-hoc/unsigned build used before this feature), which is why
//! these return `Option`/`()` instead of a `Result` — there's no OS-level
//! error to surface, just an empty store.

use objc2_foundation::{NSString, NSUbiquitousKeyValueStore};

// Matches the key `apps/web/src/storage.ts` writes locally, and the same
// constant in `native/ios/ICloudSyncPlugin.swift`.
const KEY: &str = "harikitte.settings.v2";

#[tauri::command]
pub fn icloud_get() -> Option<String> {
    let store = NSUbiquitousKeyValueStore::defaultStore();
    store.synchronize();
    let key = NSString::from_str(KEY);
    store.stringForKey(&key).map(|s| s.to_string())
}

#[tauri::command]
pub fn icloud_set(value: String) {
    let store = NSUbiquitousKeyValueStore::defaultStore();
    let key = NSString::from_str(KEY);
    let ns_value = NSString::from_str(&value);
    store.setString_forKey(Some(&ns_value), &key);
    store.synchronize();
}
