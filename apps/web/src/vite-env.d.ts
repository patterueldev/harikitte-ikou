/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

// Forced-inline asset import (see scripts/build-audio.mjs comment on why):
// resolves to a base64 data: URI string rather than a fetchable path.
declare module "*.mp3?inline" {
  const dataUrl: string;
  export default dataUrl;
}
