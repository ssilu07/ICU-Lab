#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>

static UIViewController *TraumaCraftGetTopViewController(void)
{
    UIWindow *targetWindow = nil;

    if (@available(iOS 13.0, *)) {
        for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
            if (scene.activationState == UISceneActivationStateForegroundActive &&
                [scene isKindOfClass:[UIWindowScene class]]) {
                UIWindowScene *windowScene = (UIWindowScene *)scene;
                for (UIWindow *window in windowScene.windows) {
                    if (window.isKeyWindow) {
                        targetWindow = window;
                        break;
                    }
                }
                if (targetWindow == nil && windowScene.windows.count > 0) {
                    targetWindow = windowScene.windows.firstObject;
                }
                if (targetWindow != nil) {
                    break;
                }
            }
        }
    }

    if (targetWindow == nil) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
        targetWindow = UIApplication.sharedApplication.keyWindow;
#pragma clang diagnostic pop
    }

    UIViewController *topController = targetWindow.rootViewController;
    while (topController.presentedViewController != nil) {
        topController = topController.presentedViewController;
    }
    return topController;
}

extern "C" void _TraumaCraft_ShareImageAndText(const char *imagePath, const char *text, const char *subject)
{
    NSString *nsImagePath = imagePath != NULL ? [NSString stringWithUTF8String:imagePath] : @"";
    NSString *nsText = text != NULL ? [NSString stringWithUTF8String:text] : @"";
    NSString *nsSubject = subject != NULL ? [NSString stringWithUTF8String:subject] : @"";

    dispatch_async(dispatch_get_main_queue(), ^{
        UIViewController *rootVC = TraumaCraftGetTopViewController();
        if (rootVC == nil) {
            return;
        }

        NSMutableArray *activityItems = [NSMutableArray array];

        if (nsImagePath.length > 0 && [[NSFileManager defaultManager] fileExistsAtPath:nsImagePath]) {
            UIImage *image = [UIImage imageWithContentsOfFile:nsImagePath];
            if (image != nil) {
                [activityItems addObject:image];
            } else {
                NSURL *fileURL = [NSURL fileURLWithPath:nsImagePath];
                if (fileURL != nil) {
                    [activityItems addObject:fileURL];
                }
            }
        }

        if (nsText.length > 0) {
            [activityItems addObject:nsText];
        }

        if (activityItems.count == 0) {
            return;
        }

        UIActivityViewController *activityVC = [[UIActivityViewController alloc] initWithActivityItems:activityItems
                                                                                 applicationActivities:nil];

        if (nsSubject.length > 0) {
            [activityVC setValue:nsSubject forKey:@"subject"];
        }

        UIPopoverPresentationController *popover = activityVC.popoverPresentationController;
        if (popover != nil) {
            popover.sourceView = rootVC.view;
            popover.sourceRect = CGRectMake(CGRectGetMidX(rootVC.view.bounds),
                                            CGRectGetMidY(rootVC.view.bounds),
                                            1.0,
                                            1.0);
            popover.permittedArrowDirections = 0;
        }

        [rootVC presentViewController:activityVC animated:YES completion:nil];
    });
}
