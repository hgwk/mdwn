#include <stdbool.h>

void mdwnInstallShell(void);
void mdwnEnableMenuItem(const char *title, bool enabled);
char *mdwnLanguage(void);
char *mdwnChosenLanguage(void);
void mdwnChooseLanguage(const char *language);
void mdwnSetMenuWords(const char *json);
void mdwnQuit(void);
void mdwnStay(void);

#ifdef __OBJC__
#import <Cocoa/Cocoa.h>

void mdwnFinishMenus(NSMenu *bar);
void mdwnTranslateMenus(NSMenu *menu);
void mdwnKeepWindowFrame(NSWindow *window);
void mdwnLetTheSystemWait(void);
#endif
