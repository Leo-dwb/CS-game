import React, { useState, useRef, useEffect } from 'react'
import {
  CalendarDays,
  Infinity as Endless,
  Users,
  ChevronRight,
  Search,
  ArrowUp,
  ArrowDown,
  Trophy,
  Copy,
} from 'lucide-react'
import {
  Panel,
  Section,
  Intro,
  Page,
  Btn,
  Start,
  Field,
  Share,
  Chip,
  Empty,
  useApp,
  nickname,
  readLocal,
  put,
  today,
  go,
} from './ui.jsx'
export function GuessSetup() {
  const { create, me, join } = useApp()
  const [name, change] = useState(nickname),
    [code, room] = useState('')
  const daily = readLocal('daily.' + today())
  function play(mode) {
    put('name', name.trim() || nickname())
    if (mode === 'daily' && daily) return go('r/' + daily)
    create('guess', { mode }, name)
  }
  return (
    <Page type="guess" sub="根据三条线索，在 8 次内猜出目标选手">
      <div className="setup">
        <Panel className="stack">
          <Section right={<Chip>{me.pool?.demo ? '内测 · 虚构题库' : 'HLTV · ' + me.pool?.asOf}</Chip>}>
            选择玩法
          </Section>
          <div className="quiz-choices">
            {[
              ['daily', CalendarDays, '每日一题', '全站同题，北京时间零点更新'],
              ['unlimited', Endless, '无限练习', '随机出题，答完再来'],
              ['race', Users, '好友竞速', '2–8 人同题比拼，先猜对者胜'],
            ].map(([mode, I, title, desc]) => (
              <button key={mode} onClick={() => play(mode)}>
                <I size={25} />
                <span>
                  <b>{title}</b>
                  <small>{desc}</small>
                </span>
                <ChevronRight size={19} />
              </button>
            ))}
          </div>
          <Field label="好友房昵称">
            <input maxLength={14} value={name} onChange={(e) => change(e.target.value)} />
          </Field>
          <form
            className="inline"
            onSubmit={(e) => {
              e.preventDefault()
              put('name', name.trim() || nickname())
              join(code)
            }}
          >
            <input
              placeholder="好友房间码"
              maxLength={6}
              value={code}
              onChange={(e) => room(e.target.value.trim().toUpperCase())}
            />
            <Btn type="submit">加入竞速</Btn>
          </form>
        </Panel>
        <Intro type="guess">
          <h2>三条线索，一个答案</h2>
          <p>
            绿色代表命中，年龄箭头指向目标选手。
            {me.pool?.demo
              ? '当前 ' + me.pool.count + ' 名测试选手均为虚构，未使用真实职业数据。'
              : '选手来自 HLTV 世界前 20 战队和中国热门队。'}
          </p>
        </Intro>
      </div>
    </Page>
  )
}
export function Quiz({ room, send }) {
  const { notice, remember } = useApp()
  const { state: s, role, code } = room
  const [q, set] = useState(''),
    [show, list] = useState(false)
  const race = s.mode === 'race',
    daily = s.mode === 'daily',
    done = s.phase === 'done',
    won = s.winner === role
  const invited = useRef(sessionStorage.getItem('mp.show') === code)
  const title = race ? '好友竞速' : daily ? '每日一题' : '无限练习'
  const rivals = s.roster.filter((p) => room.online.includes(p.id))
  const key = 'finished.' + code + '.' + s.round
  useEffect(() => {
    sessionStorage.removeItem('mp.show')
    if (done && !readLocal(key)) {
      put(key, true)
      remember({
        type: 'guess',
        title: title + ' · ' + (won ? '猜对了' : '未命中'),
        detail: s.date + ' · ' + s.tries.length + '/8 · ' + s.answer.id + (s.demo ? '（虚构内测）' : ''),
      })
    }
    set('')
    list(false)
  }, [s.phase, s.round])
  const matches = s.players
    .map((p, i) => ({ ...p, i }))
    .filter(
      (p) =>
        !s.tries.some((t) => t.i === p.i) &&
        [p.id, p.team, p.country].some((n) => n.toLowerCase().includes(q.trim().toLowerCase())),
    )
    .sort(
      (a, b) =>
        Number(b.id.toLowerCase() === q.trim().toLowerCase()) -
        Number(a.id.toLowerCase() === q.trim().toLowerCase()),
    )
  function attempt(index) {
    send({ op: 'guess', index })
    set('')
    list(false)
  }
  async function share() {
    const result = [
      '赛点 MATCHPOINT · ' + title + ' ' + s.date + (s.demo ? '（虚构题库）' : ''),
      (won ? s.tries.length : 'X') + '/8',
      ...s.tries.map((t) => [t.country, t.age === 0, t.team].map((x) => (x ? '🟩' : '⬛')).join('')),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(result)
      notice('战绩已复制，不含答案')
    } catch {
      window.prompt('复制以下战绩', result)
    }
  }
  return (
    <Page
      type="guess"
      title={title}
      back="guess"
      sub={s.demo ? '内测 · 虚构选手' : 'HLTV · ' + s.asOf}
      actions={race && <Share room={room} auto={invited.current} />}
    >
      <div className="quiz-layout">
        <Panel className="stack quiz-panel">
          <Section right={<b className="counter">{s.tries.length} / 8</b>}>
            {s.phase === 'lobby'
              ? '等待好友加入'
              : done
                ? won
                  ? '猜对了！'
                  : s.winner
                    ? '有人率先猜对'
                    : '挑战结束'
                : '猜猜这位选手是谁'}
          </Section>
          <div className="segments">
            {Array.from({ length: 8 }, (_, i) => (
              <i className={s.tries[i]?.hit ? 'hit' : s.tries[i] ? 'used' : ''} key={i} />
            ))}
          </div>
          {s.phase === 'lobby' ? (
            <div className="lobby-msg">
              <Users size={36} />
              <h2>房间码　{code}</h2>
              <p>至少 2 人在线，最多 8 人同时猜。</p>
              {role === 'A' ? (
                <Start disabled={rivals.length < 2} onClick={() => send({ op: 'start' })}>
                  开始竞速
                </Start>
              ) : (
                <Chip>等待房主开始</Chip>
              )}
            </div>
          ) : (
            <>
              {done ? (
                <div className="answer">
                  <Trophy />
                  <div>
                    <div className="micro">正确答案</div>
                    <h2>{s.answer.id}</h2>
                    <small>
                      {s.answer.country} · {s.answer.age} 岁 · {s.answer.team}
                    </small>
                  </div>
                </div>
              ) : s.tries.length === 8 ? (
                <div className="hint">8 次机会已用完，等待其他玩家结束。</div>
              ) : (
                <div
                  className="searchbox"
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) list(false)
                  }}
                >
                  <form
                    className="inline"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (matches[0] && q.trim()) attempt(matches[0].i)
                    }}
                  >
                    <div className="search">
                      <Search size={18} />
                      <input
                        placeholder="搜索选手 ID、国籍或战队"
                        autoComplete="off"
                        value={q}
                        onFocus={() => list(true)}
                        onClick={() => list(true)}
                        onChange={(e) => {
                          set(e.target.value)
                          list(true)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') list(false)
                        }}
                      />
                    </div>
                    <Btn type="submit" kind="primary" disabled={!matches.length || !q.trim()}>
                      猜一次
                    </Btn>
                  </form>
                  {show && (
                    <div className="suggestions glass">
                      {matches.length ? (
                        matches.map((p) => (
                          <button
                            key={p.id}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => attempt(p.i)}
                          >
                            <b>{p.id}</b>
                            <small>
                              {p.country} · {p.age} · {p.team}
                            </small>
                          </button>
                        ))
                      ) : (
                        <p>未找到可猜的选手</p>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div className="guess-log">
                <div>
                  <small>选手 ID</small>
                  <small>国籍</small>
                  <small>年龄</small>
                  <small>战队</small>
                </div>
                {s.tries.map((t) => {
                  const p = s.players[t.i],
                    Dir = t.age === 1 ? ArrowUp : ArrowDown
                  return (
                    <div key={t.i}>
                      <b>{p.id}</b>
                      <span className={t.country ? 'yes' : ''}>{p.country}</span>
                      <span className={!t.age ? 'yes' : ''}>
                        {p.age}
                        {!!t.age && <Dir size={15} />}
                      </span>
                      <span className={t.team ? 'yes' : ''}>{p.team.replace('虚构 · ', '')}</span>
                    </div>
                  )
                })}
                {!s.tries.length && !done && <Empty>点击搜索框浏览全部选手，选择一个 ID 开始推理。</Empty>}
              </div>
              {done && (
                <div className="row wrap">
                  <Btn onClick={share}>
                    <Copy size={16} />
                    分享战绩
                  </Btn>
                  {!daily && role === 'A' && (
                    <Start onClick={() => send({ op: 'again' })}>{race ? '返回候场' : '再来一题'}</Start>
                  )}
                  {daily && <Start onClick={() => go('guess')}>选择其他玩法</Start>}
                </div>
              )}
            </>
          )}
        </Panel>
        <div className="stack">
          {race && (
            <Panel className="stack">
              <Section right={<Chip>{rivals.length}/8 在线</Chip>}>好友进度</Section>
              {s.roster.map((p) => (
                <div className="row between" key={p.id}>
                  <b>
                    {p.name}
                    {p.id === role ? ' · 你' : ''}
                  </b>
                  <span className="note">
                    {s.winner === p.id ? '🏆 获胜' : room.online.includes(p.id) ? p.count + '/8' : '离线'}
                  </span>
                </div>
              ))}
            </Panel>
          )}
          <Panel className="stack">
            <h3>提示说明</h3>
            <p className="note">
              绿色表示该项一致。↑ 表示目标选手年龄更大，↓ 表示更小。三项一致时，仍需命中正确 ID。
            </p>
            <div className="row">
              <Chip good>相同</Chip>
              <Chip>不同</Chip>
            </div>
            <p className="note">
              {s.date}　·　{s.demo ? '全部 ID 与资料均为虚构测试数据' : '数据源为 HLTV 授权快照'}
              {race ? '，其他人只能看到你的进度。' : '。'}
            </p>
          </Panel>
        </div>
      </div>
    </Page>
  )
}
