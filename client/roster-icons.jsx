import React from 'react'

// Static side views rendered from Valve's CS2 Workshop models. The keys
// below bridge differences between demoparser2 names and workshop filenames.
const thumbnails = import.meta.glob('./demo-weapons/*.png', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})
const aliases = new Map([
  ['deserteagle', 'deagle'],
  ['dualberettas', 'elite'],
  ['ppbizon', 'bizon'],
  ['zeusx27', 'taser'],
  ['p2000', 'hkp2000'],
  ['sg553', 'sg556'],
  ['m4a1s', 'm4a1_silencer'],
  ['m4a1silencer', 'm4a1_silencer'],
  ['usps', 'usp_silencer'],
  ['uspsilencer', 'usp_silencer'],
  ['cz75auto', 'cz75a'],
  ['r8revolver', 'revolver'],
  ['glock', 'glock18'],
  ['m4a1', 'm4a4'],
])

const heldItems = new Map([
  ['High Explosive Grenade', 'he'],
  ['Flashbang', 'flash'],
  ['Smoke Grenade', 'smoke'],
  ['Incendiary Grenade', 'incendiary'],
  ['Molotov', 'fire'],
  ['Decoy Grenade', 'decoy'],
  ['C4 Explosive', 'c4'],
])

const equipment = import.meta.glob('./demo-equipment/*.png', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
})
const knives = new Map([
  ['Knife', 'knife'],
  ['knife', 'knife'],
  ['knife_t', 'knife_t'],
  ['Bayonet', 'bayonet'],
  ['Classic Knife', 'knife_css'],
  ['Flip Knife', 'knife_flip'],
  ['Gut Knife', 'knife_gut'],
  ['Karambit', 'knife_karambit'],
  ['M9 Bayonet', 'knife_m9_bayonet'],
  ['Huntsman Knife', 'knife_tactical'],
  ['Falchion Knife', 'knife_falchion'],
  ['Bowie Knife', 'knife_survival_bowie'],
  ['Butterfly Knife', 'knife_butterfly'],
  ['Shadow Daggers', 'knife_push'],
  ['Paracord Knife', 'knife_cord'],
  ['Survival Knife', 'knife_canis'],
  ['Ursus Knife', 'knife_ursus'],
  ['Navaja Knife', 'knife_gypsy_jackknife'],
  ['Nomad Knife', 'knife_outdoor'],
  ['Stiletto Knife', 'knife_stiletto'],
  ['Talon Knife', 'knife_widowmaker'],
  ['Skeleton Knife', 'knife_skeleton'],
  ['Kukri Knife', 'knife_kukri'],
])

const equipmentImage = (key) => equipment[`./demo-equipment/${key}.png`]

export function WeaponIcon({ name }) {
  const key = name
    ?.toLowerCase()
    .replace(/^weapon_/, '')
    .replace(/[^a-z0-9]/g, '')
  const model = aliases.get(key) ?? key
  const knife = knives.get(name)
  const thumbnail = equipmentImage(knife ?? heldItems.get(name)) ?? thumbnails[`./demo-weapons/${model}.png`]
  if (thumbnail) {
    return (
      <img
        className="demo-weapon"
        data-knife={knife}
        src={thumbnail}
        alt={name}
        title={name}
        draggable={false}
      />
    )
  }
  return (
    <span className="demo-weapon fallback" title={name}>
      {name || '—'}
    </span>
  )
}

export function ItemIcon({ kind }) {
  return <img className="demo-item-icon" alt="" src={equipmentImage(kind)} draggable={false} />
}
