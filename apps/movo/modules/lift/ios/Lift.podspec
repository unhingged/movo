Pod::Spec.new do |s|
  s.name           = 'Lift'
  s.version        = '1.0.0'
  s.summary        = 'How an Apple TV shows what is chosen'
  s.description    = 'Part of movo. A picture that has the focus grows, leans towards the finger on the remote and has a soft light on it.'
  s.license        = 'MIT'
  s.author         = 'movo'
  s.homepage       = 'https://github.com/unhingged/movo'
  # Only for tvOS: nothing has the focus on an iPhone
  s.platforms      = { :tvos => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
