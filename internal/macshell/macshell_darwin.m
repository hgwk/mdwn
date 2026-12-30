//go:build darwin

#import "macshell_darwin.h"

void mdwnInstallShell(void) {
    __block id observer = [[NSNotificationCenter defaultCenter]
        addObserverForName:NSApplicationWillFinishLaunchingNotification
                    object:nil
                     queue:nil
                usingBlock:^(NSNotification *note) {
                    [[NSNotificationCenter defaultCenter] removeObserver:observer];
                    observer = nil;
                    mdwnFinishMenus([NSApp mainMenu]);
                    mdwnTranslateMenus([NSApp mainMenu]);
                    mdwnLetTheSystemWait();
                    // Wails centres its window from a block already waiting on
                    // this queue. Behind it, or the centre is what is kept.
                    dispatch_async(dispatch_get_main_queue(), ^{
                        for (NSWindow *window in [NSApp windows]) {
                            if ([window styleMask] & NSWindowStyleMaskResizable) {
                                mdwnKeepWindowFrame(window);
                                break;
                            }
                        }
                    });
                }];
}
