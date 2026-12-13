import { describe, expect, it } from 'vitest';
import {
  babyName, cleanSpokenName, nameAfterNew, CreateBeneficiaryRequestSchema, dobFromAge, isNewPersonAnswer, message, parseBabySexAnswer, parseDobAnswer, word,
} from '../src';

const TODAY = '2026-12-13';

describe('new person answers', () => {
  it('hears "new" in every language', () => {
    for (const t of ['new person', 'नवीन', 'नया है', 'नई', 'പുതിയ ആൾ', 'New']) expect(isNewPersonAnswer(t)).toBe(true);
    for (const t of ['हो', 'Rajesh', 'yes', '']) expect(isNewPersonAnswer(t)).toBe(false);
  });

  it('reads a baby\'s sex from boy/girl words, falling back to the adult words', () => {
    expect(parseBabySexAnswer('मुलगी')).toBe('female');
    expect(parseBabySexAnswer('लड़की है')).toBe('female');
    expect(parseBabySexAnswer('പെൺകുട്ടി')).toBe('female');
    expect(parseBabySexAnswer('It is a boy')).toBe('male');
    expect(parseBabySexAnswer('लड़का')).toBe('male');
    expect(parseBabySexAnswer('ആൺകുട്ടി')).toBe('male');
    expect(parseBabySexAnswer('female')).toBe('female');
    expect(parseBabySexAnswer('पुरुष')).toBe('male');
    expect(parseBabySexAnswer('माहीत नाही')).toBeNull();
  });
});

describe('parseDobAnswer', () => {
  it('reads relative days and weeks in each language', () => {
    expect(parseDobAnswer('आज झाला', TODAY)).toBe('2026-12-13');
    expect(parseDobAnswer('today', TODAY)).toBe('2026-12-13');
    expect(parseDobAnswer('ഇന്ന്', TODAY)).toBe('2026-12-13');
    expect(parseDobAnswer('काल', TODAY)).toBe('2026-12-12');
    expect(parseDobAnswer('ഇന്നലെ', TODAY)).toBe('2026-12-12');
    expect(parseDobAnswer('परसों', TODAY)).toBe('2026-12-11');
    expect(parseDobAnswer('3 दिवसांपूर्वी', TODAY)).toBe('2026-12-10');
    expect(parseDobAnswer('३ दिवस झाले', TODAY)).toBe('2026-12-10');
    expect(parseDobAnswer('तीन दिवस', TODAY)).toBe('2026-12-10');
    expect(parseDobAnswer('മൂന്ന് ദിവസം മുമ്പ്', TODAY)).toBe('2026-12-10');
    expect(parseDobAnswer('दो हफ़्ते पहले', TODAY)).toBe('2026-11-29');
    expect(parseDobAnswer('one week ago', TODAY)).toBe('2026-12-06');
  });

  it('reads dates, rolling a day-month without year back over new year', () => {
    expect(parseDobAnswer('10/12', TODAY)).toBe('2026-12-10');
    expect(parseDobAnswer('१०/१२/२०२६', TODAY)).toBe('2026-12-10');
    expect(parseDobAnswer('10-12-26', TODAY)).toBe('2026-12-10');
    expect(parseDobAnswer('28/12', '2027-01-02')).toBe('2026-12-28');
  });

  it('rejects impossible dates, the future, babies past day 42 and unclear answers', () => {
    expect(parseDobAnswer('31/02', TODAY)).toBeNull();
    expect(parseDobAnswer('5/13/2026', TODAY)).toBeNull();
    expect(parseDobAnswer('20/12/2026', TODAY)).toBeNull();
    expect(parseDobAnswer('1/1/2026', TODAY)).toBeNull();
    expect(parseDobAnswer('60 days ago', TODAY)).toBeNull();
    expect(parseDobAnswer('42 days ago', TODAY)).toBe('2026-11-01');
    expect(parseDobAnswer('माहीत नाही', TODAY)).toBeNull();
  });
});

describe('new person records', () => {
  it('derives a date of birth from age', () => {
    expect(dobFromAge(40, TODAY)).toBe('1986-12-13');
    expect(dobFromAge(40.7, '2028-02-29')).toBe('1988-02-29');
    expect(dobFromAge(41, '2028-02-29')).toBe('1987-03-01');
  });

  it('strips the framing around a spoken name', () => {
    expect(cleanSpokenName('आईचे नाव सुनीता जाधव आहे.')).toBe('सुनीता जाधव');
    expect(cleanSpokenName("Mother's name is Lata Shinde")).toBe('Lata Shinde');
    expect(cleanSpokenName('माँ का नाम रीना है')).toBe('रीना');
    expect(cleanSpokenName('അമ്മയുടെ പേര് ലത')).toBe('ലത');
    expect(cleanSpokenName('a b c d e')).toBe('a b c d');
    expect(babyName(' Lata Shinde ')).toBe('Baby of Lata Shinde');
  });

  it('takes the name said together with "new"', () => {
    expect(nameAfterNew('नवीन, राजेश काळे')).toBe('राजेश काळे');
    expect(nameAfterNew('new person Rajesh Kale.')).toBe('Rajesh Kale');
    expect(nameAfterNew('नया व्यक्ति, नाम सुरेश है')).toBe('सुरेश');
    expect(nameAfterNew('പുതിയ ആൾ, രാജേഷ്')).toBe('രാജേഷ്');
    expect(nameAfterNew('नवीन')).toBe('');
    expect(nameAfterNew('new, Newton Pawar')).toBe('Newton Pawar');
    expect(message('hi', 'confirmNewName', { name: 'राजेश' }).text).toContain('राजेश');
  });

  it('validates the create request and has prompts in every language', () => {
    const ok = { id: '7f0c1f9e-4a8b-4b8e-9a3e-1b2c3d4e5f60', name: ' Lata ', householdNo: '', sex: 'female', dob: TODAY };
    expect(CreateBeneficiaryRequestSchema.parse(ok).name).toBe('Lata');
    expect(CreateBeneficiaryRequestSchema.safeParse({ ...ok, name: ' ' }).success).toBe(false);
    expect(message('mr', 'fromListOrNew', { name: 'राजेश' }).text).toContain('राजेश');
    expect(message('ml', 'newPerson', { name: 'X' }, { name: 'X' }).gloss).toBe('New person: X');
    expect(word('hi', 'girl')).toBe('लड़की');
  });
});
