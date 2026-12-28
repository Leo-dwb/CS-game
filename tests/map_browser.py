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
    if not phone:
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
    def lanes():
        return page.locator('[data-lane]').evaluate_all("els=>[...new Set(els.map(e=>e.dataset.group+':'+e.dataset.lane))].sort()")
    expect(page.locator('[data-lane="Tm"]')).to_have_count(3)
    assert len(set(page.locator('[data-lane="Tm"]').evaluate_all("els=>els.map(e=>e.getAttribute('points'))")))==3
    mid=['0:Tm','0:mM','0:Mw','0:wA']
    assert lanes()==sorted(mid+['1:Ta','1:aA'])
    click(page,'A2 · 宫殿')
    click(page,'第二时间')
    assert lanes()==sorted(mid+['1:Tp','1:pA'])
    expect(page.locator('.loadout strong')).to_have_text(['$0','$100','$0','$150','$0'])
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    click(page,'开始回合')
    see(page,'战术卡')
    assert lanes()==sorted(mid+['1:Tp','1:pA'])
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
    expect(page.get_by_label('投掷高爆雷')).to_be_disabled()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.close()
    print('PASS Mirage 32 A ramp/palace, mixed guns, zoom/pan, reconnect', 'mobile' if phone else 'desktop')

def game_checks(b):
    a=add(b)
    visit(a,'game')
    click(a,'开始部署')
    expect(a.locator('.tempo-options button')).to_have_count(3)
    expect(a.locator('.play-options button')).to_have_count(10)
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
    assert a.locator('[data-lane]').evaluate_all("els=>els.every(e=>e.getAttribute('stroke')==='#ffcf45')")
    def lanes():
        return a.locator('[data-lane]').evaluate_all("els=>[...new Set(els.map(e=>e.dataset.group+':'+e.dataset.lane))].sort()")
    preview=lanes()
    assert preview==sorted(['0:Tt','0:tu','0:ub','0:bB','1:Tm','1:mM','1:Ms','1:sB']),preview
    click(a,'开始回合')
    see(a,'战术卡')
    assert preview==lanes()
    expect(auto).not_to_be_checked()
    auto.click()
    expect(auto).to_be_checked()
    a.reload()
    see(a,'战术卡')
    expect(auto).to_be_checked()
    expect(a.locator('[data-unit^="A"][data-side="T"]')).to_have_count(5)
    assert any(x.endswith(':bB') for x in lanes())
    click(a,'1 组')
    assert all(x.startswith('0:') for x in lanes())
    click(a,'转 A')
    see(a,'1 组 · 转 A')
    assert any(x.endswith('A') for x in lanes())
    assert all(x.startswith('0:') for x in lanes())
    a.close()
    print('PASS group counts, split preview equals live routes, reconnect and group command')

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(args=['--no-proxy-server'])
        for mobile in [False,True]:board_checks(b,mobile)
        game_backgrounds(b)
        for mobile in [False,True]:split_and_loadout(b,mobile)
        game_checks(b)
        assert not errors,errors
        b.close()
