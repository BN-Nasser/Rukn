import test from 'node:test';import assert from 'node:assert/strict';
import {NAMES,zakat,qadaPlan,normalizeQada,STORIES,HAJJ} from '../renderer/src/lib/suggested.js';
test('99 names unique',()=>{assert.equal(NAMES.length,99);assert.equal(new Set(NAMES).size,99)});
test('zakat nisab and 2.5%',()=>{assert.equal(zakat({cash:100000,goldPrice:1000}).due,2500);assert.equal(zakat({cash:1000,goldPrice:1000}).due,0);assert.equal(zakat({cash:90000,debts:10000,goldPrice:1000}).net,80000)});
test('qada plan',()=>{assert.deepEqual(qadaPlan({'الفجر':3,'الظهر':2},2),{total:5,days:3});assert.equal(normalizeQada({'الفجر':-2}).الفجر,0)});
test('stories and hajj content',()=>{assert.ok(STORIES.length>=9);assert.equal(HAJJ.length,11)});
