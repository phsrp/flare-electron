const SETTINGS = {
  hotkey: 'Alt+Space',
  glass: false, // Liquid Glass theme (acrylic window)
  winKeyOpens: true, // tap the Windows key to open Flare instead of Start
  winVClipboard: true, // Win+V opens Flare's clipboard history
  winHDictation: true, // Win+H starts Flare dictation
  dictationHold: true, // hold Ctrl+Win to talk
  dictationModel: 'base.en',
  dictationLanguage: 'auto',
  dictationCleanup: true, // Claude tidies up the transcript
  dictationCleanupModel: 'claude-haiku-5-5',
  dictationWords: [], // names and terms to spell exactly
  theme: 'system', // system | dark | light
  accent: '#ff6363',
  windowSize: 'default', // default | compact
  anthropicKey: '',
  geminiKey: '',
  aiModel: 'claude-opus-5-5',
  quickAiModel: '',
  aiEffort: 'low',
  aiWebSearch: false,
  aiSystemPrompt: '',
  mcpServers: '', // Claude Desktop-style JSON; @mention a server in AI Chat to use it
  clipboardEnabled: true,
  clipboardMax: 500,
  clipboardDays: 30,
  clipboardIgnoreApps: '1Password,KeePassXC,Bitwarden',
  snippetExpansion: true,
  hotkeys: {
    'clipboard-history': 'Control+Shift+V',
    'wm:leftHalf': 'Control+Alt+Left',
    'wm:rightHalf': 'Control+Alt+Right',
    'wm:maximize': 'Control+Alt+Enter',
    'wm:center': 'Control+Alt+C',
  },
  aliases: {},
  favorites: ['clipboard-history', 'ai-chat', 'search-files'],
  disabled: [],
  fileRoots: [],
  scriptsFolder: '',
  launchAtLogin: false,
  popToRootSeconds: 90,
  showRecent: true,
};

const QUICKLINKS = [
  { id: 'q-google', name: 'Search Google', url: 'https://www.google.com/search?q={query}', icon: 'Search' },
  { id: 'q-youtube', name: 'Search YouTube', url: 'https://www.youtube.com/results?search_query={query}', icon: 'Play' },
  { id: 'q-github', name: 'Search GitHub', url: 'https://github.com/search?q={query}', icon: 'GitBranch' },
  { id: 'q-wiki', name: 'Search Wikipedia', url: 'https://en.wikipedia.org/w/index.php?search={query}', icon: 'BookOpen' },
  { id: 'q-maps', name: 'Search Google Maps', url: 'https://www.google.com/maps/search/{query}', icon: 'Map' },
  { id: 'q-translate', name: 'Google Translate', url: 'https://translate.google.com/?sl=auto&tl=en&text={query}', icon: 'Languages' },
  { id: 'q-reddit', name: 'Search Reddit', url: 'https://www.reddit.com/search/?q={query}', icon: 'MessageCircle' },
  { id: 'q-so', name: 'Search Stack Overflow', url: 'https://stackoverflow.com/search?q={query}', icon: 'Layers' },
  { id: 'q-mdn', name: 'Search MDN', url: 'https://developer.mozilla.org/en-US/search?q={query}', icon: 'FileCode' },
  { id: 'q-npm', name: 'Search npm', url: 'https://www.npmjs.com/search?q={query}', icon: 'Package' },
  { id: 'q-amazon', name: 'Search Amazon', url: 'https://www.amazon.com/s?k={query}', icon: 'ShoppingCart' },
  { id: 'q-gmail', name: 'Open Gmail', url: 'https://mail.google.com', icon: 'Mail' },
];

const sel = '\n\nText:\n"""\n{selection}\n"""';

const AI_COMMANDS = [
  { id: 'ai-grammar', name: 'Fix Spelling and Grammar', icon: 'SpellCheck', mode: 'paste', prompt: 'Fix all spelling and grammar mistakes in the text. Keep the meaning, tone, language and formatting the same. Reply with only the corrected text, nothing else.' + sel },
  { id: 'ai-improve', name: 'Improve Writing', icon: 'PenLine', mode: 'detail', prompt: 'Improve the writing of the text: make it clearer, more concise and better structured while keeping the meaning and language. Reply with only the improved text.' + sel },
  { id: 'ai-shorter', name: 'Make Shorter', icon: 'Minimize2', mode: 'detail', prompt: 'Make the text noticeably shorter while keeping its key points and tone. Reply with only the new text.' + sel },
  { id: 'ai-longer', name: 'Make Longer', icon: 'Maximize2', mode: 'detail', prompt: 'Expand the text with more detail while keeping its tone. Reply with only the new text.' + sel },
  { id: 'ai-professional', name: 'Change Tone to Professional', icon: 'Briefcase', mode: 'detail', prompt: 'Rewrite the text in a professional tone. Reply with only the rewritten text.' + sel },
  { id: 'ai-friendly', name: 'Change Tone to Friendly', icon: 'Smile', mode: 'detail', prompt: 'Rewrite the text in a warm, friendly tone. Reply with only the rewritten text.' + sel },
  { id: 'ai-summarize', name: 'Summarize', icon: 'AlignLeft', mode: 'detail', prompt: 'Summarize the text in a few concise bullet points.' + sel },
  { id: 'ai-explain', name: 'Explain This in Simple Terms', icon: 'Lightbulb', mode: 'detail', prompt: 'Explain the following in simple terms that anyone can understand.' + sel },
  { id: 'ai-explain-code', name: 'Explain Code Step by Step', icon: 'Code', mode: 'detail', prompt: 'Explain what this code does, step by step, in Markdown.' + sel },
  { id: 'ai-bugs', name: 'Find Bugs in Code', icon: 'Bug', mode: 'detail', prompt: 'Review this code and point out bugs, edge cases and improvements. Use Markdown with code blocks for fixes.' + sel },
  { id: 'ai-comments', name: 'Add Comments to Code', icon: 'MessageSquareCode', mode: 'detail', prompt: 'Add concise, useful comments to this code. Reply with only the commented code in one code block.' + sel },
  { id: 'ai-actions', name: 'Create Action Items', icon: 'ListChecks', mode: 'detail', prompt: 'Extract the action items from the text as a Markdown checklist.' + sel },
  { id: 'ai-translate-en', name: 'Translate to English', icon: 'Languages', mode: 'detail', prompt: 'Translate the text to English. Reply with only the translation.' + sel },
  { id: 'ai-reply', name: 'Write a Reply', icon: 'Reply', mode: 'detail', prompt: 'Write a short, helpful reply to this message, in the same language.' + sel },
  { id: 'ai-tweet', name: 'Rephrase as Tweet', icon: 'AtSign', mode: 'detail', prompt: 'Rephrase the text as an engaging tweet under 280 characters. Reply with only the tweet.' + sel },
  { id: 'ai-regex', name: 'Regex Generator', icon: 'Regex', mode: 'detail', prompt: 'Write a regular expression for the description below. Give the regex in a code block followed by a one-paragraph explanation.' + sel },
];

module.exports = { SETTINGS, QUICKLINKS, AI_COMMANDS };
