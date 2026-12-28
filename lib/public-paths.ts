// The pages you can open without signing in. They use the plain centered layout (no sidebar, no signed-in name),
// and someone who is already signed in is sent to their landing page instead of seeing them.
export const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password"];
export const isPublicPath = (path: string | null | undefined) => !!path && PUBLIC_PATHS.includes(path);
