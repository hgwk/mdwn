//go:build darwin

#import "macshell_darwin.h"
#import <objc/runtime.h>

/** The system asked and is waiting: for a log out or a restart, or from the Dock. */
static BOOL waiting = NO;
/** The window has said that nothing is left to save. */
static BOOL ready = NO;

/** Wails asks the window whether the app may quit and, not knowing yet, tells the
    system that it may not. For a log out that is the reader's own "Cancel": it
    is called off, though everything was saved a moment later. AppKit has an
    answer for not knowing yet, and the system waits on it. */
void mdwnLetTheSystemWait(void) {
    SEL question = @selector(applicationShouldTerminate:);
    Method method = class_getInstanceMethod([[NSApp delegate] class], question);
    if (method == NULL) return;
    NSUInteger (*ask)(id, SEL, NSApplication *) = (void *)method_getImplementation(method);
    method_setImplementation(method, imp_implementationWithBlock(^NSUInteger(id delegate, NSApplication *app) {
        if (ready) return NSTerminateNow;
        waiting = YES;
        ask(delegate, question, app);
        return NSTerminateLater;
    }));
}

/** Everything is saved or let go, whichever asked: the window or the system. */
void mdwnQuit(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        ready = YES;
        if (waiting) [NSApp replyToApplicationShouldTerminate:YES];
        else [NSApp terminate:nil];
    });
}

void mdwnStay(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (!waiting) return;
        waiting = NO;
        [NSApp replyToApplicationShouldTerminate:NO];
    });
}
