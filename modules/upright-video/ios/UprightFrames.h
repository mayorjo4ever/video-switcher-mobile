#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// A react-native-webrtc video effect named "upright". It changes only the
/// rotation that travels with each frame, not the picture itself.
@interface UprightFrames : NSObject

/// Makes the effect available to `track._setVideoEffects(['upright'])`.
+ (void)install;

/// The clockwise turn, in degrees, that the back camera's picture needs.
/// A negative value leaves the frames as WebRTC made them.
+ (void)setBackCameraRotation:(NSInteger)degrees;

@end

NS_ASSUME_NONNULL_END
