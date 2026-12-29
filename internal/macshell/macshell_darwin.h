#include <stdbool.h>

void mdwnInstallShell(void);
void mdwnEnableMenuItem(const char *title, bool enabled);
void mdwnQuit(void);
void mdwnStay(void);

#ifdef __OBJC__
#import <Cocoa/Cocoa.h>

void mdwnFinishMenus(NSMenu *bar);
void mdwnKeepWindowFrame(NSWindow *window);
void mdwnLetTheSystemWait(void);
#endif
