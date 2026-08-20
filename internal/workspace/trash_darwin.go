//go:build darwin

package workspace

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Foundation
#include <stdlib.h>
#include <string.h>
#import <Foundation/Foundation.h>

char *mdwnMoveToTrash(const char *path) {
    @autoreleasepool {
        NSString *filePath = [NSString stringWithUTF8String:path];
        if (filePath == nil) return strdup("the path is not valid UTF-8");
        NSURL *url = [NSURL fileURLWithPath:filePath];
        NSError *error = nil;
        if ([[NSFileManager defaultManager] trashItemAtURL:url resultingItemURL:nil error:&error]) return NULL;
        const char *message = [[error localizedDescription] UTF8String];
        return strdup(message == NULL ? "the system Trash rejected the item" : message);
    }
}
*/
import "C"

import (
	"errors"
	"unsafe"
)

func moveToSystemTrash(path string) error {
	cPath := C.CString(path)
	defer C.free(unsafe.Pointer(cPath))
	message := C.mdwnMoveToTrash(cPath)
	if message == nil {
		return nil
	}
	defer C.free(unsafe.Pointer(message))
	// AppKit already gives a full sentence naming the file, and the prompt
	// above it already says what was being moved where.
	return errors.New(C.GoString(message))
}

func systemTrashSupport() TrashSupport {
	return TrashSupport{
		Supported:   true,
		Platform:    "darwin",
		DisplayName: "Trash",
		Recoverable: true,
	}
}
