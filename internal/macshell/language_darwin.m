//go:build darwin

#import "macshell_darwin.h"

static NSString *const chosenLanguages = @"AppleLanguages";

/** The one of the app's languages the system picked when the app was opened. */
char *mdwnLanguage(void) {
    NSString *language = [[[NSBundle mainBundle] preferredLocalizations] firstObject];
    return strdup([language ?: @"en" UTF8String]);
}

/** What was chosen for this app alone, here or in System Settings, or "". */
char *mdwnChosenLanguage(void) {
    NSString *app = [[NSBundle mainBundle] bundleIdentifier];
    NSDictionary *own = app == nil ? nil : [[NSUserDefaults standardUserDefaults] persistentDomainForName:app];
    NSArray *languages = own[chosenLanguages];
    BOOL chosen = [languages isKindOfClass:[NSArray class]] && [[languages firstObject] isKindOfClass:[NSString class]];
    return strdup(chosen ? [[languages firstObject] UTF8String] : "");
}

void mdwnChooseLanguage(const char *language) {
    NSUserDefaults *own = [NSUserDefaults standardUserDefaults];
    if (*language == '\0') [own removeObjectForKey:chosenLanguages];
    else [own setObject:@[ [NSString stringWithUTF8String:language] ] forKey:chosenLanguages];
}

static NSDictionary<NSString *, NSString *> *menuWords;

void mdwnSetMenuWords(const char *json) {
    menuWords = [NSJSONSerialization JSONObjectWithData:[[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding]
                                                options:0 error:nil];
}

/** Last of all, because the menus are put together by their English titles. An
    item keeps its own as its identifier, by which it is found from then on. */
void mdwnTranslateMenus(NSMenu *menu) {
    for (NSMenuItem *item in [menu itemArray]) {
        NSString *said = menuWords[[item title]];
        if (said != nil) {
            [item setIdentifier:[item title]];
            [item setTitle:said];
            [[item submenu] setTitle:said];
        }
        mdwnTranslateMenus([item submenu]);
    }
}
