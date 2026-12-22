"""Simulate two Windows workstations with Chromium and loopback TLS, using fictional data."""
import app,network,time
from test_network import identity,connection
from contextlib import ExitStack
from tempfile import TemporaryDirectory
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
app.crypt=lambda data,protect:data
app.PRACTICE=False

with ExitStack() as stack:
    root=Path(stack.enter_context(TemporaryDirectory()))
    register=root/'register.sqlite'
    clinic=identity(root/'clinic','clinic')
    manager=identity(root/'manager','manager')
    def start(server):
        stack.enter_context(server)
        Thread(target=server.serve_forever,daemon=True).start()
        stack.callback(server.shutdown)
        return server
    host=start(network.Host(register,app.Handler,connection(root/'clinic','clinic',manager),0))
    local=start(app.server(register))
    local.mode='Clinic host'
    remote=start(app.server(root/'absent.sqlite'))
    remote.manager=network.Manager(connection(root/'manager','manager',clinic),host.server_port)
    browser=stack.enter_context(sync_playwright()).chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    errors=[]
    def open_window(s):
        p=browser.new_page()
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.set_default_timeout(12000)
        p.goto(s.origin+'/#'+app.TOKEN)
        p.wait_for_selector('#daily')
        return p
    a,b=open_window(local),open_window(remote)
    def wait_until(p,condition):
        for i in range(60):
            if p.evaluate(condition):return
            time.sleep(0.2)
        raise AssertionError((condition,p.inner_text('#connection'),errors))
    def click(page,label):
        page.get_by_role('button',name=label,exact=True).first.click()
    def entry(p,name,date):
        click(p,'＋ New patient')
        p.fill('[name=firstName]',name)
        p.select_option('#companyChoice','CTG')
        p.fill('[name=date]',date)
        p.fill('[name=complaint]','Example')
    assert 'Manager' in b.inner_text('#connection')
    entry(b,'Demo','2025-12-15')
    click(b,'Save visit')
    b.wait_for_selector('.documents')
    wait_until(a,'db.visits.length===1')
    a.fill('#search','Demo')
    click(a,'Demo')
    click(a,'Edit')
    a.fill('[name=complaint]','Draft')
    click(b,'Edit')
    b.fill('[name=complaint]','Correction')
    click(b,'Save visit')
    b.wait_for_selector('.documents')
    a.get_by_text('This patient changed',exact=False).wait_for()
    assert a.input_value('[name=complaint]')=='Draft'
    click(a,'Save visit')
    a.get_by_text('Another window saved',exact=False).wait_for()
    a.once('dialog',lambda d:d.accept())
    click(a,'Cancel')
    wait_until(a,"db.visits[0].complaint==='Correction'")
    click(b,'Statistics')
    click(b,'Monthly comparison')
    b.select_option('#month0','2025-11')
    b.select_option('#month1','2025-12')
    assert b.locator('#comparison tbody tr').first.locator('td').all_inner_texts()==['Total visits','0','1','+1','—']
    click(a,'Patient register')
    entry(a,'Example','2025-12-16')
    click(a,'Save visit')
    wait_until(b,"document.querySelector('#comparison tbody tr td:nth-child(3)').textContent==='2'")
    assert not remote.path.exists()
    assert not errors,errors
    browser.close()
    print('Two-way refresh, edit protection, manager access and monthly totals passed')
