//go:build darwin

#import "macshell_darwin.h"

static NSMenu *menuTitled(NSMenu *bar, NSString *title) {
    return [[bar itemWithTitle:title] submenu];
}

/** Takes an item off one menu and puts it on another, with its shortcut. */
static void moveItem(NSString *title, NSMenu *from, NSMenu *to, NSInteger index) {
    NSMenuItem *item = [from itemWithTitle:title];
    if (item == nil || to == nil) return;
    [from removeItem:item];
    if ([[[from itemArray] lastObject] isSeparatorItem]) [from removeItemAtIndex:[from numberOfItems] - 1];
    [to insertItem:item atIndex:index];
}

/** Where a Mac reader looks for things. Wails makes the application, Edit and
    Window menus itself; two of its items call actions that nothing they reach
    answers, and what the app adds can only go on menus of its own. */
void mdwnFinishMenus(NSMenu *bar) {
    NSMenu *app = [[bar itemAtIndex:0] submenu];
    NSMenu *edit = menuTitled(bar, @"Edit");
    NSMenu *window = menuTitled(bar, @"Window");

    NSString *about = [@"About " stringByAppendingString:[app title]];
    if (app != nil && [app itemWithTitle:about] == nil) {
        // The system's own panel, which reads the version and icon off the bundle.
        [app insertItemWithTitle:about action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@"" atIndex:0];
        [app insertItem:[NSMenuItem separatorItem] atIndex:1];
        [app insertItem:[NSMenuItem separatorItem] atIndex:2];
        moveItem(@"Settings…", menuTitled(bar, @"File"), app, 2);
        moveItem(@"Look for a New Version…", menuTitled(bar, @"File"), app, 1);
    }

    NSInteger selectAll = [edit indexOfItemWithTitle:@"Select All"];
    if (edit != nil && selectAll >= 0) {
        [edit insertItem:[NSMenuItem separatorItem] atIndex:selectAll + 1];
        moveItem(@"Find and Replace…", menuTitled(bar, @"View"), edit, selectAll + 2);
    }

    // The web view answers pasteAsPlainText:, and not the pasteAsRichText: Wails
    // gives this. AppKit's full screen action is toggleFullScreen:.
    [[edit itemWithTitle:@"Paste and Match Style"] setAction:@selector(pasteAsPlainText:)];
    [[window itemWithTitle:@"Full Screen"] setAction:@selector(toggleFullScreen:)];

    // AppKit adds the window's tiling commands to the one, and a field that
    // searches every menu to the other.
    if (window != nil) [NSApp setWindowsMenu:window];
    NSMenu *help = [[NSMenu alloc] initWithTitle:@"Help"];
    [[bar addItemWithTitle:@"Help" action:nil keyEquivalent:@""] setSubmenu:help];
    [NSApp setHelpMenu:help];
}

static NSMenuItem *findItem(NSMenu *menu, NSString *title) {
    for (NSMenuItem *item in [menu itemArray]) {
        if ([([item identifier] ?: [item title]) isEqualToString:title] && ![item hasSubmenu]) return item;
        NSMenuItem *inside = findItem([item submenu], title);
        if (inside != nil) return inside;
    }
    return nil;
}

void mdwnEnableMenuItem(const char *title, bool enabled) {
    NSString *wanted = [NSString stringWithUTF8String:title];
    dispatch_async(dispatch_get_main_queue(), ^{
        [findItem([NSApp mainMenu], wanted) setEnabled:enabled];
    });
}
