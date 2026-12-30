"""Set MP_DEMO to a local competitive .dem for a full round-trip check."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.getenv('MP_URL', 'http://127.0.0.1:4173')
folder = Path('.evidence')
folder.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(base + '/#home')
    page.locator('.feature-grid a[href="#demo"]').click()
    file = page.locator('input[type=file]')
    page.locator('.demo-drop').wait_for()
    page.screenshot(path=folder/'demo-import.png')
    file.set_input_files({'name':'bad.dem', 'mimeType':'application/octet-stream','buffer':b'not a real CS2 demo file'})
    assert '文件头' in page.get_by_role('alert').inner_text()
    # A deterministic round covers all grenade types even without a local .dem.
    effects = [dict(type=k,tick=0,end=end,point=[x,y,0]) for k,x,y,end in [
        ('smoke',512,552,500),('fire',707,651,400),('incendiary',399,306,350),
        ('he',529,453,42),('flash',557,782,42)]]
    throws = [dict(type='flash',samples=[[0,200,400,0],[4,220,410,0],[8,215,424,0]],end=10)]
    players = [dict(id=0,team=2,samples=[
        [0,500,440,0,0,100,'AK-47',['smoke','flash','flash','he','c4'],0,100,True,4,1],
        [6,510,440,0,0,21,'Smoke Grenade',['smoke','flash','he','c4'],300,62,True,5,1],
        [12,510,440,0,0,0,'AK-47',[],300,0,False]]),
        dict(id=1,team=3,samples=[[0,650,610,0,0,90,'M4A4',['smoke','flash','he','incendiary','kit'],16000,89,False,6,3],
                                  [6,650,610,0,0,90,'M4A4',[],16000,89,False]])]
    names=['今天也要和队友一起打进世界总决赛','长夜未央']
    for name,team,hp,gun,bag,cash,k,d in [
        ('晚风过长街',2,100,'AK-47',['smoke','fire'],3900,6,1),
        ('白昼流星',2,100,'Galil AR',['he','flash'],3500,5,3),
        ('等一场金色的雨',2,84,'AWP',['flash'],3800,5,1),
        ('Niko_小北',2,100,'AK-47',['smoke'],2900,0,1),
        ('山海之间',3,100,'M4A1-S',['smoke','incendiary','kit'],3950,4,1),
        ('橘子汽水',3,100,'M4A4',['he','flash'],3900,6,1),
        ('一颗闪光送你去看星星',3,100,'MP9',['flash','flash'],3500,5,3),
        ('星河',3,84,'AWP',['smoke','kit'],3800,5,1),
    ]:
        i=len(names)
        names.append(name)
        players.insert(-1,dict(id=i,team=team,samples=[[0,300+40*i,250+45*i,0,0,hp,gun,bag,cash,hp,True,k,d]]))
    for player in players:
        for sample in player['samples']:
            sample.extend([None]*(13-len(sample)))
            sample.append(player['samples'][0][6] if sample[5] else None)
    for tick, fallback in [(7, 'Glock-18'), (8, 'knife_t')]:
        sample = players[0]['samples'][1].copy()
        sample[0], sample[13] = tick, None
        sample.append(fallback)
        players[0]['samples'].insert(tick-5, sample)
    weapons = [
        'AK-47','AUG','AWP','FAMAS','G3SG1','Galil AR','M249','M4A4','MAC-10','P90','MP5-SD',
        'UMP-45','XM1014','PP-Bizon','MAG-7','Negev','Sawed-Off','MP7','MP9','Nova','SCAR-20',
        'SG 553','SSG 08','M4A1-S',
    ]
    for i,gun in enumerate(weapons):
        player=players[i%10]
        sample=player['samples'][0].copy()
        sample[0],sample[6],sample[13]=400+(i//10)*32,'knife',gun
        if i==0:
            sample[7]=['decoy']
        player['samples'].append(sample)
    replay = dict(map='Mirage',names=names,rounds=[dict(start=0,end=640,winner=2,events=[],players=players,areas=effects,throws=throws)])
    page.route('**/api/demo',lambda route: route.fulfill(json=replay),times=1)
    file.set_input_files({'name':'utility.dem','mimeType':'application/octet-stream','buffer':b'fixture'})
    radar=page.locator('.demo-radar')
    radar.wait_for()
    assert radar.locator('[data-effect] path').count()==2
    assert radar.locator('[data-effect] circle, [data-effect] polygon').count()==3
    assert float(radar.locator('[data-effect="smoke"]').get_attribute('data-radius'))==144/5
    assert radar.locator('[data-effect="smoke"] circle').count()==1
    assert radar.locator('[data-effect="fire"] polygon').count()==1
    roster=page.locator('.demo-roster button')
    assert roster.locator('.demo-slot').all_inner_texts()==list('1234567890')
    assert radar.locator('[data-slot] text').all_text_contents()==list('1234567890')
    assert all(name not in radar.text_content() for name in names)
    t6,ct5=roster.nth(5),roster.nth(4)
    assert t6.locator('.demo-nickname').inner_text()==names[0]
    assert t6.locator('.demo-kd span').all_inner_texts()==['4','1']
    assert t6.locator('img.demo-weapon').get_attribute('alt')=='AK-47'
    for w,h in [(1440,900),(1280,720),(320,600)]:
        page.set_viewport_size({'width':w,'height':h})
        page.wait_for_timeout(120)
        page.locator('.demo-roster').screenshot(path=folder/f'roster-cn-{w}.png')
        assert roster.evaluate_all("""rows=>{
          const text=rows[5].querySelector('.demo-nickname')
          const gun=rows[5].querySelector('.demo-weapon').getBoundingClientRect()
          const other=rows[6].querySelector('.demo-weapon').getBoundingClientRect()
          return text.scrollWidth>text.clientWidth && getComputedStyle(text).textOverflow==='ellipsis'
            && text.title===text.textContent && text.getBoundingClientRect().right<gun.left
            && gun.width===other.width && gun.height===other.height && gun.top<text.getBoundingClientRect().bottom
        }""")
    page.set_viewport_size({'width':1440,'height':900})
    assert t6.locator('.demo-cash').inner_text()=='$0'
    assert ct5.locator('.demo-cash').inner_text()=='$16,000'
    assert t6.locator('.demo-armor[data-helmet=true]').inner_text()=='100'
    assert ct5.locator('.demo-armor[data-helmet=false]').inner_text()=='89'
    assert t6.get_by_role('img',name='闪光弹 × 2',exact=True).inner_text()=='×2'
    assert t6.locator('[data-item=c4]').count()==1
    assert ct5.locator('[data-item=kit]').count()==1
    slider=page.get_by_label('回合进度')
    for i,key in enumerate('1234567890'):
        page.keyboard.press(key)
        assert roster.nth(i).get_attribute('aria-pressed')=='true'
        assert radar.locator(f'[data-slot="{key}"] circle[stroke=white]').count()==1
    page.keyboard.press('0')
    assert page.locator('.demo-roster button[aria-pressed=true]').count()==0
    slider.fill('12')
    assert radar.locator('[data-slot] text').all_text_contents()==list('123457890')
    assert roster.locator('.demo-slot').all_inner_texts()==list('1234567890')
    assert t6.locator('.demo-cash').inner_text()=='$300'
    assert t6.locator('.demo-armor').count()==0
    assert t6.locator('.demo-inventory').count()==0
    for tick, weapon in [('7', 'Glock-18'), ('8', 'knife_t')]:
        slider.fill(tick)
        expect(t6.locator('img.demo-weapon')).to_have_attribute('alt', weapon)
    slider.fill('6')
    assert t6.locator('.demo-armor').inner_text()=='62'
    assert t6.locator('img.demo-weapon').get_attribute('alt')=='AK-47'
    assert t6.locator('.demo-kd span').all_inner_texts()==['5','1']
    assert t6.get_by_role('img',name='闪光弹',exact=True).is_visible()
    assert ct5.locator('.demo-inventory').inner_text()=='无道具'
    assert float(radar.locator('[data-throw="flash"] circle').get_attribute('cx'))==217.5
    toggle=page.get_by_role('button',name='投掷轨迹')
    toggle.click()
    assert radar.locator('[data-throw]').count()==0
    toggle.click()
    assert radar.locator('[data-throw]').count()==1
    assert radar.locator('polyline').count()==0
    radar.screenshot(path=folder/'utility-demo.png')
    page.get_by_role('button',name='转入战术板').click()
    canvas=page.locator('.board-svg')
    canvas.wait_for(timeout=5000)
    assert canvas.locator('[data-marker=T]').count()==5
    assert canvas.locator('[data-marker=CT]').count()==5
    for team,nums in [('CT','12345'),('T','67890')]:
        assert canvas.locator(f'[data-marker={team}] > text:first-of-type').all_text_contents()==list(nums)
    assert all(name not in canvas.text_content() for name in names)
    first=canvas.locator('[data-marker=T]').first
    assert 'translate(510 440)' in first.get_attribute('transform')
    assert '21 HP' in first.locator('title').text_content()
    assert 'C4' in first.locator('title').text_content()
    assert canvas.locator('[data-effect]').count()==5
    assert '217.5' in canvas.locator('[data-marker=projectile]').get_attribute('transform')
    page.get_by_role('button',name='烟雾',exact=True).click()
    canvas.click(position={'x':90,'y':100})
    expect(canvas.locator('[data-effect=smoke]')).to_have_count(2)
    page.get_by_title('撤销',exact=True).click()
    expect(canvas.locator('[data-effect=smoke]')).to_have_count(1)
    page.get_by_title('重做',exact=True).click()
    expect(canvas.locator('[data-effect=smoke]')).to_have_count(2)
    page.get_by_role('button',name='C4',exact=True).click()
    canvas.click(position={'x':200,'y':170})
    expect(canvas.locator('[data-marker=bomb]')).to_have_count(1)
    assert 'C4' not in first.locator('title').text_content()
    page.get_by_title('撤销',exact=True).click()
    expect(first.locator('title')).to_contain_text('C4')
    page.screenshot(path=folder/'demo-board.png',full_page=True)
    page.get_by_role('button',name='返回复盘').click()
    radar.wait_for()
    assert slider.input_value()=='6'
    assert radar.locator('[data-effect=smoke]').count()==1
    print('PASS paused frame, editable board, undo and resume')
    page.get_by_label('前进 5 秒').click()
    assert radar.locator('[data-throw]').count()==0
    assert radar.locator('[data-effect]').count()==3
    models={}
    inventory={}
    for tick in range(400,480,32):
        slider.fill(str(tick))
        models.update(roster.locator('img.demo-weapon').evaluate_all("""async imgs=>{
            await Promise.all(imgs.map(img=>img.decode()))
            return imgs.map(img=>[img.alt,img.currentSrc])
        }"""))
        inventory.update(roster.locator('[data-item]').evaluate_all("""async slots=>Promise.all(slots.map(async slot=>{
            const img=slot.querySelector('.demo-item-icon')
            await img.decode()
            return [slot.dataset.item,img.src]
        }))"""))
    assert set(models)==set(weapons) and len(set(models.values()))==len(weapons), models
    assert len(set(inventory.values()))==8
    print('PASS distinct weapon thumbnails',len(models))
    page.get_by_text('关闭录像').click()
    if os.getenv('MP_DEMO'):
        file.set_input_files(os.environ['MP_DEMO'])
        page.locator('.demo-grid, [role=alert]').first.wait_for(timeout=125000)
        if page.get_by_role('alert').count():
            raise AssertionError(page.get_by_role('alert').inner_text())
        print('Rounds',page.locator('.demo-bar option').count(), 'Players', page.locator('.demo-roster button').count())
        assert page.locator('.demo-radar g title').count() > 0
        assert page.locator('.demo-roster [data-item]').count()>0
        if page.locator('.demo-bar option').count()>=3:
            page.get_by_label('选择回合').select_option('2')
            assert roster.locator('img.demo-weapon').count()>0
            page.get_by_label('回合进度').focus()
            page.keyboard.press('6')
            page.screenshot(path=folder/'demo-highlight.png')
            page.keyboard.press('6')
            page.locator('.demo-roster').screenshot(path=folder/'demo-inventory.png')
            page.screenshot(path=folder/'demo-economy.png')
            page.get_by_label('选择回合').select_option('0')
        slider = page.get_by_label('回合进度')
        start = int(slider.input_value())
        # Scan the opening like a viewer. Some recordings lack projectile samples.
        for tick in range(start, min(int(slider.get_attribute('max')), start+30*64), 64):
            slider.fill(str(tick))
            if radar.locator('[data-throw] path').evaluate_all('paths=>paths.some(p=>p.getTotalLength()>120)'):
                radar.screenshot(path=folder/'demo-flight.png')
                print('PASS recorded throw at tick',tick)
                break
        slider.fill(str(start))
        page.get_by_label('播放速度').select_option('2')
        page.get_by_label('播放', exact=True).click()
        page.wait_for_timeout(350)
        page.keyboard.press('Space')
        assert int(slider.input_value()) > start
        page.get_by_label('播放速度').select_option('1')
        if page.locator('.demo-bar option').count() > 1:
            page.get_by_label('下一回合').click()
            assert int(slider.input_value()) > start
            page.get_by_label('上一回合').click()
        page.get_by_text('全场首杀').click()
        page.locator('.demo-events button').first.click()
        page.get_by_label('暂停').click()
        assert page.locator('.demo-events .target').count()
        page.locator('.demo-roster button').first.click()
        assert page.get_by_text('个人阵亡').is_visible()
        if page.get_by_text('查看阵亡分布').count():
            page.get_by_text('查看阵亡分布').click()
            page.screenshot(path=folder/'demo-deaths.png')
            page.locator('.demo-radar g').first.click(force=True)
            page.get_by_label('暂停').click()
        page.get_by_text('本回合').click()
        page.locator('.demo-events button').first.click()
        page.get_by_label('暂停').click()
        page.get_by_label('前进 5 秒').click()
        paused=slider.input_value()
        page.get_by_role('button',name='转入战术板').click()
        canvas.wait_for(timeout=5000)
        assert canvas.locator('[data-marker=death]').count()>=1
        page.screenshot(path=folder/'demo-board-real.png',full_page=True)
        page.get_by_role('button',name='返回复盘').click()
        radar.wait_for()
        assert slider.input_value()==paused
        for w,h in [(1440,900),(1280,720),(923,800),(390,844),(320,600)]:
            page.set_viewport_size({'width':w,'height':h})
            page.wait_for_timeout(120)
            page.screenshot(path=folder/f'demo-{w}.png',full_page=True)
            assert page.evaluate('document.documentElement.scrollWidth') <= w+1
            assert page.locator('.demo-roster').evaluate('e=>e.scrollHeight<=e.clientHeight+1')
            assert roster.evaluate_all('rows=>rows.every(e=>e.scrollWidth<=e.clientWidth+1)')
        page.get_by_text('关闭录像').click()
        page.locator('.demo-drop').wait_for()
    assert not errors, errors
    browser.close()
