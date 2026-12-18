export const DEFAULT_CONTACT_EMAIL = "madebyaigames@gmail.com";

export const EDITORIAL_CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || DEFAULT_CONTACT_EMAIL;

export const DEFAULT_EDITORIAL_RESPONSIBLE = "Juan Montesinos";

export const EDITORIAL_RESPONSIBLE_NAME =
  process.env.NEXT_PUBLIC_EDITORIAL_RESPONSIBLE?.trim() ||
  DEFAULT_EDITORIAL_RESPONSIBLE;

export const EDITORIAL_RESPONSIBLE_ROLE = "Editor Responsável";

export const MIN_INDEXABLE_HUB_POSTS = 2;
