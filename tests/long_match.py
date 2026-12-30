from browser import add,visit,click,room_code,see,snap,close,errors,match_bp
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--no-proxy-server'])
    a=add(b);v=add(b,True)
    visit(a,'game')
    click(a,'好友 1v1')
    click(a,'创建好友对局')
    see(a,'好友对战')
    close(a)
    visit(v,'r/'+room_code(a))
    assert match_bp(a,v,1)=='T'
    see(v,'防区')
    for rnd in range(1,14):
        see(a,'第 '+str(rnd)+' 回合')
        see(v,'第 '+str(rnd)+' 回合')
        for page in (a,v):
            side = 'T' if rnd <= 6 or rnd == 13 else 'CT'
            assert page.locator('.match-side').first.get_attribute('data-side') == side
            assert page.locator('.match-side').last.get_attribute('data-side') == ('CT' if side == 'T' else 'T')
            if rnd==1 and side=='T':
                click(page,'第二时间')
                click(page,'23 夹 A')
            click(page,'锁定部署')
        see(v,'战术卡')
        for page,team,expected in [(a,'A',side),(v,'B','CT' if side=='T' else 'T')]:
            own=page.locator(f'[data-unit^="{team}"]')
            own.first.wait_for()
            assert own.evaluate_all('(nodes,side)=>nodes.every(n=>n.dataset.side===side)',expected)
        if a.locator('.match-side').first.get_attribute('data-side')=='T':click(a,'提速')
        if rnd==1:
            v.reload()
            see(v,'战术卡')
        a.locator('.round-result').wait_for(timeout=80000)
        see(v,'回合结束' if a.locator('.match-center b').inner_text()=='回合结束' else '全场结束')
        print('Round',rnd,a.locator('.round-result h2').inner_text())
        if a.locator('.match-center b').inner_text()=='全场结束':
            break
        a.locator('.round-result .btn').click()
    for p in (a,v):
        see(p,'全场结束')
        assert max(map(int,p.locator('.match-side strong').all_inner_texts()))==7
        assert p.evaluate("JSON.parse(localStorage.getItem('mp.guest')).some(r=>r.type==='game' && r.detail.includes('抢 7'))")
    snap(a,'complete-match')
    click(a,'再赛一场')
    for p in (a,v):see(p,'好友对战 · 地图 BP')
    assert not errors,errors
    print('PASS full real-time 1v1, halftime, stored results and rematch')
    b.close()
