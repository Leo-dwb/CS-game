import React from 'react'
import { byMap, mapFile, radarUrl } from '../shared/maps.js'
import { areaRadius } from '../shared/overview.js'
import { buildGrid, areaOutline } from '../shared/terrain.js'

// The Untraded Authors, CC BY 4.0. Retain the source paths so lines stay crisp at any zoom.
const sources = import.meta.glob('../shared/navigation/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const terrain = Object.fromEntries(
  Object.entries(sources).map(([name, svg]) => [
    name.split('/').pop().slice(3, -4),
    [...svg.matchAll(/<path fill="#fff" fill-opacity="([\d.]+)" d="([^"]+)"/g)].map(([, level, d]) => ({
      level: Number(level),
      d,
    })),
  ]),
)
const ordinary = (p) => !['A', 'B', 'T', 'C'].includes(p.key)
export const markerScale = ([, , width, height]) => Math.min(1, Math.max(width, height) / 944)
const Surface = React.memo(function Surface({ map, floor, surface }) {
  const file = mapFile(map, floor)
  if (surface === 'original') {
    return <image data-terrain={file} href={radarUrl(map, floor)} width="1024" height="1024" />
  }
  const photo = surface === 'enhanced'
  const light = ['nuke', 'nuke_lower', 'cache', 'anubis'].includes(file)
  return (
    <g data-terrain={file}>
      {photo && (
        <>
          <defs>
            <filter id="radar-light" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
              <feComponentTransfer>
                {['R', 'G', 'B'].map((ch) =>
                  React.createElement('feFunc' + ch, {
                    key: ch,
                    type: 'linear',
                    slope: light ? 1.08 : 1.38,
                    intercept: light ? 0.012 : 0.034,
                  }),
                )}
              </feComponentTransfer>
            </filter>
          </defs>
          <image href={radarUrl(map, floor)} width="1024" height="1024" filter="url(#radar-light)" />
        </>
      )}
      <g fill={photo ? '#ecf4ff' : '#bbd9fa'} opacity={photo ? 0.12 : 1}>
        {terrain[file].map(({ d, level }) => (
          <path key={level} d={d} fillOpacity={photo ? level : level * 2.4} />
        ))}
      </g>
    </g>
  )
})

export function MapCredit({ label = '推演底图' }) {
  return (
    <small className="map-credit">
      {label} ·{' '}
      <a
        href="https://github.com/untraded/untraded/blob/main/docs/replay-format.md#radars"
        target="_blank"
        rel="noreferrer"
      >
        The Untraded Authors
      </a>{' '}
      ·{' '}
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
        CC BY 4.0
      </a>
    </small>
  )
}

// Avoid obscuring the sites and keep close callouts apart, especially on Nuke.
function callouts(points, frame, scale) {
  const [x, y, w, h] = frame
  const placed = points.filter((p) => !ordinary(p)).map((p) => ({ ...p, hw: 34 * scale, hh: 29 * scale }))
  return points.filter(ordinary).map((p) => {
    const hw = (p.name.length * 10.8 + 6) * scale,
      hh = 14.5 * scale
    const offsets = [
      [0, 0],
      [0, -34],
      [0, 34],
      [55, 0],
      [-55, 0],
      [54, -37],
      [-54, -37],
      [55, 37],
      [-55, 37],
      [0, -70],
      [0, 70],
      [100, 0],
      [-100, 0],
    ]
    const options = offsets.map(([dx, dy]) => ({ x: p.x + dx * scale, y: p.y + dy * scale, hw, hh }))
    const box =
      options.find(
        (b) =>
          b.x - b.hw >= x &&
          b.x + b.hw <= x + w &&
          b.y - b.hh >= y &&
          b.y + b.hh <= y + h &&
          !placed.some((a) => Math.abs(a.x - b.x) < a.hw + hw && Math.abs(a.y - b.y) < a.hh + hh),
      ) ?? options[0]
    placed.push(box)
    return { p, box }
  })
}
export const Plane = React.memo(function Plane({
  map: id,
  floor,
  labels = true,
  surface = 'vector',
  children,
}) {
  const map = byMap[id],
    frame = map.frames[floor],
    [x, y, w, h] = frame
  const scale = markerScale(frame),
    spots = Object.values(map.points).filter((p) => p.f === floor)
  const pageId = mapFile(map, floor)
  return (
    <g fontFamily="Barlow,Microsoft YaHei,sans-serif" textAnchor="middle" pointerEvents="none">
      <defs>
        <pattern id="radar-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="#8cbfff" strokeOpacity=".085" strokeWidth="1.2" />
        </pattern>
        <radialGradient id="sea">
          <stop stopColor="#1c3248" />
          <stop offset="1" stopColor="#091726" />
        </radialGradient>
        <clipPath id="map-bounds">
          <rect x={x} y={y} width={w} height={h} />
        </clipPath>
      </defs>
      <g clipPath="url(#map-bounds)">
        <rect x={x} y={y} width={w} height={h} fill="url(#sea)" />
        <rect x={x} y={y} width={w} height={h} fill="url(#radar-grid)" />
        <Surface map={map} floor={floor} surface={surface} />
        {children}
      </g>
      {labels &&
        callouts(spots, frame, scale).map(({ p, box: b }) => (
          <g key={p.key}>
            {(b.x !== p.x || b.y !== p.y) && (
              <>
                <line x1={p.x} y1={p.y} x2={b.x} y2={b.y} stroke="#e9f3ff" strokeWidth={1.6 * scale} />
                <circle cx={p.x} cy={p.y} r={3 * scale} fill="white" />
              </>
            )}
            <text
              x={b.x}
              y={b.y + 7 * scale}
              paintOrder="stroke"
              stroke="#081728"
              strokeOpacity=".91"
              strokeWidth={6 * scale}
              strokeLinejoin="round"
              fontWeight="600"
              fontSize={21 * scale}
              fill="#f3f7ff"
            >
              {p.name}
            </text>
          </g>
        ))}
      {spots
        .filter((p) => !ordinary(p))
        .map((p) => {
          const site = p.key === 'A' || p.key === 'B',
            color = site ? '#ffb655' : p.key === 'C' ? '#67cbff' : '#ffd572'
          return (
            <g
              key={p.key}
              data-zone={p.key}
              transform={'translate(' + p.x + ' ' + p.y + ') scale(' + scale + ')'}
            >
              <title>{p.name}</title>
              {site ? (
                <rect
                  x="-22"
                  y="-22"
                  width="44"
                  height="44"
                  rx="10"
                  fill={color}
                  stroke="#291c10"
                  strokeWidth="3"
                />
              ) : (
                <rect
                  x="-29"
                  y="-17"
                  width="58"
                  height="34"
                  rx="17"
                  fill="#102133"
                  stroke={color}
                  strokeWidth="2.6"
                />
              )}
              <text
                y={site ? 10 : 8}
                fontSize={site ? 31 : 23}
                fontWeight="800"
                fill={site ? '#301906' : color}
              >
                {p.key === 'C' ? 'CT' : p.key}
              </text>
            </g>
          )
        })}
      <text
        x={x + w - 14 * scale}
        y={y + h - 12 * scale}
        textAnchor="end"
        fill="#acbfd3"
        fontSize={15 * scale}
        fontWeight="600"
        letterSpacing="1.5"
        stroke="#0b1725"
        paintOrder="stroke"
        strokeWidth={3 * scale}
      >
        {pageId.toUpperCase()}　 /　MATCHPOINT
      </text>
    </g>
  )
})

const grids = new Map()
const utilityLabels = { smoke: '烟雾弹', fire: '燃烧瓶', incendiary: '燃烧弹', flash: '闪光弹', he: '高爆雷' }
const isIcon = (kind) => kind === 'flash' || kind === 'he'

// Place brief detonations above players, but keep players visible in smoke and fire.
export function utilityLayers(map, floor, effects) {
  const areas = [],
    icons = []
  for (const effect of effects) {
    const layer = isIcon(effect.kind) ? icons : areas
    layer.push(<UtilityMarker key={layer.length} map={map} floor={floor} {...effect} />)
  }
  return { areas, icons }
}

// Coordinates and area radii are in radar space. Only point icons and
// countdown text use the presentation scale of a cropped floor.
function UtilityMarker({ map, floor, kind, x, y, life, radius, index }) {
  const scale = markerScale(map.frames[floor])
  const point = isIcon(kind)
  const r = point ? null : (radius ?? areaRadius(map.slug, kind))
  const file = mapFile(map, floor)
  const smoke = kind === 'smoke'
  const outline = React.useMemo(() => {
    if (smoke || !r) return null
    if (!grids.has(file)) {
      const mesh = sources['../shared/navigation/de_' + file + '.svg']
      grids.set(file, buildGrid(file, mesh))
    }
    return areaOutline(grids.get(file), x, y, r)
  }, [file, x, y, r, smoke])
  return (
    <g
      transform={'translate(' + x + ' ' + y + ')'}
      data-index={index}
      data-effect={kind}
      data-radius={r}
      opacity={life == null ? 1 : Math.min(1, life * 4)}
    >
      <title>{utilityLabels[kind]}</title>
      {point ? (
        <path
          transform={'scale(' + scale + ')'}
          d={
            kind === 'flash'
              ? 'M0 -21L5 -8L15 -15L9 -5L21 0L8 5L15 15L5 9L0 21L-5 8L-15 15L-9 5L-21 0L-8 -5L-15 -15L-5 -9Z'
              : 'M-6 -10V-18H9L18 -6L14 -3L6 -13H4V-10A14 14 0 1 1 -6 -10Z M-8 -3H6M-9 4H7M-1 -7V12'
          }
          fill={kind === 'flash' ? '#fff47a' : '#ff785e'}
          stroke="#101926"
          strokeWidth="3"
          strokeLinejoin="round"
          pointerEvents={index == null ? 'none' : 'bounding-box'}
        />
      ) : (
        <g
          fill={smoke ? '#b8cce1' : '#ff621f'}
          fillOpacity={smoke ? 0.75 : 0.68}
          stroke={smoke ? '#eef6ff' : '#ffbd58'}
          strokeWidth="1.8"
          strokeLinejoin="round"
        >
          {outline ? <polygon points={outline} /> : <circle r={r} />}
        </g>
      )}
      {r && life != null && (
        <text
          textAnchor="middle"
          y=".34em"
          fontSize={Math.min(17 * scale, r * 0.78)}
          fontWeight="700"
          fill="white"
          stroke="#142032"
          strokeWidth="3"
          paintOrder="stroke"
        >
          {life.toFixed(1)}
        </text>
      )}
    </g>
  )
}

// The replay and board both place names around the current positions. Recompute
// on drag so the label follows the marker without covering another player.
export function playerOffsets(positions, [, top, , height], scale) {
  const boxes = []
  const offsets = new Map()
  for (const pos of [...positions].reverse()) {
    for (const dy of [-32, 50, -65, 83]) {
      const cy = pos.y + dy * scale
      if (
        cy < top + 20 * scale ||
        cy > top + height - 5 * scale ||
        boxes.some((b) => Math.abs(b.x - pos.x) < 132 * scale && Math.abs(b.y - cy) < 30 * scale) ||
        positions.some(
          (p) => Math.abs(p.x - pos.x) < 84 * scale && Math.abs(p.y - cy + 9 * scale) < 27 * scale,
        )
      )
        continue
      offsets.set(pos, dy)
      boxes.push({ x: pos.x, y: cy })
      break
    }
  }
  return offsets
}

export function PlayerLabel({ name, offset, color }) {
  if (offset == null) return null
  const label = [...name]
  return (
    <text
      textAnchor="middle"
      fontSize="23"
      fill={color}
      paintOrder="stroke"
      stroke="#081320"
      strokeWidth="6"
      strokeLinejoin="round"
      y={offset}
      pointerEvents="none"
    >
      {label.length > 10 ? label.slice(0, 9).join('') + '…' : name}
    </text>
  )
}

export function Shape({ item: s, i, map, scale = 1, labelOffset }) {
  const { tool: t, x, y, color, points = [], text } = s
  if (Object.hasOwn(utilityLabels, t)) {
    return <UtilityMarker map={map} floor={s.floor} kind={t} x={x} y={y} index={i} />
  }
  if (['pen', 'line', 'arrow'].includes(t)) {
    const end = points.at(-1) || [x, y],
      a = (Math.atan2(end[1] - y, end[0] - x) * 180) / Math.PI
    return (
      <g data-index={i}>
        <polyline
          points={[[x, y], ...points].join(' ')}
          stroke={color}
          fill="none"
          strokeWidth={5.5 * scale}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {t === 'arrow' && (
          <path
            fill={color}
            d="M0 0L-22 -13L-16 0L-22 13Z"
            transform={'translate(' + end.join(' ') + ') rotate(' + a + ') scale(' + scale + ')'}
          />
        )}
      </g>
    )
  }
  if (t === 'death' || t === 'projectile') {
    return (
      <g data-index={i} data-marker={t} transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'}>
        <title>
          {text} · {t === 'death' ? '阵亡' : '飞行中'}
        </title>
        {t === 'death' ? (
          <path
            d="M-11 -11L11 11M11 -11L-11 11"
            stroke={color}
            strokeWidth="6"
            pointerEvents="bounding-box"
          />
        ) : (
          <>
            <circle r="12" fill={color} stroke="#08131e" strokeWidth="3" />
            <text
              y="-19"
              textAnchor="middle"
              fontSize="18"
              fill={color}
              stroke="#081320"
              strokeWidth="5"
              paintOrder="stroke"
            >
              {text} · 飞行中
            </text>
          </>
        )}
      </g>
    )
  }
  const c = {
    T: '#ffbf54',
    CT: '#51b5ff',
    bomb: '#ff6249',
  }[t]
  const n = t === 'bomb' ? 'C4' : text || t
  return (
    <g
      transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'}
      data-index={i}
      data-marker={t}
      textAnchor="middle"
      fontFamily="Arial,Microsoft Yahei,sans-serif"
    >
      {s.player && (
        <>
          <title>
            {[s.player.name, s.player.hp + ' HP', s.player.weapon, s.player.c4 && 'C4']
              .filter(Boolean)
              .join(' · ')}
          </title>
          <path
            d="M13 -11 L41 0 L13 11 Z"
            transform={'rotate(' + -s.player.yaw + ')'}
            fill={c}
            stroke="#0a1321"
            strokeWidth="2"
          />
          <PlayerLabel name={s.player.name} offset={labelOffset} color={c} />
        </>
      )}
      {t === 'text' ? (
        <text
          fontWeight="bold"
          stroke="#0b1320"
          strokeWidth="6"
          fill={color}
          paintOrder="stroke"
          fontSize="23"
        >
          {text}
        </text>
      ) : (
        <>
          {t === 'bomb' ? (
            <rect x="-21" y="-16" width="42" height="32" rx="5" fill={c} stroke="#142031" strokeWidth="3" />
          ) : (
            <circle r="19" fill={c} stroke="#101c2b" strokeWidth="3" />
          )}
          <text y="6" fontSize="17" fill="#101c2b" fontWeight="800">
            {n}
          </text>
          {s.player?.c4 && (
            <text
              x="20"
              y="23"
              fontSize="16"
              fontWeight="800"
              fill="#ffb29d"
              stroke="#281513"
              strokeWidth="5"
              paintOrder="stroke"
            >
              C4
            </text>
          )}
        </>
      )}
    </g>
  )
}
