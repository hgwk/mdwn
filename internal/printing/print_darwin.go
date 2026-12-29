//go:build darwin

// Package printing opens the system's print dialog for what the window shows.
//
// Wails has a call for this, and it sets every page on its side with no margins,
// centres what is on it, and does not say when the dialog closed.
package printing

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Foundation -framework AppKit -framework WebKit
#include <stdlib.h>
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>

@interface MDWNPrintRun : NSObject
@property dispatch_semaphore_t closed;
@end
@implementation MDWNPrintRun
- (void)printOperationDidRun:(NSPrintOperation *)operation success:(BOOL)success contextInfo:(void *)info {
    dispatch_semaphore_signal(self.closed);
}
@end

static WKWebView *mdwnWebViewIn(NSView *view) {
    if ([view isKindOfClass:[WKWebView class]]) return (WKWebView *)view;
    for (NSView *child in view.subviews) {
        WKWebView *found = mdwnWebViewIn(child);
        if (found) return found;
    }
    return nil;
}

// Answers 0 once the dialog has closed, or 1 when there was no window to open it
// over. Waits, so it is never called on the main thread, where the dialog runs.
int mdwnPrint(const char *title) {
    @autoreleasepool {
        // Kept to the end: the dialog calls it back and does not hold on to it.
        __attribute__((objc_precise_lifetime)) MDWNPrintRun *run = [MDWNPrintRun new];
        run.closed = dispatch_semaphore_create(0);
        NSString *jobTitle = [NSString stringWithUTF8String:title];
        __block int refused = 0;
        dispatch_async(dispatch_get_main_queue(), ^{
            WKWebView *page = nil;
            for (NSWindow *window in NSApp.windows) {
                page = mdwnWebViewIn(window.contentView);
                if (page) break;
            }
            if (!page) {
                refused = 1;
                dispatch_semaphore_signal(run.closed);
                return;
            }
            NSPrintInfo *info = [[NSPrintInfo sharedPrintInfo] copy];
            info.horizontalPagination = NSPrintingPaginationModeAutomatic;
            info.verticalPagination = NSPrintingPaginationModeAutomatic;
            info.horizontallyCentered = NO;
            info.verticallyCentered = NO;
            info.leftMargin = info.rightMargin = info.topMargin = info.bottomMargin = 54;
            NSPrintOperation *operation = [page printOperationWithPrintInfo:info];
            operation.jobTitle = jobTitle;
            operation.showsPrintPanel = YES;
            operation.showsProgressPanel = YES;
            // Some versions of macOS draw empty pages without a frame.
            operation.view.frame = page.bounds;
            [operation runOperationModalForWindow:page.window
                                         delegate:run
                                   didRunSelector:@selector(printOperationDidRun:success:contextInfo:)
                                      contextInfo:NULL];
        });
        dispatch_semaphore_wait(run.closed, DISPATCH_TIME_FOREVER);
        return refused;
    }
}
*/
import "C"

import (
	"errors"
	"unsafe"
)

// Print opens the dialog, with title as the name a PDF is offered under, and
// returns once it has closed. Cancelling it is not an error.
func Print(title string) error {
	name := C.CString(title)
	defer C.free(unsafe.Pointer(name))
	if C.mdwnPrint(name) != 0 {
		return errors.New("there is no window to print from")
	}
	return nil
}
