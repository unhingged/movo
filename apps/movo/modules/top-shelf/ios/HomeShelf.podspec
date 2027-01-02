Pod::Spec.new do |s|
  s.name           = 'HomeShelf'
  s.version        = '1.0.0'
  s.summary        = 'What stands on the Home Screen of an Apple TV'
  s.description    = 'Part of movo. It keeps the folder that the app shares with its Top Shelf extension.'
  s.license        = 'MIT'
  s.author         = 'movo'
  s.homepage       = 'https://github.com/unhingged/movo'
  # Only for tvOS: an iPhone has no such place
  s.platforms      = { :tvos => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'TVServices'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
