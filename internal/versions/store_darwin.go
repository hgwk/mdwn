//go:build darwin

package versions

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Foundation
#include <stdlib.h>
#include <string.h>
#include <sys/xattr.h>
#import <Foundation/Foundation.h>

// On the copy the store keeps, never on a document: which versions are MDWN's,
// and when each was kept. The store itself says neither.
static const char *mark = "com.hgwk.mdwn.kept";

static NSURL *document(const char *path) {
    return [NSURL fileURLWithPath:[[NSFileManager defaultManager] stringWithFileSystemRepresentation:path length:strlen(path)] isDirectory:NO];
}

static bool addVersion(const char *path, const char *contents, const char *kept) {
    @autoreleasepool {
        if (setxattr(contents, mark, kept, strlen(kept), 0, 0) != 0) return false;
        return [NSFileVersion addVersionOfItemAtURL:document(path) withContentsOfURL:document(contents) options:0 error:nil] != nil;
    }
}

// JSON, or NULL where the volume keeps none.
static char *listVersions(const char *path) {
    @autoreleasepool {
        NSArray<NSFileVersion *> *versions = [NSFileVersion otherVersionsOfItemAtURL:document(path)];
        if (versions == nil) return NULL;
        NSMutableArray *found = [NSMutableArray array];
        for (NSFileVersion *version in versions) {
            NSString *file = version.URL.path;
            if (file == nil || version.modificationDate == nil || !version.hasLocalContents) continue;
            char kept[32] = {0};
            getxattr(file.fileSystemRepresentation, mark, kept, sizeof kept - 1, 0, 0);
            [found addObject:@{
                @"id": file.lastPathComponent, @"file": file, @"kept": @(atoll(kept)),
                @"modifiedAt": @((long long)(version.modificationDate.timeIntervalSince1970 * 1000)),
            }];
        }
        NSData *json = [NSJSONSerialization dataWithJSONObject:found options:0 error:nil];
        return json == nil ? NULL : strndup(json.bytes, json.length);
    }
}

static bool removeVersion(const char *path, const char *identifier) {
    @autoreleasepool {
        for (NSFileVersion *version in [NSFileVersion otherVersionsOfItemAtURL:document(path)]) {
            if ([version.URL.lastPathComponent isEqualToString:@(identifier)]) return [version removeAndReturnError:nil];
        }
        return false;
    }
}
*/
import "C"

import (
	"encoding/json"
	"strconv"
	"time"
	"unsafe"
)

func add(path, contents string, at time.Time) error {
	cPath, cContents, cKept := C.CString(path), C.CString(contents), C.CString(strconv.FormatInt(at.Unix(), 10))
	defer C.free(unsafe.Pointer(cPath))
	defer C.free(unsafe.Pointer(cContents))
	defer C.free(unsafe.Pointer(cKept))
	if !C.addVersion(cPath, cContents, cKept) {
		return ErrUnavailable
	}
	return nil
}

func list(path string) ([]Version, error) {
	cPath := C.CString(path)
	defer C.free(unsafe.Pointer(cPath))
	found := C.listVersions(cPath)
	if found == nil {
		return []Version{}, nil
	}
	defer C.free(unsafe.Pointer(found))
	var all []struct {
		Version
		File string `json:"file"`
		Kept int64  `json:"kept"`
	}
	if err := json.Unmarshal([]byte(C.GoString(found)), &all); err != nil {
		return nil, err
	}
	versions := make([]Version, len(all))
	for index, one := range all {
		versions[index] = one.Version
		versions[index].file = one.File
		if one.Kept > 0 {
			versions[index].kept = time.Unix(one.Kept, 0)
		}
	}
	return versions, nil
}

func remove(path, id string) error {
	cPath, cID := C.CString(path), C.CString(id)
	defer C.free(unsafe.Pointer(cPath))
	defer C.free(unsafe.Pointer(cID))
	if !C.removeVersion(cPath, cID) {
		return errGone
	}
	return nil
}
