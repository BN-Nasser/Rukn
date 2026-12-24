/* زر التراجع جنب تفاصيل الورد (2026-12-24، طلب محمد): بعد إتمام
 * وردين ورا بعض يظهر «متبقي تراجعان»، وكل ضغطة تراجع تنقّص
 * العدد لحد ما يتعطّل عند الصفر — في الرئيسية وصفحة الورد
 * وصفحة الختمة والودجت، بنفس المكوّن. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    createPlan, completeWird, undoLastWird, flexibleWird, undoWirdLabel,
} from '../renderer/src/lib/khatmah.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-24';
const fresh = () => ({ ...createPlan({ dailyPages: 20 }), startDate: TODAY });
const ar = (n) => Number(n).toLocaleString('ar-EG');

test('dynamic label: two in a row -> تراجعان, undo -> واحد, undo -> disabled', () => {
    let p = fresh();
    assert.deepEqual(
        (({ title, detail, disabled }) => ({ title, detail, disabled }))(undoWirdLabel(flexibleWird(p, TODAY).undoable, ar)),
        { title: 'لا يوجد ورد للتراجع عنه', detail: 'أتمم وردًا أولًا وسيظهر التراجع هنا', disabled: true },
    );
    p = completeWird(p, TODAY);
    let label = undoWirdLabel(flexibleWird(p, TODAY).undoable, ar);
    assert.equal(label.title, 'تراجع عن آخر ورد');
    assert.equal(label.detail, 'متبقي تراجع واحد');
    assert.equal(label.disabled, false);

    p = completeWird(p, TODAY); // second wird in a row, same day
    label = undoWirdLabel(flexibleWird(p, TODAY).undoable, ar);
    assert.equal(label.detail, 'متبقي تراجعان');
    assert.equal(label.count, 2);
    assert.ok(label.aria.includes('متبقي تراجعان'));

    p = undoLastWird(p, TODAY); // undo the previous wird
    assert.equal(p.currentPage, 21, 'second wird back to not-completed');
    label = undoWirdLabel(flexibleWird(p, TODAY).undoable, ar);
    assert.equal(label.detail, 'متبقي تراجع واحد');
    assert.equal(label.count, 1);

    p = undoLastWird(p, TODAY); // and the one before it
    assert.equal(p.currentPage, 1);
    label = undoWirdLabel(flexibleWird(p, TODAY).undoable, ar);
    assert.equal(label.disabled, true);
    assert.equal(label.title, 'لا يوجد ورد للتراجع عنه');
});

test('label plural forms for larger stacks', () => {
    assert.equal(undoWirdLabel(3, ar).detail, `متبقي ${ar(3)} تراجعات`);
    assert.equal(undoWirdLabel(10, ar).detail, `متبقي ${ar(10)} تراجعات`);
    assert.equal(undoWirdLabel(11, ar).detail, `متبقي ${ar(11)} تراجعًا`);
    assert.equal(undoWirdLabel(-2, ar).disabled, true);
    assert.equal(undoWirdLabel(undefined, ar).disabled, true);
});

test('one shared control beside wird details on every surface, no duplicates', () => {
    const control = read('renderer/src/components/WirdUndoControl.jsx');
    assert.ok(control.includes('undoWirdLabel'), 'control uses the dynamic label');
    assert.ok(control.includes('disabled={label.disabled}'), 'disabled at zero');
    assert.ok(control.includes('aria-label={label.aria}'), 'count in accessible name');
    assert.ok(control.includes('aria-live="polite"'), 'remaining count announced');
    assert.ok(control.includes('type="button"'), 'native keyboard-operable button');
    assert.ok(control.includes('wird-undo-badge'), 'count badge');

    for (const [file, head] of [
        ['renderer/src/pages/Home.jsx', 'hkc-wird-head'],
        ['renderer/src/pages/CurrentWirdPage.jsx', 'WirdUndoControl undoable={flex.undoable}'],
        ['renderer/src/pages/KhatmahPage.jsx', 'kh-wird-head'],
        ['renderer/src/components/WidgetView.jsx', 'wg-khatma-head'],
    ]) {
        const src = read(file);
        assert.ok(src.includes("WirdUndoControl"), `${file} imports the shared control`);
        assert.ok(src.includes(head), `${file} places it beside the wird details (${head})`);
        assert.equal((src.match(/<WirdUndoControl/g) || []).length >= 1, true);
        assert.ok(!src.includes('> تراجع{'), `${file} has no old duplicate undo button`);
        assert.ok(!src.includes('>تراجع عن آخر ورد</button>'), `${file} has no old duplicate undo button`);
    }
    // Home + Khatma + widget: exactly one control each (completed
    // state shares the same head); Current Wird has hero + completed.
    assert.equal((read('renderer/src/pages/Home.jsx').match(/<WirdUndoControl/g) || []).length, 1);
    assert.equal((read('renderer/src/pages/KhatmahPage.jsx').match(/<WirdUndoControl/g) || []).length, 1);
    assert.equal((read('renderer/src/components/WidgetView.jsx').match(/<WirdUndoControl/g) || []).length, 1);
    assert.equal((read('renderer/src/pages/CurrentWirdPage.jsx').match(/<WirdUndoControl/g) || []).length, 2);

    assert.ok(read('renderer/src/pages/Home.jsx').includes("e.target.closest('button')"),
        'Enter on the undo button must not bubble into opening the khatma page');
    const css = read('renderer/src/styles/theme.css');
    for (const sel of ['.wird-undo {', '.wird-undo:disabled', '.wird-undo:focus-visible',
        '.wird-undo-badge', '.hkc-wird-head', '.kh-wird-head']) {
        assert.ok(css.includes(sel), `theme.css missing ${sel}`);
    }
    assert.ok(read('renderer/src/styles/widgets.css').includes('.wg-khatma-head'));
});
