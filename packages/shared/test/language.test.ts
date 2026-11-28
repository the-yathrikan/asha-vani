import { describe, expect, it } from 'vitest';
import { detectLanguageByScript, dominantScript, guessDevanagariLang, resolveLanguage } from '../src';

describe('script detection', () => {
  it('dominant script', () => {
    expect(dominantScript('बाळ BP')).toBe('devanagari');
    expect(dominantScript('കുഞ്ഞ് BP')).toBe('malayalam');
    expect(dominantScript('waist 92 cm')).toBe('latin');
    expect(dominantScript('92, 48')).toBeNull();
  });
  it('Marathi vs Hindi', () => {
    expect(guessDevanagariLang('बाळ दूध ओढत नाही')).toBe('mr');
    expect(guessDevanagariLang('बच्चा दूध नहीं पीता है')).toBe('hi');
    expect(guessDevanagariLang('रमेश')).toBeNull();
  });
  it('detectLanguageByScript', () => {
    expect(detectLanguageByScript('കുഞ്ഞ്')).toBe('ml');
    expect(detectLanguageByScript('waist')).toBe('en');
    expect(detectLanguageByScript('नहीं है')).toBe('hi');
    expect(detectLanguageByScript('48')).toBeNull();
  });
});

describe('resolveLanguage', () => {
  it('asks to switch when Hindi is spoken with a Marathi setting', () => {
    expect(resolveLanguage('बच्चा दूध नहीं पीता है', 'mr', null)).toEqual({ detected: 'hi', script: 'devanagari', llm: null, differsFromSetting: true });
  });
  it('LLM wins within Devanagari; script wins for Malayalam', () => {
    expect(resolveLanguage('रमेश', 'mr', 'hi').detected).toBe('hi');
    expect(resolveLanguage('रमेश', 'mr', 'en').detected).toBeNull();
    expect(resolveLanguage('കുഞ്ഞ്', 'mr', 'hi').detected).toBe('ml');
  });
  it('English-only speech never triggers a switch', () => {
    expect(resolveLanguage('waist 92 cm', 'mr', null)).toMatchObject({ detected: 'en', differsFromSetting: false });
    expect(resolveLanguage('waist 92 cm', 'mr', 'en').detected).toBe('en');
    expect(resolveLanguage('Ramesh umar 48', 'mr', 'hi')).toMatchObject({ detected: 'hi', differsFromSetting: true });
  });
  it('no script falls back to the LLM', () => {
    expect(resolveLanguage('48', 'ml', 'ml')).toMatchObject({ detected: 'ml', differsFromSetting: false });
    expect(resolveLanguage('48', 'ml', null).detected).toBeNull();
  });
});
