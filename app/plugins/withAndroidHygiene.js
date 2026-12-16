const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
} = require('@expo/config-plugins');

const FORBIDDEN_PERMISSIONS = [
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_AUDIO',
  'android.permission.ACCESS_BACKGROUND_LOCATION',
];

function ensureNetworkConfigs(projectRoot) {
  const mainXmlDir = path.join(projectRoot, 'android/app/src/main/res/xml');
  fs.mkdirSync(mainXmlDir, { recursive: true });
  fs.writeFileSync(
    path.join(mainXmlDir, 'network_security_config.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
</network-security-config>
`,
    'utf8'
  );

  const debugXmlDir = path.join(projectRoot, 'android/app/src/debug/res/xml');
  fs.mkdirSync(debugXmlDir, { recursive: true });
  fs.writeFileSync(
    path.join(debugXmlDir, 'network_security_config.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">10.0.2.2</domain>
    <domain includeSubdomains="false">10.0.3.2</domain>
    <domain includeSubdomains="false">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`,
    'utf8'
  );

  const debugManifestPath = path.join(projectRoot, 'android/app/src/debug/AndroidManifest.xml');
  fs.mkdirSync(path.dirname(debugManifestPath), { recursive: true });
  fs.writeFileSync(
    debugManifestPath,
    `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
  xmlns:tools="http://schemas.android.com/tools">
  <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
  <application
    android:usesCleartextTraffic="true"
    android:networkSecurityConfig="@xml/network_security_config"
    tools:targetApi="28"
    tools:ignore="GoogleAppIndexingWarning"
    tools:replace="android:usesCleartextTraffic,android:networkSecurityConfig" />
</manifest>
`,
    'utf8'
  );
}

const withAndroidHygiene = (config) => {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    manifest.manifest.$ = manifest.manifest.$ || {};
    manifest.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';

    const app = manifest.manifest.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$['android:allowBackup'] = 'false';
      app.$['android:usesCleartextTraffic'] = 'false';
      app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    }

    const perms = manifest.manifest['uses-permission'] || [];
    const filtered = perms.filter(
      (item) => !FORBIDDEN_PERMISSIONS.includes(item?.$?.['android:name'])
    );
    for (const permName of FORBIDDEN_PERMISSIONS) {
      filtered.push({
        $: {
          'android:name': permName,
          'tools:node': 'remove',
        },
      });
    }
    manifest.manifest['uses-permission'] = filtered;

    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('CRONS_UPLOAD_STORE_FILE')) {
      contents = contents.replace(
        '    ndkVersion rootProject.ext.ndkVersion',
        `    def cronsCxxStage = System.getenv("CRONS_CXX_STAGE_DIR")
    if (cronsCxxStage != null && !cronsCxxStage.isEmpty()) {
        externalNativeBuild {
            cmake {
                buildStagingDirectory file(cronsCxxStage)
            }
        }
    }
    ndkVersion rootProject.ext.ndkVersion`
      );

      contents = contents.replace(
        'buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL"',
        `externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=235"
            }
        }

        buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL"`
      );

      contents = contents.replace(
        'signingConfigs {',
        `signingConfigs {
        release {
            def cronsStoreFile = System.getenv("CRONS_UPLOAD_STORE_FILE")
            if (cronsStoreFile != null && !cronsStoreFile.isEmpty()) {
                storeFile file(cronsStoreFile)
                storePassword System.getenv("CRONS_UPLOAD_STORE_PASSWORD")
                keyAlias System.getenv("CRONS_UPLOAD_KEY_ALIAS")
                keyPassword System.getenv("CRONS_UPLOAD_KEY_PASSWORD")
            }
        }`
      );

      contents = contents.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
        `$1signingConfig (System.getenv("CRONS_UPLOAD_STORE_FILE") ? signingConfigs.release : signingConfigs.debug)`
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withGradleProperties(config, (cfg) => {
    const props = cfg.modResults;
    const setProp = (key, value) => {
      const idx = props.findIndex((p) => p.type === 'property' && p.key === key);
      if (idx >= 0) {
        props[idx].value = value;
      } else {
        props.push({ type: 'property', key, value });
      }
    };
    setProp('org.gradle.jvmargs', '-Xmx3072m -XX:MaxMetaspaceSize=768m');
    setProp('org.gradle.parallel', 'false');
    setProp('org.gradle.workers.max', '2');
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    (cfg) => {
      ensureNetworkConfigs(cfg.modRequest.projectRoot);
      return cfg;
    },
  ]);

  return config;
};

module.exports = withAndroidHygiene;
