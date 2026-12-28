import React, { useEffect, useRef, useState } from 'react'
import {
  Bot,
  UserRound,
  Shield,
  Bomb,
  Footprints,
  Cloud,
  Wind,
  Target,
  Flame,
  RotateCcw,
  Flag,
  Info,
  Timer,
  ChevronsRight,
  SlidersHorizontal,
  Plus,
  Minus,
} from 'lucide-react'
import {
  cards,
  kits,
  orderName,
  loadoutFor,
  balancesFor,
  armorOptions,
  grenadeName,
  grenades,
  kinds,
  grenadeCost,
  grenadeCount,
  emptyGear,
  gearFor,
  bill,
  giveGun,
  payersFor,
  keepEquipment,
  gunCost,
  shoppingList,
  recommendedBuy,
  gunName,
  weaponOrder,
  roundSeconds,
  bombSeconds,
} from '../shared/cards.js'
import { maps, byMap } from '../shared/maps.js'
import { formation, track, trackPosition } from '../shared/tracks.js'
import { tempos, choices, playInfo, presetPlan, timing, mirageMidSplit } from '../shared/tactics.js'
import {
  Page,
  Intro,
  Panel,
  Btn,
  Start,
  Seg,
  Section,
  Field,
  MapList,
  Chip,
  Modal,
  Share,
  useApp,
  go,
} from './ui.jsx'
import { Plane, markerScale, MapCredit } from './radar.jsx'
const icons = [Flag, Target, Flag, Flame, Footprints, Wind, Shield, RotateCcw]
const colors = { T: '#ffcf45', CT: '#54bfff' }
const faction = (s, team) => (s.attack === team ? 'T' : 'CT')
const labels = { A: 'A 区', M: '中路', B: 'B 区', T: '匪家', C: '警家' }
const cash = (v) => '$' + v.toLocaleString('en-US')
export function GameSetup({ arg }) {
  const { create } = useApp()
  const [map, choose] = useState(maps[arg]?.id || 'Mirage'),
    [bot, vs] = useState(true),
    [goal, target] = useState(7)
  return (
    <Page type="game" sub="5v5 · 实时战术卡指挥">
      <div className="setup">
        <Panel className="stack">
          <Field label="对手">
            <Seg
              value={bot}
              onChange={vs}
              items={[
                [
                  true,
                  <>
                    <Bot size={18} />
                    单人对电脑
                  </>,
                ],
                [
                  false,
                  <>
                    <UserRound size={17} />
                    好友 1v1
                  </>,
                ],
              ]}
            />
          </Field>
          <Field label="赛制">
            <Seg
              value={goal}
              onChange={target}
              items={[
                [7, '快赛 · 抢 7'],
                [13, '标准 · 抢 13'],
              ]}
            />
          </Field>
          <Section>选择推演地图</Section>
          <MapList value={map} onChange={choose} />
          <Start onClick={() => create('game', { map, goal, bot })}>
            {bot ? '开始部署' : '创建好友对局'}
          </Start>
        </Panel>
        <Intro type="game">
          <h2>选节奏，定路线</h2>
          <p>
            先选节奏和分组战术，再为五名队员配枪。每回合 {roundSeconds} 秒，下包后倒计时 {bombSeconds} 秒。
            {goal - 1} 回合后换边，平分时加赛一局。
          </p>
        </Intro>
      </div>
    </Page>
  )
}
function AutoUtility({ enabled, disabled, onChange, attack, hasUtility }) {
  const hint = !hasUtility
    ? '没有可用烟雾弹或闪光弹'
    : !enabled
      ? '仅手动使用爆弹卡'
      : (attack ? '进点' : '回防') + '前自动封烟、丢闪'
  return (
    <button
      type="button"
      className="auto-utility"
      role="switch"
      aria-label="自动爆弹"
      aria-checked={enabled}
      disabled={disabled}
      onClick={() => onChange(!enabled)}
    >
      <Cloud size={20} />
      <b>自动爆弹</b>
      <small>{hint}</small>
      <i aria-hidden="true" />
    </button>
  )
}
const bagText = (g) => kinds.map((k) => grenades[k].short.repeat(g[k])).join('') || '空'
function WeaponShop({ team, role, attack, plan, set }) {
  const [slot, pick] = useState(0)
  const selected = loadoutFor(plan),
    gear = gearFor(plan),
    balances = balancesFor(team)
  const invoices = bill(plan, attack, team.saved),
    costs = invoices.map((row) => row.total)
  const payers = payersFor(plan),
    kept = team.saved?.[slot],
    invoice = invoices[slot]
  const oldArmor = kept?.gear.armor ?? 0
  const [target, sendTo] = useState(null),
    [gift, chooseGun] = useState(null)
  const dest = target != null && target !== slot ? target : (slot + 1) % 5
  const gun = gift?.from === slot ? gift.id : kept?.kit || 1
  const offer = giveGun(plan, team.saved, slot, dest, gun)
  const quoted = bill(offer, attack, team.saved)
  const offered = payers[dest] === slot && selected[dest] === gun
  const held = (i, k) =>
    k !== 0 && team.saved?.[i]?.kit === k && !payers.some((p, j) => p === i && i !== j && selected[j] === k)
  function price(i, k) {
    if (!k) return '自带'
    if (payers[i] !== i && k === selected[i]) return role + (payers[i] + 1) + ' 发'
    return held(i, k) ? '保留' : cash(gunCost(k, attack))
  }
  function ownGun(i, id) {
    const loadout = [...selected],
      next = [...payers]
    const sender = next[i]
    if (sender !== i && invoices[i].retained && !loadout[sender]) loadout[sender] = selected[i]
    loadout[i] = id
    next[i] = i
    set({ ...plan, loadout, payers: next })
  }
  const total = balances.reduce((n, x) => n + x, 0)
  const spent = costs.reduce((n, x) => n + x, 0)
  const g = gear[slot],
    remaining = balances[slot] - costs[slot]
  const count = grenadeCount(g)
  function changeGear(change) {
    set({ ...plan, gear: gear.map((item, i) => (i === slot ? { ...item, ...change } : item)) })
  }
  const name = role + (slot + 1)
  return (
    <>
      <Section
        right={
          <strong className="money">
            {cash(spent)} / {cash(total)}
          </strong>
        }
      >
        队员配装
      </Section>
      <div className="shop-actions">
        <button
          disabled={team.ready}
          onClick={() => set({ ...plan, ...recommendedBuy(balances, attack, team.saved) })}
        >
          全队推荐
        </button>
        <button disabled={team.ready} onClick={() => set({ ...plan, ...keepEquipment(team.saved) })}>
          {team.saved?.some(Boolean) ? '仅留保装' : '全队清空'}
        </button>
        <select
          aria-label="全队换枪"
          value=""
          disabled={team.ready}
          onChange={(e) =>
            set({ ...plan, kit: Number(e.target.value), loadout: undefined, payers: undefined })
          }
        >
          <option value="" disabled>
            全队换枪
          </option>
          {weaponOrder.map((k) => (
            <option
              key={k}
              value={k}
              disabled={balances.some((v, i) => team.saved?.[i]?.kit !== k && gunCost(k, attack) > v)}
            >
              {gunName(k, attack)} · {k === 0 ? '自带' : cash(gunCost(k, attack))}
            </option>
          ))}
        </select>
      </div>
      <div className="loadout">
        <div className="shop-head">
          <span>队员</span>
          <span>枪械 · 来源 / 价格</span>
          <span>护甲和道具</span>
          <span>余额</span>
        </div>
        {selected.map((id, i) => {
          const player = role + (i + 1)
          const left = balances[i] - costs[i]
          return (
            <div key={player} className={'buy-row' + (slot === i ? ' editing' : '')}>
              <span>
                <b>{player}</b> <small>{plan.groups[i] + 1} 组</small>
              </span>
              <div className="gun-field">
                <span aria-hidden="true">
                  {gunName(id, attack)} <span>{price(i, id)}</span>
                </span>
                <select
                  aria-label={player + ' 武器'}
                  value={id}
                  disabled={team.ready}
                  title={
                    gunName(id, attack) + ' · ' + kits[id].damage + ' 伤害 · ' + kits[id].delay + ' 秒/发'
                  }
                  onFocus={() => pick(i)}
                  onChange={(e) => {
                    pick(i)
                    ownGun(i, Number(e.target.value))
                  }}
                >
                  {weaponOrder.map((k) => (
                    <option
                      key={k}
                      value={k}
                      disabled={k !== id && !held(i, k) && gunCost(k, attack) > balances[i]}
                    >
                      {gunName(k, attack)} · {price(i, k)}
                    </option>
                  ))}
                </select>
              </div>
              <button aria-label={player + ' 护甲和道具'} aria-pressed={slot === i} onClick={() => pick(i)}>
                {armorOptions[gear[i].armor].label} · {bagText(gear[i])}
              </button>
              <strong className={left < 0 ? 'shortage' : ''}>
                {left < 0 ? '−' : ''}
                {cash(Math.abs(left))}
              </strong>
            </div>
          )
        })}
        <section className="gear-editor">
          <div className="gear-line">
            <b>
              {name} 配装 · {cash(balances[slot])}
            </b>
            <span>
              枪 {cash(invoice.gun)}　甲 {cash(invoice.armor)}　道具 {cash(invoice.utility)}
              {invoice.gifts > 0 ? '　发枪 ' + cash(invoice.gifts) : ''}
            </span>
          </div>
          {kept && (
            <div className="gear-line">
              <span>
                上轮保留 · {gunName(kept.kit, attack)} · {armorOptions[oldArmor].label} · {bagText(kept.gear)}
              </span>
            </div>
          )}
          <div className="give-gun">
            <label>{name} 发给</label>
            <select
              aria-label="接枪队员"
              value={dest}
              disabled={team.ready}
              onChange={(e) => sendTo(Number(e.target.value))}
            >
              {selected.map(
                (_, i) =>
                  i !== slot && (
                    <option key={i} value={i}>
                      {role}
                      {i + 1}
                    </option>
                  ),
              )}
            </select>
            <select
              aria-label="发枪型号"
              value={gun}
              disabled={team.ready}
              onChange={(e) => chooseGun({ from: slot, id: Number(e.target.value) })}
            >
              {weaponOrder.filter(Boolean).map((k) => (
                <option key={k} value={k}>
                  {gunName(k, attack)} ·{' '}
                  {held(slot, k) || (payers[dest] === slot && selected[dest] === k && invoices[dest].retained)
                    ? '转交保枪'
                    : cash(gunCost(k, attack))}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={team.ready || offered || quoted[slot].total > balances[slot]}
              onClick={() => set(offer)}
            >
              发枪
            </button>
          </div>
          <div className="gear-line" aria-live="polite">
            <span>
              {offered
                ? '已安排发枪'
                : quoted[slot].total > balances[slot]
                  ? '发枪余额不足'
                  : quoted[dest].retained
                    ? '免费转交保枪，持枪人改用自带手枪或另购枪械'
                    : name + ' 代购，发枪后余额 ' + cash(balances[slot] - quoted[slot].total)}
            </span>
          </div>
          {payers.map(
            (payer, i) =>
              payer !== i && (
                <div className="gear-line handoff" key={i}>
                  <span>
                    {role}
                    {payer + 1} → {role}
                    {i + 1} · {gunName(selected[i], attack)} ·{' '}
                    {invoices[i].retained ? '保枪转交' : cash(gunCost(selected[i], attack))}
                  </span>
                  <button disabled={team.ready} onClick={() => ownGun(i, team.saved?.[i]?.kit ?? 0)}>
                    撤回发枪
                  </button>
                </div>
              ),
          )}
          <div className="armor-options">
            {armorOptions.map((a, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={g.armor === i}
                aria-label={name + ' ' + a.label}
                disabled={
                  team.ready ||
                  i < oldArmor ||
                  (i > g.armor && a.cost > remaining + armorOptions[g.armor].cost)
                }
                onClick={() => changeGear({ armor: i })}
              >
                <Shield size={14} />
                {a.label}{' '}
                <small>
                  {i === oldArmor && i ? '保留' : cash(Math.max(0, a.cost - armorOptions[oldArmor].cost))}
                </small>
              </button>
            ))}
          </div>
          <div className="gear-line">
            <span>投掷物 {count} / 4 · 闪光最多 2 颗</span>
            <button disabled={team.ready} onClick={() => changeGear(kept?.gear ?? emptyGear())}>
              {kept ? '恢复上轮甲和道具' : '清除该员甲和道具'}
            </button>
          </div>
          <div className="grenade-options">
            {kinds.map((k) => {
              const label = grenadeName(k, attack),
                amount = g[k],
                price = grenadeCost(k, attack)
              return (
                <div key={k} data-kind={k} data-equipped={amount > 0}>
                  <b>{label}</b>
                  <small>{cash(price)}</small>
                  <div>
                    <button
                      aria-label={name + ' 减少' + label}
                      disabled={team.ready || !amount}
                      onClick={() => changeGear({ [k]: amount - 1 })}
                    >
                      <Minus size={14} />
                    </button>
                    <span>{amount}</span>
                    <button
                      aria-label={name + ' 增加' + label}
                      disabled={
                        team.ready ||
                        amount >= grenades[k].limit ||
                        count >= 4 ||
                        (amount >= (kept?.gear[k] ?? 0) && remaining < price)
                      }
                      onClick={() => changeGear({ [k]: amount + 1 })}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </>
  )
}
function Deployment({ s, room, send }) {
  const attack = s.attack === room.role
  const side = attack ? 'T' : 'C',
    map = byMap[s.map]
  const [draft, set] = useState(() =>
    s.team.plan.tempo || s.team.ready ? s.team.plan : presetPlan(side, undefined, undefined, s.team.plan.kit),
  )
  const plan = s.team.ready ? s.team.plan : draft
  const manual = !plan.preset
  const funds = balancesFor(s.team)
  const overspent = shoppingList(plan, attack, s.team.saved).flatMap((cost, i) =>
    cost > funds[i] ? [room.role + (i + 1)] : [],
  )
  const tactics = timing(map, side, plan)
  const tempo = tempos.find((t) => t.id === plan.tempo)
  const tactic = playInfo(side, plan.preset)
  function choosePreset(id) {
    set({
      ...presetPlan(side, id, plan.tempo, plan.kit),
      auto: plan.auto ?? true,
      loadout: plan.loadout,
      gear: plan.gear,
      payers: plan.payers,
      entry: mirageMidSplit(map, side, id) ? plan.entry : undefined,
    })
  }
  function custom() {
    if (manual) return choosePreset()
    set({
      ...plan,
      preset: undefined,
      entry: undefined,
      via: tactics.routes.map((route) => route.at(-2) || ''),
    })
  }
  const ready = s.team.ready
  const { groups, routes, via = ['', ''] } = plan
  const opponent = s.bot ? '电脑' : room.role === 'A' ? 'B' : 'A'
  const enemyHere = s.bot || room.online.includes(opponent)
  return (
    <div className="setup deployment">
      <Panel className="stack playbook">
        <Section right={<Chip good={ready}>{ready ? '已就绪' : attack ? 'T 进攻' : 'CT 防守'}</Chip>}>
          回合节奏
        </Section>
        <div className="tempo-options">
          {tempos.map(({ id, name, hint }, i) => {
            const Icon = [ChevronsRight, Timer, Footprints][i]
            return (
              <button
                key={id}
                aria-label={name}
                aria-pressed={id === plan.tempo}
                disabled={ready}
                onClick={() => set({ ...plan, tempo: id })}
              >
                <Icon size={22} />
                <b>{name}</b>
                <small>{hint}</small>
              </button>
            )
          })}
        </div>
        <Section
          right={
            <button className="custom-plan" disabled={ready} onClick={custom}>
              <SlidersHorizontal size={14} />
              {manual ? '返回预设' : '自定义分组'}
            </button>
          }
        >
          {attack ? '进攻打法' : '防区分配'}
        </Section>
        {!manual ? (
          <div className={'play-options ' + (attack ? 'attack' : 'defense')}>
            {choices(side).map((choice) => (
              <button
                key={choice.id}
                disabled={ready}
                aria-pressed={plan.preset === choice.id}
                onClick={() => choosePreset(choice.id)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : (
          <>
            <p className="note">点队员切换分组，再选途经点和目标。{attack ? '1 号携带 C4。' : ''}</p>
            <div className="formation">
              {groups.map((g, i) => (
                <button
                  key={i}
                  data-group={g}
                  disabled={ready}
                  onClick={() => set({ ...plan, groups: groups.map((x, j) => (i === j ? 1 - x : x)) })}
                >
                  <b>
                    {room.role}
                    {i + 1}
                    {i === 0 && attack && <Bomb size={14} />}
                  </b>
                  {g + 1} 组
                </button>
              ))}
            </div>
            {routes.map((v, i) => (
              <Field key={i} label={i + 1 + ' 组 · ' + groups.filter((g) => g === i).length + ' 人'}>
                <div className="via-row">
                  <select
                    disabled={ready}
                    aria-label={i + 1 + ' 组途经点'}
                    value={via[i]}
                    onChange={(e) => set({ ...plan, via: via.map((n, j) => (i === j ? e.target.value : n)) })}
                  >
                    <option value="">最快路线</option>
                    {Object.values(byMap[s.map].points)
                      .filter((p) => !['T', 'C', 'A', 'B'].includes(p.key))
                      .map((p) => (
                        <option key={p.key} value={p.key}>
                          经 {p.name}
                        </option>
                      ))}
                  </select>
                  <Seg
                    value={v}
                    items={[
                      ['A', 'A 区'],
                      ['M', '中路'],
                      ['B', 'B 区'],
                    ]}
                    onChange={(k) =>
                      !ready && set({ ...plan, routes: routes.map((n, j) => (i === j ? k : n)) })
                    }
                  />
                </div>
              </Field>
            ))}
          </>
        )}
        {mirageMidSplit(map, side, plan.preset) && (
          <div className="mirage-entry">
            <b>2 组入口</b>
            {['A1', 'A2'].map((entry, i) => (
              <button
                key={entry}
                disabled={ready}
                aria-pressed={(plan.entry ?? 'A1') === entry}
                onClick={() => set({ ...plan, entry })}
              >
                {entry} · {i ? '宫殿' : 'A 坡'}
              </button>
            ))}
          </div>
        )}
        <div className="team-routes" aria-live="polite">
          {tactics.routes.map((keys, i) => {
            const n = groups.filter((g) => g === i).length
            return (
              n > 0 && (
                <div key={i} data-group={i}>
                  <strong>
                    {i + 1} 组 · {n} 人
                  </strong>
                  <span>{keys.map((k) => map.points[k].name).join(' → ')}</span>
                </div>
              )
            )
          })}
        </div>
        <WeaponShop team={s.team} role={room.role} attack={attack} plan={plan} set={set} />
        <AutoUtility
          enabled={plan.auto !== false}
          attack={attack}
          hasUtility={gearFor(plan).some((g) => g.flash || g.smoke)}
          disabled={ready}
          onChange={(auto) => set({ ...plan, auto })}
        />
        {ready ? (
          <Btn onClick={() => send({ op: 'cancel' })}>取消准备</Btn>
        ) : (
          <Start disabled={!!overspent.length} onClick={() => send({ op: 'ready', plan })}>
            {overspent.length
              ? overspent.join('、') + ' 超出预算，请调整配装'
              : s.bot
                ? '开始回合'
                : '锁定部署'}
          </Start>
        )}
        <p className="note">
          {enemyHere ? (s.otherReady ? '对手已就绪' : '等待对手锁定部署') : '等待好友进入，可提前部署。'}
        </p>
      </Panel>
      <Panel className="stack preview">
        <Section right={<Chip>{tactic?.label || '自定义'}</Chip>}>
          {s.map} · {tempo?.name || '路线预览'}
        </Section>
        <Battlefield s={s} preview={plan} role={room.role} />
        <p className="note">
          {tactics.release
            ? '圆点是集结位，开局约 ' + Math.round(tactics.release) + ' 秒后统一推进。'
            : '开局立即沿所选路线推进。'}
          {attack ? '1 号携带 C4。' : '下包后可用回防卡转点。'}
        </p>
      </Panel>
    </div>
  )
}
function RouteLines({ s, preview, role, group, f, scale }) {
  const color = colors[faction(s, role)]
  const map = byMap[s.map],
    spawn = s.attack === role ? 'T' : 'C'
  const lines = new Map()
  const marks = []
  function include(from, keys, i, lane = 0, travel = 0) {
    for (const to of keys) {
      const id = i + from + to + ':' + (map.points[from].f === map.points[to].f ? lane : 0)
      if (!lines.has(id) || lines.get(id).travel > travel) lines.set(id, { id, i, from, to, lane, travel })
      from = to
      travel = 0
    }
  }
  if (preview) {
    const tactic = timing(map, spawn, preview)
    preview.groups.forEach((i, player) => {
      const keys = tactic.routes[i],
        { lane, stop } = formation(preview, tactic, player)
      include(spawn, keys, i, lane)
      const target = map.points[keys.at(-1)]
      if (target.f === f && preview.groups.indexOf(i) === player)
        marks.push(
          <circle
            key={'goal' + i}
            cx={target.x}
            cy={target.y}
            r={(38 + i * 10) * scale}
            stroke={color}
            strokeWidth={4 * scale}
            fill="none"
          />,
        )
      if (!tactic.release) return
      let remain = stop,
        from = spawn
      for (const to of keys) {
        const len = map.costs[from + to]
        if (remain < len) {
          const pos = trackPosition(map, from, to, lane, remain)
          if (map.points[from].f === f)
            marks.push(
              <circle
                key={'stop' + player}
                cx={pos.x}
                cy={pos.y}
                r={11 * scale}
                stroke="#0b1721"
                strokeWidth={3 * scale}
                fill={color}
              />,
            )
          break
        }
        remain -= len
        from = to
      }
    })
  } else if (s.phase === 'live') {
    for (const u of s.units)
      if (u.team === role && u.hp > 0 && u.mode !== 'hold' && (group === -1 || u.group === group))
        include(u.at, u.path, u.group, u.lane, u.travel)
  }
  const strokes = []
  const underlay = []
  for (const { id, i, from, to, lane, travel } of lines.values()) {
    const a = map.points[from],
      b = map.points[to]
    if (a.f !== f && b.f !== f) continue
    if (a.f !== b.f) {
      const gate = a.f === f ? a : b
      marks.push(
        <g key={id} transform={'translate(' + gate.x + ' ' + gate.y + ') scale(' + scale + ')'}>
          <circle r="21" stroke={color} strokeDasharray="7 5" fill="#071a2add" strokeWidth="3" />
          <text y="8" fontSize="24" fill={color} fontWeight="700" textAnchor="middle">
            {a.f < b.f ? '↓' : '↑'}
          </text>
        </g>,
      )
      continue
    }
    const pos = trackPosition(map, from, to, lane, travel)
    const line = [pos, ...track(map, from, to, lane).points.slice(pos.i)]
      .map((v) => v.x + ',' + v.y)
      .join(' ')
    underlay.push(
      <polyline
        key={id}
        points={line}
        fill="none"
        stroke="#071629"
        strokeWidth={6 * scale}
        strokeLinejoin="round"
      />,
    )
    strokes.push(
      <polyline
        key={id}
        data-lane={from + to}
        data-track={lane}
        data-group={i}
        points={line}
        fill="none"
        stroke={color}
        strokeWidth={3 * scale}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={(i ? 1 : 15) * scale + ' ' + (i ? 10 : 12) * scale}
      />,
    )
  }
  return (
    <g pointerEvents="none">
      <g opacity={preview ? 0.7 : 0.35}>{underlay}</g>
      <g opacity={preview ? 1 : 0.82}>{strokes}</g>
      {marks}
    </g>
  )
}

// Keep the center on the simulation coordinate. Stack only coincident teammates;
// moving a badge sideways when another player approaches makes it jump off a lane.
function unitStacks(units, floor, role) {
  const stacks = new Map()
  for (const u of units) {
    if (u.f !== floor) continue
    const key = u.hp ? u.team + '@' + u.x + ',' + u.y : u.id
    if (!stacks.has(key)) stacks.set(key, [])
    stacks.get(key).push(u)
  }
  return [...stacks.values()].sort(
    ([a], [b]) => Number(a.hp > 0) - Number(b.hp > 0) || Number(a.team === role) - Number(b.team === role),
  )
}

function Battlefield({ s, preview, role, group }) {
  const [picked, floor] = useState(null)
  const [view, setView] = useState({ zoom: 1, x: 0.5, y: 0.5 })
  const drag = useRef(null)
  const { points, frames } = byMap[s.map]
  const units = preview ? [] : s.units
  const onFloor = frames.map((_, n) => units.filter((u) => u.team === role && u.f === n && u.hp > 0).length)
  const f = picked ?? (onFloor[1] > 0 && !onFloor[0] ? 1 : 0)
  const frame = frames[f],
    scale = markerScale(frame)
  const { zoom, x, y } = view
  const visible = [
    frame[0] + frame[2] * (x - 0.5 / zoom),
    frame[1] + frame[3] * (y - 0.5 / zoom),
    frame[2] / zoom,
    frame[3] / zoom,
  ]
  function look(z, cx = x, cy = y) {
    const pad = 0.5 / z
    const bound = (n) => Math.max(pad, Math.min(1 - pad, n))
    setView({ zoom: z, x: bound(cx), y: bound(cy) })
  }
  function startPan(e) {
    if (zoom === 1 || e.button !== 0 || !e.isPrimary) return
    const svg = e.currentTarget
    svg.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId,
      left: e.clientX,
      top: e.clientY,
      x,
      y,
      width: svg.clientWidth * zoom,
      height: svg.clientHeight * zoom,
    }
  }
  function pan(e) {
    const d = drag.current
    if (d?.id === e.pointerId)
      look(zoom, d.x - (e.clientX - d.left) / d.width, d.y - (e.clientY - d.top) / d.height)
  }
  const bomb = !preview && (s.planted ? points[s.planted] : (s.bomb?.spot ?? points[s.bomb?.drop]))
  return (
    <div className="battlefield">
      {s.map === 'Nuke' && (
        <Seg
          value={f}
          items={[
            [0, '上层 · A' + (preview ? '' : '　' + onFloor[0] + ' 人')],
            [1, '下层 · B' + (preview ? '' : '　' + onFloor[1] + ' 人')],
          ]}
          onChange={floor}
        />
      )}
      <svg
        viewBox={visible.join(' ')}
        style={{ '--ratio': frame[2] / frame[3] }}
        aria-label="实时战场"
        className={zoom > 1 ? 'can-pan' : ''}
        onPointerDown={startPan}
        onPointerMove={pan}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        <Plane map={s.map} floor={f} surface="original">
          <RouteLines s={s} preview={preview} role={role} group={group} f={f} scale={scale} />
        </Plane>
        <defs>
          <radialGradient id="smoke-screen">
            <stop stopColor="#e1ebf9" stopOpacity="0.88" />
            <stop offset=".75" stopColor="#91a3b9" stopOpacity="0.85" />
            <stop offset="1" stopColor="#8096ac" stopOpacity=".32" />
          </radialGradient>
        </defs>
        {!preview &&
          s.fx
            .filter((e) => e.f === f && e.kind === 'smoke')
            .map((e, i) => (
              <g
                key={i}
                data-effect="smoke"
                transform={'translate(' + e.x + ' ' + e.y + ')'}
                opacity={Math.min(1, e.life * 2)}
              >
                <circle
                  r={e.radius}
                  fill="url(#smoke-screen)"
                  stroke="#e3ebf5"
                  strokeWidth="2"
                  strokeDasharray="7 5"
                />
                <rect x="-33" y="-13" rx="8" width="66" height="26" fill="#0a1a2dcf" />
                <text textAnchor="middle" y="6" fontSize="18" fill="white" fontWeight="600">
                  烟 {e.life.toFixed(1)}
                </text>
              </g>
            ))}
        {bomb && bomb.f === f && (
          <g transform={'translate(' + bomb.x + ' ' + bomb.y + ') scale(' + scale + ')'}>
            <circle r="56" stroke="#ff573c" strokeWidth="6" fill="#ff472938" />
            {!s.planted && (
              <text
                y="-64"
                textAnchor="middle"
                fill="white"
                fontSize="21"
                stroke="#112439"
                strokeWidth="4"
                paintOrder="stroke"
              >
                C4 掉落
              </text>
            )}
          </g>
        )}
        {!preview &&
          s.fx
            .filter((x) => x.f === f && x.kind !== 'smoke')
            .map((e, i) =>
              e.kind === 'fire' ? (
                <line
                  key={i}
                  x1={e.x}
                  y1={e.y}
                  x2={e.X}
                  y2={e.Y}
                  stroke={colors[faction(s, e.team)]}
                  strokeWidth="3"
                  opacity={e.life * 4}
                />
              ) : e.kind === 'flame' || e.kind === 'he' ? (
                <g
                  key={i}
                  data-effect={e.kind}
                  transform={'translate(' + e.x + ' ' + e.y + ')'}
                  opacity={Math.min(1, e.life * 3)}
                >
                  <circle
                    r={e.radius}
                    stroke={e.kind === 'flame' ? '#ff9c47' : '#ff6255'}
                    strokeWidth={4}
                    fill={e.kind === 'flame' ? '#ff772562' : '#ff503758'}
                    strokeDasharray="8 4"
                  />
                  <text
                    textAnchor="middle"
                    fontSize="19"
                    fill="white"
                    fontWeight="bold"
                    stroke="#411610"
                    strokeWidth="4"
                    paintOrder="stroke"
                  >
                    {e.kind === 'flame' ? '火 ' + e.life.toFixed(1) : '高爆雷'}
                  </text>
                </g>
              ) : (
                <g
                  key={i}
                  data-effect="flash"
                  transform={'translate(' + e.x + ' ' + e.y + ')'}
                  opacity={Math.min(1, e.life * 2)}
                >
                  <circle
                    r={(e.radius ?? 144) * (1 - e.life * 0.73)}
                    fill="#ffffff"
                    fillOpacity={e.life * 0.27}
                    stroke="#fff"
                    strokeWidth="3"
                  />
                  <path d="M0 -44L6 -7L44 0L6 7L0 44L-6 7L-44 0L-6 -7Z" fill="white" />
                  <text
                    y="-49"
                    fill="white"
                    textAnchor="middle"
                    fontSize="21"
                    fontWeight="bold"
                    stroke="#162133"
                    strokeWidth="4"
                    paintOrder="stroke"
                  >
                    闪
                  </text>
                </g>
              ),
            )}
        {unitStacks(units, f, role).map((stack) => {
          const u = stack[0],
            mine = u.team === role,
            many = stack.length > 1
          const side = faction(s, u.team),
            c = colors[side]
          return (
            <g
              key={u.id}
              data-unit={u.id}
              data-side={side}
              transform={'translate(' + u.x + ' ' + u.y + ') scale(' + scale + ')'}
              opacity={u.hp ? 1 : 0.42}
            >
              <title>
                {side} · {stack.map((member) => member.id).join(' · ')}
              </title>
              {u.hp > 0 ? (
                <>
                  {mine && stack.some((member) => member.group === group) && (
                    <circle r="24" stroke="white" fill="none" strokeWidth="2" />
                  )}
                  {mine && Number.isFinite(u.angle) && (
                    <path
                      d="M13 -7L24 0L13 7Z"
                      transform={'rotate(' + (u.angle * 180) / Math.PI + ')'}
                      fill={c}
                      stroke="#071629"
                      strokeWidth="2"
                    />
                  )}
                  {u.blind > 0 && <circle r="19" stroke="white" strokeWidth="5" fill="none" />}
                  <circle r={many ? 20 : 15} fill={c} stroke="#101828" strokeWidth="3" />
                  <text textAnchor="middle" fontWeight="bold" fontSize="17" y="6" fill="#041429">
                    {many ? '×' + stack.length : u.index + 1}
                  </text>
                  <rect x="-15" y="-26" width={Math.min(30, u.hp * 0.26)} rx="1" height="4" fill={c} />
                  {stack.some((member) => member.id === s.bomb?.carrier) && (
                    <text fontSize="17" y="-32" fill="#ffb94f" fontWeight="bold">
                      C4
                    </text>
                  )}
                </>
              ) : (
                <path d="M-9 -9L9 9 M9 -9L-9 9" stroke={c} strokeWidth="6" />
              )}
            </g>
          )
        })}
      </svg>
      <div className="battlefield-footer">
        <MapCredit label="雷达 © Valve · 寻路数据" />
        <div className="map-zoom">
          <button aria-label="缩小战场" disabled={zoom <= 1} onClick={() => look(zoom - 0.25)}>
            <Minus size={15} />
          </button>
          <button aria-label="重置战场视角" title="放大后拖动地图，点击百分比复位" onClick={() => look(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button aria-label="放大战场" disabled={zoom >= 2.5} onClick={() => look(zoom + 0.25)}>
            <Plus size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
export function Game({ room, send }) {
  const { state: s, role, code, paused } = room
  const { remember } = useApp()
  const [group, select] = useState(-1),
    [help, info] = useState(false)
  const invited = useRef(sessionStorage.getItem('mp.show') === code)
  const isT = role === s.attack,
    win = s.winner === role
  const active = s.units.filter((u) => u.team === role && u.hp > 0 && (group === -1 || u.group === group))
  const utility = active.reduce((n, u) => n + grenadeCount(u.gear), 0)
  const live = s.phase === 'live'
  const match = useRef(null)
  useEffect(() => {
    if (live || (match.current && match.current.getBoundingClientRect().top < 0))
      match.current?.scrollIntoView({ block: 'start' })
  }, [s.phase])
  useEffect(() => {
    sessionStorage.removeItem('mp.show')
  }, [])
  useEffect(() => {
    if (s.phase === 'done')
      remember({
        type: 'game',
        id: 'game-' + code + '-' + s.match,
        title: s.map + ' · ' + (win ? '获胜' : '落败'),
        detail:
          (s.bot ? '人机' : '好友') +
          ' · 抢 ' +
          s.goal +
          ' · A 队 ' +
          s.score.A +
          ' : ' +
          s.score.B +
          ' B 队',
      })
  }, [s.phase])
  return (
    <Page
      type="game"
      back="game"
      sub={s.map + ' · 抢 ' + s.goal}
      actions={
        <>
          {!s.bot && <Share room={room} auto={invited.current} />}
          <button className="icon glass" aria-label="对局规则" onClick={() => info(true)}>
            <Info size={18} />
          </button>
        </>
      }
    >
      <div ref={match} className="stack arena-match" style={{ '--team-color': colors[faction(s, role)] }}>
        <Panel className="match-score">
          {['A', 'B'].map((id, i) => (
            <div
              key={id}
              className="match-side"
              data-side={faction(s, id)}
              style={{ color: colors[faction(s, id)] }}
            >
              <b>
                {faction(s, id)} · {role === id ? '你' : s.bot ? '电脑' : '对手'}
              </b>
              <span>
                {id} 队{s.attack === id ? '进攻' : '防守'}
                {live ? ' · ' + s.alive[i] + ' 人' : ''}
              </span>
              <strong>{s.score[id]}</strong>
            </div>
          ))}
          <div className="match-center">
            <small>
              {s.map} · 第 {s.round} 回合
            </small>
            <b className={s.planted && live ? 'danger' : ''}>
              {live
                ? paused
                  ? '暂停'
                  : (s.planted ? 'C4 ' : '') + '0:' + String(Math.ceil(s.clock)).padStart(2, '0')
                : s.phase === 'plan'
                  ? '部署阶段'
                  : s.phase === 'done'
                    ? '全场结束'
                    : '回合结束'}
            </b>
          </div>
        </Panel>
        {s.phase === 'plan' ? (
          <Deployment key={s.round} s={s} room={room} send={send} />
        ) : (
          <>
            {paused && live && <p className="hint">对手已离线，比赛暂停。重新进入房间后自动继续。</p>}
            {!live && (
              <Panel className="row between wrap round-result">
                <div>
                  <h2>{s.winner ? (win ? '赢得比赛' : '比赛失利') : s.last.team + ' 队赢下回合'}</h2>
                  <p className="note">
                    {s.last.reason} · {s.history.map((h) => h.team).join(' ')}
                  </p>
                </div>
                {s.winner ? (
                  role === 'A' ? (
                    <Start onClick={() => send({ op: 'rematch' })}>再赛一场</Start>
                  ) : (
                    <Btn onClick={() => go('game')}>退出对局</Btn>
                  )
                ) : (
                  <Start
                    onClick={() => {
                      select(-1)
                      send({ op: 'next' })
                    }}
                  >
                    {s.round === s.goal - 1
                      ? '换边部署'
                      : s.round === 2 * s.goal - 2
                        ? '进入加赛'
                        : '下一回合'}
                  </Start>
                )}
              </Panel>
            )}
            <div className="workspace game-board">
              <Panel className="canvas-wrap">
                <Battlefield s={s} role={role} group={group} />
                <div className="map-bar">
                  <span style={{ color: colors.T }}>● T · {isT ? '你' : '对手'}</span>
                  <span style={{ color: colors.CT }}>● CT · {!isT ? '你' : '对手'}</span>
                  <b>
                    {s.bomb?.defuse > 0
                      ? '拆包中 ' + Math.min(100, Math.round((s.bomb.defuse / 3.5) * 100)) + '%'
                      : s.planted
                        ? s.planted + ' 区已下包'
                        : s.bomb?.progress
                          ? '安放中…'
                          : isT
                            ? '进攻并安放 C4'
                            : '守卫两个包点'}
                  </b>
                </div>
              </Panel>
              <Panel className="orders stack">
                <Section
                  right={
                    <small>
                      {utility} 份道具 · {s.team.cd > 0 ? s.team.cd.toFixed(1) + 's' : '可下令'}
                    </small>
                  }
                >
                  战术卡
                </Section>
                <Seg
                  value={group}
                  onChange={select}
                  items={[
                    [-1, '全队'],
                    [0, '1 组'],
                    [1, '2 组'],
                  ]}
                />
                <div className="cards">
                  {cards.map((c, i) => {
                    const I = icons[i]
                    return (
                      <button
                        key={c.id}
                        title={c.info}
                        disabled={
                          !live || paused || s.team.cd > 0 || !active.length || (c.id === 'burst' && !utility)
                        }
                        onClick={() => send({ op: 'order', group, card: c.id })}
                      >
                        <I size={21} />
                        {c.label}
                      </button>
                    )
                  })}
                </div>
                {live && (
                  <div className="throws">
                    {kinds.map((kind) => {
                      const amount = active.reduce((n, u) => n + u.gear[kind], 0)
                      return (
                        <button
                          data-kind={kind}
                          key={kind}
                          aria-label={'投掷' + grenadeName(kind, isT)}
                          disabled={paused || s.team.cd > 0 || !amount}
                          onClick={() => send({ op: 'order', card: 'burst', group, grenade: kind })}
                        >
                          {grenades[kind].short} × {amount}
                        </button>
                      )
                    })}
                  </div>
                )}
                {live && (
                  <AutoUtility
                    enabled={s.team.plan.auto !== false}
                    attack={isT}
                    hasUtility={s.units.some(
                      (u) => u.team === role && u.hp > 0 && (u.gear.flash || u.gear.smoke),
                    )}
                    disabled={paused}
                    onChange={(enabled) => send({ op: 'auto', enabled })}
                  />
                )}
                <div className="unit-list">
                  {s.units
                    .filter((u) => u.team === role)
                    .map((u) => (
                      <div key={u.id} className={u.hp ? '' : 'out'}>
                        <b>{u.id}</b>
                        <span>{u.group + 1} 组</span>
                        <span className="unit-gun">
                          <span>{gunName(u.kit, isT)}</span>
                          <small>
                            {armorOptions[u.gear.armor].label} · {bagText(u.gear)}
                          </small>
                        </span>
                        <span>{labels[u.dest] || '取包'}</span>
                        <span>
                          {!u.hp
                            ? '阵亡'
                            : u.id === s.bomb?.retriever && s.bomb?.drop
                              ? '取包'
                              : u.stage?.remaining === 0
                                ? '集结'
                                : u.mode === 'hold' || (u.post && u.post.x === u.x && u.post.y === u.y)
                                  ? '架枪'
                                  : !u.path.length
                                    ? '选位'
                                    : orderName[u.mode]}
                        </span>
                        <strong>{u.hp} HP</strong>
                      </div>
                    ))}
                </div>
                <div className="match-log">
                  {s.log.slice(0, 5).map((l, i) => (
                    <small key={i}>{l}</small>
                  ))}
                </div>
              </Panel>
            </div>
          </>
        )}
      </div>
      {help && (
        <Modal title="指挥手册" onClose={() => info(false)}>
          <div className="stack reading">
            <p>
              黄色代表 T，蓝色代表
              CT。长虚线是一组，点线是二组。队员到达后自动分散架枪，箭头指向观察方向。每回合有 {roundSeconds}
              秒，进攻方到达包点后自动用 2 秒下包，防守方需在 {bombSeconds} 秒内回到包点并连续拆包 3.5 秒。
            </p>
            <p>
              每人独立结算。枪械、护甲和投掷物独立购买，开局扣款。初始手枪免费。半甲减免 17%
              枪伤和高爆雷伤害，全甲含头盔，减免 25%。获胜每人 +3250，失利 +2000，进攻方成功安放另加
              800。换边和加赛清空装备，换边每人 800，平分加赛一局，双方每人 5000。
            </p>
            <p>
              存活队员保留枪、护甲和未使用的投掷物。点队员的护甲和道具，选择接枪队员和型号后点「发枪」。转交上轮保枪免费，其他枪由发枪人付钱。每人只能装备一把枪。全队推荐和全队换枪会重置发枪安排。
            </p>
            <p>
              Mirage 的 32 夹 A 由 3 人走中路和拱门，2 人走 A1（A 坡）或 A2（宫殿）。选择 23 夹 A
              可交换两路人数。
            </p>
            <p>
              自动爆弹默认开启。T 进点、CT 回防时会先封烟再丢闪，每个包点每方每回合最多一轮。烟雾遮挡双方视线
              5.5 秒，闪光使范围内能看到落点的敌人致盲 1.65
              秒。自动爆弹仅使用已买的烟和闪。可手动点击烟、闪、火、雷下令。高爆雷造成一次范围伤害，燃烧区持续
              4 秒，烟可灭火。所有伤害按本站简化规则计算。
            </p>
            {cards.map((c) => (
              <p key={c.id}>
                <b>{c.label}　</b>
                {c.info}
              </p>
            ))}
            <p>改变路线会恢复正常速度。战术卡共用 1.6 秒冷却，爆弹每次消耗小组一份投掷物。</p>
          </div>
        </Modal>
      )}
    </Page>
  )
}
