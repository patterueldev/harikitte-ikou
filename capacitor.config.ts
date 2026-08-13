import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.pat.harikitteikou",
  appName: "Harikitte Ikou",
  webDir: "apps/web/dist",
  plugins: {
    LocalNotifications: {
      // Referenced from android/app/src/main/res/drawable/ once the
      // Android project exists — see docs/mobile-background.md.
      smallIcon: "ic_stat_harikitte",
      iconColor: "#F5C518",
    },
  },
};

export default config;
