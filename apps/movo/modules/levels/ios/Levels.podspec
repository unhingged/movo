Pod::Spec.new do |s|
  s.name           = 'Levels'
  s.version        = '1.0.0'
  s.summary        = 'How bright the screen is while a film plays'
  s.description    = 'Part of movo. It changes the brightness while a film is on the screen and puts it back afterwards.'
  s.license        = 'MIT'
  s.author         = 'movo'
  s.homepage       = 'https://github.com/unhingged/movo'
  # Not for tvOS: an Apple TV has no brightness of its own
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
