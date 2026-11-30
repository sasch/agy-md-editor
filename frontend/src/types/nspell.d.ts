declare module 'nspell' {
  interface NSpell {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string, model?: string): NSpell;
    personal(buf: string): NSpell;
  }
  function nspell(aff: string | Uint8Array, dic?: string | Uint8Array): NSpell;
  function nspell(dictionary: { aff: string | Uint8Array; dic: string | Uint8Array }): NSpell;
  export default nspell;
}

declare module 'dictionary-en/index.aff?url' {
  const url: string;
  export default url;
}
declare module 'dictionary-en/index.dic?url' {
  const url: string;
  export default url;
}
declare module 'dictionary-de/index.aff?url' {
  const url: string;
  export default url;
}
declare module 'dictionary-de/index.dic?url' {
  const url: string;
  export default url;
}
