Pod::Spec.new do |s|
  s.name           = 'Menus'
  s.version        = '1.0.0'
  s.summary        = 'The menu of the device, behind a button of movo'
  s.description    = 'Part of movo. A button that movo draws opens the menu of iOS where it is pressed.'
  s.license        = 'MIT'
  s.author         = 'movo'
  s.homepage       = 'https://github.com/unhingged/movo'
  # Not for tvOS: a TV shows its choices beside the button
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
