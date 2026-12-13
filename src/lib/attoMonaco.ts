import type * as Monaco from 'monaco-editor';

let registered = false;

export const ATTO_KEYWORDS = [
  'app',
  'fn',
  'let',
  'const',
  'return',
  'if',
  'else',
  'while',
  'for',
  'in',
  'struct',
  'class',
  'interface',
  'trait',
  'impl',
  'import',
  'module',
  'async',
  'await',
  'true',
  'false',
];

export const ATTO_TYPES = ['Void', 'Int', 'Float', 'Bool', 'String'];

export function registerAttoLanguage(monaco: typeof Monaco): void {
  if (registered) return;
  registered = true;

  monaco.languages.register({
    id: 'attolang',
    extensions: ['.atto'],
    aliases: ['AttoLang', 'atto'],
  });

  monaco.languages.setLanguageConfiguration('attolang', {
    comments: {
      lineComment: '//',
      blockComment: ['/*', '*/'],
    },
    brackets: [
      ['{', '}'],
      ['[', ']'],
      ['(', ')'],
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
    ],
  });

  monaco.languages.setMonarchTokensProvider('attolang', {
    defaultToken: '',
    tokenPostfix: '.atto',
    keywords: ATTO_KEYWORDS,
    typeKeywords: ATTO_TYPES,
    operators: [
      '->',
      '==',
      '!=',
      '<=',
      '>=',
      '&&',
      '||',
      '=',
      '+',
      '-',
      '*',
      '/',
      '%',
      '<',
      '>',
      '!',
    ],
    symbols: /[=><!~?:&|+\-*\/\^%]+/,
    escapes: /\\(?:[nrt"\\])/,

    tokenizer: {
      root: [
        [
          /[a-zA-Z_][\w]*/,
          {
            cases: {
              '@keywords': 'keyword',
              '@typeKeywords': 'type.identifier',
              '@default': 'identifier',
            },
          },
        ],
        { include: '@whitespace' },
        [/[{}()\[\]]/, '@brackets'],
        [/[;,.]/, 'delimiter'],
        [/:/, 'delimiter'],
        [
          /@symbols/,
          {
            cases: {
              '@operators': 'operator',
              '@default': '',
            },
          },
        ],
        [/\d+\.\d+/, 'number.float'],
        [/\d+/, 'number'],
        [/"([^"\\]|\\.)*$/, 'string.invalid'],
        [/"/, { token: 'string.quote', bracket: '@open', next: '@string' }],
      ],

      comment: [
        [/[^\/*]+/, 'comment'],
        [/\/\*/, 'comment', '@push'],
        [/\*\//, 'comment', '@pop'],
        [/[\/*]/, 'comment'],
      ],

      string: [
        [/[^\\"]+/, 'string'],
        [/@escapes/, 'string.escape'],
        [/\\./, 'string.escape.invalid'],
        [/"/, { token: 'string.quote', bracket: '@close', next: '@pop' }],
      ],

      whitespace: [
        [/[ \t\r\n]+/, 'white'],
        [/\/\*/, 'comment', '@comment'],
        [/\/\/.*$/, 'comment'],
      ],
    },
  });

  monaco.languages.registerCompletionItemProvider('attolang', {
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const keywordSuggestions = ATTO_KEYWORDS.map((kw) => ({
        label: kw,
        kind: monaco.languages.CompletionItemKind.Keyword,
        insertText: kw,
        range,
      }));

      const typeSuggestions = ATTO_TYPES.map((t) => ({
        label: t,
        kind: monaco.languages.CompletionItemKind.TypeParameter,
        insertText: t,
        range,
      }));

      const snippetSuggestions = [
        {
          label: 'fn declaration',
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: 'fn ${1:name}(${2:arg: Int}) -> ${3:Void} {\n    ${4}\n}',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: 'Define an AttoLang function',
          range,
        },
        {
          label: 'struct declaration',
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: 'struct ${1:Name} {\n    ${2:field}: ${3:Int} = ${4:0}\n}',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: 'Define an AttoLang struct',
          range,
        },
        {
          label: 'let binding',
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: 'let ${1:name}: ${2:String} = ${3:"value"}',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: 'Declare a typed local variable',
          range,
        },
      ];

      return {
        suggestions: [...snippetSuggestions, ...keywordSuggestions, ...typeSuggestions],
      };
    },
  });

  monaco.editor.defineTheme('atto-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: 'A78BFA', fontStyle: 'bold' },
      { token: 'type.identifier', foreground: '60A5FA' },
      { token: 'string', foreground: '34D399' },
      { token: 'number', foreground: 'FBBF24' },
      { token: 'number.float', foreground: 'FBBF24' },
      { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
      { token: 'operator', foreground: '93C5FD' },
    ],
    colors: {
      'editor.background': '#0B1120',
      'editor.lineHighlightBackground': '#131C31',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#94A3B8',
      'editor.selectionBackground': '#312E8180',
    },
  });

  monaco.editor.defineTheme('atto-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '5B21B6', fontStyle: 'bold' },
      { token: 'type.identifier', foreground: '1D4ED8' },
      { token: 'string', foreground: '047857' },
      { token: 'number', foreground: 'B45309' },
      { token: 'number.float', foreground: 'B45309' },
      { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
      { token: 'operator', foreground: '2563EB' },
    ],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.lineHighlightBackground': '#F8FAFC',
      'editorLineNumber.foreground': '#94A3B8',
      'editorLineNumber.activeForeground': '#334155',
    },
  });
}

export function getEditorLanguageForPath(filePath: string): string {
  if (filePath.endsWith('.atto')) return 'attolang';
  if (filePath.endsWith('.cpp') || filePath.endsWith('.hpp') || filePath.endsWith('.h')) return 'cpp';
  if (filePath.endsWith('.md')) return 'markdown';
  if (filePath.endsWith('.yml') || filePath.endsWith('.yaml')) return 'yaml';
  if (filePath.endsWith('.json')) return 'json';
  return 'plaintext';
}
