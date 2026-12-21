// Which can the site shows.
//   'photo' : photoreal Blender renders (public/assets/cans/*.webp)
//   '3d'    : the earlier live Three.js can
// Change CAN_STYLE to go back, or preview either one with ?cans=3d / ?cans=photo.
export const CAN_STYLE_DEFAULT = 'photo';

const fromUrl = new URLSearchParams(window.location.search).get('cans');
export const CAN_STYLE = fromUrl === '3d' || fromUrl === 'photo' ? fromUrl : CAN_STYLE_DEFAULT;
export const PHOTO_CANS = CAN_STYLE === 'photo';

// /assets is cached for a year, so each new set of renders gets its own folder.
export const CAN_SET = 'v2';

/** Path of the rendered can for a flavour. `size` is 'sm' (menu, cart) or 'lg' (hero). */
export const canPhoto = (id, size = 'sm') => `/assets/cans/${CAN_SET}/${size}/${id}.webp`;
