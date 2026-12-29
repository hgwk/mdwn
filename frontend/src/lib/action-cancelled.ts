export class ActionCancelled extends Error {}

/** Not done because of what the reader was doing meanwhile. They asked for none
    of it, so its message is for whoever did, and not for the window. */
export class ReaderWentOn extends ActionCancelled {}
