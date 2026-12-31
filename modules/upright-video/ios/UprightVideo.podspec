Pod::Spec.new do |s|
  s.name           = 'UprightVideo'
  s.version        = '1.0.0'
  s.summary        = 'Keeps the camera picture upright when the iPhone screen is locked to portrait'
  s.author         = 'mayorjo4ever'
  s.homepage       = 'https://github.com/mayorjo4ever/video-switcher-mobile'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'react-native-webrtc'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,swift}'
end
