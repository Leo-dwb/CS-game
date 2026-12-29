import React, { Activity, useState, useEffect, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronRight,
  ArrowRight,
  ArrowUpRight,
  History,
  UserRound,
  Cloud,
  Mail,
  LogOut,
  Layers,
  Hash,
  Menu,
  Film,
  Play,
  X,
} from 'lucide-react'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import {
  AppCtx,
  modes,
  useApp,
  go,
  api,
  readLocal,
  put,
  uid,
  Btn,
  Start,
  Modal,
  MapPic,
  Field,
  Seg,
  ErrorBox,
  Empty,
  nickname,
  today,
} from './ui.jsx'
import { maps, mapRevision } from '../shared/maps.js'
import { BPSetup, LocalBP, BPRoom, BPImage } from './bp.jsx'
import { BoardSetup, Board } from './board.jsx'
import { GuessSetup, Quiz } from './quiz.jsx'
import { GameSetup, Game } from './play.jsx'
import { Demo } from './demo.jsx'
import './styles.css'

const features = {
  ...modes,
  demo: { title: 'Demo 复盘', en: 'DEMO REPLAY', label: '导入录像，定格讲解', icon: Film, color: '#71e8ce' },
}

const dateString = (ts) =>
  new Date(ts).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
function Home() {
  const { setModal, me, join, online } = useApp(),
    [code, setCode] = useState('')
  const [detail, select] = useState(null)
  const [floor, setFloor] = useState(0)
  return (
    <main className="shell lobby">
      <div className="lobby-head">
        <div className="hub-title">
          <div className="eyebrow">
            <i /> COUNTER-STRIKE 2
          </div>
          <h1>
            竞技大厅
            <span className="slashes">
              <i />
              <i />
            </span>
          </h1>
        </div>
        <form
          className="join glass"
          onSubmit={(e) => {
            e.preventDefault()
            join(code)
          }}
        >
          <Hash size={18} />
          <input
            aria-label="输入房间码"
            placeholder="输入房间码"
            autoComplete="off"
            value={code}
            maxLength={10}
            onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
          />
          <button>
            加入房间 <ArrowRight size={17} />
          </button>
        </form>
      </div>
      <div className="feature-grid">
        {Object.entries(features).map(([type, m], i) => (
          <a key={type} className="feature glass" href={'#' + type} style={{ '--tone': m.color }}>
            <div className={'art tile' + i}>
              {type === 'demo' && <Play className="cover-play" fill="currentColor" />}
            </div>
            <div className="shade" />
            <div className="corner">
              <div className="tile-icon">
                <m.icon />
              </div>
              <span className="num">0{i + 1}</span>
            </div>
            <div className="feature-copy">
              <div className="feature-en">{m.en}</div>
              <h2>{m.title}</h2>
              <div className="subtitle">{m.label}</div>
            </div>
            <div className="feature-button">
              <ArrowUpRight strokeWidth={2} />
            </div>
          </a>
        ))}
      </div>
      <section className="pool-area">
        <div className="pool-head">
          <Layers size={20} />
          <h2>现役图池</h2>
          <span className="micro">ACTIVE DUTY</span>
          <i />
          <span className="map-count">07 MAPS</span>
        </div>
        <div className="pool-grid">
          {maps.map((m) => (
            <button
              key={m.id}
              onClick={() => {
                setFloor(0)
                select(m)
              }}
            >
              <MapPic map={m.id} />
              <span>{m.id}</span>
            </button>
          ))}
        </div>
      </section>
      <footer>
        <span className="row">
          <i className={'status ' + (online ? 'on' : '')} />
          {online ? '内测服务已连接' : '服务离线'}
          <span className="dot">/</span>
          {me.pool?.demo ? '虚构选手题库' : '选手数据 · HLTV'}
        </span>
        <button onClick={() => setModal('history')}>
          <History size={15} /> 最近记录 <ChevronRight size={14} />
        </button>
      </footer>
      {detail && (
        <Modal title={detail.id + ' · ' + detail.zh} onClose={() => select(null)}>
          <a
            href={'/maps/' + detail.slug + (floor ? '_lower' : '') + '.png'}
            target="_blank"
            rel="noopener"
            className="scene-link"
            title="查看 1920 × 1080 原图"
          >
            <MapPic map={detail.id} floor={floor} className="detail-pic">
              <span>
                原图 <ArrowUpRight size={14} />
              </span>
            </MapPic>
          </a>
          <div className="stack">
            {detail.id === 'Nuke' && (
              <Seg
                value={floor}
                onChange={setFloor}
                items={[
                  [0, 'A 区 · 上层'],
                  [1, 'B 区 · 下层'],
                ]}
              />
            )}
            <Start onClick={() => go('board/' + maps.indexOf(detail))}>在战术板中打开</Start>
            <Btn onClick={() => go('game/' + maps.indexOf(detail))}>进入战术自走棋</Btn>
          </div>
        </Modal>
      )}
    </main>
  )
}
function Header({ active }) {
  const { setModal, me } = useApp()
  const [open, toggle] = useState(false)
  useEffect(() => toggle(false), [active])
  const nav = (
    <>
      {Object.entries({ home: { title: '大厅' }, ...features }).map(([t, m]) => (
        <a key={t} className={active === t ? 'active' : ''} href={'#' + t} onClick={() => toggle(false)}>
          {m.title}
        </a>
      ))}
    </>
  )
  return (
    <header>
      <div className="shell nav">
        <a className="logo" href="#home">
          <img src="/mark.svg" alt="" />
          MATCHPOINT<span>赛点</span>
        </a>
        <nav>{nav}</nav>
        <div className="nav-tools">
          <button
            className="icon history-btn"
            title="我的记录"
            aria-label="我的记录"
            onClick={() => setModal('history')}
          >
            <History size={21} />
          </button>
          <button className="login glass" onClick={() => setModal('login')}>
            <UserRound size={17} />
            {me.email ? '我的账号' : '登录'}
          </button>
          <button aria-label="导航菜单" className="icon mobile-menu" onClick={() => toggle(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <div className="mobile-nav glass">
          {nav}
          <button
            onClick={() => {
              toggle(false)
              setModal('history')
            }}
          >
            我的记录
          </button>
        </div>
      )}
    </header>
  )
}
function Account() {
  const { me, setModal, updateMe, notice, importGuest } = useApp()
  const [email, setEmail] = useState(''),
    [code, setCode] = useState(''),
    [sent, setSent] = useState(false),
    [test, setTest] = useState(''),
    [busy, wait] = useState(false),
    [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    wait(true)
    setError('')
    try {
      if (me.email) {
        await api('logout', {})
        await updateMe()
        setModal('')
        notice('已退出登录')
      } else if (!sent) {
        const data = await api('code', { email })
        setSent(true)
        setTest(data.test)
      } else {
        await api('login', { email, code })
        await updateMe()
        notice('登录成功')
      }
    } catch (e) {
      setError(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={me.email ? '我的账号' : '邮箱登录'} onClose={() => setModal('')}>
      {me.email ? (
        <div className="stack">
          <p className="row break">
            <Mail size={19} />
            {me.email}
          </p>
          <p className="note">
            登录后，新的战术存档和三类对局结果将同步到此账号。个人房间操作权仅保存在原设备。
          </p>
          <Btn onClick={() => setModal('history')}>
            <History size={16} />
            查看我的记录
          </Btn>
          <Btn onClick={importGuest}>
            <Cloud size={16} />
            导入本机游客记录（{readLocal('guest', []).length}）
          </Btn>
          <Btn kind="quiet" onClick={submit} disabled={busy}>
            <LogOut size={16} />
            退出账号
          </Btn>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          <p className="note">
            用验证码登录，同步战术图、BP 结果、猜选手和自走棋记录。游客可使用全部功能。Demo 仅在本机处理。
          </p>
          {!sent && !me.smtp && (
            <p className="hint">
              {me.test
                ? '当前为本机内测，测试码会显示在此处。请勿使用真实账号资料。'
                : '还未启用邮件服务。请使用游客模式，或从运行服务的电脑登录。'}
            </p>
          )}
          <Field label="邮箱地址">
            <input
              required
              type="email"
              readOnly={sent}
              value={email}
              placeholder="name@example.com"
              onChange={(e) => setEmail(e.target.value.trim())}
            />
          </Field>
          {sent && (
            <>
              {test ? (
                <p className="hint">
                  本机测试验证码 <strong>{test}</strong> · 未发送邮件
                </p>
              ) : (
                <p className="hint">验证码已发送，5 分钟内有效</p>
              )}
              <Field label="验证码">
                <input
                  autoFocus
                  inputMode="numeric"
                  value={code}
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="输入 6 位验证码"
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
            </>
          )}
          {error && <p className="warning">{error}</p>}
          <Start type="submit" disabled={busy || (!me.smtp && !me.test)}>
            {busy ? '处理中…' : sent ? '登录' : '获取验证码'}
          </Start>
          {sent && (
            <Btn
              type="button"
              kind="quiet"
              onClick={() => {
                setSent(false)
                setCode('')
              }}
            >
              重新获取或更换邮箱
            </Btn>
          )}
        </form>
      )}
    </Modal>
  )
}
function Archive() {
  const { setModal, records, me, create } = useApp(),
    [tab, choose] = useState('all')
  const list = records.filter((r) => tab === 'all' || r.type === tab)
  const recent = readLocal('recent', []).filter((r) => Date.now() - r.ts < 7 * 86400000)
  return (
    <Modal wide title={me.email ? '云端记录' : '本机记录'} onClose={() => setModal('')}>
      {recent.length > 0 && (
        <>
          <p className="note">快速返回 · 当前浏览器</p>
          <div className="row wrap">
            {recent.slice(0, 5).map((r) => (
              <Btn
                key={r.code}
                onClick={() => {
                  setModal('')
                  go('r/' + r.code)
                }}
              >
                {modes[r.type].title} · {r.code}
              </Btn>
            ))}
          </div>
        </>
      )}
      <Seg
        value={tab}
        onChange={choose}
        items={[['all', '全部'], ...Object.entries(modes).map(([k, m]) => [k, m.title])]}
      />
      <div className="archive">
        {!list.length ? (
          <Empty>完成对局或保存战术后，记录会显示在这里。</Empty>
        ) : (
          list.map((r) => (
            <div className="record" key={r.id}>
              <div>
                <div className="micro">
                  {modes[r.type].title}　{dateString(r.ts)}
                </div>
                <b>{r.title}</b>
                <p className="note">{r.detail}</p>
              </div>
              {r.board && (
                <Btn
                  onClick={() => {
                    setModal('')
                    create('board', r.board)
                  }}
                >
                  打开副本
                </Btn>
              )}
              {r.result && <BPImage result={r.result} />}
            </div>
          ))
        )}
      </div>
    </Modal>
  )
}
function Room({ code, invite, setType }) {
  const { notice } = useApp(),
    [data, setData] = useState(null),
    [err, fail] = useState(''),
    [connected, link] = useState(false)
  const socket = useRef(null)
  useEffect(() => {
    let stop = false,
      timer,
      ws
    function connect(access) {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/live')
      socket.current = ws
      ws.onopen = () => ws.send(JSON.stringify({ code, key: access.key }))
      ws.onmessage = (e) => {
        const v = JSON.parse(e.data)
        if (v.error) {
          ws.pendingPaint = 0
          return v.fatal ? fail(v.error) : notice(v.error)
        }
        if ((access.type === 'board' || access.type === 'game') && v.engine !== mapRevision) {
          stop = true
          ws.close()
          return fail('地图版本与内测服务不一致。请重启赛点服务并刷新页面，以免标记或路线错位。')
        }
        // Do not roll a local drag back to the echo of a previous edit.
        if (ws.pendingPaint && (v.paintAck ?? 0) < ws.pendingPaint) return
        if (v.preview) return setData((old) => ({ ...old, state: v.preview }))
        link(true)
        setData({ ...access, ...v })
      }
      ws.onclose = (e) => {
        if (!stop && e.code !== 4003) {
          link(false)
          timer = setTimeout(() => connect(access), 1200)
        }
      }
    }
    const key = readLocal('access.' + code)
    api('join', { code, key, invite, name: readLocal('name') || nickname() })
      .then((access) => {
        if (stop) return
        if (access.key) put('access.' + code, access.key)
        put(
          'recent',
          [
            { type: access.type, code, ts: Date.now() },
            ...readLocal('recent', []).filter((r) => r.code !== code),
          ].slice(0, 10),
        )
        if (invite) history.replaceState(null, '', '#r/' + code)
        setType(access.type)
        connect(access)
      })
      .catch((e) => fail(e.message))
    return () => {
      stop = true
      clearTimeout(timer)
      ws?.close()
    }
  }, [code, invite])
  const send = useCallback(
    (action) => {
      const ws = socket.current
      if (ws?.readyState === 1) {
        if (action.op === 'paint' && !action.preview) {
          ws.pendingPaint = (ws.pendingPaint || 0) + 1
          action = { ...action, paintId: ws.pendingPaint }
        }
        ws.send(JSON.stringify(action))
      } else notice('正在恢复连接，请稍后重试')
    },
    [notice],
  )
  if (err) return <ErrorBox error={err} />
  if (!data) return <div className="empty">正在进入房间…</div>
  const View = { bp: BPRoom, board: Board, guess: Quiz, game: Game }[data.type]
  return (
    <>
      {!connected && <div className="lost">连接中断，正在重连…</div>}
      <div inert={!connected}>
        <View room={data} send={send} />
      </div>
    </>
  )
}
function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || 'home'),
    [roomType, setType] = useState('home')
  const [modal, setModal] = useState(''),
    [msg, setMsg] = useState(''),
    [me, setMe] = useState({ lan: [], pool: { demo: true } }),
    [online, onlineSet] = useState(navigator.onLine)
  const [records, setRecords] = useState(readLocal('guest', []))
  const [demoRoom, setDemoRoom] = useState(null)
  const nt = useRef(),
    busy = useRef(false)
  const notice = useCallback((text) => {
    clearTimeout(nt.current)
    setMsg(text)
    nt.current = setTimeout(() => setMsg(''), 3300)
  }, [])
  async function updateMe() {
    if (!navigator.onLine) {
      onlineSet(false)
      return
    }
    try {
      const profile = await api('me')
      setMe(profile)
      onlineSet(true)
      setRecords(profile.email ? await api('records') : readLocal('guest', []))
    } catch {
      onlineSet(false)
    }
  }
  function remember(rec) {
    const item = { id: uid(), ts: Date.now(), ...rec }
    setRecords((old) => [item, ...old.filter((t) => t.id !== item.id)].slice(0, 80))
    if (me.email) api('records', { items: [item] }).catch((e) => notice('同步失败 · ' + e.message))
    else
      try {
        put('guest', [item, ...readLocal('guest', []).filter((t) => t.id !== item.id)].slice(0, 80))
      } catch {
        notice('本机存储已满，请导出图片')
      }
  }
  async function importGuest() {
    const items = readLocal('guest', [])
    if (!items.length) return notice('还没有游客记录')
    try {
      for (const item of items) await api('records', { items: [item] })
      await updateMe()
      notice('已导入游客记录')
    } catch (e) {
      notice(e.message)
    }
  }
  function enter(a) {
    if (a.key) put('access.' + a.code, a.key)
    setModal('')
    go('r/' + a.code)
  }
  async function create(type, options, name) {
    if (busy.current) return
    busy.current = true
    try {
      const a = await api('create', { type, options, name })
      if (page === 'demo' && type === 'board' && options.snapshot && !modal) setDemoRoom(a.code)
      if (type === 'guess' && options.mode === 'daily') put('daily.' + today(), a.code)
      if (options.mode === 'scan' || options.mode === 'race' || options.bot === false)
        sessionStorage.setItem('mp.show', a.code)
      enter(a)
    } catch (e) {
      notice(e.message)
    } finally {
      busy.current = false
    }
  }
  function join(c) {
    if (!/^[A-Z0-9]{6,10}$/.test(c)) return notice('请输入正确的房间码')
    go('r/' + c)
  }
  useEffect(() => {
    function routeChange() {
      const next = location.hash.slice(1) || 'home'
      setRoute(next)
      setDemoRoom((code) => (next === 'r/' + code ? code : null))
      setModal('')
      scrollTo(0, 0)
    }
    function off() {
      onlineSet(false)
    }
    updateMe()
    addEventListener('hashchange', routeChange)
    addEventListener('online', updateMe)
    addEventListener('offline', off)
    return () => {
      removeEventListener('hashchange', routeChange)
      removeEventListener('online', updateMe)
      removeEventListener('offline', off)
    }
  }, [])
  const [page, arg, invite] = route.split('/')
  const fromDemo = page === 'r' && arg === demoRoom
  const active = page === 'r' ? roomType : page === 'local' ? 'bp' : page
  useEffect(() => {
    document.title = (features[active]?.title || '竞技大厅') + ' · 赛点 MATCHPOINT'
  }, [active])
  const Component =
    {
      home: Home,
      bp: BPSetup,
      local: LocalBP,
      screen: LocalBP,
      board: BoardSetup,
      guess: GuessSetup,
      game: GameSetup,
    }[page] || Home
  return (
    <AppCtx.Provider
      value={{
        notice,
        setModal,
        me,
        updateMe,
        records,
        remember,
        importGuest,
        create,
        join,
        enter,
        online,
        fromDemo,
      }}
    >
      {page !== 'screen' && <Header active={active} />}
      {(page === 'demo' || fromDemo) && (
        <Activity mode={fromDemo ? 'hidden' : 'visible'}>
          <Demo />
        </Activity>
      )}
      {page === 'r' ? (
        <Room key={route} code={arg} invite={invite} setType={setType} />
      ) : (
        page !== 'demo' && <Component key={route} arg={arg} projection={page === 'screen'} />
      )}
      {modal === 'login' && <Account />}
      {modal === 'history' && <Archive />}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </AppCtx.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(() => {})
