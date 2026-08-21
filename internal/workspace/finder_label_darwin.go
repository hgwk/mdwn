//go:build darwin

package workspace

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Foundation -framework AppKit
#include <stdlib.h>
#import <Foundation/Foundation.h>
#import <AppKit/AppKit.h>

int mdwnFinderLabel(const char *path) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        NSNumber *label = nil;
        if (![url getResourceValue:&label forKey:NSURLLabelNumberKey error:nil]) return 0;
        return label == nil ? 0 : [label intValue];
    }
}

int mdwnSetFinderLabel(const char *path, int label) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        NSError *error = nil;
        return [url setResourceValue:@(label) forKey:NSURLLabelNumberKey error:&error] ? 0 : 1;
    }
}

int mdwnSetFinderIcon(const char *folder, const char *imagePath) {
    @autoreleasepool {
        NSString *folderString = [NSString stringWithUTF8String:folder];
        NSString *imageString = [NSString stringWithUTF8String:imagePath];
        NSImage *image = [[NSImage alloc] initWithContentsOfFile:imageString];
        if (image == nil) return 1;
        return [[NSWorkspace sharedWorkspace] setIcon:image forFile:folderString options:0] ? 0 : 1;
    }
}

// The system's own character palette, which is what a reader on this platform
// already knows how to use. It inserts into whatever holds keyboard focus rather
// than returning a value, so the caller focuses a field first. Dispatched to the
// main queue because a Wails binding does not run on it.
void mdwnShowCharacterPalette(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            // Ignored silently unless this app is the active one, which it is not
            // while the click that asked for it is still being delivered.
            [NSApp activateIgnoringOtherApps:YES];
            [NSApp orderFrontCharacterPalette:nil];
        }
    });
}

int mdwnSetFolderEmojiIcon(const char *folder, const char *emoji) {
    @autoreleasepool {
        NSString *folderString = [NSString stringWithUTF8String:folder];
        NSString *text = [NSString stringWithUTF8String:emoji];
        if (text.length == 0) return 1;

        // Drawn at 512 and left for the system to derive the smaller sizes, which
        // is what it does for any icon handed to setIcon:.
        CGFloat side = 512;
        NSBitmapImageRep *rep = [[NSBitmapImageRep alloc]
            initWithBitmapDataPlanes:NULL
                          pixelsWide:(NSInteger)side
                          pixelsHigh:(NSInteger)side
                       bitsPerSample:8
                     samplesPerPixel:4
                            hasAlpha:YES
                            isPlanar:NO
                      colorSpaceName:NSCalibratedRGBColorSpace
                         bytesPerRow:0
                        bitsPerPixel:0];
        if (rep == nil) return 1;
        NSGraphicsContext *context = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
        if (context == nil) return 1;

        [NSGraphicsContext saveGraphicsState];
        [NSGraphicsContext setCurrentContext:context];
        // 0.72 leaves the glyph room to breathe inside the tile the way Finder's
        // own folder art does, rather than touching the edges.
        NSDictionary *attributes = @{ NSFontAttributeName: [NSFont systemFontOfSize:side * 0.72] };
        NSSize measured = [text sizeWithAttributes:attributes];
        [text drawInRect:NSMakeRect((side - measured.width) / 2,
                                    (side - measured.height) / 2,
                                    measured.width, measured.height)
          withAttributes:attributes];
        [NSGraphicsContext restoreGraphicsState];

        NSImage *image = [[NSImage alloc] initWithSize:NSMakeSize(side, side)];
        [image addRepresentation:rep];
        return [[NSWorkspace sharedWorkspace] setIcon:image forFile:folderString options:0] ? 0 : 1;
    }
}

int mdwnResetFinderIcon(const char *folder) {
    @autoreleasepool {
        NSString *folderString = [NSString stringWithUTF8String:folder];
        return [[NSWorkspace sharedWorkspace] setIcon:nil forFile:folderString options:0] ? 0 : 1;
    }
}
*/
import "C"

import (
	"errors"
	"unsafe"
)

func finderLabel(path string) int {
	cPath := C.CString(path)
	defer C.free(unsafe.Pointer(cPath))
	return int(C.mdwnFinderLabel(cPath))
}

func writeFinderLabel(path string, label int) error {
	cPath := C.CString(path)
	defer C.free(unsafe.Pointer(cPath))
	if C.mdwnSetFinderLabel(cPath, C.int(label)) != 0 {
		return errors.New("could not update Finder color")
	}
	return nil
}

// ShowCharacterPalette opens the system emoji and symbol palette.
func ShowCharacterPalette() {
	C.mdwnShowCharacterPalette()
}

func writeFolderEmojiIcon(folder, emoji string) error {
	cFolder := C.CString(folder)
	defer C.free(unsafe.Pointer(cFolder))
	cEmoji := C.CString(emoji)
	defer C.free(unsafe.Pointer(cEmoji))
	if C.mdwnSetFolderEmojiIcon(cFolder, cEmoji) != 0 {
		return errors.New("the system would not set the icon")
	}
	return nil
}

func writeFinderIcon(folder, imagePath string) error {
	cFolder := C.CString(folder)
	cImage := C.CString(imagePath)
	defer C.free(unsafe.Pointer(cFolder))
	defer C.free(unsafe.Pointer(cImage))
	if C.mdwnSetFinderIcon(cFolder, cImage) != 0 {
		return errors.New("could not update Finder icon")
	}
	return nil
}

func resetFinderIcon(folder string) error {
	cFolder := C.CString(folder)
	defer C.free(unsafe.Pointer(cFolder))
	if C.mdwnResetFinderIcon(cFolder) != 0 {
		return errors.New("could not reset Finder icon")
	}
	return nil
}
