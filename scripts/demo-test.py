"""Exercise the disposable Docker service only. Requires Chrome and Playwright."""
from playwright.sync_api import sync_playwright, expect
from uuid import uuid4

BASE = 'http://127.0.0.1:10000'
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    page = browser.new_page(base_url=BASE)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def click(label):
        page.get_by_role('button', name=label, exact=True).click()

    def visible(text):
        expect(page.get_by_text(text, exact=True).first).to_be_visible()

    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    try:
        page.goto('/')
        fits()
        page.get_by_role('button', name='Enter as patient').click()
        visible('Welcome, Maya.')
        page.get_by_role('button', name='Book appointment').first.click()
        click('10:00 AM')
        click('Reserve for 10 minutes')
        click('Simulate decline')
        expect(page.get_by_role('alert')).to_contain_text('Payment declined')
        click('Simulate success')
        visible('Appointment confirmed. Simulated payment successful.')
        click('Payments')
        visible('succeeded')
        page.reload()
        visible('Confirmed')
        page.set_viewport_size({'width': 375, 'height': 812})
        fits()
        click('Doctor portal')
        visible('Maya Khan')
        fits()
        click('Availability')
        click('Add slot')
        click('Publish slot')
        visible('Slot published. Patients can now book this time.')
        visible('8:00 AM')
        fits()
        page.get_by_label('Doctor account').select_option(index=1)
        click('Appointments')
        visible('No appointments here yet.')
        click('Patient portal')
        click('Cancel')
        click('Yes, cancel visit')
        visible('Visit cancelled. The slot is available again.')
        page.get_by_role('button', name='Book appointment').first.click()
        visible('8:00 AM')
        visible('10:00 AM')
        fits()
        click('Close')
        click('End session')
        expect(page.get_by_role('button', name='Enter as patient')).to_be_visible()
        assert not errors, errors

        client = pw.request.new_context(base_url=BASE)
        def session():
            key = client.post('/api/session', data={}).json()['key']
            return {'X-Workspace': key, 'X-Portal': 'patient'}
        first, other = session(), session()
        def dashboard(headers):
            return client.get('/api/dashboard', headers=headers).json()
        board = dashboard(first)
        slot = next(s for s in board['slots'] if s['status'] == 'available')
        def hold(headers):
            return client.post('/api/bookings/hold', headers=headers, data={'slotId': slot['_id']})
        physician = {**first, 'X-Portal': 'doctor', 'X-Doctor': slot['doctorId']}
        assert hold(physician).status == 403
        assert hold({**other, 'Idempotency-Key': str(uuid4())}).status == 404
        assert client.post('/api/slots', headers=first, data={}).status == 403
        headers = {**first, 'Idempotency-Key': str(uuid4())}
        one = hold(headers)
        assert one.status == 201
        assert hold(headers).json() == one.json()
        assert hold({**first, 'Idempotency-Key': str(uuid4())}).status == 409
        assert not dashboard(other)['appointments']
        assert client.post('/api/payments/simulate', headers=other,
            data={'appointmentId':one.json()['appointment']['_id'],'outcome':'approve'}).status == 409
        print('Desktop, mobile, decline/retry, booking, doctor schedule, isolation, replay and cancellation passed')
    except Exception:
        print(page.locator('body').inner_text()[:1200], errors)
        raise
    finally:
        browser.close()

