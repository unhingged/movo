Pod::Spec.new do |s|
  s.name           = 'Couch'
  s.version        = '1.0.0'
  s.summary        = 'Four things an Apple TV tells only its own apps'
  s.description    = 'Part of movo. Back on a page that is scrolled goes to its start first, an arrow that leads nowhere is told when it goes down, where the finger is on the glass of the remote, and the switch for previews that play by themselves.'
  s.license        = 'MIT'
  s.author         = 'movo'
  s.homepage       = 'https://github.com/unhingged/movo'
  # Only for tvOS: there is no such key on an iPhone
  s.platforms      = { :tvos => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
