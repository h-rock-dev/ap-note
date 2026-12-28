// The publish job can enumerate targets without being a supported desktop itself.
export const targets = {
  'darwin-arm64': {installer:'AP-Note-macOS-arm64.dmg', canvas:'darwin-arm64'},
  'win32-x64': {installer:'AP-Note-Windows-x64.exe', canvas:'win32-x64-msvc'},
}

export function desktopTarget(platform=process.platform, arch=process.arch) {
  const key = platform+'-'+arch
  if (!Object.hasOwn(targets,key)) {
    throw new Error('Appleシリコン搭載MacとWindows x64に対応しています。')
  }
  return {key,...targets[key]}
}

// Native packaging scripts use the same filename as the updater.
if (import.meta.main) console.log(desktopTarget().installer)
