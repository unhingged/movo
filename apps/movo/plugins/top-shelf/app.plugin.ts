import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ConfigPlugin, withDangerousMod, withEntitlementsPlist, withInfoPlist, withXcodeProject } from 'expo/config-plugins';

/**
 * The part of the Apple TV app that stands on the Home Screen: a Top Shelf extension, made of TopShelf.swift next to this file.
 * Expo makes the native project anew, so the target is added here each time. Only for the TV build: an iPhone has no such place.
 * The app and the extension share a folder, the app group. Both find its name in their Info.plist, as MovoAppGroup.
 */
const NAME = 'TopShelf', GROUPS = 'com.apple.security.application-groups';

const withTopShelf: ConfigPlugin = (config) => {
  const id = config.ios?.bundleIdentifier;
  if (!id) throw new Error('The Top Shelf extension needs the bundle id of the app');
  const group = `group.${id}`, about = { name: config.name, version: config.version ?? '1.0.0', build: config.ios?.buildNumber ?? '1' };

  config = withInfoPlist(config, (c) => { c.modResults.MovoAppGroup = group; return c; });
  config = withEntitlementsPlist(config, (c) => {
    const has = c.modResults[GROUPS];
    c.modResults[GROUPS] = [...new Set([...(Array.isArray(has) ? (has as string[]) : []), group])];
    return c;
  });
  config = withDangerousMod(config, ['ios', (c) => {
    const to = join(c.modRequest.platformProjectRoot, NAME);
    mkdirSync(to, { recursive: true });
    copyFileSync(join(__dirname, `${NAME}.swift`), join(to, `${NAME}.swift`));
    writeFileSync(join(to, 'Info.plist'), plist(`
    <key>CFBundleDevelopmentRegion</key><string>$(DEVELOPMENT_LANGUAGE)</string>
    <key>CFBundleDisplayName</key><string>${about.name}</string>
    <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
    <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
    <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
    <key>CFBundleName</key><string>$(PRODUCT_NAME)</string>
    <key>CFBundlePackageType</key><string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
    <key>CFBundleShortVersionString</key><string>${about.version}</string>
    <key>CFBundleVersion</key><string>${about.build}</string>
    <key>MovoAppGroup</key><string>${group}</string>
    <key>NSExtension</key>
    <dict>
      <key>NSExtensionPointIdentifier</key><string>com.apple.tv-top-shelf</string>
      <key>NSExtensionPrincipalClass</key><string>$(PRODUCT_MODULE_NAME).${NAME}</string>
    </dict>
    <key>UIRequiredDeviceCapabilities</key>
    <array><string>arm64</string></array>`));
    writeFileSync(join(to, `${NAME}.entitlements`), plist(`
    <key>${GROUPS}</key>
    <array><string>${group}</string></array>`));
    return c;
  }]);
  return withXcodeProject(config, (c) => {
    const project = c.modResults, objects = project.hash.project.objects;
    if (project.pbxTargetByName(NAME)) return c;
    // Without these two the package that writes the project leaves the dependency out and says nothing
    objects.PBXTargetDependency ??= {};
    objects.PBXContainerItemProxy ??= {};
    const target = project.addTarget(NAME, 'app_extension', NAME, `${id}.${NAME}`), group = project.addPbxGroup([], NAME, NAME);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    project.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', target.uuid);
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid);
    project.addSourceFile(`${NAME}.swift`, { target: target.uuid }, group.uuid);
    for (const { buildSettings: s } of Object.values(project.pbxXCBuildConfigurationSection()) as { buildSettings?: Record<string, string> }[]) {
      if (s?.PRODUCT_NAME !== `"${NAME}"`) continue;
      Object.assign(s, {
        INFOPLIST_FILE: `${NAME}/Info.plist`, CODE_SIGN_ENTITLEMENTS: `${NAME}/${NAME}.entitlements`, CODE_SIGN_STYLE: 'Automatic', GENERATE_INFOPLIST_FILE: 'NO',
        SDKROOT: 'appletvos', TARGETED_DEVICE_FAMILY: '3', TVOS_DEPLOYMENT_TARGET: '16.4', SWIFT_VERSION: '6.0', APPLICATION_EXTENSION_API_ONLY: 'YES', CLANG_ENABLE_MODULES: 'YES',
      });
    }
    return c;
  });
};

const plist = (inside: string) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>${inside}
  </dict>
</plist>
`;

export default withTopShelf;
