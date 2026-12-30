"""Black-box acceptance run against an isolated local instance. MP_URL may select a different port."""
from pathlib import Path
import os, subprocess
from playwright.sync_api import sync_playwright,expect
URL=os.getenv('MP_URL','http://127.0.0.1:4273')
output=Path('.evidence')
output.mkdir(exist_ok=True)
errors=[]
def snap(p,n):
    p.wait_for_timeout(180)
    p.screenshot(path=output/(n+'.png'),full_page=True)
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),n+' horizontal overflow'
def visit(p,route):
    p.goto(URL+'/#'+route)
    p.wait_for_timeout(180)
def button(p,text):
    return p.get_by_role('button',name=text,exact=True)
def click(p,text):button(p,text).first.click()
def close(p):p.locator('dialog button[aria-label="关闭"]').click()
def qr_link(qr):
    data=qr.locator('img').get_attribute('src').split(',')[1]
    code="""const img=require('sharp')(Buffer.from(require('node:fs').readFileSync(0,'utf8'),'base64'));img.ensureAlpha().raw().toBuffer({resolveWithObject:true}).then(({data,info})=>console.log(require('jsqr')(new Uint8ClampedArray(data),info.width,info.height).data))"""
    decoded=subprocess.check_output(['node','-e',code],input=data,text=True).strip()
    assert decoded==qr.locator('small').inner_text()
    return decoded
def see(p,text):
    p.get_by_text(text,exact=False).first.wait_for()
def room_code(p):
    p.wait_for_url('**/#r/**')
    return p.url.split('/')[4]
def add(browser,phone=False):
    p=browser.new_page(viewport=dict(width=390,height=844) if phone else dict(width=1400,height=940),accept_downloads=True,is_mobile=phone,has_touch=phone)
    p.set_default_timeout(5000)
    p.on('pageerror',lambda e:errors.append(e))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    return p
def download(p,selector,name):
    with p.expect_download() as dl:click(p,selector)
    path=output/name
    dl.value.save_as(path)
    assert path.stat().st_size>8000
def login(p,email):
    p.locator('.login').click()
    p.locator('input[type=email]').fill(email)
    click(p,'获取验证码')
    code=p.locator('.hint strong').inner_text()
    p.locator('[inputmode=numeric]').fill(code)
    p.locator('dialog .primary').click()
    see(p,'退出账号')
def choose(p):
    if p.locator('.side-choose').count():
        p.locator('.side-choose button:enabled').first.click()
    else:
        p.locator('button.veto:enabled').first.click()
    p.locator('dialog .primary').click()
    p.wait_for_timeout(120)
def match_bp(a,b,bo):
    # Alternate captains by the same schedule the BP screen displays.
    order={1:'AABBBAB',3:'ABABBABAB',5:'ABABBAABBAB'}[bo]
    for team in order:choose(a if team=='A' else b)
    expect(a.locator('.result-line')).to_have_count(bo)
    expect(b.locator('.result-line')).to_have_count(bo)
    first=a.locator('.result-line').first.locator('.result-sides > span').last.inner_text().strip()
    click(a,'开始第一张图')
    return 'T' if 'A 队' in first else 'CT'
def series(b):
    for bo in [3,5]:
        a=add(b);c=add(b,True)
        visit(a,'game');click(a,'好友 1v1');click(a,'BO'+str(bo));click(a,'创建好友对局')
        see(a,'好友对战');close(a)
        visit(c,'r/'+room_code(a))
        starter=match_bp(a,c,bo)
        expect(a.locator('.match-side').first).to_have_attribute('data-side',starter)
        expect(c.locator('.match-side').first).to_have_attribute('data-side',starter)
        expect(a.locator('.loadout strong')).to_have_text(['$150']*5)
        a.close();c.close()
    d=add(b)
    visit(d,'game');click(d,'CT 开局');click(d,'开始部署')
    expect(d.locator('.match-side').first).to_have_attribute('data-side','CT')
    expect(d.get_by_label('A1 武器').locator('option:checked')).to_contain_text('USP-S')
    expect(d.locator('.loadout strong')).to_have_text(['$150']*5)
    d.close()
    print('PASS BO3 and BO5 BP on desktop and mobile, selected opening side, CT solo and pistol armor')
def bp_and_board(b):
    a=add(b);c=add(b,True);v=add(b)
    visit(a,'bp')
    a.get_by_text('双机扫码').click()
    click(a,'蓝方先手')
    click(a,'创建 BP 房间')
    code=room_code(a)
    a.locator('.qr img').first.wait_for()
    captain=qr_link(a.locator('.qr').first)
    link=qr_link(a.locator('.qr').last)
    assert len(captain)>len(link)
    close(a)
    c.goto(captain);v.goto(link)
    see(c,'黄队');see(v,'只读观众')
    assert v.locator('.veto:enabled').count()==0
    snap(a,'bp-room')
    choose(a);see(c,'进行中')
    expect(c.locator('.veto.ban')).to_have_count(1)
    click(c,'申请撤回');click(a,'同意撤回')
    expect(v.locator('.veto.ban')).to_have_count(0)
    choose(a)
    c.reload();c.locator('.veto:enabled').first.wait_for()
    snap(c,'bp-phone')
    for p in [c,a,c,c,a,c,a,c]:choose(p)
    for p in [v,a,c]:see(p,'BP 完成')
    snap(a,'bp-final')
    download(a,'导出对阵图','对阵.png')
    assert v.locator('.result-line button').count()==0
    click(a,'本队战术板')
    click(c,'本队战术板')
    a.locator('.palette').wait_for();c.locator('.palette').wait_for()
    assert room_code(a)!=room_code(c)
    visit(v,'r/'+room_code(a))
    see(v,'观众 · 只读')
    assert not v.locator('.palette').count()
    canvas=a.locator('.board-svg')
    box=canvas.bounding_box()
    def spot(x,y):return {'x':box['width']*x,'y':box['height']*y}
    def mark(tool,x,y):
        click(a,tool);canvas.click(position=spot(x,y))
    mark('T 队员',.41,.58);mark('CT 队员',.18,.24)
    mark('烟雾',.3,.42);mark('闪光',.5,.5)
    click(a,'箭头')
    a.mouse.move(box['x']+box['width']*.38,box['y']+box['height']*.62)
    a.mouse.down()
    a.mouse.move(box['x']+box['width']*.22,box['y']+box['height']*.28,steps=9)
    a.mouse.up()
    mark('文字',.33,.66)
    a.locator('dialog input').fill('走小道');click(a,'确定')
    expect(v.locator('[data-index]')).to_have_count(6)
    expect(c.locator('[data-index]')).to_have_count(0)
    a.get_by_title('撤销').click();expect(v.locator('[data-index]')).to_have_count(5)
    a.get_by_title('重做').click();see(v,'走小道')
    snap(a,'board-draw')
    snap(c,'board-phone')
    click(a,'保存');a.locator('dialog input').fill('测试战术');click(a,'确定')
    download(a,'导出','战术.png')
    a.get_by_label('切换地图').select_option('Nuke');click(a,'确定')
    click(a,'下层');see(v,'斜坡底')
    a.reload();see(a,'斜坡底')
    print('PASS two captains, observer, rollback, reconnect, result export, private live boards and Nuke')
    email='player'+code.lower()+'@example.com'
    login(a,email);a.get_by_text('导入本机游客记录').click()
    a.wait_for_timeout(420)
    close(a)
    # The same email address is intentionally throttled to one OTP per 45s.
    print('Waiting for the second login window')
    v.wait_for_timeout(45100)
    # Testing OTP is only available when the site is accessed over loopback.
    visit(v,'home')
    login(v,email);click(v,'查看我的记录')
    see(v,'测试战术');see(v,'蓝队 vs 黄队')
    click(v,'打开副本');see(v,'走小道')
    print('PASS email challenge, guest import, cross-browser records and board restore')
    for p in [a,c,v]:p.close()
def offline(b):
    a=add(b,True)
    visit(a,'bp')
    a.evaluate('navigator.serviceWorker.ready.then(() => true)')
    a.context.set_offline(True);a.reload()
    click(a,'BO1');click(a,'进游戏拼刀');click(a,'开始 BP')
    for _ in range(6):choose(a)
    see(a,'待拼刀选边');snap(a,'offline-result')
    click(a,'退一步')
    a.reload()
    choose(a);see(a,'BP 完成')
    print('PASS offline same-screen BP and reload')
    a.close()
def referee(b):
    p=add(b)
    visit(p,'bp')
    p.get_by_text('裁判投屏').click()
    click(p,'BO5');click(p,'蓝方先手');click(p,'开始 BP')
    with p.expect_popup() as popup:
        click(p,'打开投屏窗口')
    projection=popup.value
    see(projection,'赛点 · 对阵大屏')
    assert projection.locator('.veto:enabled').count()==0
    for n in range(11):
        if n==9:
            see(p,'Anubis 首发阵营')
        if n==10:
            see(p,'Cache 首发阵营')
        choose(p)
    see(projection,'BP 完成')
    expect(projection.locator('.result-line')).to_have_count(5)
    assert not projection.locator('.result-line button').count()
    snap(projection,'referee-screen')
    click(p,'退一步')
    see(projection,'Cache 首发阵营')
    p.close()
    print('PASS referee display, BO5 final side choices and synced rollback')
def quiz(b):
    a=add(b);v=add(b,True)
    visit(a,'guess');a.get_by_text('每日一题').click()
    see(a,'搜索框')
    def first(p):
        p.locator('.search input').click()
        p.locator('.suggestions button').first.click()
        p.wait_for_timeout(120)
    first(a);see(a,'1 / 8')
    a.reload();see(a,'1 / 8')
    snap(a,'guess-daily')
    visit(a,'guess');a.get_by_text('无限练习').click()
    see(a,'0 / 8')
    for _ in range(8):
        if a.locator('.answer').count():break
        first(a)
    see(a,'正确答案');click(a,'再来一题');see(a,'0 / 8')
    visit(a,'guess');a.get_by_text('好友竞速').click()
    see(a,'好友对战');close(a)
    code=room_code(a)
    visit(v,'home')
    v.get_by_placeholder('输入房间码').fill(code)
    click(v,'加入房间')
    see(v,'等待房主')
    click(a,'开始竞速')
    see(v,'0 / 8');first(v)
    if not v.locator('.answer').count():see(a,'1/8')
    assert not a.locator('.guess-log span').count()
    snap(v,'guess-phone')
    for _ in range(8):
        for p in [a,v]:
            if not p.locator('.answer').count() and p.locator('.search input').count():first(p)
    see(a,'正确答案');see(v,'正确答案')
    assert a.locator('.answer h2').inner_text()==v.locator('.answer h2').inner_text()
    click(a,'返回候场');see(v,'等待房主')
    for p in [a,v]:p.close()
    print('PASS daily reload, unlimited, race hidden guesses, shared result and rematch')
def game(b):
    a=add(b);c=add(b,True)
    visit(a,'game');click(a,'好友 1v1');click(a,'标准 · 抢 13');click(a,'创建好友对局')
    see(a,'好友对战');close(a)
    visit(c,'r/'+room_code(a))
    match_bp(a,c,1)
    see(c,'防区')
    click(c,'全队推荐')
    click(a,'自定义分组')
    a.locator('.formation button').last.click()
    a.get_by_label('1 组途经点',exact=True).select_option('m')
    snap(a,'game-deploy')
    click(a,'锁定部署');click(c,'锁定部署')
    see(a,'战术卡');click(a,'1 组');click(a,'转 B')
    see(a,'1 组 · 转 B');see(c,'战术卡')
    snap(c,'game-phone')
    click(c,'爆弹')
    snap(a,'game-live')
    c.close()
    see(a,'比赛暂停')
    a.close()
    d=add(b)
    visit(d,'game');click(d,'开始部署')
    click(d,'全队推荐')
    click(d,'开始回合')
    see(d,'战术卡')
    click(d,'架枪')
    click(d,'爆弹')
    d.get_by_text('下一回合').first.wait_for(timeout=80000)
    snap(d,'game-round')
    click(d,'下一回合');see(d,'第 2 回合')
    # After saving at spawn, only the first player's flash was used.
    expect(d.locator('.loadout strong')).to_have_text(['$2,000']*5)
    expect(d.get_by_label('A1 护甲和道具')).to_have_text('无甲 · 烟')
    expect(d.get_by_label('A2 护甲和道具')).to_have_text('无甲 · 烟闪')
    click(d,'发枪')
    expect(d.get_by_label('A1 武器')).to_have_value('0')
    expect(d.get_by_label('A2 武器')).to_have_value('1')
    expect(d.locator('.loadout strong')).to_have_text(['$2,000']*5)
    click(d,'撤回发枪')
    expect(d.get_by_label('A1 武器')).to_have_value('1')
    d.get_by_label('A2 武器').select_option('0')
    click(d,'A1 护甲和道具')
    click(d,'发枪')
    d.get_by_label('A1 武器').select_option('8')
    expect(d.locator('.loadout strong')).to_have_text(['$200']+['$2,000']*4)
    click(d,'开始回合')
    expect(d.locator('.unit-gun span')).to_have_text(['Galil AR']+['P250']*4)
    d.close()
    print('PASS friend live simulation, disconnect pause, saved gear, transfer and replacement purchase')
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(args=['--no-proxy-server'])
        for case in [bp_and_board,offline,referee,quiz,series,game]:
            if os.getenv('CASE') and case.__name__ not in os.getenv('CASE').split(','):continue
            try:case(b)
            except Exception:
                print('errors',errors)
                for i,c in enumerate(b.contexts):
                    for j,p in enumerate(c.pages):
                        print(p.url,p.locator('body').inner_text()[-500:])
                        p.screenshot(path=output/('fail%d-%d.png'%(i,j)))
                raise
        b.close()
        assert not errors,errors
