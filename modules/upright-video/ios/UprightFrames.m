#import "UprightFrames.h"

#import <AVFoundation/AVFoundation.h>
#import <WebRTC/WebRTC.h>
#import <react-native-webrtc/ProcessorProvider.h>
#import <stdatomic.h>

// Written on the motion queue, read on the camera's.
static _Atomic(NSInteger) backCameraRotation = -1;

@interface UprightFrames () <VideoFrameProcessorDelegate>
@end

@implementation UprightFrames

+ (void)install {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    [ProcessorProvider addProcessor:[UprightFrames new] forName:@"upright"];
  });
}

+ (void)setBackCameraRotation:(NSInteger)degrees {
  atomic_store(&backCameraRotation, degrees);
}

- (RTCVideoFrame *)capturer:(RTCVideoCapturer *)capturer didCaptureVideoFrame:(RTCVideoFrame *)frame {
  NSInteger rotation = atomic_load(&backCameraRotation);
  if (rotation < 0) return frame;

  // Held sideways, the front camera's sensor is the other way up.
  if (rotation % 180 == 0 && [self isFrontCamera:capturer]) rotation = 180 - rotation;
  if (rotation == frame.rotation) return frame;

  return [[RTCVideoFrame alloc] initWithBuffer:frame.buffer
                                      rotation:(RTCVideoRotation)rotation
                                   timeStampNs:frame.timeStampNs];
}

- (BOOL)isFrontCamera:(RTCVideoCapturer *)capturer {
  if (![capturer isKindOfClass:[RTCCameraVideoCapturer class]]) return NO;
  AVCaptureInput *input = ((RTCCameraVideoCapturer *)capturer).captureSession.inputs.firstObject;
  return [input isKindOfClass:[AVCaptureDeviceInput class]] &&
      ((AVCaptureDeviceInput *)input).device.position == AVCaptureDevicePositionFront;
}

@end
