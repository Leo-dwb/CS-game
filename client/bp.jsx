import React, { useState, useEffect, useRef } from 'react'
import {
  Download,
  Undo2,
  Users,
  Monitor,
  Wifi,
  QrCode,
  Maximize,
  Minimize,
  Check,
  X,
  Lock,
  Shield,
  Flag,
} from 'lucide-react'
import {
  Page,
  Btn,
  Start,
  Seg,
  Panel,
  Modal,
  MapPic,
  Field,
  Section,
  Share,
  useApp,
  go,
  api,
  put,
  readLocal,
  uid,
  Chip,
  saveBlob,
} from './ui.jsx'
import { maps } from '../shared/maps.js'
import { createBP, bpView, actBP } from '../shared/bp.js'

const labels = { ban: '禁用', pick: '选择', side: '选边' }
const methods = {
  local: [Users, '同屏轮流', '传递一台设备'],
  ref: [Monitor, '裁判投屏', '代双方操作'],
  scan: [QrCode, '双机扫码', '现场各自选图'],
  online: [Wifi, '远程房间', '链接邀请队长'],
}
export function BPSetup() {
  const { notice, create } = useApp()
  const [mode, select] = useState('local'),
    [bo, setBO] = useState(3),
    [knife, decide] = useState(false),
    [first, prior] = useState('random')
  const [A, setA] = useState('蓝队'),
    [B, setB] = useState('黄队')
  const last = readLocal('lastBP'),
    prev = last && readLocal('local.' + last)
  function start() {
    try {
      const o = { mode, bo, knife, first, teams: { A, B } }
      const state = createBP(o)
      if (mode === 'local' || mode === 'ref') {
        const id = uid()
        put('local.' + id, state)
        put('lastBP', id)
        go('local/' + id)
      } else create('bp', o)
    } catch (e) {
      notice(e.message)
    }
  }
  return (
    <Page
      type="bp"
      sub="禁图 · 选图 · 选边"
      actions={prev && !bpView(prev).finished && <Btn onClick={() => go('local/' + last)}>继续上局</Btn>}
    >
      <div className="setup">
        <Panel className="stack">
          <Section>对阵设置</Section>
          <div className="methods">
            {Object.entries(methods).map(([key, [Icon, title, desc]]) => (
              <button className={mode === key ? 'selected' : ''} key={key} onClick={() => select(key)}>
                <Icon size={22} />
                <b>{title}</b>
                <small>{desc}</small>
              </button>
            ))}
          </div>
          <div className="two">
            <Field label={'蓝方' + (['scan', 'online'].includes(mode) ? ' · 你' : '')}>
              <input maxLength={16} value={A} onChange={(e) => setA(e.target.value)} placeholder="蓝队" />
            </Field>
            <Field label="黄方">
              <input maxLength={16} value={B} onChange={(e) => setB(e.target.value)} placeholder="黄队" />
            </Field>
          </div>
          <Field label="比赛赛制">
            <Seg
              items={[
                [1, 'BO1'],
                [3, 'BO3'],
                [5, 'BO5'],
              ]}
              value={bo}
              onChange={setBO}
            />
          </Field>
          <Field label="先手队伍">
            <Seg
              items={[
                ['random', '随机抽签'],
                ['A', '蓝方先手'],
                ['B', '黄方先手'],
              ]}
              value={first}
              onChange={prior}
            />
          </Field>
          <Field label={bo === 1 ? '剩余地图选边' : '决胜图选边'}>
            <Seg
              items={[
                [false, '后手队选边'],
                [true, '进游戏拼刀'],
              ]}
              value={knife}
              onChange={decide}
            />
          </Field>
          <Start onClick={start}>{['local', 'ref'].includes(mode) ? '开始 BP' : '创建 BP 房间'}</Start>
        </Panel>
        <Panel className="stack">
          <Section right={<Chip>7 MAPS</Chip>}>现役图池</Section>
          <div className="pool-long">
            {maps.map((m) => (
              <MapPic key={m.id} map={m.id}>
                <b>{m.id}</b>
                <span>{m.zh}</span>
              </MapPic>
            ))}
          </div>
          <p className="note">
            {bo === 1
              ? '先手禁 2 张，后手禁 3 张，先手再禁 1 张。'
              : bo === 3
                ? '双方各禁、各选一张，随后后手先禁、先手再禁。由对手为自选图选边。'
                : '双方各禁一张，再轮流选择四张。每张自选图由对手选边。'}
          </p>
        </Panel>
      </div>
    </Page>
  )
}
export function LocalBP({ arg, projection }) {
  const [bp, set] = useState(() => readLocal('local.' + arg))
  const { notice } = useApp()
  useEffect(() => {
    const refresh = (e) => {
      if (e.key === 'mp.local.' + arg && e.newValue) set(JSON.parse(e.newValue))
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [arg])
  function send(payload) {
    if (projection) return
    try {
      const next = actBP(structuredClone(bp), 'local', payload, true)
      put('local.' + arg, next)
      set(next)
    } catch (e) {
      notice(e.message)
    }
  }
  if (!bp)
    return (
      <Page type="bp" back="bp">
        本机没有找到这场 BP。
      </Page>
    )
  return (
    <BPRoom room={{ state: bp, role: projection ? 'screen' : 'local', online: [], code: arg }} send={send} />
  )
}
export function BPImage({ result }) {
  function download() {
    const c = document.createElement('canvas'),
      g = c.getContext('2d')
    c.width = 1400
    c.height = 330 + result.picks.length * 124
    const fill = g.createLinearGradient(0, 0, 1400, 600)
    fill.addColorStop(0, '#112c49')
    fill.addColorStop(0.55, '#101826')
    fill.addColorStop(1, '#312535')
    g.fillStyle = fill
    g.fillRect(0, 0, c.width, c.height)
    const text = (s, x, y, color = '#ffffff', size = 36, max = 400) => {
      g.fillStyle = color
      g.font = 'bold ' + size + 'px "Microsoft Yahei", sans-serif'
      g.fillText(s, x, y, max)
    }
    text(
      '赛点  /  MATCHPOINT                                  MAP VETO     •     BO' + result.picks.length,
      76,
      82,
      '#ffab64',
      34,
      1280,
    )
    text(result.teams.A, 74, 190, '#65cbff', 64, 510)
    text('VS', 650, 190, '#92a4bb', 54)
    g.textAlign = 'right'
    text(result.teams.B, 1326, 190, '#ffbc55', 64, 510)
    g.textAlign = 'left'
    result.picks.forEach((p, i) => {
      const y = 244 + i * 124
      g.fillStyle = '#ffffff0e'
      g.fillRect(70, y, 1260, 112)
      text('0' + (i + 1), 105, y + 70, '#92a4bb')
      text(p.map, 216, y + 70)
      if (p.knife) text('待拼刀选边', 880, y + 70, '#ffcf81')
      else {
        text('CT   ' + result.teams[p.ct], 610, y + 69, '#85ceff', 30, 330)
        text('T   ' + result.teams[p.t], 980, y + 69, '#ffcc74', 30, 310)
      }
    })
    c.toBlob((blob) => saveBlob(blob, 'MATCHPOINT-BP'))
  }
  return (
    <Btn onClick={download}>
      <Download size={16} />
      导出对阵图
    </Btn>
  )
}
export function BPRoom({ room, send, game = false, onStart }) {
  const { state: s, role, code } = room,
    { enter, remember, notice } = useApp()
  const screen = role === 'screen',
    local = role === 'local' || screen,
    watch = role === 'viewer' || screen,
    saved = useRef(-1)
  const { steps, available, current, picks, finished } = bpView(s)
  const [pending, confirm] = useState(null)
  const invitation = useRef(sessionStorage.getItem('mp.show') === code)
  const [full, setFull] = useState(false)
  const can = !watch && current && (local || role === current.team) && !s.undo
  useEffect(() => {
    const handler = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])
  const result = { teams: s.teams, picks }
  useEffect(() => {
    sessionStorage.removeItem('mp.show')
  }, [])
  useEffect(() => {
    confirm(null)
    if (!game && finished && saved.current !== s.version && !watch) {
      saved.current = s.version
      remember({
        id: 'bp-' + code,
        type: 'bp',
        title: s.teams.A + ' vs ' + s.teams.B,
        detail: 'BO' + s.bo + ' · ' + picks.map((p) => p.map).join(' / '),
        result,
      })
    }
  }, [s.version])
  async function board(team, map) {
    try {
      if (local) {
        let a = readLocal('side.' + code + team + map)
        if (!a) {
          a = await api('create', { type: 'board', options: { map, floor: 0, items: [] } })
          put('side.' + code + team + map, a)
        }
        enter(a)
      } else enter(await api('side', { code, key: room.key, map }))
    } catch (e) {
      notice(e.message)
    }
  }
  const action = (data) => send({ ...data, version: s.version })
  const content = (
    <div className={screen ? 'stack projection' : 'stack'} style={{ '--count': s.bo }}>
      <Panel className="scoreboard">
        {['A', 'B'].map((k) => (
          <div key={k} className={'squad side-' + k + (current?.team === k ? ' acting' : '')}>
            <Shield />
            <span>
              {s.teams[k]}
              <small>
                {s.first === k ? '先手' : '后手'}
                {!local && ' · ' + (room.online.includes(k) ? '在线' : '未连接')}
                {role === k ? ' · 你' : ''}
              </small>
            </span>
          </div>
        ))}
        <div className="score-mid">
          <span className="micro">
            BO{s.bo}　/　{finished ? 'FINAL' : s.log.length + 1 + ' OF ' + steps.length}
          </span>
          <h2>{finished ? 'BP 完成' : s.teams[current.team] + ' ' + labels[current.kind]}</h2>
        </div>
      </Panel>
      {s.undo && (
        <Panel className="row wrap">
          <b>{s.teams[s.undo]} 请求撤回上一步</b>
          {!watch &&
            (role === s.undo ? (
              <Btn onClick={() => action({ op: 'respond', allow: false })}>取消申请</Btn>
            ) : (
              <>
                <Btn kind="primary" onClick={() => action({ op: 'respond', allow: true })}>
                  同意撤回
                </Btn>
                <Btn onClick={() => action({ op: 'respond', allow: false })}>拒绝</Btn>
              </>
            ))}
        </Panel>
      )}
      {!finished ? (
        <>
          <div className="veto-grid">
            {maps.map((m) => {
              const event = s.log.find((v) => v.map === m.id && v.kind !== 'side')
              return (
                <button
                  className={'glass veto ' + (event?.kind || '')}
                  key={m.id}
                  disabled={!can || !available.includes(m.id) || current.kind === 'side'}
                  onClick={() => confirm({ map: m.id })}
                >
                  <MapPic map={m.id} />
                  {event && (
                    <div className={'veto-tag side-' + event.team}>
                      {event.kind === 'ban' ? <X /> : <Check />}
                      <small>
                        {s.teams[event.team]}
                        <br />
                        {labels[event.kind]}
                      </small>
                    </div>
                  )}
                  <div className="veto-title">
                    <b>{m.id}</b>
                    <span>{m.zh}</span>
                  </div>
                </button>
              )
            })}
          </div>
          {current.kind === 'side' && (
            <Panel className="row wrap side-choose">
              <h3>{picks.at(-1).map} 首发阵营</h3>
              {['CT', 'T'].map((k) => (
                <Btn
                  key={k}
                  className={k === 'CT' ? 'side-A' : 'side-B'}
                  disabled={!can}
                  onClick={() => confirm({ side: k })}
                >
                  {k === 'CT' ? <Shield size={18} /> : <Flag size={18} />}
                  {k === 'CT' ? 'CT 防守' : 'T 进攻'}
                </Btn>
              ))}
            </Panel>
          )}
        </>
      ) : (
        <Panel className="stack">
          <Section right={!game && <BPImage result={result} />}>对阵结果</Section>
          {picks.map((p, i) => (
            <div className="result-line" key={p.map}>
              <MapPic map={p.map} />
              <b>
                0{i + 1}　{p.map}
              </b>
              <span className="result-sides">
                {p.knife ? (
                  '待拼刀选边'
                ) : (
                  <>
                    <span>
                      <strong className="side-A">CT</strong> {s.teams[p.ct]}
                    </span>
                    <span>
                      <strong className="side-B">T</strong> {s.teams[p.t]}
                    </span>
                  </>
                )}
              </span>
              {!watch && !game && (
                <div className="row wrap">
                  {(local ? ['A', 'B'] : [role]).map((k) => (
                    <Btn className={'side-' + k} key={k} onClick={() => board(k, p.map)}>
                      <Lock size={14} />
                      {local ? s.teams[k] : '本队'}战术板
                    </Btn>
                  ))}
                </div>
              )}
            </div>
          ))}
          {game ? (
            role === 'A' ? (
              <Start disabled={!!s.undo || !room.online.includes('B')} onClick={onStart}>
                开始第一张图
              </Start>
            ) : (
              <p className="hint">等待房主开始第一张图</p>
            )
          ) : (
            !watch && <Btn onClick={() => go('bp')}>再开一局</Btn>
          )}
        </Panel>
      )}
      <Panel className="stack">
        <Section
          right={
            !watch && (
              <Btn disabled={!s.log.length || !!s.undo} onClick={() => action({ op: 'undo' })}>
                <Undo2 size={16} />
                {local ? '退一步' : '申请撤回'}
              </Btn>
            )
          }
        >
          BP 进程
        </Section>
        <div className="steps">
          {steps.map((step, i) => (
            <div key={i} className={'side-' + step.team + (s.log.length === i ? ' now' : '')}>
              <small>
                {i + 1} · {s.teams[step.team]} {labels[step.kind]}
              </small>
              <b>{s.log[i]?.side || s.log[i]?.map || (i === s.log.length ? '进行中' : '—')}</b>
            </div>
          ))}
        </div>
      </Panel>
      {pending && current && (
        <Modal title={s.teams[current.team] + ' · ' + labels[current.kind]} onClose={() => confirm(null)}>
          <MapPic map={pending.map || picks.at(-1)?.map} className="detail-pic">
            <b>{pending.side || pending.map}</b>
          </MapPic>
          <div className="two">
            <Btn onClick={() => confirm(null)}>取消</Btn>
            <Btn
              kind="primary"
              onClick={() => {
                action({ op: 'choose', ...pending })
                confirm(null)
              }}
            >
              确认{labels[current.kind]}
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  )
  return (
    <Page
      type={game ? 'game' : 'bp'}
      back={game ? 'game' : 'bp'}
      title={game ? '好友对战 · 地图 BP' : screen ? '赛点 · 对阵大屏' : '地图 BP'}
      sub={game ? 'BO' + s.bo + ' · 禁图、选图与首发阵营' : watch ? '只读观众' : methods[s.mode][1]}
      actions={
        <>
          {!local && <Share room={room} auto={invitation.current} />}
          {s.mode === 'ref' && !screen && (
            <Btn onClick={() => window.open('#screen/' + code, '_blank', 'noopener')}>
              <Monitor size={16} />
              打开投屏窗口
            </Btn>
          )}
          {document.fullscreenEnabled && (
            <button
              title="切换大屏"
              className="icon glass"
              onClick={() => {
                if (document.fullscreenElement) document.exitFullscreen()
                else document.documentElement.requestFullscreen().catch(() => notice('当前浏览器未允许全屏'))
              }}
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          )}
        </>
      }
    >
      {content}
    </Page>
  )
}
