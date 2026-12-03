import { loadModule, Hunspell } from 'hunspell-asm';

export type SpellcheckMode = 'both' | 'en' | 'de' | 'off';

const PERSONAL_DICT_KEY = 'agy_personal_dictionary';

type SpellcheckerListener = () => void;

class DualSpellchecker {
  private enSpell: Hunspell | null = null;
  private deSpell: Hunspell | null = null;
  private loadingPromise: Promise<void> | null = null;
  private ready = false;
  private personalWords: Set<string>;
  private ignoredWords: Set<string> = new Set();
  private listeners: Set<SpellcheckerListener> = new Set();
  private checkCache: Map<string, boolean> = new Map();

  constructor() {
    this.personalWords = this.loadPersonalDictionary();
  }

  private loadPersonalDictionary(): Set<string> {
    try {
      const saved = localStorage.getItem(PERSONAL_DICT_KEY);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          return new Set(arr.map((w: string) => w.toLowerCase()));
        }
      }
    } catch (err) {
      console.warn('Failed to load personal dictionary', err);
    }
    return new Set();
  }

  private savePersonalDictionary() {
    try {
      localStorage.setItem(PERSONAL_DICT_KEY, JSON.stringify(Array.from(this.personalWords)));
    } catch (err) {
      console.warn('Failed to save personal dictionary', err);
    }
  }

  public isReady(): boolean {
    return this.ready;
  }

  public subscribe(listener: SpellcheckerListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.checkCache.clear();
    this.listeners.forEach((fn) => fn());
  }

  public async ensureLoaded(): Promise<void> {
    if (this.ready) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      try {
        const fetchBuffer = async (url: string): Promise<ArrayBuffer> => {
          const res = await fetch(url);
          if (!res.ok) {
            throw new Error(`Failed to fetch dictionary ${url}: HTTP ${res.status}`);
          }
          return res.arrayBuffer();
        };

        const [factory, enAffBuf, enDicBuf, deAffBuf, deDicBuf] = await Promise.all([
          loadModule(),
          fetchBuffer('/dictionaries/en.aff'),
          fetchBuffer('/dictionaries/en.dic'),
          fetchBuffer('/dictionaries/de.aff'),
          fetchBuffer('/dictionaries/de.dic'),
        ]);

        const enAffPath = factory.mountBuffer(new Uint8Array(enAffBuf), 'en.aff');
        const enDicPath = factory.mountBuffer(new Uint8Array(enDicBuf), 'en.dic');
        const deAffPath = factory.mountBuffer(new Uint8Array(deAffBuf), 'de.aff');
        const deDicPath = factory.mountBuffer(new Uint8Array(deDicBuf), 'de.dic');

        this.enSpell = factory.create(enAffPath, enDicPath);
        this.deSpell = factory.create(deAffPath, deDicPath);

        this.ready = true;
        this.notify();
      } catch (err) {
        console.error('Failed to load Hunspell WASM EN/DE dictionaries:', err);
        this.loadingPromise = null;
      }
    })();

    return this.loadingPromise;
  }

  public addPersonalWord(word: string) {
    const clean = word.trim();
    if (!clean) return;
    this.personalWords.add(clean.toLowerCase());
    this.savePersonalDictionary();
    this.notify();
  }

  public ignoreWord(word: string) {
    const clean = word.trim();
    if (!clean) return;
    this.ignoredWords.add(clean.toLowerCase());
    this.notify();
  }

  private shouldSkipWord(word: string): boolean {
    if (word.length < 2) return true;
    // Skip words with digits
    if (/\d/.test(word)) return true;
    // Skip ALL-CAPS acronyms (e.g. API, PDF, YAML, PROD, URS, SLA)
    if (word.length <= 10 && word === word.toUpperCase() && word !== word.toLowerCase()) {
      return true;
    }
    // Skip camelCase / PascalCase code identifiers (internal uppercase after lowercase)
    if (/[a-zäöüß][A-ZÄÖÜ]/.test(word)) return true;
    return false;
  }

  private checkSingleToken(token: string, mode: SpellcheckMode): boolean {
    const lower = token.toLowerCase();
    if (this.personalWords.has(lower) || this.ignoredWords.has(lower)) {
      return true;
    }

    if ((mode === 'both' || mode === 'en') && this.enSpell) {
      if (this.enSpell.spell(token) || this.enSpell.spell(lower)) {
        return true;
      }
    }

    if ((mode === 'both' || mode === 'de') && this.deSpell) {
      if (this.deSpell.spell(token) || this.deSpell.spell(lower)) {
        return true;
      }
    }

    return false;
  }

  public checkWord(word: string, mode: SpellcheckMode): boolean {
    if (mode === 'off' || !this.ready) return true;
    if (this.shouldSkipWord(word)) return true;

    const cacheKey = `${mode}:${word}`;
    const cached = this.checkCache.get(cacheKey);
    if (cached !== undefined) return cached;

    let ok = this.checkSingleToken(word, mode);

    // Handle hyphenated words (e.g. Service-Typ, offline-first, E-Mail-Adresse)
    if (!ok && word.includes('-')) {
      const parts = word.split('-').filter(Boolean);
      if (parts.length > 1 && parts.every((p) => p.length < 2 || this.checkSingleToken(p, mode))) {
        ok = true;
      }
    }

    if (this.checkCache.size > 10000) {
      this.checkCache.clear();
    }
    this.checkCache.set(cacheKey, ok);
    return ok;
  }

  public getSuggestions(word: string, mode: SpellcheckMode): string[] {
    if (mode === 'off' || !this.ready) return [];
    const results: string[] = [];
    const seen = new Set<string>();

    const addFrom = (list: string[], max: number) => {
      let added = 0;
      for (const s of list) {
        if (added >= max) break;
        const key = s.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          results.push(s);
          added++;
        }
      }
    };

    if ((mode === 'both' || mode === 'en') && this.enSpell) {
      addFrom(this.enSpell.suggest(word), mode === 'both' ? 4 : 7);
    }
    if ((mode === 'both' || mode === 'de') && this.deSpell) {
      addFrom(this.deSpell.suggest(word), mode === 'both' ? 4 : 7);
    }

    return results.slice(0, 8);
  }
}

export const spellchecker = new DualSpellchecker();
