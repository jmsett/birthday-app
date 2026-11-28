"""Real-browser regression checks. Requires Python 3, Selenium, Chrome and ChromeDriver.

python3 tests/browser_smoke.py --driver /path/to/chromedriver --chrome /path/to/chrome
"""
import argparse
import functools
import http.server
import json
import pathlib
import tempfile
import threading
import time

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait

ROOT = pathlib.Path(__file__).resolve().parent.parent
RESULTS = ROOT / 'test-results'
RESULTS.mkdir(exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        # Exercise the same subdirectory hosting used by GitHub Pages.
        if path.startswith('/birthday-app/'):
            path = path[len('/birthday-app'):]
        return super().translate_path(path)

    def log_message(self, *_):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--driver', default='chromedriver')
    parser.add_argument('--chrome')
    args = parser.parse_args()
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}/birthday-app/'
    temporary = tempfile.TemporaryDirectory(prefix='dayglow-tests-')
    options = Options()
    if args.chrome:
        options.binary_location = args.chrome
    for arg in ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage']:
        options.add_argument(arg)
    options.add_experimental_option('mobileEmulation', {'deviceMetrics': {'width': 390, 'height': 844, 'pixelRatio': 1}})
    options.add_experimental_option('prefs', {'download.default_directory': temporary.name, 'download.prompt_for_download': False})
    options.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
    browser = webdriver.Chrome(service=Service(args.driver), options=options)
    wait = WebDriverWait(browser, 15)

    def element(id):
        return browser.find_element(By.ID, id)

    def click(id):
        target = element(id)
        browser.execute_script('arguments[0].scrollIntoView({block:"center"})', target)
        target.click()

    def js(code, *values):
        return browser.execute_script(code, *values)

    def data():
        return js('return JSON.parse(localStorage.getItem("dayglow.birthdays.v1"))?.birthdays || []')

    def close_dialog():
        browser.find_element(By.CSS_SELECTOR, 'dialog[open] .close-dialog').click()

    def add(name, month, day, category='friends', year=None, note=''):
        click('add-button')
        element('person-name').send_keys(name)
        Select(element('birth-month')).select_by_value(str(month))
        Select(element('birth-day')).select_by_value(str(day))
        Select(element('relationship')).select_by_value(category)
        if year:
            element('birth-year').send_keys(str(year))
        element('person-note').send_keys(note)
        browser.find_element(By.CSS_SELECTOR, '#birthday-form [type=submit]').click()
        wait.until(lambda _: not element('editor').is_displayed())

    try:
        browser.get(base)
        wait.until(lambda _: len(browser.find_elements(By.CSS_SELECTOR, '.month')) == 12)
        assert not data()
        assert 'No birthdays saved.' in element('upcoming').text
        assert 'Birthdays' in browser.title
        assert element('main').find_element(By.TAG_NAME, 'h1').text == 'Birthdays'
        assert 'Dayglow' not in browser.find_element(By.TAG_NAME, 'body').text
        assert js('return document.documentElement.dataset.theme') == 'synthwave'
        # Chrome may offer installation immediately in automation. Consume a
        # synthetic dismissed offer to exercise the unavailable-prompt state.
        js('''
          const event=new Event('beforeinstallprompt',{cancelable:true});
          event.prompt=()=>Promise.resolve();
          event.userChoice=Promise.resolve({outcome:'dismissed'});
          window.dispatchEvent(event);
        ''')
        assert element('install-button').is_displayed()
        click('install-button')
        wait.until(lambda _: not element('install-button').is_displayed())
        click('install-help-button')
        assert element('settings-dialog').is_displayed()
        assert 'has not offered app installation' in element('install-status').text
        close_dialog()
        assert len(browser.find_elements(By.CSS_SELECTOR, '.day')) in [365, 366]
        assert js('return document.documentElement.scrollWidth <= innerWidth'), 'Mobile overflow'
        browser.save_screenshot(str(RESULTS / 'mobile-empty.png'))

        # Pure domain checks execute in the same JS engine as the app.
        checks = browser.execute_async_script('''
          const done=arguments[0]; import('./core.js').then(c=>{
            const p={id:'a',name:'Test',month:2,day:29,year:2000,category:'family',note:''};
            let invalid=false;try{c.validateRecord({...p,year:2001})}catch{invalid=true}
            let corrupt=false;try{c.validateBackup({version:2,birthdays:[]})}catch{corrupt=true}
            const utc=c.nextBirthday({...p,month:3,day:30},new Date(2026,2,28));
            const rollover=c.nextBirthday({...p,month:1,day:1},new Date(2026,11,31));
            done({leap:c.observedDate(p,2027).getDate()===28,
              leapYear:c.observedDate(p,2028).getDate()===29,invalid,corrupt,
              dst:utc.days===2,rollover:rollover.days===1,
              today:c.nextBirthday(p,new Date(2026,1,28)).days===0,
              merge:c.mergeRecords([p],[{...p,name:'Changed'}]).at(0).name==='Test'});
          }).catch(e=>done({error:String(e)}));
        ''')
        assert all(checks.values()) and 'error' not in checks, checks
        print('PASS: date, leap-year, DST, validation, merge and empty-state checks')

        add('Alex Rivera', 1, 14, 'family', 1992, 'Chocolate cake <script>window.bad=true</script>')
        add('Maya Chen', 1, 14, 'close')
        assert len(data()) == 2
        tile = browser.find_element(By.CSS_SELECTOR, '.day[data-month="1"][data-day="14"]')
        assert len(tile.find_elements(By.CSS_SELECTOR, '.tile-layer')) == 2
        tile.click()
        assert len(browser.find_elements(By.CSS_SELECTOR, '#day-people .person-card')) == 2
        assert '<script>' in element('day-people').text
        assert not js('return window.bad || false')
        browser.find_element(By.CSS_SELECTOR, '#day-people .person-card').click()
        assert element('person-name').get_attribute('value') == 'Alex Rivera'
        assert element('person-note').get_attribute('value').startswith('Chocolate cake')
        element('person-name').clear()
        element('person-name').send_keys('Alex Updated')
        browser.find_element(By.CSS_SELECTOR, '#birthday-form [type=submit]').click()
        browser.refresh()
        wait.until(lambda _: 'Alex Updated' in element('upcoming').text)
        assert data()[0]['year'] == 1992
        print('PASS: add, shared-date layers, safe notes, edit and reload persistence')

        click('people-view')
        element('search').send_keys('maya')
        assert len(browser.find_elements(By.CSS_SELECTOR, '#all-people .person-card')) == 1
        browser.find_element(By.CSS_SELECTOR, '#all-people .person-card').click()
        click('delete-button')
        click('cancel-delete')
        assert len(data()) == 2
        click('delete-button')
        click('confirm-delete')
        assert len(data()) == 1
        click('calendar-view')
        browser.find_element(By.CSS_SELECTOR, '[data-filter="family"]').click()
        assert '1 person' in element('calendar-summary').text
        browser.find_element(By.CSS_SELECTOR, '[data-filter="friends"]').click()
        assert '0 people' in element('calendar-summary').text
        browser.find_element(By.CSS_SELECTOR, '[data-filter="all"]').click()
        click('demo-button')
        assert len(browser.find_elements(By.CSS_SELECTOR, '.tile-layer')) >= 15
        assert len(data()) == 1
        browser.save_screenshot(str(RESULTS / 'mobile-demo.png'))
        click('exit-demo')
        assert len(data()) == 1
        print('PASS: search, relationship filters, confirmed deletion and isolated demo')

        click('settings-button')
        for theme in ['synthwave', 'bladerunner', 'cyberpunk']:
            browser.find_element(By.CSS_SELECTOR, f'[data-theme-id="{theme}"]').click()
            assert js('return document.documentElement.dataset.theme') == theme
            assert js('return localStorage.getItem("dayglow.theme.v1")') == theme
            browser.save_screenshot(str(RESULTS / f'theme-{theme}.png'))
        browser.find_element(By.CSS_SELECTOR, '[data-theme-id="custom"]').click()
        assert element('custom-palette').is_displayed()
        assert len(browser.find_elements(By.CSS_SELECTOR, '[data-palette-color]')) == 11
        for key, value in {'bg': '#ffffff', 'panel': '#f3f4f6', 'text': '#111111', 'family': '#12ab34'}.items():
            js('''const input=document.getElementById('palette-'+arguments[0]);
              input.value=arguments[1];input.dispatchEvent(new Event('input',{bubbles:true}));''', key, value)
        hex_field = browser.find_element(By.CSS_SELECTOR, '[data-palette-hex="friends"]')
        hex_field.clear()
        hex_field.send_keys('#0066cc')
        assert js('return document.documentElement.style.getPropertyValue("--friends")') == '#0066cc'
        assert js('return getComputedStyle(document.querySelector(".tile-layer[data-category=family]")).backgroundColor') == 'rgb(18, 171, 52)'
        assert js('return document.documentElement.style.colorScheme') == 'light'
        assert js('return document.querySelector("meta[name=theme-color]").content') == '#ffffff'
        assert js('''return [...document.querySelectorAll('.brand-mark i')].map(e=>getComputedStyle(e).backgroundColor)''') == ['rgb(242, 145, 209)', 'rgb(125, 220, 232)', 'rgb(182, 154, 250)', 'rgb(245, 160, 226)']
        close_dialog()
        browser.refresh()
        wait.until(lambda _: js('return document.documentElement.dataset.theme') == 'custom')
        assert js('return document.documentElement.style.getPropertyValue("--friends")') == '#0066cc'
        assert len(data()) == 1
        click('settings-button')
        assert element('palette-family').get_attribute('value') == '#12ab34'
        saved_colors = js('return localStorage.getItem("dayglow.custom-palette.v1")')
        js('''const input=document.querySelector('[data-palette-hex="family"]');
          input.value='#xyz';input.dispatchEvent(new Event('input',{bubbles:true}));''')
        assert js('return localStorage.getItem("dayglow.custom-palette.v1")') == saved_colors
        assert browser.find_element(By.CSS_SELECTOR, '[data-palette-hex="family"]').get_attribute('aria-invalid') == 'true'
        browser.find_element(By.CSS_SELECTOR, '[data-theme-id="cyberpunk"]').click()
        assert not element('custom-palette').is_displayed()
        assert js('return document.documentElement.style.getPropertyValue("--bg")') == ''
        browser.find_element(By.CSS_SELECTOR, '[data-theme-id="custom"]').click()
        assert element('palette-bg').get_attribute('value') == '#ffffff'
        browser.save_screenshot(str(RESULTS / 'custom-palette.png'))

        # Real storage events keep palette edits consistent across open app tabs.
        original_tab = browser.current_window_handle
        browser.switch_to.new_window('tab')
        peer_tab = browser.current_window_handle
        browser.get(base)
        wait.until(lambda _: js('return document.documentElement.dataset.theme') == 'custom')
        click('settings-button')
        js('''const input=document.getElementById('palette-friends');input.value='#334455';
          input.dispatchEvent(new Event('input',{bubbles:true}));''')
        browser.switch_to.window(original_tab)
        wait.until(lambda _: element('palette-friends').get_attribute('value') == '#334455')
        assert js('return document.documentElement.style.getPropertyValue("--friends")') == '#334455'
        browser.switch_to.window(peer_tab)
        browser.close()
        browser.switch_to.window(original_tab)
        click('reset-palette')
        assert element('palette-bg').get_attribute('value') == '#15101f'
        assert element('palette-friends').get_attribute('value') == '#7ddce8'
        browser.find_element(By.CSS_SELECTOR, '[data-theme-id="synthwave"]').click()
        assert not element('custom-palette').is_displayed()
        assert js('return document.documentElement.style.getPropertyValue("--friends")') == ''
        print('PASS: default Synthwave, custom live colors, validation, persistence, cross-tab sync and reset')
        click('export-button')
        wait.until(lambda _: list(pathlib.Path(temporary.name).glob('birthdays-backup-*.json')))
        backup = json.loads(next(pathlib.Path(temporary.name).glob('birthdays-backup-*.json')).read_text())
        assert backup['birthdays'] == data()
        incoming = {'id': 'import-test', 'name': 'Leap Friend', 'month': 2, 'day': 29, 'year': 2000, 'category': 'friends', 'note': ''}
        backup['birthdays'].append(incoming)
        import_file = pathlib.Path(temporary.name) / 'import.json'
        import_file.write_text(json.dumps(backup))
        element('import-file').send_keys(str(import_file))
        wait.until(lambda _: element('import-preview').is_displayed())
        assert '1 will be added' in element('import-description').text
        click('confirm-import')
        assert len(data()) == 2
        element('import-file').send_keys(str(import_file))
        wait.until(lambda _: element('import-preview').is_displayed())
        assert not element('confirm-import').is_enabled()
        click('cancel-import')
        import_file.write_text('{bad json')
        element('import-file').send_keys(str(import_file))
        wait.until(lambda _: 'isn’t valid JSON' in element('backup-status').text)
        assert len(data()) == 2
        close_dialog()
        print('PASS: theme persistence, real export download, validated import and duplicate protection')

        # Service worker, manifest and assets under a project path, with the network disabled.
        wait.until(lambda _: js('return Boolean(navigator.serviceWorker.controller)'))
        manifest = browser.execute_async_script('fetch("./manifest.webmanifest").then(r=>r.json()).then(arguments[0])')
        assert manifest['start_url'] == '/birthday-app/' and manifest['display'] == 'standalone'
        assert manifest['scope'] == '/birthday-app/'
        assert manifest['prefer_related_applications'] is False
        assert manifest['short_name'] == 'Birthdays'
        parsed_manifest = browser.execute_cdp_cmd('Page.getAppManifest', {})
        assert not parsed_manifest['errors'], parsed_manifest['errors']
        assert parsed_manifest['manifest']['id'] == base
        assert parsed_manifest['manifest']['startUrl'] == base
        assert parsed_manifest['manifest']['scope'] == base
        assert not browser.execute_cdp_cmd('Page.getInstallabilityErrors', {})['installabilityErrors']
        for icon in manifest['icons']:
            assert browser.execute_async_script('fetch(arguments[0]).then(r=>arguments[1](r.status))', icon['src']) == 200
        browser.execute_cdp_cmd('Network.enable', {})
        browser.execute_cdp_cmd('Network.emulateNetworkConditions', {'offline': True, 'latency': 0, 'downloadThroughput': 0, 'uploadThroughput': 0})
        browser.get(base)
        wait.until(lambda _: len(browser.find_elements(By.CSS_SELECTOR, '.month')) == 12)
        assert len(data()) == 2
        add('Offline Person', 7, 22)
        assert len(data()) == 3
        browser.execute_cdp_cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})
        print('PASS: project-path PWA assets, offline reload and offline birthday creation')

        # A failed native prompt must surface instructions, not an unhandled rejection.
        js('''
          const event=new Event('beforeinstallprompt',{cancelable:true});
          event.prompt=()=>Promise.reject(new Error('Installation unavailable'));
          window.dispatchEvent(event);
        ''')
        assert element('install-button').is_displayed()
        assert not element('install-help-button').is_displayed()
        click('install-button')
        wait.until(lambda _: element('settings-dialog').is_displayed())
        assert 'Installation could not start' in element('install-status').text
        assert element('install-button').is_enabled()
        assert not element('install-button').is_displayed()
        assert element('install-help-button').is_displayed()
        close_dialog()
        js('''
          const event=new Event('beforeinstallprompt',{cancelable:true});
          event.prompt=()=>Promise.resolve();
          event.userChoice=Promise.resolve({outcome:'accepted'});
          window.dispatchEvent(event);
        ''')
        click('install-button')
        wait.until(lambda _: 'Installation requested' in element('toast').text)
        assert element('install-button').is_enabled()
        assert not element('install-button').is_displayed()
        js('window.dispatchEvent(new Event("appinstalled"))')
        assert not element('install-button').is_displayed()
        assert not element('install-help-button').is_displayed()
        print('PASS: native-install readiness, failure, dismissal, acceptance and installed states')

        # Simulate quota exhaustion without destroying the existing collection.
        js('window.originalSet=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException("Full","QuotaExceededError")}')
        click('add-button')
        element('person-name').send_keys('Must not be lost silently')
        browser.find_element(By.CSS_SELECTOR, '#birthday-form [type=submit]').click()
        assert element('editor').is_displayed()
        assert 'Couldn’t save' in element('toast').text
        assert len(data()) == 3
        js('Storage.prototype.setItem=window.originalSet')
        close_dialog()
        js('localStorage.setItem("dayglow.birthdays.v1","{damaged")')
        browser.refresh()
        wait.until(lambda _: 'couldn’t be read' in element('notice').text)
        click('add-button')
        assert element('settings-dialog').is_displayed()
        assert js('return localStorage.getItem("dayglow.birthdays.v1")') == '{damaged'
        click('reset-storage')
        assert js('return localStorage.getItem("dayglow.birthdays.v1")') == '{damaged'
        click('recovery-export')
        wait.until(lambda _: (pathlib.Path(temporary.name) / 'birthdays-recovery.json').exists())
        assert (pathlib.Path(temporary.name) / 'birthdays-recovery.json').read_text() == '{damaged'
        click('reset-storage')
        assert not data()
        close_dialog()
        print('PASS: failed-save handling and non-destructive recovery of corrupt storage')

        # Three birthdays in a cell beside other birthdays exercise stack spacing,
        # including a partner on the back sheet and at the edge of a row.
        fixture = [
            {'id': str(i), 'name': f'Layout person {i}', 'month': 1, 'day': day,
             'year': None, 'category': category, 'note': ''}
            for i, (day, category) in enumerate([
                (1, 'family'), (1, 'close'), (1, 'partner'),
                (2, 'friends'), (7, 'partner'), (8, 'family'),
            ])
        ]
        js('localStorage.setItem("dayglow.birthdays.v1",JSON.stringify(arguments[0]))',
           {'version': 1, 'birthdays': fixture})
        browser.refresh()
        wait.until(lambda _: len(browser.find_elements(By.CSS_SELECTOR, '.tile-layer')) == 6)
        assert js('''return [...document.querySelectorAll('.tile-layer[data-category="partner"]')]
          .every(layer=>getComputedStyle(layer).boxShadow==='none')''')
        assert js('''return [...document.querySelectorAll('.avatar[data-category="partner"]')]
          .every(avatar=>getComputedStyle(avatar).boxShadow==='none')''')
        assert js('''return [...document.querySelectorAll('.tile-layer[data-category="family"]')]
          .every(layer=>getComputedStyle(layer).boxShadow==='none')''')
        for width in [320, 360, 390, 768, 1440]:
            browser.execute_cdp_cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': width < 600})
            assert js('return document.documentElement.scrollWidth <= innerWidth'), f'Overflow at {width}px'
            assert js('''return [...document.querySelectorAll('.month')].every(month=>{
              const first=month.querySelector('.day').getBoundingClientRect();
              const heading=month.querySelector('.month-heading').getBoundingClientRect();
              const grid=month.querySelector('.month-grid').getBoundingClientRect();
              return Math.abs(first.x-heading.x)<1 && grid.right<=month.getBoundingClientRect().right+1 &&
                [...month.querySelectorAll('.day')].filter(day=>(Number(day.dataset.day)-1)%7===0)
                  .every(day=>Math.abs(day.getBoundingClientRect().x-first.x)<1);
            })'''), f'Month rows must align left at {width}px'
            assert js('''return [...document.querySelectorAll('.tile-layer')].every(layer=>{
              const tile=layer.getBoundingClientRect(),slot=layer.closest('.day').getBoundingClientRect();
              return tile.left>=slot.left+1 && tile.top>=slot.top+1 &&
                tile.right<=slot.right-1 && tile.bottom<=slot.bottom-1;
            })'''), f'Birthday stack crosses its reserved square at {width}px'
            if width <= 640:
                assert js('''return [...document.querySelectorAll('.month')].every(month=>{
                  const grid=month.querySelector('.month-grid').getBoundingClientRect();
                  const first=month.querySelector('.day').getBoundingClientRect();
                  const seventh=month.querySelector('[data-day="7"]').getBoundingClientRect();
                  const eighth=month.querySelector('[data-day="8"]').getBoundingClientRect();
                  return grid.width<=month.getBoundingClientRect().width+1 &&
                    first.width<20 && Math.abs(first.width-first.height)<1 &&
                    getComputedStyle(month.querySelector('.month-grid')).gridTemplateRows.split(' ').length===5 &&
                    Math.abs(first.y-seventh.y)<1 && eighth.y>first.bottom;
                })'''), f'Compact months must retain seven squares per line and five rows at {width}px'
                assert js('''return getComputedStyle(document.getElementById('year-grid'))
                  .gridTemplateColumns.split(' ').length''') == (2 if width < 360 else 3), f'Month overview columns at {width}px'
            if width == 390:
                js('window.scrollTo(0,0)')
                browser.save_screenshot(str(RESULTS / 'mobile-stacks.png'))
        click('demo-button')
        browser.save_screenshot(str(RESULTS / 'desktop-demo.png'))
        errors = [line for line in browser.get_log('browser') if line['level'] == 'SEVERE' and 'ERR_INTERNET_DISCONNECTED' not in line['message']]
        assert not errors, errors
        print('PASS: 320–1440px responsive layouts and no browser console errors')
        print(f'All browser checks passed. Screenshots: {RESULTS}')
    finally:
        browser.quit()
        server.shutdown()
        temporary.cleanup()


if __name__ == '__main__':
    main()
