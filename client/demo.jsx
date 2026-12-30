import React, { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileVideo,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Shield,
  Skull,
  Waypoints,
  X,
} from 'lucide-react'
import { Btn, Seg, useApp } from './ui.jsx'
import { utilityLayers } from './radar.jsx'
import { ItemIcon, WeaponIcon } from './roster-icons.jsx'
import { maps, byMap, radarUrl } from '../shared/maps.js'
import { maxDemoBytes, tickRate, position, throwTrail, numberRounds } from '../shared/demo.js'
import './demo.css'

const local = ['localhost', '127.0.0.1'].includes(location.hostname)
const clock = (ticks) => {
  const seconds = Math.floor(ticks / tickRate)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
const color = (team) => (team === 2 ? '#ffca61' : '#62c8ff')
const side = (team) => (team === 2 ? 'T' : 'CT')
const bombLabel = { plant: '安放 C4', defuse: '拆除 C4', explode: 'C4 爆炸' }

export function Demo() {
  const input = useRef(null),
    pending = useRef(null)
  const [demo, setDemo] = useState(null)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState('')
  const [drag, setDrag] = useState(false)
  useEffect(() => () => pending.current?.abort(), [])

  async function open(file) {
    if (!file || pending.current || !local) return
    if (!/\.dem$/i.test(file.name)) return fail('请选择 .dem 文件。压缩包和 .dem.bz2 请先解压。')
    if (file.size > maxDemoBytes) return fail('文件超过 512 MB，请选择较小的录像。')
    const abort = new AbortController()
    pending.current = abort
    fail('')
    setBusy(file.name)
    try {
      const response = await fetch('/api/demo', {
        method: 'POST',
        body: file,
        signal: abort.signal,
        redirect: 'error',
        headers: { 'Content-Type': 'application/octet-stream' },
      })
      if (response.status === 404) throw Error('当前赛点服务尚未更新，请重启本机服务。')
      const data = await response.json()
      if (!response.ok) throw Error(data.error || '解析失败，请检查录像。')
      setDemo({ ...data, rounds: numberRounds(data.rounds), file: file.name })
    } catch (e) {
      if (!abort.signal.aborted)
        fail(e instanceof TypeError ? '无法连接本机服务，请确认赛点正在运行。' : e.message)
    } finally {
      pending.current = null
      setBusy('')
    }
  }
  return (
    <main className="shell demo-page">
      <div className="row demo-head">
        <a href="#home" aria-label="返回大厅" className="icon glass">
          <ChevronLeft />
        </a>
        <div>
          <div className="micro">LOCAL REPLAY</div>
          <h1>Demo 复盘</h1>
        </div>
        {demo && (
          <>
            <strong>{demo.map}</strong>
            <small title={demo.file}>{demo.file}</small>
            <Btn
              onClick={() => {
                setDemo(null)
                fail('')
              }}
            >
              <X size={16} />
              关闭录像
            </Btn>
          </>
        )}
      </div>
      {demo ? (
        <Replay demo={demo} />
      ) : (
        <section
          className={'glass demo-drop' + (drag ? ' dragging' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            open(e.dataTransfer.files[0])
          }}
        >
          <div className="demo-import stack">
            <FileVideo size={42} color="var(--tone)" />
            <h2>{busy ? '正在本机解析…' : '导入 CS2 比赛录像'}</h2>
            {!local ? (
              <p className="hint">
                请在运行赛点的电脑上打开 http://127.0.0.1:{location.port}/#demo 进行复盘。
              </p>
            ) : busy ? (
              <>
                <p className="break" role="status">
                  {busy}
                </p>
                <Btn onClick={() => pending.current?.abort()}>取消解析</Btn>
              </>
            ) : (
              <>
                <p>
                  拖入 .dem 文件，查看双方走位和交火。
                  <br />
                  点击击杀、下包或拆包事件，从 4 秒前开始回看。
                </p>
                <input
                  hidden
                  ref={input}
                  type="file"
                  accept=".dem"
                  aria-label="导入 Demo"
                  onChange={(e) => {
                    open(e.target.files[0])
                    e.target.value = ''
                  }}
                />
                <Btn kind="primary" onClick={() => input.current.click()}>
                  <FolderOpen size={18} />
                  选择本机文件
                </Btn>
                <small>最大 512 MB · 压缩文件请先解压 · 仅本机处理，不保存录像</small>
                {error && (
                  <p role="alert" className="warning">
                    {error}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="demo-supported">
            {maps.map((m) => (
              <span key={m.id}>{m.id}</span>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}

const itemLabels = {
  smoke: '烟雾弹',
  flash: '闪光弹',
  he: '高爆雷',
  fire: '燃烧瓶',
  incendiary: '燃烧弹',
  decoy: '诱饵弹',
  c4: 'C4 炸弹',
  kit: '拆弹钳',
}

const Inventory = React.memo(function Inventory({ items }) {
  if (!items?.length) return <span className="demo-inventory empty-bag">{items ? '无道具' : '道具未知'}</span>
  return (
    <span className="demo-inventory">
      {Object.entries(itemLabels).map(([kind, name]) => {
        const count = items.filter((item) => item === kind).length
        if (!count) return null
        const label = count > 1 ? name + ' × ' + count : name
        return (
          <span
            key={kind}
            role="img"
            data-item={kind}
            title={label}
            aria-label={label}
            style={{ color: utilityColors[kind] }}
          >
            <ItemIcon kind={kind} />
            {count > 1 && '×' + count}
          </span>
        )
      })}
    </span>
  )
})

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const money = (amount) => (amount == null ? '$—' : dollars.format(amount))

function Armor({ value, helmet }) {
  const label =
    (value == null ? '护甲未知' : '护甲 ' + value) +
    (helmet == null ? '，头盔未知' : helmet ? '，有头盔' : '，无头盔')
  return (
    <span
      className="demo-armor"
      title={label}
      aria-label={label}
      data-helmet={helmet ?? 'unknown'}
      data-empty={value === 0}
    >
      <Shield size={12} strokeWidth={2.2} fill={value ? 'currentColor' : 'none'} />
      {value ?? '—'}
      {helmet && (
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="currentColor">
          <path d="M2 13a10 10 0 0 1 20 0h-9v7H7l-2-5H2zM15 15h6l-1 4-5 1z" />
        </svg>
      )}
    </span>
  )
}

function TeamRoster({ team, players, names, focus, choose, map }) {
  const alive = players.filter((p) => p.pos?.hp > 0).length
  const total =
    players.length && players.every((p) => p.pos?.cash != null)
      ? players.reduce((sum, p) => sum + p.pos.cash, 0)
      : null
  return (
    <div style={{ '--team': color(team) }}>
      <h3>
        {side(team)}
        <span>{alive} 存活</span>
        <span className="demo-team-cash" title="全队现金">
          合计 {money(total)}
        </span>
      </h3>
      {players.map(({ id, pos, slot }) => {
        const live = pos?.hp > 0
        const weapon = pos?.primary ?? pos?.fallbackWeapon
        const status = pos ? '阵亡' : '无数据'
        return (
          <button
            key={id}
            aria-pressed={focus === id}
            onClick={() => choose(id)}
            className={!live ? 'out' : pos.hp <= 25 ? 'low' : ''}
            style={{ '--health': (live ? pos.hp : 100) + '%' }}
          >
            <span className="demo-slot">{slot}</span>
            <b className="demo-nickname" title={names[id]}>
              {names[id]}
            </b>
            <span className="demo-kd">
              <span title="累计击杀">
                <Crosshair size={13} />
                {pos?.kills ?? '—'}
              </span>
              <span title="累计阵亡">
                <Skull size={13} />
                {pos?.deaths ?? '—'}
              </span>
              {live && map === 'Nuke' && <small>{pos.floor ? '下层' : '上层'}</small>}
            </span>
            <strong className="demo-hp" aria-label={live ? '生命 ' + pos.hp : status}>
              {live ? pos.hp : pos ? <Skull size={20} /> : '—'}
            </strong>
            {live ? (
              <Armor value={pos.armor} helmet={pos.helmet} />
            ) : (
              <span className="demo-status">{status}</span>
            )}
            <span className="demo-cash" title="当前现金">
              {money(pos?.cash)}
            </span>
            {live && weapon && <WeaponIcon name={weapon} />}
            <span className="demo-supply">{live && <Inventory items={pos.inventory} />}</span>
          </button>
        )
      })}
    </div>
  )
}

// Copy just the visible game state as independent board items on both floors.
function boardFromFrame({ map, floor, players, deaths, effects, bomb, throws, tick, snapshot }) {
  const items = []
  function mark(tool, [x, y, layer], color, extra) {
    items.push({ tool, x, y, floor: layer, color, ...extra })
  }
  for (const a of effects) {
    if (a.type !== 'flash' && a.type !== 'he') mark(a.type, a.point, utilityColors[a.type])
  }
  for (const e of deaths) {
    if (e.point) mark('death', e.point, '#ff9279', { text: players.find((p) => p.id === e.user)?.slot })
  }
  const planted = bomb?.type === 'plant'
  if (planted && bomb.point) mark('bomb', bomb.point, '#ff6249')
  for (const { team, slot, pos } of players) {
    if (!pos?.hp) continue
    mark(side(team), [pos.x, pos.y, pos.floor], color(team), {
      text: slot,
      player: {
        name: slot,
        yaw: pos.yaw,
        hp: pos.hp,
        weapon: pos.weapon?.slice(0, 64),
        c4: !planted && pos.inventory?.includes('c4'),
      },
    })
  }
  for (const track of throws) {
    for (const layer of byMap[map].frames.keys()) {
      const head = throwTrail(track, tick, layer)?.head
      if (head)
        mark('projectile', [...head, layer], utilityColors[track.type], { text: itemLabels[track.type] })
    }
  }
  for (const a of effects) {
    if (a.type === 'flash' || a.type === 'he') mark(a.type, a.point, utilityColors[a.type])
  }
  return { map, floor, layout: 2, snapshot, items }
}

function Replay({ demo }) {
  const { create } = useApp()
  const { rounds, names, map } = demo
  const [number, setNumber] = useState(0)
  const round = rounds[number]
  const [tick, seek] = useState(round.start)
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [focus, select] = useState(null)
  const [floor, setFloor] = useState(0)
  const [opening, setOpening] = useState(false)
  const [throwsVisible, showThrows] = useState(true)
  const [filter, setFilter] = useState('round')
  const [overview, setOverview] = useState(false)
  const [target, setTarget] = useState(null)
  const players = round.players.map((p) => ({ ...p, pos: position(p.samples, tick) }))
  const deaths = round.events.filter((e) => e.type === 'death' && e.tick <= tick)
  const bomb = round.events.findLast((e) => e.type !== 'death' && e.tick <= tick)
  const effects = round.areas.filter((a) => a.tick <= tick && tick < a.end)
  const throws = throwsVisible ? (round.throws ?? []) : []
  const frame = { map, players, tick, floor, deaths, effects, bomb, throws }
  const focused = players.find((p) => p.id === focus)
  const clamp = (value) => Math.min(round.end, Math.max(round.start, value))
  function toggle() {
    setOverview(false)
    if (tick >= round.end) seek(round.start)
    play(!playing)
  }
  async function openBoard() {
    play(false)
    setOpening(true)
    try {
      const snapshot = 'R' + (number + 1) + ' · ' + clock(tick - round.start)
      await create('board', boardFromFrame({ ...frame, snapshot }))
    } finally {
      setOpening(false)
    }
  }
  function jump(i, event) {
    const r = rounds[i]
    setOverview(false)
    setTarget(event || null)
    setNumber(i)
    seek(event ? Math.max(r.start, event.tick - 4 * tickRate) : r.start)
    setFloor(event?.point?.[2] ?? 0)
    play(!!event)
  }
  function choose(id) {
    const next = focus === id ? null : id
    select(next)
    setOverview(false)
    setFilter(next == null ? 'round' : 'deaths')
    if (next != null) setFloor(players.find((p) => p.id === id)?.pos?.floor ?? floor)
  }
  useEffect(() => {
    if (!playing) return
    let last = performance.now(),
      frame
    function update(now) {
      const delta = (Math.max(0, now - last) * speed * tickRate) / 1000
      last = now
      seek((old) => Math.min(round.end, old + delta))
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [playing, speed, round])
  useEffect(() => {
    if (tick >= round.end) play(false)
  }, [tick, round])
  useEffect(() => {
    function key(e) {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.target.matches('select, input:not([type=range]), textarea') ||
        document.querySelector('dialog[open]')
      )
        return
      if (/^[0-9]$/.test(e.key)) {
        const player = players.find((p) => p.slot === e.key)
        if (!player) return
        if (!e.repeat) choose(player.id)
      } else if (e.code === 'Space') toggle()
      else if (!overview && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))
        seek(clamp(tick + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1) * tickRate))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const entries =
    filter === 'round'
      ? round.events.map((event) => ({ event, i: number }))
      : rounds.flatMap((r, i) =>
          r.events
            .filter((e) => (filter === 'first' ? e.first : e.type === 'death' && e.user === focus))
            .map((event) => ({ event, i })),
        )
  return (
    <div className="demo-grid">
      <section className="demo-stage glass">
        {overview ? (
          <div className="demo-bar demo-summary">
            <b>阵亡分布</b>
            <small>数字为回合，点击回看</small>
            <button onClick={() => setOverview(false)}>返回回放</button>
          </div>
        ) : (
          <div className="demo-bar">
            <button
              className="icon"
              aria-label="上一回合"
              disabled={!number}
              onClick={() => jump(number - 1)}
            >
              <ChevronLeft />
            </button>
            <select aria-label="选择回合" value={number} onChange={(e) => jump(+e.target.value)}>
              {rounds.map((r, i) => (
                <option key={i} value={i}>
                  第 {i + 1} 回合 · {side(r.winner)} 胜
                </option>
              ))}
            </select>
            <button
              className="icon"
              aria-label="下一回合"
              disabled={number === rounds.length - 1}
              onClick={() => jump(number + 1)}
            >
              <ChevronRight />
            </button>
            <div className="demo-toggles">
              <button aria-pressed={throwsVisible} onClick={() => showThrows(!throwsVisible)}>
                投掷轨迹
              </button>
              <button
                className="demo-board"
                disabled={opening}
                onClick={openBoard}
                title="暂停并将当前局面带入战术板"
              >
                <Waypoints size={16} />
                {opening ? '创建中…' : '转入战术板'}
              </button>
            </div>
          </div>
        )}
        {map === 'Nuke' && (
          <Seg
            value={floor}
            onChange={setFloor}
            items={[
              [0, '上层 · A'],
              [1, '下层 · B'],
            ]}
          />
        )}
        {overview ? (
          <>
            <RadarBase map={map} floor={floor}>
              {entries.map(({ event, i }) => {
                if (event.point?.[2] !== floor) return null
                const [x, y] = event.point
                const size = Math.max(...byMap[map].frames[floor].slice(2)) / 980
                return (
                  <g
                    key={i + '-' + event.tick}
                    transform={'translate(' + x + ',' + y + ') scale(' + size + ')'}
                    style={{ cursor: 'pointer' }}
                    onClick={() => jump(i, event)}
                  >
                    <title>
                      第 {i + 1} 回合 · {clock(event.tick - rounds[i].start)}
                    </title>
                    <circle r="42" fill="#ff7043" opacity=".22" />
                    <circle
                      r="21"
                      stroke="#091320"
                      strokeWidth="3"
                      fill={event.first ? '#ff8858' : '#ffe396'}
                    />
                    <text fill="#091320" textAnchor="middle" y="9" fontSize="26" fontWeight="700">
                      {i + 1}
                    </text>
                  </g>
                )
              })}
            </RadarBase>
            <small className="demo-legend">橙色标记首死，黄色标记其他阵亡</small>
          </>
        ) : (
          <>
            <Radar {...frame} focus={focus} choose={choose} />
            <div className="demo-progress">
              <div className="demo-ticks">
                {round.events.map((e, i) => (
                  <i
                    key={i}
                    style={{
                      left: (100 * (e.tick - round.start)) / (round.end - round.start) + '%',
                      background: e.type === 'death' ? '#ff9764' : '#63f1cf',
                    }}
                  />
                ))}
              </div>
              <input
                type="range"
                aria-label="回合进度"
                min={round.start}
                max={round.end}
                step="1"
                value={Math.round(tick)}
                onChange={(e) => {
                  seek(+e.target.value)
                  play(false)
                }}
              />
            </div>
            <div className="demo-controls">
              <button aria-label="后退 5 秒" onClick={() => seek(clamp(tick - 5 * tickRate))}>
                <RotateCcw size={17} />5
              </button>
              <button className="demo-play" aria-label={playing ? '暂停' : '播放'} onClick={toggle}>
                {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              </button>
              <button aria-label="前进 5 秒" onClick={() => seek(clamp(tick + 5 * tickRate))}>
                5<RotateCw size={17} />
              </button>
              <time>
                {clock(tick - round.start)} <small>/ {clock(round.end - round.start)}</small>
              </time>
              <select aria-label="播放速度" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
                {[0.25, 0.5, 1, 2, 4, 8].map((s) => (
                  <option value={s} key={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </section>
      <aside className="demo-roster glass">
        {[3, 2].map((team) => (
          <TeamRoster
            key={team}
            team={team}
            players={players.filter((p) => p.team === team)}
            {...{ names, focus, choose, map }}
          />
        ))}
      </aside>
      <aside className="demo-log glass">
        <div className="row between">
          <h3>
            <Crosshair size={17} /> 关键时刻
          </h3>
          {focus != null && (
            <button onClick={() => choose(focus)}>
              <span>{names[focus]}</span>
              <X size={14} />
            </button>
          )}
        </div>
        <Seg
          value={filter}
          onChange={(value) => {
            setOverview(false)
            setFilter(value)
          }}
          items={[
            ['round', '本回合'],
            ['first', '全场首杀'],
            ...(focus != null ? [['deaths', '个人阵亡']] : []),
          ]}
        />
        {filter === 'deaths' && entries.length > 0 && (
          <>
            <small>
              阵亡 {entries.length} 次 · 首死 {entries.filter(({ event }) => event.first).length} 次 · 5
              秒内未补枪 {entries.filter(({ event }) => event.enemy && !event.traded).length} 次
            </small>
            <Btn
              onClick={() => {
                play(false)
                if (!overview && !entries.some(({ event }) => event.point?.[2] === floor))
                  setFloor(entries.find(({ event }) => event.point)?.event.point[2] ?? 0)
                setOverview(!overview)
              }}
            >
              {overview ? '返回当前回放' : '查看阵亡分布'}
            </Btn>
          </>
        )}
        <small>点击从事件前 4 秒回看</small>
        <div className="demo-events" key={filter + '-' + focus + (filter === 'round' ? number : '')}>
          {entries.length === 0 && <p className="empty">没有匹配的事件</p>}
          {entries.map(({ event: e, i }) => {
            const r = rounds[i]
            const current = number === i && tick >= e.tick && tick < e.tick + tickRate * 2
            const name = (id) => (
              <b style={{ color: color(r.players.find((p) => p.id === id)?.team) }}>{names[id] || '环境'}</b>
            )
            return (
              <button
                key={i + '-' + r.events.indexOf(e)}
                onClick={() => jump(i, e)}
                className={current ? 'now' : target === e ? 'target' : ''}
              >
                <small>
                  {filter !== 'round' && 'R' + (i + 1) + ' · '}
                  {clock(e.tick - r.start)}
                  {e.first && <em>首杀</em>}
                  {e.enemy && <span>{e.traded ? '5 秒内补枪' : '5 秒内未补枪'}</span>}
                </small>
                {e.type === 'death' ? (
                  <div>
                    {name(e.killer)} <span>→</span> {name(e.user)}
                  </div>
                ) : (
                  <div>
                    {e.type !== 'explode' && name(e.user)} <strong>{bombLabel[e.type]}</strong>
                  </div>
                )}
                {e.weapon && (
                  <small>
                    {e.weapon}
                    {e.headshot && ' · 爆头'}
                  </small>
                )}
              </button>
            )
          })}
        </div>
      </aside>
      <small className="demo-help">
        数字键 0–9 高亮 / 取消　·　点击选手查看全场阵亡　·　空格 播放 / 暂停　← → 前后 1 秒　·　补枪按队友在 5 秒内击杀对方枪手统计
        {!focused && focus != null ? '　·　所选选手本回合未出场' : ''}
      </small>
    </div>
  )
}

function RadarBase({ map, floor, children }) {
  const arena = byMap[map]
  return (
    <svg className="demo-radar" viewBox={arena.frames[floor].join(' ')} aria-label={map + ' 二维回放'}>
      <image href={radarUrl(arena, floor)} width="1024" height="1024" />
      {['A', 'B'].map((key) => {
        const site = arena.points[key]
        return (
          site.f === floor && (
            <text
              key={key}
              x={site.x}
              y={site.y + 12}
              fill="#ffda92"
              fontSize="38"
              textAnchor="middle"
              stroke="#271508"
              strokeWidth="5"
              paintOrder="stroke"
              opacity=".85"
            >
              {key}
            </text>
          )
        )
      })}
      {children}
    </svg>
  )
}

const utilityColors = {
  smoke: '#ccdff5',
  flash: '#fff47a',
  he: '#ff785e',
  fire: '#ffad47',
  incendiary: '#ffad47',
  decoy: '#caa9ff',
  kit: '#71e8ce',
  c4: '#ffab9d',
}

function ThrowTrails({ tracks, tick, floor, scale }) {
  return tracks.map((track, i) => {
    const trail = throwTrail(track, tick, floor)
    if (!trail) return null
    const { path, head, opacity } = trail
    const tint = utilityColors[track.type]
    return (
      <g
        key={i}
        data-throw={track.type}
        opacity={opacity}
        pointerEvents="none"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={path} stroke="#091320" strokeOpacity=".8" strokeWidth={5.5 * scale} />
        <path d={path} stroke={tint} strokeWidth={3 * scale} strokeDasharray={9 * scale + ' ' + 6 * scale} />
        {head && (
          <circle
            cx={head[0]}
            cy={head[1]}
            r={6 * scale}
            fill={tint}
            stroke="#08131e"
            strokeWidth={2 * scale}
          />
        )}
      </g>
    )
  })
}

function Radar({ map, players, tick, floor, focus, deaths, effects, bomb, throws, choose }) {
  const arena = byMap[map]
  const [, , width, height] = arena.frames[floor]
  const scale = Math.max(width, height) / 980
  const onFloor = (point) => point?.[2] === floor
  const visible = players
    .filter((p) => p.pos?.floor === floor && p.pos.hp)
    .sort((a, b) => Number(a.id === focus) - Number(b.id === focus))
  const { areas, icons } = utilityLayers(
    arena,
    floor,
    effects.filter((a) => onFloor(a.point)).map((a) => ({ kind: a.type, x: a.point[0], y: a.point[1] })),
  )
  return (
    <RadarBase map={map} floor={floor}>
      {areas}
      {bomb?.type === 'plant' && onFloor(bomb.point) && (
        <g transform={'translate(' + bomb.point.slice(0, 2) + ')'}>
          <circle r="28" fill="#f44844" opacity=".7" />
          <text textAnchor="middle" fill="white" y="7" fontSize="22">
            C4
          </text>
        </g>
      )}
      <ThrowTrails tracks={throws} tick={tick} floor={floor} scale={scale} />
      {deaths
        .filter((e) => onFloor(e.point))
        .map((e, i) => {
          const live = tick - e.tick < tickRate * 2
          const [x, y] = e.point
          return (
            <g key={i}>
              {live && onFloor(e.from) && (
                <line
                  x1={e.from[0]}
                  y1={e.from[1]}
                  x2={x}
                  y2={y}
                  stroke="#ff815d"
                  strokeWidth="4"
                  strokeDasharray="10 6"
                />
              )}
              <path
                transform={'translate(' + x + ',' + y + ') scale(' + scale + ')'}
                d="M-11 -11L11 11M11 -11L-11 11"
                stroke={live ? '#ff7755' : '#fff'}
                strokeWidth="6"
                opacity={live || e.user === focus ? 1 : 0.5}
              />
            </g>
          )
        })}
      {visible.map(({ id, pos, team, slot }) => {
        const selected = id === focus
        return (
          <g
            key={id}
            data-slot={slot}
            transform={'translate(' + pos.x + ',' + pos.y + ') scale(' + scale + ')'}
            onClick={() => choose(id)}
            style={{ cursor: 'pointer' }}
          >
            <title>
              {slot} 号 · {pos.hp} HP
            </title>
            {selected && <circle r="26" fill="none" stroke="white" strokeWidth="4" />}
            <path
              d="M14 -8 L29 0 L14 8 Z"
              transform={'rotate(' + -pos.yaw + ')'}
              fill={color(team)}
              stroke="#0a1321"
              strokeWidth="2"
            />
            <circle r="17" fill={color(team)} stroke="#071223" strokeWidth="4" />
            <text textAnchor="middle" y="8" fontSize="23" fontWeight="800" fill="#071223">
              {slot}
            </text>
          </g>
        )
      })}
      {icons}
    </RadarBase>
  )
}
