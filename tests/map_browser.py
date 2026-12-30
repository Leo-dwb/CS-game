"""Verify pointer accuracy after WebSocket round trips and map preview/round parity."""
from browser import add,click,visit,see,errors
from playwright.sync_api import sync_playwright,expect
import math,struct

def board_checks(b,phone=False):
    p=add(b,phone)
    p.add_init_script("""
      const Native=window.WebSocket
      window.WebSocket=class extends Native {
        set onmessage(cb) {
          super.onmessage=e=>{
            let msg=JSON.parse(e.data)
            if(msg.paintAck) setTimeout(()=>cb(e),220)
            else cb(e)
          }
        }
      }
    """)
    visit(p,'board')
    click(p,'创建战术板')
    canvas=p.locator('.board-svg')
    canvas.wait_for()
    def origin():
        canvas.scroll_into_view_if_needed()
        return canvas.bounding_box()
    def mark(box,x,y):
        return box['x']+box['width']*x,box['y']+box['height']*y
    def position(i):
        return canvas.locator('[data-index="'+str(i)+'"] circle').last.evaluate("""e=>{
          const r=e.getBoundingClientRect()
          return [r.left+r.width/2, r.top+r.height/2]
        }""")
    def verify(i,point):
        actual=position(i)
        assert math.dist(actual,point)<1.25,(actual,point)
    click(p,'T 队员')
    box=origin()
    targets=[mark(box,x,y) for x,y in [(.18,.24),(.42,.4),(.77,.62),(.64,.68)]]
    p.evaluate("""() => {
      window.counts=[]
      new MutationObserver(()=>counts.push(document.querySelectorAll('.board-svg [data-index]').length))
      .observe(document.querySelector('.board-svg'),{childList:true,subtree:true})
    }""")
    for point in targets:
        p.mouse.click(*point)
    p.wait_for_timeout(440)
    assert p.evaluate('counts.every((n,i,a)=>!i||a[i-1]<=n)'),p.evaluate('counts')
    for i,point in enumerate(targets):verify(i,point)
    click(p,'移动')
    box=origin()
    start=position(1)
    end=mark(box,.63,.36)
    p.mouse.move(*start)
    p.mouse.down()
    p.mouse.move(*end,steps=6)
    p.mouse.up()
    verify(1,end)
    p.wait_for_timeout(360)
    verify(1,end)
    click(p,'放大')
    click(p,'放大')
    box=origin()
    p.mouse.move(*mark(box,.45,.46));p.mouse.down()
    p.mouse.move(*mark(box,.33,.51),steps=4);p.mouse.up()
    click(p,'CT 队员')
    dst=mark(origin(),.8,.35)
    p.mouse.click(*dst)
    p.wait_for_timeout(380)
    verify(4,dst)
    click(p,'矢量')
    click(p,'CT 队员')
    dst=mark(origin(),.14,.71)
    p.mouse.click(*dst)
    p.wait_for_timeout(380)
    verify(5,dst)
    p.reload()
    expect(canvas.locator('[data-index]')).to_have_count(6)
    p.get_by_label('切换地图').select_option('Nuke')
    click(p,'确定')
    click(p,'下层')
    click(p,'CT 队员')
    dst=mark(origin(),.47,.53)
    p.mouse.click(*dst)
    p.wait_for_timeout(520)
    verify(0,dst)
    for tool,x,y in [('烟雾',583,388),('T 火',582,552),('CT 火',650,485),('闪光',654,601),('手雷',551,644)]:
        click(p,tool)
        origin()
        p.mouse.click(*canvas.evaluate("""(e,[x,y])=>{
          const pos=new DOMPoint(x,y).matrixTransform(e.getScreenCTM())
          return [pos.x,pos.y]
        }""",[x,y]))
    p.reload()
    expect(canvas.locator('[data-effect]')).to_have_count(5)
    for kind,r in [('smoke',144),('fire',150),('incendiary',110)]:
        effect=canvas.locator(f'[data-effect="{kind}"]')
        assert math.isclose(float(effect.get_attribute('data-radius')),r/7)
        expect(effect.locator('circle, polygon')).to_have_count(1)
        if kind=='smoke':expect(effect.locator('circle')).to_have_count(1)
    for kind in ['flash','he']:
        effect=canvas.locator(f'[data-effect="{kind}"]')
        expect(effect.locator('path')).to_have_count(1)
        expect(effect.locator('circle, polygon, text')).to_have_count(0)
    if not phone:
        canvas.screenshot(path='.evidence/utility-board.png')
        with p.expect_download() as dl:click(p,'导出')
        with open(dl.value.path(),'rb') as img:
            header=img.read(24)
            assert header.startswith(b'\x89PNG') and max(struct.unpack('>II',header[16:24]))==3840
    p.close()
    print('PASS delayed board echoes, exact click/drag, zoom, pan, vector view, reload and Nuke', 'mobile' if phone else 'desktop')

def game_backgrounds(b):
    page=add(b)
    slugs=['dust2','mirage','inferno','nuke','ancient','anubis','cache']
    for slug in slugs:
        visit(page,'game')
        pic=page.locator(f'.map-list .mapPic[data-map="{slug}"]')
        expect(pic).to_be_visible()
        assert pic.evaluate("e=>e.style.getPropertyValue('--scene')")==f'url(/maps/{slug}.png)'
        pic.click()
        click(page,'开始部署')
        radar=page.locator('.battlefield image[data-terrain]')
        for preview in (True,False):
            if not preview:
                click(page,'开始回合')
                see(page,'战术卡')
            for floor in (['','_lower'] if slug=='nuke' else ['']):
                if floor:page.locator('.battlefield .seg button').last.click()
                expect(radar).to_have_attribute('href',f'/maps/{slug}{floor}-radar.png')
                assert radar.get_attribute('filter') is None
                assert radar.evaluate('async e=>{const img=new Image();img.src=e.href.baseVal;await img.decode();return img.naturalWidth===1024 && img.naturalHeight===1024}')
    page.close()
    print('PASS existing scene thumbnails and original radars for deployment and play on seven maps, both Nuke floors')

def split_and_loadout(b,phone):
    page=add(b,phone)
    visit(page,'game')
    click(page,'开始部署')
    expect(page.locator('.buy-row select')).to_have_count(5)
    click(page,'全队清空')
    page.get_by_label('接枪队员').select_option('2')
    page.get_by_label('发枪型号').select_option('5')
    click(page,'发枪')
    expect(page.get_by_label('A3 武器')).to_have_value('5')
    expect(page.locator('.loadout strong')).to_have_text(['$100','$800','$800','$800','$800'])
    click(page,'撤回发枪')
    expect(page.get_by_label('A3 武器')).to_have_value('0')
    expect(page.locator('.loadout strong')).to_have_text(['$800']*5)
    page.get_by_label('A3 武器').select_option('4')
    click(page,'A1 护甲和道具')
    click(page,'发枪')
    click(page,'撤回发枪')
    expect(page.get_by_label('A3 武器')).to_have_value('4')
    page.get_by_label('A1 武器').select_option('1')
    click(page,'A1 增加烟雾弹')
    click(page,'A1 增加闪光弹')
    page.get_by_label('A2 武器').select_option('5')
    page.get_by_label('A3 武器').select_option('4')
    page.get_by_label('A4 武器').select_option('0')
    click(page,'A3 护甲和道具')
    click(page,'A3 增加高爆雷')
    click(page,'A4 护甲和道具')
    click(page,'A4 半甲')
    click(page,'A5 护甲和道具')
    click(page,'A5 增加燃烧瓶')
    click(page,'A5 增加闪光弹')
    click(page,'A5 增加闪光弹')
    expect(page.get_by_label('A5 增加闪光弹')).to_be_disabled()
    expect(page.get_by_label('A1 武器').locator('option[value="9"]')).to_be_disabled()
    click(page,'32 夹 A')
    expect(page.locator('.team-routes > div').first).to_contain_text('拱门')
    expect(page.locator('.team-routes > div').last).to_contain_text('A 坡')
    expect(page.locator('.battlefield [data-lane]')).to_have_count(0)
    click(page,'A2 · 宫殿')
    click(page,'第二时间')
    expect(page.locator('.team-routes > div').last).to_contain_text('宫殿')
    expect(page.locator('.loadout strong')).to_have_text(['$0','$100','$0','$150','$0'])
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    click(page,'开始回合')
    see(page,'战术卡')
    expect(page.locator('.battlefield [data-lane]')).to_have_count(0)
    guns=['P250','沙漠之鹰','Tec-9','Glock-18','Glock-18']
    expect(page.locator('.unit-gun span')).to_have_text(guns)
    expect(page.locator('.unit-gun small')).to_have_text(['无甲 · 烟闪','无甲 · 空','无甲 · 雷','半甲 · 空','无甲 · 闪闪火'])
    svg=page.locator('.battlefield > svg')
    def view():
        return list(map(float,svg.get_attribute('viewBox').split()))
    original=view()
    click(page,'放大战场')
    zoom=view()
    assert zoom[2]<original[2]
    box=svg.bounding_box()
    assert box['width']>=(350 if phone else 840)
    x=box['x']+box['width']/2
    y=box['y']+box['height']/2
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x-25,y+10,steps=3)
    page.mouse.up()
    assert view()[0]>zoom[0]
    click(page,'重置战场视角')
    assert view()==original
    page.reload()
    expect(page.locator('.unit-gun span')).to_have_text(guns)
    click(page,'投掷高爆雷')
    grenade=svg.locator('[data-effect="he"]')
    expect(grenade.locator('path')).to_have_count(1)
    expect(grenade.locator('circle, polygon, text')).to_have_count(0)
    expect(page.get_by_label('投掷高爆雷')).to_be_disabled()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.close()
    print('PASS Mirage 32 A ramp/palace, mixed guns, zoom/pan, reconnect', 'mobile' if phone else 'desktop')

def default_control(b):
    a=add(b, True)
    visit(a,'game')
    click(a,'开始部署')
    expect(a.get_by_role('button',name='默认控图')).to_have_attribute('aria-pressed','true')
    expect(a.locator('.team-routes strong')).to_have_text(['中路组 · 3 人','A 侧 · 1 人','B 侧 · 1 人'])
    click(a,'开始回合')
    see(a,'战术卡')
    expect(a.locator('.orders .seg button')).to_have_text(['全队','中路组','A 侧','B 侧'])
    click(a,'B 侧')
    click(a,'架枪')
    see(a,'3 组 · 架枪')
    expect(a.locator('.unit-list > div').last).to_contain_text('架枪')
    click(a,'全队')
    click(a,'转 A')
    see(a,'全队 · 转 A')
    assert a.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    a.close()
    print('PASS default T map control and independent third-group orders on mobile')

def ct_defense(b):
    a=add(b,True)
    visit(a,'game')
    click(a,'CT 开局')
    click(a,'开始部署')
    expect(a.locator('.play-options button')).to_have_text(['默认','前压 A'])
    expect(a.locator('.tempo-options')).to_have_count(0)
    expect(a.locator('.team-routes strong')).to_have_text(['A 组 · 2 人','中路组 · 1 人','B 组 · 2 人'])
    click(a,'前压 A')
    click(a,'A1 · A 坡')
    expect(a.locator('.team-routes > div').first).to_contain_text('A 坡')
    click(a,'A2 · 宫殿')
    expect(a.locator('.team-routes > div').first).to_contain_text('宫殿')
    click(a,'默认')
    click(a,'开始回合')
    see(a,'战术卡')
    expect(a.locator('.cards').get_by_role('button',name='静步')).to_have_count(0)
    expect(a.locator('.cards').get_by_role('button',name='提速')).to_have_count(0)
    click(a,'A2 · 宫殿')
    click(a,'派 A 组两人前压')
    see(a,'前压 A2 · 宫殿')
    matches=a.locator('.unit-list > div')
    expect(matches.filter(has_text='宫殿')).to_have_count(2)
    expect(matches.filter(has_text='B 区')).to_have_count(2)
    expect(matches.filter(has_text='中路')).to_have_count(1)
    assert a.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    a.close()
    print('PASS CT default and both Mirage A approaches, exact two-player mid-round push on mobile')

def game_checks(b):
    a=add(b)
    visit(a,'game')
    click(a,'开始部署')
    expect(a.locator('.tempo-options button')).to_have_count(3)
    expect(a.locator('.play-options button')).to_have_count(11)
    auto=a.get_by_role('switch',name='自动爆弹')
    expect(auto).to_be_checked()
    auto.click()
    click(a,'慢打控图')
    click(a,'41 夹 A')
    see(a,'1 组 · 4 人')
    click(a,'23 夹 A')
    see(a,'2 组 · 3 人')
    click(a,'第二时间')
    click(a,'32 夹 B')
    expect(auto).not_to_be_checked()
    assert a.locator('.match-side').first.get_attribute('data-side')=='T'
    assert a.locator('.match-side').last.get_attribute('data-side')=='CT'
    expect(a.locator('.team-routes > div').first).to_contain_text('B 二楼')
    expect(a.locator('.team-routes > div').last).to_contain_text('B 小')
    click(a,'开始回合')
    see(a,'战术卡')
    expect(a.locator('.battlefield [data-lane]')).to_have_count(0)
    expect(auto).not_to_be_checked()
    auto.click()
    expect(auto).to_be_checked()
    a.reload()
    see(a,'战术卡')
    expect(auto).to_be_checked()
    expect(a.locator('[data-unit^="A"][data-side="T"]')).to_have_count(5)
    count,refresh=a.evaluate("""async()=>{
        const frames=new Set(),t=performance.now()
        let n=0
        while(performance.now()-t<1500){
            await new Promise(requestAnimationFrame)
            n++
            frames.add(document.querySelector('[data-unit="A1"]').getAttribute('transform'))
        }
        const seconds=(performance.now()-t)/1000
        return [frames.size/seconds,n/seconds]
    }""")
    print('Moving marker updates/s',round(count,1),'browser frames/s',round(refresh,1))
    assert count>min(55,refresh*.9) and count>25
    click(a,'1 组')
    expect(a.locator('[data-unit] circle[stroke="white"][r="24"]')).to_have_count(3)
    click(a,'转 A')
    see(a,'1 组 · 转 A')
    expect(a.locator('.unit-list > div').first).to_contain_text('A 区')
    expect(a.locator('.unit-list > div').last).to_contain_text('B 区')
    a.close()
    print('PASS group counts, smooth markers, hidden lines, reconnect and group command')

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(args=['--no-proxy-server'])
        for mobile in [False,True]:board_checks(b,mobile)
        game_backgrounds(b)
        for mobile in [False,True]:split_and_loadout(b,mobile)
        default_control(b)
        ct_defense(b)
        game_checks(b)
        assert not errors,errors
        b.close()
