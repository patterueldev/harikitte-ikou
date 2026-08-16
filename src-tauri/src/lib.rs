use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    ActivationPolicy, Manager, WindowEvent,
};

// NSUbiquitousKeyValueStore is a macOS/iOS-only Foundation API — no
// equivalent exists to gate this behind on Windows, so the whole module
// (and its objc2-foundation dependency, see Cargo.toml's
// target.'cfg(target_os = "macos")' section) is macOS-only.
#[cfg(target_os = "macos")]
mod icloud_sync;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler({
            #[cfg(target_os = "macos")]
            {
                tauri::generate_handler![icloud_sync::icloud_get, icloud_sync::icloud_set]
            }
            #[cfg(not(target_os = "macos"))]
            {
                tauri::generate_handler![]
            }
        })
        .setup(|app| {
            // Menu-bar-only on macOS: no Dock icon at all, just the tray.
            // ActivationPolicy::Accessory hides the Dock icon but also
            // breaks window.show() while it's active (a known Tauri/AppKit
            // quirk — Accessory apps don't get focus-raising for free), so
            // this has to be toggled back to Regular any time the window is
            // actually shown, and back to Accessory whenever it's hidden.
            // See the tray toggle handler and CloseRequested handler below.
            #[cfg(target_os = "macos")]
            let _ = app.set_activation_policy(ActivationPolicy::Accessory);

            // Tray menu: toggle the window, or quit for real.
            let toggle_item = MenuItem::with_id(app, "toggle", "Show / Hide", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle_item, &quit_item])?;

            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "toggle" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let visible = window.is_visible().unwrap_or(false);
                            if visible {
                                let _ = window.hide();
                                #[cfg(target_os = "macos")]
                                let _ = app.set_activation_policy(ActivationPolicy::Accessory);
                            } else {
                                #[cfg(target_os = "macos")]
                                let _ = app.set_activation_policy(ActivationPolicy::Regular);
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            // Closing the window hides it to the tray instead of quitting —
            // the webview (and with it, the audio-clock scheduling loop)
            // keeps running while hidden. Only the tray's "Quit" truly ends
            // the process.
            if let Some(window) = app.get_webview_window("main") {
                let window_clone = window.clone();
                let app_handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = window_clone.hide();
                        #[cfg(target_os = "macos")]
                        let _ = app_handle.set_activation_policy(ActivationPolicy::Accessory);
                    }
                });
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
