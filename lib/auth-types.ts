/** What a login / password form action returns to useActionState. */
export type FormState = { error?: string; ok?: string; link?: string };

export const MIN_PASSWORD = 8;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
