// Suppresses the console window on Windows release builds — irrelevant on
// debug builds, where the console is useful for `pnpm tauri dev` logs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    harikitte_ikou_lib::run();
}
