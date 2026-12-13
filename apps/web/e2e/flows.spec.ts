import { expect, test, type Page } from '@playwright/test';

const API = 'http://localhost:8787';
const RAMESH_ID = 'b0000000-0000-4000-8000-000000000001';
const BABY_ID = 'b0000000-0000-4000-8000-000000000005';
const RAMESH = 'Ramesh, age 48, smokes bidi daily, waist 92 cm, no cough or fever, mother had diabetes.';
const NEWBORN_MR = 'बाळाचे पाय थंड लागतात, नीट दूध ओढत नाही';

/** Speaks into the app's scripted recogniser once it is listening. */
async function say(page: Page, text: string) {
  await page.waitForSelector('body[data-listening="true"]');
  await page.evaluate((t) => (window as unknown as { __ashaTest: { say(t: string): void } }).__ashaTest.say(t), text);
}

async function login(page: Page) {
  await page.goto('/?fake=1');
  await page.getByTestId('lang-mr').click();
  await page.getByTestId('phone').fill('9800000001');
  await page.getByTestId('send-otp').click();
  await page.getByTestId('otp').fill('123456');
  await page.getByTestId('verify-otp').click();
  await expect(page.getByTestId(`due-${RAMESH_ID}`)).toBeVisible();
}

const state = async (page: Page) => (await page.request.get(`${API}/dev/state`)).json();
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __ashaTest: { spoken: { gloss: string }[] } }).__ashaTest.spoken.map((s) => s.gloss));

test('CBAC by voice: live chips, name match, forced re-ask, correction, submit', async ({ page }) => {
  await login(page);
  const before = (await state(page)).cbac.length;
  await page.getByTestId('mic').click();
  await say(page, RAMESH);
  await expect(page.getByTestId('chip-age')).toHaveAttribute('data-on', 'true');
  await expect(page.getByTestId('chip-tobacco')).toHaveAttribute('data-on', 'true');
  await expect(page.getByTestId('chip-alcoholDaily')).toHaveAttribute('data-on', 'false');

  // Unknown name → 3 closest households by sound.
  await expect(page.locator('[data-testid^="match-"]')).toHaveCount(3);
  await page.getByTestId(`match-${RAMESH_ID}`).click();

  // Missing fields are asked aloud, one at a time, in Marathi with the English gloss.
  await expect(page.getByTestId('question-missing-alcoholDaily')).toContainText('Ramesh रोज दारू पितात का?');
  await expect(page.getByTestId('question-missing-alcoholDaily')).toContainText('Does Ramesh drink alcohol daily?');
  await say(page, 'नाही');
  await expect(page.getByTestId('question-missing-exercise150')).toBeVisible();
  await say(page, 'नाही');

  // Read-back with the score card; a spoken correction changes only that field.
  await expect(page.getByTestId('score')).toHaveText('7');
  await expect(page.getByTestId('refer-card')).toContainText('Refer for NCD screening');
  await expect(page.getByTestId('val-waistCm')).toHaveText('92 सेमी');
  await say(page, 'waist is 94');
  await expect(page.getByTestId('val-waistCm')).toHaveText('94 सेमी');
  await expect(page.getByTestId('val-age')).toHaveText('48 वर्षे');
  await say(page, 'बरोबर');

  await expect(page.getByTestId('flash')).toContainText('Submitted');
  await expect(page.getByTestId(`due-${RAMESH_ID}`)).toHaveAttribute('data-status', 'submitted');
  const s = await state(page);
  expect(s.cbac.length).toBe(before + 1);
  const form = s.cbac.at(-1);
  expect(form.score).toBe(7);
  expect(form.fields.waistCm).toMatchObject({ value: 94, edits: [{ from: 92, to: 94, via: 'voice' }] });
  expect(form.fields.alcoholDaily).toMatchObject({ value: false, sourceText: 'नाही', confidence: 1 });
  expect(form.fields.sex).toMatchObject({ value: 'male', confidence: 1 });
  const said = await spoken(page);
  expect(said).toContain('Does Ramesh drink alcohol daily?');
  expect(said.some((g) => g.startsWith('Ramesh Patil. Age: 48 years.') && g.includes('Score 7. Refer for NCD screening'))).toBe(true);
});

test('Explain: heard / confidence / rule under each field, the score line by line, and newborn signs', async ({ page }) => {
  await login(page);
  await page.getByTestId('mic').click();
  await say(page, RAMESH);
  await page.getByTestId(`match-${RAMESH_ID}`).click();
  await say(page, 'नाही');
  await expect(page.getByTestId('question-missing-exercise150')).toBeVisible();

  // Off by default; on, the question being asked shows why.
  await expect(page.getByTestId('explain-exercise150')).toHaveCount(0);
  await page.getByTestId('explain-toggle').click();
  await expect(page.getByTestId('explain-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('explain-exercise150')).toContainText('rule: asked: not in her speech');
  await say(page, 'नाही');

  await expect(page.getByTestId('score')).toHaveText('7');
  const lines = page.getByTestId('explain-score');
  for (const l of ['Age 40–49+1', 'Tobacco daily+2', 'No daily alcohol+0', 'Waist 92 cm (male: 91–100 cm)+1', 'Exercise under 150 min/week+1', 'Family history+2'])
    await expect(lines).toContainText(l);
  await expect(lines).toContainText('Total 7 vs threshold 4refer (over 4)');
  await expect(page.getByTestId('explain-age')).toContainText('rule: range ok');
  await expect(page.getByTestId('explain-age')).toContainText(/confidence: \d\.\d\d/);
  await expect(page.getByTestId('explain-tobacco')).toContainText('rule: phrase-list match');
  await expect(page.getByTestId('explain-sex')).toContainText('rule: from her list');
  await expect(page.getByTestId('explain-alcoholDaily')).toContainText('heard: “नाही”');
  await expect(page.getByTestId('explain-alcoholDaily')).toContainText('rule: asked: answered by voice');

  // A spoken correction is labelled as such.
  await say(page, 'waist is 94');
  await expect(page.getByTestId('val-waistCm')).toHaveText('94 सेमी');
  await expect(page.getByTestId('explain-waistCm')).toContainText('rule: corrected by voice');

  // Newborn: which matcher found each sign, and how sure it was.
  await page.goto('/?fake=1');
  await page.getByTestId(`due-${BABY_ID}`).click();
  await page.getByTestId('mic').click();
  await say(page, NEWBORN_MR);
  await expect(page.getByTestId('danger-cold')).toBeVisible();
  await page.getByTestId('explain-toggle').click();
  await expect(page.getByTestId('explain-cold')).toContainText('heard: “बाळाचे पाय थंड लागतात”');
  await expect(page.getByTestId('explain-cold')).toContainText('confidence: 0.90');
  await expect(page.getByTestId('explain-cold')).toContainText('rule: phrase-list match');
});

test('correction: saying just "दुरुस्ती" asks what to change; a correction that changes nothing says so', async ({ page }) => {
  await login(page);
  await page.getByTestId('mic').click();
  await say(page, RAMESH);
  await page.getByTestId(`match-${RAMESH_ID}`).click();
  await say(page, 'नाही');
  await expect(page.getByTestId('question-missing-exercise150')).toBeVisible();
  await say(page, 'नाही');
  await expect(page.getByTestId('val-waistCm')).toHaveText('92 सेमी');

  await say(page, 'दुरुस्ती');
  await expect(page.getByTestId('what-to-change')).toContainText('What should I change?');
  await say(page, 'hello there');
  await expect(page.getByTestId('what-to-change')).toContainText('I did not hear a change.');
  await say(page, 'waist is 94');
  await expect(page.getByTestId('val-waistCm')).toHaveText('94 सेमी');
  await expect(page.getByTestId('what-to-change')).toHaveCount(0);

  // The button asks the same question aloud, with the mic showing.
  await page.getByTestId('speak-correction').click();
  await expect(page.getByTestId('what-to-change')).toContainText('What should I change?');
  await expect(page.getByTestId('what-to-change').getByTestId('waveform')).toBeVisible();
  await say(page, 'बरोबर');
  await expect(page.getByTestId('flash')).toContainText('Submitted');
});

test('yes/no questions take natural answers: the verb said back ("पितात") is a yes', async ({ page }) => {
  await login(page);
  await page.getByTestId('mic').click();
  await say(page, RAMESH);
  await page.getByTestId(`match-${RAMESH_ID}`).click();
  await expect(page.getByTestId('question-missing-alcoholDaily')).toContainText('Ramesh रोज दारू पितात का?');
  await say(page, 'पितात');
  await expect(page.getByTestId('question-missing-exercise150')).toBeVisible();
  await say(page, 'नाही');
  // 7 as in the main flow, +1 for daily alcohol.
  await expect(page.getByTestId('score')).toHaveText('8');
});

test('noise: low confidence asks to repeat, then tap choices after two failures', async ({ page }) => {
  await login(page);
  await page.getByTestId(`due-${RAMESH_ID}`).click();
  await page.waitForSelector('body[data-listening="true"]');
  await page.evaluate(() => (window as unknown as { __ashaTest: { say(t: string, o: object): void } }).__ashaTest.say('ra... mesh', { confidence: 0.3 }));
  await expect.poll(() => spoken(page)).toContain('Too much noise, please move closer and repeat.');
  await page.waitForSelector('body[data-listening="true"]');
  await page.evaluate(() => (window as unknown as { __ashaTest: { say(t: string, o: object): void } }).__ashaTest.say('...', { confidence: 0 }));
  // Large tap choices for every field; sex comes from the record, age first.
  await expect(page.getByTestId('question-missing-age')).toBeVisible();
  await expect(page.getByTestId('numpad')).toBeVisible();
  await page.getByTestId('pad-2').click();
  await page.getByTestId('pad-5').click();
  await page.getByTestId('pad-ok').click();
  // 25 is out of range (30–110): re-asked with the heard value.
  await expect(page.getByTestId('question-outOfRange-age')).toContainText('I heard 25');
});

test('newborn visit: danger cards in her words, Alert ANM, save', async ({ page }) => {
  await login(page);
  await page.getByTestId(`due-${BABY_ID}`).click();
  await expect(page.getByTestId('day-3')).toHaveAttribute('aria-current', 'date');
  await page.getByTestId('mic').click();
  await say(page, NEWBORN_MR);

  await expect(page.getByTestId('danger-cold')).toContainText('“बाळाचे पाय थंड लागतात”');
  await expect(page.getByTestId('danger-notFeeding')).toContainText('“नीट दूध ओढत नाही”');
  await expect(page.getByTestId('unmentioned')).toContainText('Breathing');
  await expect(page.getByTestId('unmentioned')).toContainText('Cord');
  await expect.poll(() => spoken(page)).toContain('Danger signs: Not feeding well, Cold to touch. Not checked: Breathing, Cord.');

  await page.getByTestId('alert-anm').click();
  await expect(page.getByTestId('anm-alerted')).toContainText('ANM alerted');
  const s1 = await state(page);
  expect(s1.alerts.at(-1)).toMatchObject({ status: 'sent' });
  expect(s1.alerts.at(-1).smsText).toContain('Not feeding well, Cold to touch');
  expect(s1.alerts.at(-1).smsText).toMatch(/Listen: http:\/\/localhost:8787\/dev\/storage\/.+\.webm\?exp=/);
  expect(s1.alerts.at(-1).smsText).not.toContain('Lata');

  await page.getByTestId('save-visit').click();
  await expect(page.getByTestId('flash')).toContainText('Submitted');
  await expect(page.getByTestId(`due-${BABY_ID}`)).toHaveAttribute('data-status', 'submitted');
  const s2 = await state(page);
  expect(s2.visits.at(-1)).toMatchObject({ visitDay: 3, dangerSigns: [{ sign: 'notFeeding', confirmed: true }, { sign: 'cold', confirmed: true }] });
});

test('offline CBAC saves on the phone and syncs once, even when a response is lost', async ({ page, context }) => {
  await login(page);
  const before = (await state(page)).cbac.length;
  await context.setOffline(true);
  await page.getByTestId(`due-${RAMESH_ID}`).click();
  await say(page, RAMESH);
  // Offline: scored on the phone with the same rules; missing fields by tap.
  await expect(page.getByTestId('question-missing-alcoholDaily')).toBeVisible();
  await page.getByTestId('ans-no').click();
  await expect(page.getByTestId('question-missing-exercise150')).toBeVisible();
  await page.getByTestId('ans-no').click();
  await expect(page.getByTestId('score')).toHaveText('7');
  await page.getByTestId('submit').click();
  await expect(page.getByTestId('flash')).toContainText('Saved on phone');
  await expect(page.getByTestId(`due-${RAMESH_ID}`)).toHaveAttribute('data-status', 'saved');
  expect((await state(page)).cbac.length).toBe(before);

  // The stored record is encrypted at rest.
  const raw = await page.evaluate(() => new Promise<string>((resolve) => {
    const r = indexedDB.open('asha-vaani');
    r.onsuccess = () => {
      const g = r.result.transaction('outbox').objectStore('outbox').getAll();
      g.onsuccess = () => resolve(JSON.stringify(g.result.map((x: { payload: { data: ArrayBuffer } }) => new TextDecoder().decode(x.payload.data))));
    };
  }));
  expect(raw).not.toContain('Ramesh');
  expect(raw).not.toContain('bidi');

  // First sync: the server saves the form but the response never reaches the phone.
  let lost = false;
  await page.route(`${API}/cbac`, async (route) => {
    if (!lost && route.request().method() === 'POST') {
      lost = true;
      await route.fetch();
      return route.abort('connectionreset');
    }
    return route.continue();
  });
  await context.setOffline(false);
  await expect.poll(async () => (await state(page)).cbac.length).toBe(before + 1);
  expect(lost).toBe(true);
  // Next trigger retries with the same Idempotency-Key: replayed, not duplicated.
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId(`due-${RAMESH_ID}`)).toHaveAttribute('data-status', 'submitted', { timeout: 15_000 });
  const s = await state(page);
  expect(s.cbac.length).toBe(before + 1);
  expect(s.cbac.at(-1)).toMatchObject({ offline: true, score: 7 });
  await page.reload();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(1000);
  expect((await state(page)).cbac.length).toBe(before + 1);
});

const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.parse(istToday()) - n * 86_400_000).toISOString().slice(0, 10);

test('CBAC for someone not on her list: sound-alikes plus "New person", "नवीन" by voice, sex asked, registered before the form', async ({ page }) => {
  await login(page);
  const before = await state(page);
  await page.getByTestId('mic').click();
  await say(page, 'Suresh Gaikwad, age 52, smokes bidi daily, waist 95 cm, no cough or fever, father had diabetes.');

  // Sound-alikes from her list as tap cards, plus a "New person" card, and the question asked aloud.
  await expect(page.getByTestId('new-person')).toContainText('New person: Suresh Gaikwad');
  await expect(page.locator('[data-testid^="match-"]').first()).toBeVisible();
  await expect.poll(() => spoken(page)).toContainEqual(expect.stringMatching(/from your list, or a new person\?$/));
  await say(page, 'नवीन');

  // The name is read back before registering; "बरोबर" keeps it.
  await expect(page.getByTestId('new-name')).toContainText('New person: Suresh Gaikwad');
  await expect(page.getByTestId('person-name')).toHaveValue('Suresh Gaikwad');
  await say(page, 'बरोबर');

  // Sex was not in the speech: asked aloud before registering.
  await expect(page.getByTestId('new-sex')).toContainText('Is Suresh Gaikwad a man or a woman?');
  await say(page, 'पुरुष');
  await expect(page.getByTestId('question-missing-alcoholDaily')).toBeVisible();
  await say(page, 'नाही');
  await say(page, 'नाही');
  await expect(page.getByTestId('val-sex')).toHaveText('पुरुष');
  await say(page, 'बरोबर');
  await expect(page.getByTestId('flash')).toContainText('Submitted');

  const s = await state(page);
  const added = s.beneficiaries.filter((b: { id: string }) => !before.beneficiaries.some((x: { id: string }) => x.id === b.id));
  expect(added).toEqual([expect.objectContaining({ name: 'Suresh Gaikwad', sex: 'male', dob: `${Number(istToday().slice(0, 4)) - 52}${istToday().slice(4)}` })]);
  expect(s.cbac.at(-1).beneficiaryId).toBe(added[0].id);
});

test('new person whose name was misheard: "okay" is never a name; she says the name and confirms it', async ({ page }) => {
  await login(page);
  await page.getByTestId('mic').click();
  await say(page, 'Okay. Age 45, waist 90 cm, no cough or fever.');

  // Either straight to registering (nobody sounds like "okay") or via the "New person" card.
  const newName = page.getByTestId('new-name');
  await expect(newName.or(page.getByTestId('new-person'))).toBeVisible();
  if (await page.getByTestId('new-person').isVisible()) {
    await expect(page.getByTestId('new-person')).toContainText('New person');
    await page.getByTestId('new-person').click();
  }
  await expect(newName).toContainText("What is this person's name?");
  await say(page, 'राजेश काळे');
  await expect(newName).toContainText('New person: राजेश काळे');
  await say(page, 'बरोबर');
  await page.getByTestId('ans-male').click();
  await expect(page.locator('.top .badge')).toHaveText('राजेश काळे');
  await expect(page.locator('[data-testid^="question-"]')).toBeVisible();
});

test('newborn tile: "New baby" by voice asks mother\'s name, birth date and sex, then the visit continues', async ({ page }) => {
  await login(page);
  await page.getByTestId('tile-newborn').click();
  await expect(page.getByTestId(`pick-${BABY_ID}`)).toBeVisible();
  await expect(page.getByTestId('pick-new')).toContainText('New baby');
  await say(page, 'नवीन');

  await expect(page.getByTestId('new-baby-mother')).toContainText("What is the mother's name?");
  // Misheard first: she says the name again, then confirms the read-back.
  await say(page, 'आईचे नाव सुनिता');
  await expect(page.getByTestId('new-baby-mother')).toContainText("Mother's name: सुनिता");
  await say(page, 'सुनीता जाधव');
  await expect(page.getByTestId('new-baby-mother')).toContainText("Mother's name: सुनीता जाधव");
  await say(page, 'बरोबर');
  await expect(page.getByTestId('new-baby-dob')).toBeVisible();
  await say(page, '३ दिवसांपूर्वी');
  await expect(page.getByTestId('new-baby-sex')).toBeVisible();
  await say(page, 'मुलगी');

  // The visit screen for the new baby, on the right HBNC day.
  await expect(page.getByTestId('day-3')).toHaveAttribute('aria-current', 'date');
  const baby = (await state(page)).beneficiaries.find((b: { name: string }) => b.name === 'Baby of सुनीता जाधव');
  expect(baby).toMatchObject({ sex: 'female', dob: daysAgo(3) });
  await page.getByTestId('mic').click();
  await say(page, NEWBORN_MR);
  await page.getByTestId('save-visit').click();
  await expect(page.getByTestId('flash')).toContainText('Submitted');
  expect((await state(page)).visits.at(-1).beneficiaryId).toBe(baby.id);
});

test('offline new baby: registered on the phone by tap, synced before its visit when back online', async ({ page, context }) => {
  await login(page);
  const before = await state(page);
  await context.setOffline(true);
  await page.getByTestId('tile-newborn').click();
  await page.getByTestId('pick-new').click();
  await page.getByTestId('mother-name').fill('Rekha Pawar');
  await page.getByTestId('mother-next').click();
  await page.getByTestId('dob-today').click();
  await page.getByTestId('baby-male').click();
  await expect(page.getByTestId('day-1')).toHaveAttribute('aria-current', 'date');
  await page.getByTestId('mic').click();
  await say(page, NEWBORN_MR);
  await page.getByTestId('save-visit').click();
  await expect(page.getByTestId('flash')).toContainText('Saved on phone');
  expect((await state(page)).beneficiaries.length).toBe(before.beneficiaries.length);

  await context.setOffline(false);
  await expect.poll(async () => (await state(page)).visits.length).toBe(before.visits.length + 1);
  const s = await state(page);
  const baby = s.beneficiaries.find((b: { name: string }) => b.name === 'Baby of Rekha Pawar');
  expect(baby).toMatchObject({ sex: 'male', dob: istToday() });
  expect(s.visits.at(-1).beneficiaryId).toBe(baby.id);
});

test('mixed language: Hindi speech with a Marathi setting asks once to switch, then listens in Hindi', async ({ page }) => {
  await login(page);
  await page.getByTestId(`due-${RAMESH_ID}`).click();
  await say(page, 'रमेश की उम्र 48 है, रोज़ शराब पीता है');
  await expect(page.getByTestId('prompt').filter({ hasText: 'Switch to Hindi?' })).toContainText('हिंदी मध्ये बदलायचे का?');
  await page.getByTestId('switch-yes').click();
  // Recognition restarts in Hindi; labels follow.
  await say(page, 'रमेश की उम्र 48 है, रोज़ शराब पीता है, कमर 92, बीड़ी कभी नहीं');
  await expect(page.getByTestId('question-missing-exercise150')).toContainText('क्या Ramesh हफ़्ते में');
  expect(await page.evaluate(() => localStorage.getItem('asha.lang'))).toBe('"hi"');
  await page.evaluate(() => localStorage.setItem('asha.lang', '"mr"'));
});

test('API slower than 8 s: keeps the recording, offers Retry and typing', async ({ page }) => {
  test.setTimeout(40_000);
  await login(page);
  let calls = 0;
  await page.route(`${API}/extract/cbac`, async (route) => {
    calls++;
    if (calls === 1) await new Promise((r) => setTimeout(r, 9_000));
    return route.continue();
  });
  await page.getByTestId(`due-${RAMESH_ID}`).click();
  await say(page, RAMESH);
  await expect(page.getByTestId('retry')).toBeVisible({ timeout: 12_000 });
  await expect(page.getByTestId('type-instead')).toBeVisible();
  await page.getByTestId('type-instead').click();
  await expect(page.getByTestId('typed')).toHaveValue(RAMESH);
  await page.getByTestId('use-typed').click();
  await expect(page.getByTestId('question-missing-alcoholDaily')).toBeVisible();
  expect(calls).toBe(2);
});

test('screenshots', async ({ page }) => {
  const shot = (name: string) => page.screenshot({ path: `../../docs/screens/${name}.png`, fullPage: false });
  await page.goto('/?fake=1');
  await shot('1-login');
  await page.getByTestId('lang-mr').click();
  await page.getByTestId('phone').fill('9800000001');
  await page.getByTestId('send-otp').click();
  await page.getByTestId('otp').fill('123456');
  await page.getByTestId('verify-otp').click();
  await expect(page.getByTestId(`due-${BABY_ID}`)).toBeVisible();
  await shot('2-home');
  await page.route(`${API}/extract/cbac`, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    return route.continue();
  });
  await page.getByTestId('mic').click();
  await page.waitForSelector('body[data-listening="true"]');
  await page.evaluate((t) => (window as unknown as { __ashaTest: { say(t: string): void } }).__ashaTest.say(t), RAMESH);
  await expect(page.getByTestId('chip-familyHistory')).toHaveAttribute('data-on', 'true');
  await shot('3-cbac-speak');
  await page.getByTestId(`match-${RAMESH_ID}`).click();
  await expect(page.getByTestId('question-missing-alcoholDaily')).toBeVisible();
  await shot('4a-cbac-reask');
  await say(page, 'नाही');
  await say(page, 'नाही');
  await expect(page.getByTestId('refer-card')).toBeVisible();
  await shot('4b-cbac-readback');
  await say(page, 'बरोबर');
  await expect(page.getByTestId('flash')).toBeVisible();
  await page.getByTestId(`due-${BABY_ID}`).click();
  await shot('5-newborn-note');
  await page.getByTestId('mic').click();
  await say(page, NEWBORN_MR);
  await expect(page.getByTestId('danger-cold')).toBeVisible();
  await page.getByTestId('alert-anm').click();
  await expect(page.getByTestId('anm-alerted')).toBeVisible();
  await page.screenshot({ path: '../../docs/screens/6-newborn-confirm.png', fullPage: true });
});
