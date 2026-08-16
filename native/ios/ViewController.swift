import Capacitor

// Replaces the stock CAPBridgeViewController referenced directly by
// Main.storyboard, purely so we get a capacitorDidLoad() hook to register
// ICloudSyncPlugin.swift — Capacitor's documented way to wire up a custom
// local plugin. See docs/mobile-background.md for the storyboard/Xcode
// steps this needs; the storyboard's customClass is already pointed at
// "ViewController" (see Base.lproj/Main.storyboard), so this just needs to
// be added to the Xcode target for that reference to resolve.
public class ViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ICloudSyncPlugin())
    }
}
