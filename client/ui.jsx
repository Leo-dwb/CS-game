import React, { createContext, useContext, useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  Check,
  Copy,
  X,
  Map as MapIcon,
  ScanFace,
  Swords,
  Waypoints,
  Share2,
  RefreshCcw,
} from 'lucide-react'
import QRCode from 'qrcode'
import { maps, byMap, sceneUrl } from '../shared/maps.js'

export const AppCtx = createContext()
export const useApp = () => useContext(AppCtx)
export const modes = {
  bp: { title: '地图 BP', en: 'MAP VETO', label: '禁图、选图与选边', icon: MapIcon, color: '#ffa752' },
  board: {
    title: '战术板',
    en: 'TACTICS BOARD',
    label: '绘制战术，实时共享',
    icon: Waypoints,
    color: '#45caff',
  },
  guess: {
    title: '猜选手',
    en: 'GUESS THE PRO',
    label: '8 次机会，锁定目标',
    icon: ScanFace,
    color: '#c697ff',
  },
  game: {
    title: '战术自走棋',
    en: 'TACTICAL ARENA',
    label: '5v5 实时战术指挥',
    icon: Swords,
    color: '#ff6764',
  },
}
export const readLocal = (key, fallback = null) => {
  try {
    return JSON.parse(localStorage.getItem('mp.' + key)) ?? fallback
  } catch {
    return fallback
  }
}
export function put(key, value) {
  localStorage.setItem('mp.' + key, JSON.stringify(value))
}
export const nickname = () => readLocal('name', '队员' + (Math.floor(Math.random() * 899) + 100))
export const go = (route) => {
  location.hash = route || 'home'
}
export const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
export function uid() {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  )
}
export async function api(path, body) {
  const r = await fetch(
    '/api/' + path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  )
  if (!r.headers.get('Content-Type')?.includes('json')) throw Error('服务暂不可用，请检查内测站连接')
  const value = await r.json()
  if (!r.ok) throw Error(value.error || '操作未成功')
  return value
}
export function MapPic({ map, floor = 0, children, className = '', style }) {
  const location = byMap[map]
  return (
    <div
      className={'mapPic ' + className}
      data-map={location.slug}
      style={{ '--scene': 'url(' + sceneUrl(location, floor) + ')', ...style }}
    >
      {children}
    </div>
  )
}
export function MapList({ value, onChange }) {
  return (
    <div className="map-list">
      {maps.map((m) => (
        <button key={m.id} className={value === m.id ? 'selected' : ''} onClick={() => onChange(m.id)}>
          <MapPic map={m.id} />
          <span>
            {m.id}
            <small>{m.zh}</small>
          </span>
          {value === m.id && <Check size={15} />}
        </button>
      ))}
    </div>
  )
}
export function Page({ type, sub, actions, children, back = 'home', backLabel, title }) {
  const m = modes[type]
  return (
    <main className={'shell page page-' + type} style={{ '--tone': m.color }}>
      <div className="page-head">
        {!location.hash.startsWith('#screen/') && (
          <button
            className={backLabel ? 'btn' : 'icon glass'}
            onClick={() => go(back)}
            aria-label={backLabel || '返回'}
          >
            <ChevronLeft size={backLabel ? 16 : 24} />
            {backLabel}
          </button>
        )}
        <div>
          <div className="micro">{m.en}</div>
          <h1>{title || m.title}</h1>
        </div>
        {sub && <span className="subtle page-sub">{sub}</span>}
        <div className="actions">{actions}</div>
      </div>
      {children}
    </main>
  )
}
export function Panel({ children, className = '', ...rest }) {
  return (
    <section className={'glass panel ' + className} {...rest}>
      {children}
    </section>
  )
}
export function Btn({ children, kind = '', className = '', ...rest }) {
  return (
    <button className={'btn ' + kind + ' ' + className} {...rest}>
      {children}
    </button>
  )
}
export function Start({ children, ...props }) {
  return (
    <Btn kind="primary" {...props}>
      {children}
      <ArrowRight size={18} />
    </Btn>
  )
}
export function Seg({ value, items, onChange, className = '' }) {
  return (
    <div className={'seg ' + className}>
      {items.map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          className={value === k ? 'on' : ''}
          onClick={() => onChange(k)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'glass modal' + (wide ? ' wide' : '')}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current && e.clientX !== 0) {
          const b = ref.current.getBoundingClientRect()
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
            onClose()
        }
      }}
    >
      <div className="row between">
        <h2>{title}</h2>
        <button className="icon" aria-label="关闭" onClick={onClose}>
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
function QR({ url, label }) {
  const { notice } = useApp()
  const [src, set] = useState('')
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 2, width: 320 }).then(set)
  }, [url])
  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(url)
      else {
        const el = document.querySelector('dialog textarea')
        el.value = url
        el.focus()
        el.select()
        if (!document.execCommand('copy')) throw Error()
      }
      notice('已复制' + label)
    } catch {
      notice('可长按下方链接复制')
    }
  }
  return (
    <div className="qr">
      <b>{label}</b>
      {src && <img src={src} alt={label + '二维码'} />}
      <Btn onClick={copy}>
        <Copy size={15} />
        复制链接
      </Btn>
      <small className="break">{url}</small>
    </div>
  )
}
export function Share({ room, auto = false, label }) {
  const { me } = useApp()
  const [open, toggle] = useState(auto)
  const [host, setHost] = useState(me.lan?.[0] || location.origin)
  const url = host + '/#r/' + room.code
  return (
    <>
      <Btn className="share" onClick={() => toggle(true)}>
        <Share2 size={16} />
        {label || '邀请'} · {room.code}
      </Btn>
      {open && (
        <Modal wide={!!room.invite} title={'房间 ' + room.code} onClose={() => toggle(false)}>
          {me.lan?.length > 0 && (
            <select value={host} onChange={(e) => setHost(e.target.value)}>
              {[...new Set([...me.lan, location.origin])].map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          )}
          <div className="qrs">
            {room.invite && <QR url={url + '/' + room.invite} label="对方队长 · 仅限首次领取" />}
            <QR
              url={url}
              label={room.type === 'bp' ? '只读观众' : room.type === 'board' ? '队内只读' : '好友对战'}
            />
          </div>
          <textarea aria-hidden readOnly className="copybox" />
          <p className="note">
            {host.includes('127.0.0.1') || host.includes('localhost')
              ? '此地址仅本机可用。手机扫码请在同一 Wi-Fi 下使用 npm run lan 启动内测站。'
              : '请用同一局域网内的设备扫码或打开链接。'}
            {room.type === 'bp' ? ' 房间码仅供观众使用。' : ''}
          </p>
        </Modal>
      )}
    </>
  )
}
export function Section({ children, right }) {
  return (
    <div className="row between section-name">
      <h3>{children}</h3>
      {right}
    </div>
  )
}
export function Intro({ type, children }) {
  const i = Object.keys(modes).indexOf(type)
  return (
    <section className="intro glass" style={{ '--tone': modes[type].color }}>
      <div className={'art tile' + i} />
      <div className="intro-text">{children}</div>
    </section>
  )
}
export function Chip({ children, good = false }) {
  return <span className={'chip' + (good ? ' good' : '')}>{children}</span>
}
export function Field({ label, children }) {
  if (children?.type === 'input')
    return (
      <label className="field">
        <span>{label}</span>
        {children}
      </label>
    )
  return (
    <div className="field" role="group" aria-label={label}>
      <span>{label}</span>
      {children}
    </div>
  )
}
export function Empty({ children }) {
  return <div className="empty">{children}</div>
}
export function ErrorBox({ error }) {
  return (
    <div className="shell">
      <Panel className="stack">
        <h2>{error}</h2>
        <div className="row">
          <Btn onClick={() => go('home')}>回大厅</Btn>
          <Btn onClick={() => location.reload()}>
            <RefreshCcw size={16} />
            重新连接
          </Btn>
        </div>
      </Panel>
    </div>
  )
}
export function saveBlob(blob, name) {
  const a = document.createElement('a')
  a.download = name + '.png'
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
