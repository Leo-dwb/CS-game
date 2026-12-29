import React, { useState, useEffect, useRef } from 'react'
import {
  MousePointer2,
  PenLine,
  MoveUpRight,
  Type,
  Shield,
  Bomb,
  Flame,
  Cloud,
  Sun,
  Target,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Save,
  Download,
  Plus,
  Minus,
  Hand,
} from 'lucide-react'
import { maps, byMap } from '../shared/maps.js'
import { Plane, Shape, markerScale, MapCredit, playerOffsets } from './radar.jsx'
import { boardLayout } from './board-layout.js'
import {
  Page,
  Btn,
  Panel,
  Seg,
  Share,
  MapList,
  Start,
  Modal,
  Section,
  Chip,
  useApp,
  Intro,
  saveBlob,
} from './ui.jsx'
export function BoardSetup({ arg }) {
  const { create, setModal } = useApp()
  const [map, select] = useState(maps[arg]?.id || 'Mirage')
  return (
    <Page type="board" sub="私密讲解室" actions={<Btn onClick={() => setModal('history')}>我的战术</Btn>}>
      <div className="setup">
        <Panel className="stack">
          <Section>选择地图</Section>
          <MapList value={map} onChange={select} />
          <Start onClick={() => create('board', { map, floor: 0, items: [], layout: 2 })}>创建战术板</Start>
        </Panel>
        <Intro type="board">
          <h2>你来画，队友实时看</h2>
          <p>用只读链接邀请队友。摆放阵型，标记道具落点，保存战术或导出长图。</p>
        </Intro>
      </div>
    </Page>
  )
}
const tools = [
  ['select', '移动', MousePointer2],
  ['pen', '画笔', PenLine],
  ['arrow', '箭头', MoveUpRight],
  ['text', '文字', Type],
  ['T', 'T 队员', Target],
  ['CT', 'CT 队员', Shield],
  ['bomb', 'C4', Bomb],
  ['smoke', '烟雾', Cloud],
  ['flash', '闪光', Sun],
  ['he', '手雷', Bomb],
  ['fire', 'T 火', Flame],
  ['incendiary', 'CT 火', Flame],
  ['eraser', '擦除', Eraser],
  ['hand', '平移', Hand],
]
const colors = ['#ffd365', '#64c7ff', '#f97176', '#6beab2', '#f8faff']
const emptyView = { x: 0, y: 0, z: 1 }
const clamp = (v, max) => Math.max(0, Math.min(max, v))
export function Board({ room, send }) {
  const { remember, notice, fromDemo } = useApp()
  const host = room.role === 'A',
    svg = useRef(),
    gesture = useRef(null),
    stack = useRef([]),
    future = useRef([])
  const [tool, pick] = useState(host ? (room.state.snapshot ? 'select' : 'arrow') : 'hand'),
    [color, ink] = useState(colors[0]),
    [v, view] = useState(emptyView)
  const [doc, setDoc] = useState(() => boardLayout(room.state)),
    [modal, show] = useState(''),
    [point, setPoint] = useState(),
    [label, write] = useState('')
  const [caption, title] = useState('')
  useEffect(() => {
    if (!host || !gesture.current) setDoc(boardLayout(room.state))
  }, [room.state])
  const map = byMap[doc.map]
  const [photo, setPhoto] = useState(true),
    [labels, setLabels] = useState(!doc.snapshot)
  const frame = map.frames[doc.floor]
  const [left, top, width, height] = frame
  const scale = markerScale(frame)
  const offsets = playerOffsets(
    doc.items.filter((s) => s.player && s.floor === doc.floor),
    frame,
    scale,
  )
  const boardTitle = doc.snapshot ? map.id + ' · ' + doc.snapshot : map.id
  useEffect(() => view(emptyView), [doc.map, doc.floor])
  function commit(next, prior = doc, record = true) {
    if (!host) return
    next = { ...next, layout: 2 }
    if (next.items.length > 200 || JSON.stringify(next).length > 84000) {
      setDoc(prior)
      return notice('画板已满，请保存后清理')
    }
    if (record) {
      stack.current = [...stack.current.slice(-39), prior]
      future.current = []
    }
    setDoc(next)
    send({ op: 'paint', doc: next })
  }
  function undo(redo = false) {
    const from = redo ? future : stack,
      to = redo ? stack : future
    if (!from.current.length) return
    to.current.push(doc)
    commit(from.current.pop(), doc, false)
  }
  function coords(e) {
    const pt = svg.current.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const p = pt.matrixTransform(svg.current.getScreenCTM().inverse())
    return {
      x: left + Math.round(clamp(p.x - left, width) * 10) / 10,
      y: top + Math.round(clamp(p.y - top, height) * 10) / 10,
    }
  }
  function down(e) {
    if (gesture.current || e.button !== 0) return
    const pos = coords(e)
    const index = Number(e.target.closest('[data-index]')?.dataset.index)
    const p = { ...pos, tool, color, floor: doc.floor }
    if (tool === 'text') {
      setPoint(p)
      write('')
      show('text')
      return
    }
    if (tool === 'eraser') {
      if (index >= 0) commit({ ...doc, items: doc.items.filter((_, i) => i !== index) })
      return
    }
    if (['T', 'CT', 'bomb'].includes(tool)) {
      const placed = doc.items.filter((i) => i.tool === tool)
      if (placed.length >= (tool === 'bomb' ? 1 : 5)) return notice('已放满，可用移动工具调整')
      const prefix = tool === 'CT' ? 'C' : tool
      p.text = [1, 2, 3, 4, 5].map((n) => prefix + n).find((id) => !placed.some((i) => i.text === id))
    }
    if (tool === 'select' && !(index >= 0)) return
    svg.current.setPointerCapture(e.pointerId)
    const draft = ['hand', 'select'].includes(tool) ? doc : { ...doc, items: [...doc.items, p] }
    gesture.current = {
      id: e.pointerId,
      doc,
      draft,
      p,
      index,
      last: 0,
      view: v,
      start: [e.clientX, e.clientY],
    }
    setDoc(draft)
  }
  function move(e, final = false) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (tool === 'hand') {
      const ratio = 1 / svg.current.getScreenCTM().a
      return view({
        z: v.z,
        x: clamp(g.view.x - (e.clientX - g.start[0]) * ratio, width - width / v.z),
        y: clamp(g.view.y - (e.clientY - g.start[1]) * ratio, height - height / v.z),
      })
    }
    const { x, y } = coords(e),
      items = [...g.doc.items]
    // Placing the C4 on the ground takes it off the recorded carrier.
    if (tool === 'bomb') {
      const carrier = items.findIndex((item) => item.player?.c4)
      if (carrier >= 0) {
        const item = items[carrier]
        items[carrier] = { ...item, player: { ...item.player, c4: false } }
      }
    }
    if (tool === 'select') {
      const p = items[g.index],
        dx = x - g.p.x,
        dy = y - g.p.y
      items[g.index] = { ...p, x: p.x + dx, y: p.y + dy, points: p.points?.map(([a, b]) => [a + dx, b + dy]) }
    } else {
      if (tool === 'arrow') g.p = { ...g.p, points: [[x, y]] }
      else if (tool === 'pen') {
        const trail = g.p.points || []
        if (trail.length < 300) g.p = { ...g.p, points: [...trail, [x, y]] }
      } else g.p = { ...g.p, x, y }
      items.push(g.p)
    }
    const next = { ...g.doc, items }
    g.draft = next
    if (final) return
    setDoc(next)
    if (Date.now() - g.last > 60 && JSON.stringify(next).length < 84000) {
      g.last = Date.now()
      send({ op: 'paint', preview: true, doc: next })
    }
  }
  function end(e) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (e.type === 'pointerup') move(e, true)
    gesture.current = null
    if (tool !== 'hand') {
      if (e.type === 'pointerup') commit(g.draft, g.doc)
      else {
        setDoc(g.doc)
        send({ op: 'paint', preview: true, doc: g.doc })
      }
    }
  }
  function zoom(delta) {
    const z = Math.max(1, Math.min(5, v.z + delta))
    view({
      z,
      x: clamp(v.x + width / 2 / v.z - width / 2 / z, width - width / z),
      y: clamp(v.y + height / 2 / v.z - height / 2 / z, height - height / z),
    })
    if (!host || z > 1) pick('hand')
  }
  async function download() {
    const c = document.createElement('canvas')
    const factor = 3840 / Math.max(width, height)
    c.width = Math.round(width * factor)
    c.height = Math.round(height * factor)
    const el = svg.current.cloneNode(true)
    el.setAttribute('viewBox', frame.join(' '))
    el.setAttribute('width', c.width)
    el.setAttribute('height', c.height)
    el.removeAttribute('style')
    let url
    try {
      // Images in a standalone SVG image cannot load relative resources.
      const radar = el.querySelector('image')
      if (radar) {
        const response = await fetch(radar.getAttribute('href'))
        if (!response.ok) throw Error()
        const bytes = await response.blob()
        const embedded = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = reject
          reader.readAsDataURL(bytes)
        })
        radar.setAttribute('href', embedded)
      }
      const img = new Image()
      url = URL.createObjectURL(
        new Blob([new XMLSerializer().serializeToString(el)], { type: 'image/svg+xml;charset=utf-8' }),
      )
      img.src = url
      await img.decode()
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      ctx.font = '500 ' + Math.round(12 * factor * scale) + 'px Arial'
      ctx.fillStyle = '#b2c3d6'
      ctx.fillText(
        'The Untraded Authors  /  CC BY 4.0' + (photo ? '  ·  Radar © Valve' : ''),
        11 * factor * scale,
        c.height - 12 * factor * scale,
        c.width * 0.51,
      )
      c.toBlob((b) =>
        b
          ? saveBlob(b, doc.map + '-战术板' + (doc.map === 'Nuke' ? (doc.floor ? '-下层' : '-上层') : ''))
          : notice('导出失败，请重试'),
      )
    } catch {
      notice('导出失败，请重试')
    } finally {
      if (url) URL.revokeObjectURL(url)
    }
  }
  return (
    <Page
      type="board"
      title={boardTitle}
      back={fromDemo ? 'demo' : 'board'}
      backLabel={fromDemo ? '返回复盘' : undefined}
      sub={
        host
          ? '房主 · ' + room.watchers + ' 人观看'
          : '只读 · ' + (room.online.includes('A') ? '主讲在线' : '主讲离线')
      }
      actions={
        <>
          <Share room={room} />
          <Btn onClick={download}>
            <Download size={16} />
            导出
          </Btn>
          {host && (
            <Btn
              kind="primary"
              onClick={() => {
                title(boardTitle + ' 战术')
                show('save')
              }}
            >
              <Save size={16} />
              保存
            </Btn>
          )}
        </>
      }
    >
      <div className={'workspace' + (host ? '' : ' watching')}>
        {host && (
          <Panel className="palette">
            <select
              aria-label="切换地图"
              value={doc.map}
              onChange={(e) => {
                const id = e.target.value
                if (doc.items.length) {
                  show('switch')
                  write(id)
                } else commit({ map: id, floor: 0, items: [] })
                view(emptyView)
              }}
            >
              {maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} · {m.zh}
                </option>
              ))}
            </select>
            <div className="tools">
              {tools.map(([k, name, I]) => (
                <button
                  key={k}
                  title={k === 'fire' ? 'T 燃烧瓶' : k === 'incendiary' ? 'CT 燃烧弹' : undefined}
                  className={
                    (tool === k ? 'selected ' : '') + (k === 'CT' ? 'side-A' : k === 'T' ? 'side-B' : '')
                  }
                  onClick={() => pick(k)}
                >
                  <I size={18} />
                  {name}
                </button>
              ))}
            </div>
            <div className="inks">
              {colors.map((c) => (
                <button
                  key={c}
                  aria-label={'颜色' + c}
                  style={{ background: c }}
                  className={color === c ? 'active' : ''}
                  onClick={() => ink(c)}
                />
              ))}
            </div>
            <div className="row between">
              {[
                [Undo2, '撤销', () => undo()],
                [Redo2, '重做', () => undo(true)],
                [Trash2, '清空', () => show('clear')],
              ].map(([I, t, fn]) => (
                <button className="icon" key={t} title={t} onClick={fn}>
                  <I size={19} />
                </button>
              ))}
            </div>
          </Panel>
        )}
        <Panel className="canvas-wrap">
          <div className="map-bar">
            <Chip good={host || room.online.includes('A')}>{host ? '主讲 · 仅你可编辑' : '观众 · 只读'}</Chip>
            {doc.map === 'Nuke' && (
              <Seg
                value={doc.floor}
                items={[
                  [0, '上层'],
                  [1, '下层'],
                ]}
                onChange={(n) => {
                  if (host) commit({ ...doc, floor: n }, doc, false)
                  else notice('由主讲切换楼层')
                }}
              />
            )}
            <div className="row drawing-options">
              <Seg
                value={photo}
                items={[
                  [true, '雷达'],
                  [false, '矢量'],
                ]}
                onChange={setPhoto}
              />
              <button aria-pressed={labels} onClick={() => setLabels(!labels)}>
                报点
              </button>
            </div>
            <div className="row">
              <button className="icon" aria-label="缩小" onClick={() => zoom(-0.5)}>
                <Minus />
              </button>
              <button onClick={() => view(emptyView)}>{Math.round(v.z * 100)}%</button>
              <button className="icon" aria-label="放大" onClick={() => zoom(0.5)}>
                <Plus />
              </button>
            </div>
          </div>
          <svg
            ref={svg}
            aria-label="战术地图"
            className={'board-svg ' + (tool === 'hand' ? 'grab' : '')}
            style={{ '--ratio': width / height }}
            viewBox={[left + v.x, top + v.y, width / v.z, height / v.z].join(' ')}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
          >
            <Plane map={doc.map} floor={doc.floor} surface={photo ? 'enhanced' : 'vector'} labels={labels} />
            {doc.items.map(
              (s, i) =>
                s.floor === doc.floor && (
                  <Shape key={i} item={s} i={i} map={map} scale={scale} labelOffset={offsets.get(s)} />
                ),
            )}
          </svg>
          <p className="note board-note">
            {!host
              ? '跟随主讲实时查看，缩放和平移仅影响本机。'
              : tool === 'hand'
                ? '放大后可拖动地图。'
                : tool === 'select'
                  ? '拖动画面上的标记调整位置。'
                  : '点击摆放标记，拖动绘制路线。切换矢量视图可放大查看通道。'}
          </p>
          {room.state.layout !== 2 && room.state.items.length > 0 && (
            <p className="note">这张旧版战术可能存在已保存的坐标偏差，请核对标记后另存。</p>
          )}
          <MapCredit />
        </Panel>
      </div>
      {modal && (
        <Modal
          title={
            { save: '保存战术', clear: '清空整张战术板？', text: '文字标注', switch: '切换地图并清空标记？' }[
              modal
            ]
          }
          onClose={() => show('')}
        >
          {modal === 'text' || modal === 'save' ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                if (modal === 'save') {
                  remember({
                    type: 'board',
                    title: caption.trim() || map.id,
                    detail: map.id + ' · ' + doc.items.length + ' 个标记',
                    board: doc,
                  })
                  notice('战术已保存到我的记录')
                } else if (label.trim())
                  commit({ ...doc, items: [...doc.items, { ...point, text: label.trim() }] })
                show('')
              }}
            >
              <input
                autoFocus
                aria-label="名称"
                maxLength={36}
                required
                value={modal === 'save' ? caption : label}
                onChange={(e) => (modal === 'save' ? title(e.target.value) : write(e.target.value))}
              />
              <Start type="submit">确定</Start>
            </form>
          ) : (
            <div className="two">
              <Btn onClick={() => show('')}>取消</Btn>
              <Btn
                kind="primary"
                onClick={() => {
                  commit({ map: modal === 'switch' ? label : doc.map, floor: 0, items: [] })
                  show('')
                }}
              >
                确定
              </Btn>
            </div>
          )}
        </Modal>
      )}
    </Page>
  )
}
