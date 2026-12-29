// pos_x, pos_y and world units per pixel on each uncropped 1024 px radar.
// Source: map-review/references/de_*.txt. Both floors share the same projection.
export const overviews = {
  de_ancient: [-2953, 2164, 5],
  de_anubis: [-2796, 3328, 5.22],
  de_cache: [-2000, 3250, 5.5],
  de_dust2: [-2476, 3239, 4.4],
  de_inferno: [-2087, 3870, 4.9],
  de_mirage: [-3230, 1713, 5],
  de_nuke: [-3453, 2887, 7],
}

// Awpy smoke estimate and CS2 inferno_max_range / inferno_max_range_ct.
// Only persistent areas have a visible radius. HE and flash use point icons.
const worldRadius = { smoke: 144, fire: 150, incendiary: 110 }
export function areaRadius(slug, kind) {
  return Object.hasOwn(worldRadius, kind) ? worldRadius[kind] / overviews['de_' + slug][2] : null
}
