export const isMac = navigator.userAgent.includes("Mac")

/** Wails runs the macOS window with TitleBarHiddenInset, so the close,
    minimise and zoom buttons float over the top-left of the page. Chrome in
    that strip starts to their right instead of underneath them. */
export const trafficLightInset = isMac ? 88 : 0
