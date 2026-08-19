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
