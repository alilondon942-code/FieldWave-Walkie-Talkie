import JSZip from 'jszip';

export interface AndroidTemplateFile {
  path: string;
  title: string;
  language: string;
  description: string;
  content: string;
}

export const ANDROID_TEMPLATE_FILES: AndroidTemplateFile[] = [
  {
    path: 'capacitor.config.ts',
    title: 'capacitor.config.ts',
    language: 'typescript',
    description: 'Capacitor configuration packaging the standalone PWA assets into a native Android WebView APK.',
    content: `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.fieldwave.radio',
  appName: 'FieldWave',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
`,
  },
  {
    path: 'android/app/src/main/AndroidManifest.xml',
    title: 'AndroidManifest.xml',
    language: 'xml',
    description: 'Declares microphone, camera (QR pairing), Wi-Fi, Bluetooth headset audio, and wake-lock permissions.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />

    <uses-feature android:name="android.hardware.microphone" android:required="true" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />

    <application
        android:allowBackup="false"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/AppTheme"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
            android:exported="true"
            android:launchMode="singleTask"
            android:screenOrientation="portrait">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
  },
  {
    path: 'android/app/src/main/java/app/fieldwave/radio/MainActivity.kt',
    title: 'MainActivity.kt',
    language: 'kotlin',
    description: 'Grants WebRTC microphone/camera permissions, enables low-latency communication audio mode, and keeps screen awake during PTT.',
    content: `package app.fieldwave.radio

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Bundle
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {

    private val requiredPermissions = arrayOf(
        Manifest.permission.RECORD_AUDIO,
        Manifest.permission.CAMERA
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Keep screen active while operating as a handheld radio
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Prioritize low-latency two-way voice audio routing
        val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
        audioManager.isSpeakerphoneOn = true

        requestMissingPermissions()

        bridge.webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val grants = request.resources.filter { resource ->
                        resource == PermissionRequest.RESOURCE_AUDIO_CAPTURE ||
                            resource == PermissionRequest.RESOURCE_VIDEO_CAPTURE
                    }.toTypedArray()
                    if (grants.isNotEmpty()) {
                        request.grant(grants)
                    } else {
                        request.deny()
                    }
                }
            }
        }
    }

    private fun requestMissingPermissions() {
        val missing = requiredPermissions.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toTypedArray(), 1001)
        }
    }
}
`,
  },
  {
    path: 'BUILD_APK.md',
    title: 'BUILD_APK.md',
    language: 'markdown',
    description: 'Step-by-step commands to compile a standalone debug or signed release APK with zero server dependencies.',
    content: `# Building the Standalone FieldWave Android APK

No centralized server is required. All UI assets, Web Crypto E2EE, and WebRTC P2P logic bundle directly inside the APK.

## Option 1: Capacitor Native APK (Recommended)

1. Install Capacitor CLI and Android platform in your FieldWave project directory:
   \`\`\`bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   \`\`\`

2. Build the web bundle (outputs to \`dist/\`):
   \`\`\`bash
   npm run build
   \`\`\`

3. Copy the \`capacitor.config.ts\`, \`AndroidManifest.xml\`, and \`MainActivity.kt\` files from this kit into your project:
   \`\`\`bash
   npx cap add android
   npx cap sync android
   \`\`\`

4. Compile a standalone installable APK using Gradle (requires Android SDK / JDK 17+):
   \`\`\`bash
   cd android
   ./gradlew assembleDebug
   \`\`\`
   Output APK: \`android/app/build/outputs/apk/debug/app-debug.apk\`

5. For a signed Play Store or sideload release APK:
   \`\`\`bash
   ./gradlew assembleRelease
   \`\`\`

## Option 2: Direct TWA / Bubblewrap APK (from hosted PWA)

\`\`\`bash
npx @bubblewrap/cli init --manifest=https://<your-host>/manifest.webmanifest
npx @bubblewrap/cli build
\`\`\`

## Offline LAN / Wi-Fi Direct Pairing

1. Put both Android phones on the same Wi-Fi network or enable a Portable Hotspot on one phone (internet data not required).
2. Open FieldWave on both devices.
3. Device A taps **Pairing → Create Invite** and displays the QR code.
4. Device B taps **Pairing → Scan Peer QR** to generate the answer QR code.
5. Device A scans the answer QR code to establish a direct, end-to-end encrypted WebRTC link.
`,
  },
];

export async function downloadAndroidApkKitZip(): Promise<void> {
  const zip = new JSZip();
  for (const file of ANDROID_TEMPLATE_FILES) {
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'fieldwave-android-apk-kit.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSingleFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
