import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createEmptyBudget,createSection,createItem,parseMoney,getBudgetTotals,serialiseBudget,parseBudgetBackup} from '../src/budget.js';

test('latest edited amounts survive a backup JSON round trip', () => {
  const budget=createEmptyBudget();
  const first=createSection('Paycheck A',parseMoney('17,750').cents);
  first.items.push(createItem('Gift',parseMoney('5,000').cents));
  first.items.push(createItem('Rent',parseMoney('7,000').cents));
  budget.sections.push(first);
  // Edit amounts after the original section was created.
  first.items[1].amount=parseMoney('7,250.50').cents;
  first.items[0].name='Updated gift';
  const second=createSection('Paycheck B',parseMoney('10,550').cents);
  second.items.push(createItem('Expenses',parseMoney('3,500').cents));
  budget.sections.push(second);
  const data=serialiseBudget(budget);
  const restored=parseBudgetBackup(data);
  assert.equal(restored.sections.length,2);
  assert.equal(restored.sections[0].items[1].amount,725050);
  assert.equal(restored.sections[0].items[0].name,'Updated gift');
  assert.deepEqual(getBudgetTotals(restored.sections),getBudgetTotals(budget.sections));
});

test('backup UI explicitly persists a device snapshot and offers external JSON recovery',async()=>{
  const app=await readFile(new URL('../src/app.js',import.meta.url),'utf8');
  assert.match(app,/const BACKUP_KEY = 'zukicalc\.backup\.v1'/);
  assert.match(app,/localStorage\.setItem\(BACKUP_KEY,payload\)/);
  assert.match(app,/const payload=serialiseBudget\(budget\)/);
  assert.match(app,/const saved=readSavedBackup\(\)/);
  assert.match(app,/offerImport\(saved\)/);
  assert.match(app,/downloadFile\(payload,filename\)/);
  assert.match(app,/navigator\.clipboard\.writeText\(payload\)/);
  assert.doesNotMatch(app,/Backup downloaded\. Import it on any device/);
});
