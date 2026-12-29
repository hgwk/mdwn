/** When a version was written. To the second: a program can write several in a minute. */
export const versionTime = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" })
