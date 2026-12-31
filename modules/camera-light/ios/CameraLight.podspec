Pod::Spec.new do |s|
  s.name           = 'CameraLight'
  s.version        = '1.0.0'
  s.summary        = 'Turns the light on while WebRTC is using the camera'
  s.author         = 'mayorjo4ever'
  s.homepage       = 'https://github.com/mayorjo4ever/video-switcher-mobile'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
