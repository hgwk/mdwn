//go:build darwin

#import "macshell_darwin.h"

static NSString *const frameName = @"MDWN";

/** Is the middle of the title bar, which is what moves a window, on a screen? */
static BOOL canBeReached(NSRect frame) {
    NSPoint bar = NSMakePoint(NSMidX(frame), NSMaxY(frame) - 14);
    for (NSScreen *screen in [NSScreen screens]) {
        if (NSPointInRect(bar, [screen visibleFrame])) return YES;
    }
    return NO;
}

/** AppKit keeps the frame in the app's preferences as it changes, and brings a
    window back at the size it had. A screen that has since gone, or shrunk, is
    its to deal with: it fits the window onto the main one. But it does that to a
    window left on a second screen as well, so where that screen is still there
    the window is put back on it. */
void mdwnKeepWindowFrame(NSWindow *window) {
    NSString *key = [@"NSWindow Frame " stringByAppendingString:frameName];
    NSString *saved = [[NSUserDefaults standardUserDefaults] stringForKey:key];
    [window setFrameAutosaveName:frameName];

    double x, y, width, height;
    if (saved == nil || sscanf([saved UTF8String], "%lf %lf %lf %lf", &x, &y, &width, &height) != 4) return;
    NSSize smallest = [window minSize];
    NSRect frame = NSMakeRect(x, y, MAX(width, smallest.width), MAX(height, smallest.height));
    if (canBeReached(frame)) [window setFrame:frame display:NO];
}
