import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
  cardAllowed,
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
  chooseOwnGun,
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
import {
  tempos,
  choices,
  playInfo,
  presetPlan,
  timing,
  mirageMidSplit,
  controlPreset,
  controlGroups,
  ctDefault,
  ctPressA,
  ctPreset,
  ctGroups,
  pressEntries,
} from '../shared/tactics.js'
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
import { Plane, markerScale, MapCredit, utilityLayers } from './radar.jsx'
import { BPRoom } from './bp.jsx'
import { bpView } from '../shared/bp.js'
const icons = [Flag, Target, Flag, Flame, Footprints, Wind, Shield, RotateCcw]
const colors = { T: '#ffcf45', CT: '#54bfff' }
const faction = (s, team) => (s.attack === team ? 'T' : 'CT')
const labels = { A: 'A 区', M: '中路', B: 'B 区', T: '匪家', C: '警家' }
const cash = (v) => '$' + v.toLocaleString('en-US')
export function GameSetup({ arg }) {
  const { create } = useApp()
  const [map, choose] = useState(maps[arg]?.id || 'Mirage'),
    [bot, vs] = useState(true),
    [goal, target] = useState(7),
    [openingSide, chooseSide] = useState('T'),
    [bo, chooseSeries] = useState(1),
    [first, chooseFirst] = useState('A')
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
          <Field label="单图回合数">
            <Seg
              value={goal}
              onChange={target}
              items={[
                [7, '快赛 · 抢 7'],
                [13, '标准 · 抢 13'],
              ]}
            />
          </Field>
          {bot ? (
            <>
              <Field label="首发阵营">
                <Seg
                  value={openingSide}
                  onChange={chooseSide}
                  items={[
                    ['T', 'T 开局'],
                    ['CT', 'CT 开局'],
                  ]}
                />
              </Field>
              <Section>选择推演地图</Section>
              <MapList value={map} onChange={choose} />
            </>
          ) : (
            <>
              <Field label="系列赛">
                <Seg
                  value={bo}
                  onChange={chooseSeries}
                  items={[
                    [1, 'BO1'],
                    [3, 'BO3'],
                    [5, 'BO5'],
                  ]}
                />
              </Field>
              <Field label="BP 先手">
                <Seg
                  value={first}
                  onChange={chooseFirst}
                  items={[
                    ['A', '我方'],
                    ['B', '对手'],
                    ['random', '抽签'],
                  ]}
                />
              </Field>
            </>
          )}
          <Start
            onClick={() => create('game', bot ? { map, goal, bot, openingSide } : { goal, bot, bo, first })}
          >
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
  const beforeGift = useRef({})
  function sendGun() {
    if (payers[dest] === dest) beforeGift.current[dest] = selected[dest]
    set(offer)
  }
  const held = (i, k) =>
    k !== 0 && team.saved?.[i]?.kit === k && !payers.some((p, j) => p === i && i !== j && selected[j] === k)
  function price(i, k) {
    if (!k) return '自带'
    if (payers[i] !== i && k === selected[i]) return role + (payers[i] + 1) + ' 发'
    return held(i, k) ? '保留' : cash(gunCost(k, attack))
  }
  function ownGun(i, id) {
    delete beforeGift.current[i]
    set(chooseOwnGun(plan, team.saved, i, id))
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
        队员配装与发枪
      </Section>
      <div className="shop-actions">
        <button
          disabled={team.ready}
          onClick={() => set({ ...plan, ...recommendedBuy(balances, attack, team.saved) })}
        >
          全队推荐
        </button>
        <button disabled={team.ready} onClick={() => set({ ...plan, ...keepEquipment(team.saved) })}>
          {team.saved?.some(Boolean) ? '只留上轮装备' : '全队清空'}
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
              onClick={sendGun}
            >
              发枪
            </button>
          </div>
          <div className="gear-line" aria-live="polite">
            <span>
              {offered
                ? '已安排发枪'
                : quoted[slot].total > balances[slot]
                  ? '发枪还差 ' + cash(quoted[slot].total - balances[slot]) + '，可调整自己的配装'
                  : held(slot, gun)
                    ? '免费转交保枪，发枪人可另购枪械'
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
                  <button
                    disabled={team.ready}
                    onClick={() => ownGun(i, beforeGift.current[i] ?? team.saved?.[i]?.kit ?? 0)}
                  >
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
  const [draft, set] = useState(() => {
    const existing = s.team.plan
    if (s.team.ready || (attack ? existing.tempo : ctPreset(existing.preset))) return existing
    return { ...existing, ...presetPlan(side, undefined, undefined, existing.kit), auto: existing.auto }
  })
  const plan = s.team.ready ? s.team.plan : draft
  const manual = !plan.preset
  const control = plan.preset === controlPreset
  const defense = ctPreset(plan.preset)
  const pressure = plan.preset === ctPressA
  const entries = pressEntries(map)
  const openingEntry = plan.pressEntry ?? entries[0].key
  const funds = balancesFor(s.team)
  const overspent = shoppingList(plan, attack, s.team.saved).flatMap((cost, i) =>
    cost > funds[i] ? [room.role + (i + 1)] : [],
  )
  const tactics = timing(map, side, plan)
  const tempo = attack ? tempos.find((t) => t.id === plan.tempo) : undefined
  const tactic = playInfo(side, plan.preset)
  function choosePreset(id) {
    set({
      ...presetPlan(side, id, id === controlPreset ? 'control' : plan.tempo, plan.kit),
      auto: plan.auto ?? true,
      loadout: plan.loadout,
      gear: plan.gear,
      payers: plan.payers,
      entry: mirageMidSplit(map, side, id) ? plan.entry : undefined,
      ...(id === ctPressA ? { pressEntry: openingEntry } : {}),
    })
  }
  function custom() {
    if (manual) return choosePreset()
    const customBase = control ? presetPlan(side, '32B', plan.tempo, plan.kit) : plan
    set({
      ...plan,
      preset: undefined,
      entry: undefined,
      groups: customBase.groups,
      routes: customBase.routes,
      via: timing(map, side, customBase).routes.map((route) => route.at(-2) || ''),
    })
  }
  const ready = s.team.ready
  const { groups, routes, via = ['', ''] } = plan
  const opponent = s.bot ? '电脑' : room.role === 'A' ? 'B' : 'A'
  const enemyHere = s.bot || room.online.includes(opponent)
  return (
    <div className="setup deployment">
      <Panel className="stack playbook">
        {attack && (
          <>
            <Section right={<Chip good={ready}>{ready ? '已就绪' : 'T 进攻'}</Chip>}>回合节奏</Section>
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
          </>
        )}
        <Section
          right={
            attack ? (
              <button className="custom-plan" disabled={ready} onClick={custom}>
                <SlidersHorizontal size={14} />
                {manual ? '返回预设' : '自定义分组'}
              </button>
            ) : (
              <Chip good={ready}>{ready ? '已就绪' : 'CT 防守'}</Chip>
            )
          }
        >
          {attack ? '进攻打法' : '防区分配'}
        </Section>
        {!manual || !attack ? (
          <div className={'play-options ' + (attack ? 'attack' : 'defense')}>
            {choices(side).map((choice) => (
              <button
                key={choice.id}
                className={choice.id === controlPreset ? 'control-play' : undefined}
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
        {pressure && (
          <div className="mirage-entry">
            <b>前压入口</b>
            {entries.map(({ key, label }) => (
              <button
                key={key}
                disabled={ready}
                aria-pressed={openingEntry === key}
                onClick={() => set({ ...plan, pressEntry: key })}
              >
                {label}
              </button>
            ))}
          </div>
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
                    {control ? controlGroups[i] : defense ? ctGroups[i] : i + 1 + ' 组'} · {n} 人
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
            ? '开局约 ' + Math.round(tactics.release) + ' 秒后结束集结。'
            : '开局立即沿所选路线推进。'}
          {control
            ? '中路三人，两侧各一人。占位后在附近换角度，等你决定打 A 还是 B。'
            : attack
              ? '夹击时两路在入口互等，提速卡可直接进点。1 号携带 C4。'
              : pressure
                ? 'A 组两人从所选入口前压，中路和 B 组按默认站位防守。'
                : '默认两人守 A、一人守中、两人守 B。开局后可派 A 组两人前压。'}
        </p>
      </Panel>
    </div>
  )
}
// Keep React on the snapshot clock. Only the marker's SVG transforms need
// to change each display frame. Invisible enemies unmount immediately.
function UnitMarker({ unit, scale, side, live, children }) {
  const node = useRef(null),
    drawn = useRef(null)
  const { x, y, f, hp, angle, id } = unit
  useLayoutEffect(() => {
    const to = { x, y, f, a: angle ?? 0 }
    const from = drawn.current
    const arrow = node.current.querySelector('[data-heading]')
    function paint(p) {
      node.current.setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ') scale(' + scale + ')')
      if (arrow) arrow.setAttribute('transform', 'rotate(' + (p.a * 180) / Math.PI + ')')
      drawn.current = p
    }
    if (!live || !hp || !from || from.f !== f || Math.hypot(x - from.x, y - from.y) > 40) {
      paint(to)
      return
    }
    const turn = Math.atan2(Math.sin(to.a - from.a), Math.cos(to.a - from.a))
    // Start each new segment at the last displayed frame. A snapshot can
    // arrive after the browser has already sampled the current frame time.
    const start = document.timeline.currentTime ?? performance.now()
    let frame
    function animate(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 105))
      if (t >= 1) {
        paint(to)
        return
      }
      paint({ x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t, a: from.a + turn * t, f })
      frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [x, y, f, angle, scale, live, !!hp])
  return (
    <g ref={node} data-unit={id} data-side={side} opacity={hp ? 1 : 0.42}>
      {children}
    </g>
  )
}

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
  const effects = preview ? [] : s.fx.filter((e) => e.f === f)
  // In the simulation "fire" denotes a gun tracer, "flame" a burning grenade.
  const { areas, icons } = utilityLayers(
    byMap[s.map],
    f,
    effects
      .filter((e) => e.kind !== 'fire')
      .map((e) => ({
        ...e,
        kind: e.kind === 'flame' ? (e.team === s.attack ? 'fire' : 'incendiary') : e.kind,
      })),
  )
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
        <Plane map={s.map} floor={f} surface="original" />
        {areas}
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
        {effects
          .filter((e) => e.kind === 'fire')
          .map((e, i) => (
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
          ))}
        {unitStacks(units, f, role).map((stack) => {
          const u = stack[0],
            mine = u.team === role,
            many = stack.length > 1
          const side = faction(s, u.team),
            c = colors[side]
          return (
            <UnitMarker key={u.id} unit={u} side={side} scale={scale} live={s.phase === 'live'}>
              <title>
                {side} · {stack.map((member) => member.id).join(' · ')}
              </title>
              {u.hp > 0 ? (
                <>
                  {mine && stack.some((member) => member.group === group) && (
                    <circle r="24" stroke="white" fill="none" strokeWidth="2" />
                  )}
                  {mine && Number.isFinite(u.angle) && (
                    <g data-heading="">
                      <path d="M13 -7L24 0L13 7Z" fill={c} stroke="#071629" strokeWidth="2" />
                      {u.peeking && (
                        <path
                          d="M22 -13 Q32 0 22 13"
                          fill="none"
                          stroke="white"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                      )}
                    </g>
                  )}
                  {mine && u.waiting && (
                    <g fill={c} stroke="#071629" strokeWidth="1">
                      <rect x="-7" y="19" width="5" height="12" rx="1" />
                      <rect x="2" y="19" width="5" height="12" rx="1" />
                    </g>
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
            </UnitMarker>
          )
        })}
        {icons}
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
  if (room.state.phase === 'veto') {
    return (
      <BPRoom
        game
        room={{ ...room, state: room.state.series.veto }}
        send={(move) => send({ op: 'veto', move })}
        onStart={() => send({ op: 'startSeries' })}
      />
    )
  }
  return <GameMatch key={room.state.match + '-' + room.state.map} room={room} send={send} />
}
function GameMatch({ room, send }) {
  const { state: s, role, code, paused } = room
  const { remember } = useApp()
  const [group, select] = useState(-1),
    [help, info] = useState(false)
  const entries = pressEntries(byMap[s.map])
  const [pressEntry, selectPressEntry] = useState(entries[0].key)
  const invited = useRef(sessionStorage.getItem('mp.show') === code)
  const isT = role === s.attack
  const control = isT && s.team.plan.preset === controlPreset
  const defense = !isT && ctPreset(s.team.plan.preset)
  const groupLabels = control ? controlGroups : defense ? ctGroups : ['1 组', '2 组']
  const defaultDefense = !isT && s.team.plan.preset === ctDefault
  const canPress = s.units.filter((u) => u.team === role && u.hp && u.group === 0).length === 2
  const waitingForSite =
    control && s.units.some((u) => u.team === role && u.hp && u.mapControl && u.group === 0)
  const winner = s.series ? s.series.winner : s.winner
  const win = winner === role
  const picks = s.series && bpView(s.series.veto).picks
  const mapNumber = s.series && picks.findIndex((pick) => pick.map === s.map) + 1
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
    if (s.phase === 'done' && winner)
      remember({
        type: 'game',
        id: 'game-' + code + '-' + s.match,
        title: (s.series ? 'BO' + s.series.veto.bo : s.map) + ' · ' + (win ? '获胜' : '落败'),
        detail:
          (s.series ? '好友 · BO' + s.series.veto.bo : s.bot ? '人机' : '好友') +
          ' · 抢 ' +
          s.goal +
          ' · A 队 ' +
          (s.series?.score ?? s.score).A +
          ' : ' +
          (s.series?.score ?? s.score).B +
          ' B 队',
      })
  }, [s.phase, winner])
  return (
    <Page
      type="game"
      back="game"
      sub={
        (s.series ? 'BO' + s.series.veto.bo + ' · 第 ' + mapNumber + ' 图 · ' : '') +
        s.map +
        ' · 抢 ' +
        s.goal
      }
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
        {s.series && (
          <Panel className="row wrap">
            <b>
              总比分 {s.series.score.A} : {s.series.score.B}
            </b>
            {picks.map((pick, index) => {
              const result = s.series.results[index]
              return (
                <Chip key={pick.map}>
                  {pick.map} · {pick.t === role ? 'T 开局' : 'CT 开局'}
                  {result
                    ? ' · ' + result.score.A + ' : ' + result.score.B
                    : s.map === pick.map
                      ? ' · 当前图'
                      : ''}
                </Chip>
              )
            })}
          </Panel>
        )}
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
                    ? winner
                      ? '全场结束'
                      : '本图结束'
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
                  <h2>
                    {winner
                      ? win
                        ? '赢得比赛'
                        : '比赛失利'
                      : s.winner
                        ? s.winner + ' 队赢下本图'
                        : s.last.team + ' 队赢下回合'}
                  </h2>
                  <p className="note">
                    {s.last.reason} · {s.history.map((h) => h.team).join(' ')}
                  </p>
                </div>
                {winner ? (
                  role === 'A' ? (
                    <Start onClick={() => send({ op: 'rematch' })}>再赛一场</Start>
                  ) : (
                    <Btn onClick={() => go('game')}>退出对局</Btn>
                  )
                ) : s.winner ? (
                  role === 'A' ? (
                    <Start onClick={() => send({ op: 'nextMap' })}>开始下一张图</Start>
                  ) : (
                    <p className="hint">等待房主开始下一张图</p>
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
                {live && waitingForSite && (
                  <p className="note">
                    {s.team.controlReady ? '中路已就位 · 可下令转 A 或转 B' : '中路组正在占位或交火'}
                  </p>
                )}
                <Seg
                  value={group}
                  onChange={select}
                  items={[[-1, '全队'], ...groupLabels.map((label, i) => [i, label])]}
                />
                <div className="cards">
                  {cards.map((c, i) => {
                    if (!cardAllowed(c.id, isT)) return null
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
                        {!isT && ['A', 'B'].includes(c.id) ? '回防 ' + c.id : c.label}
                      </button>
                    )
                  })}
                </div>
                {live && defaultDefense && !s.planted && (
                  <div className="stack ct-press">
                    <Seg
                      value={pressEntry}
                      items={entries.map(({ key, label }) => [key, label])}
                      onChange={selectPressEntry}
                    />
                    <Btn
                      disabled={paused || s.team.cd > 0 || !canPress}
                      onClick={() => send({ op: 'pressA', pressEntry })}
                    >
                      派 A 组两人前压
                    </Btn>
                  </div>
                )}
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
                        <span>{groupLabels[u.group]}</span>
                        <span className="unit-gun">
                          <span>{gunName(u.kit, isT)}</span>
                          <small>
                            {armorOptions[u.gear.armor].label} · {bagText(u.gear)}
                          </small>
                        </span>
                        <span>{labels[u.dest] || byMap[s.map].points[u.dest]?.name || '取包'}</span>
                        <span
                          style={
                            u.hp && (u.peeking || u.covering || u.helping === '支援')
                              ? { color: 'var(--team-color)', fontWeight: 700 }
                              : undefined
                          }
                        >
                          {!u.hp
                            ? '阵亡'
                            : u.id === s.bomb?.retriever && s.bomb?.drop
                              ? '取包'
                              : u.covering ||
                                (u.waiting
                                  ? '等夹击'
                                  : u.stage?.remaining === 0
                                    ? '集结'
                                    : u.mode === 'hold'
                                      ? '架枪'
                                      : u.helping ||
                                        u.intent ||
                                        (u.post && u.post.x === u.x && u.post.y === u.y
                                          ? '架枪'
                                          : !u.path.length
                                            ? '选位'
                                            : u.syncPace
                                              ? '搜点'
                                              : orderName[u.mode]))}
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
              CT。点选分组会高亮队员，箭头表示朝向。夹击时快的一路在入口等另一组，暂停标记表示正在等队友。使用提速卡可取消等待。每回合有{' '}
              {roundSeconds}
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
            <p>
              接敌时，队员会找能挡住视线的墙角，探身确认目标后开枪，再退回掩体。朝向箭头前的白弧表示探身。空地上没有合适掩体时，队员继续交火和走位。
            </p>
            <p>
              附近队友会集火交战目标，队友阵亡后 5
              秒内优先补枪。没有射击角度时，一名队友会就近支援，确认看见敌人后才开枪。战斗记录会标出支援和补枪击倒。
            </p>
            <p>防守方看到多人压点时会派人支援，下包后自动回防。架枪卡可让队员留在原地，主动转点指令优先。</p>
            <p>改变路线会恢复正常速度。战术卡共用 1.6 秒冷却，爆弹每次消耗小组一份投掷物。</p>
          </div>
        </Modal>
      )}
    </Page>
  )
}
